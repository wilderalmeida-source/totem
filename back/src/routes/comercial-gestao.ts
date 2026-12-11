import { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { prisma } from '../../config/prismaDB'
import { PrismaLog } from '../../config/prismalog'
import { baseSolicitante } from './comercial'
import { lerConfigAnalise } from '../lib/config-analises'
import { realizado as realizadoSql, realizadoTexto } from '../lib/realizado-sql'
import {
  atualizarVisita, criarVisita, excluirVisita, instituicoesVisitadas, lerMetas, listarVisitas, obterVisita, salvarMetas, ultimoMesComMetas, visitasRealizadas, type DadosVisita,
} from '../lib/comercial-dados'
import { enviarPara, pushConfigurado, registrarDispositivo, removerDispositivo } from '../lib/comercial-push'

// Comercial - metas de exames por modalidade (tempo real) e agenda de visitas aos medicos solicitantes e a instituicoes.
//   Visibilidade: cada usuario ve e altera so as suas visitas; a gestao (permissao * ou COMERCIAL_GESTAO) ve as de todos.
//   Visita a instituicao: controle da agenda; nao entra no efeito das visitas (nao ha medico para comparar exames).
//   Realizado = exame de atendimento nao cancelado em que o paciente ja passou pela recepcao (ficha, entrada ou saida).
//   Agendado  = exame do mes ainda nao realizado, de hoje em diante (marcado na agenda do Clinux).
//   Dias uteis = segunda a sexta, sem feriados da tabela feriados (sabado conta no realizado, nao no ritmo).
//   Efeito da visita = exames encaminhados pelo medico (solicitante) 90 dias antes x 90 dias depois (calculo no front).
// Obs.: SQL do Clinux somente com caracteres LATIN1.

const mesRe = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)
const dataIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const realizado = realizadoTexto()
const num = (v: unknown) => (v === null || v === undefined ? 0 : Number(v))
const id = (v: unknown) => (v === null || v === undefined ? null : Number(v))
const hojeBr = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())

const ator = (h: Record<string, unknown>) => {
  const a = h['x-admin-actor']
  return typeof a === 'string' && /^[a-zA-Z0-9_.@-]{1,100}$/.test(a) ? a : 'nao_identificado'
}
const gestor = (h: Record<string, unknown>) => h['x-comercial-gestao'] === '1'
const erro = (err: unknown) => (err instanceof Error ? err.message.split(/\r?\n/).map(l => l.trim()).filter(Boolean).slice(-2).join(' ') : String(err))

// ---------------- Metas (tempo real) ----------------

const cache = new Map<string, { expira: number; valor: unknown }>()
async function comCache<T>(chave: string, atualizar: boolean, ms: number, calc: () => Promise<T>) {
  const g = cache.get(chave)
  if (!atualizar && g && g.expira > Date.now()) return g.valor as T
  const valor = await calc()
  cache.delete(chave); cache.set(chave, { expira: Date.now() + ms, valor })
  while (cache.size > 40) cache.delete(cache.keys().next().value as string)
  return valor
}

async function painelMetas(mes: string) {
  const inicio = `${mes}-01`
  const hoje = hojeBr()
  const [exames, porDia, anterior, dias, vagas] = await Promise.all([
    // Por modalidade no mes: realizados (ate agora) e agendados (de hoje em diante, ainda nao realizados).
    prisma.$queryRawUnsafe<Array<{ modalidade: number | null; realizados: bigint; agendados: bigint; hoje: bigint }>>(`
      SELECT COALESCE(pr.cd_modalidade, sl.cd_modalidade) AS modalidade,
             COUNT(*) FILTER (WHERE ${realizado}) AS realizados,
             COUNT(*) FILTER (WHERE NOT ${realizado} AND a.dt_data >= $2::date) AS agendados,
             COUNT(*) FILTER (WHERE ${realizado} AND a.dt_data = $2::date) AS hoje
      FROM exames e JOIN atendimentos a ON a.cd_atendimento = e.cd_atendimento
      LEFT JOIN procedimentos pr ON pr.cd_procedimento = e.cd_procedimento
      LEFT JOIN salas sl ON sl.cd_sala = a.cd_sala
      WHERE a.dt_data >= $1::date AND a.dt_data < $1::date + interval '1 month' AND a.ds_status IS DISTINCT FROM 1
      GROUP BY 1`, inicio, hoje),
    prisma.$queryRawUnsafe<Array<{ dia: string; modalidade: number | null; realizados: bigint }>>(`
      SELECT to_char(a.dt_data, 'YYYY-MM-DD') AS dia, COALESCE(pr.cd_modalidade, sl.cd_modalidade) AS modalidade, COUNT(*) AS realizados
      FROM exames e JOIN atendimentos a ON a.cd_atendimento = e.cd_atendimento
      LEFT JOIN procedimentos pr ON pr.cd_procedimento = e.cd_procedimento
      LEFT JOIN salas sl ON sl.cd_sala = a.cd_sala
      WHERE a.dt_data >= $1::date AND a.dt_data < $1::date + interval '1 month' AND a.ds_status IS DISTINCT FROM 1 AND ${realizado}
      GROUP BY 1, 2`, inicio),
    // Mes anterior: total e ate o mesmo dia do mes (comparacao justa com o mes em andamento).
    prisma.$queryRawUnsafe<Array<{ modalidade: number | null; total: bigint; ate_dia: bigint }>>(`
      SELECT COALESCE(pr.cd_modalidade, sl.cd_modalidade) AS modalidade, COUNT(*) AS total,
             COUNT(*) FILTER (WHERE EXTRACT(DAY FROM a.dt_data) <= EXTRACT(DAY FROM LEAST($2::date, ($1::date + interval '1 month' - interval '1 day')::date))) AS ate_dia
      FROM exames e JOIN atendimentos a ON a.cd_atendimento = e.cd_atendimento
      LEFT JOIN procedimentos pr ON pr.cd_procedimento = e.cd_procedimento
      LEFT JOIN salas sl ON sl.cd_sala = a.cd_sala
      WHERE a.dt_data >= $1::date - interval '1 month' AND a.dt_data < $1::date AND a.ds_status IS DISTINCT FROM 1 AND ${realizado}
      GROUP BY 1`, inicio, hoje),
    prisma.$queryRawUnsafe<Array<{ dia: string; util: boolean }>>(`
      SELECT to_char(g::date, 'YYYY-MM-DD') AS dia,
             (EXTRACT(ISODOW FROM g) < 6 AND NOT EXISTS (SELECT 1 FROM feriados f WHERE f.dt_data = g::date AND f.sn_feriado IS DISTINCT FROM false)) AS util
      FROM generate_series($1::date, ($1::date + interval '1 month' - interval '1 day')::date, interval '1 day') g`, inicio),
    // Vagas da agenda: cada linha de horarios e uma vaga (sala, dia da semana 1=domingo..7=sabado, inicio-fim),
    // valida entre dt_entrada e dt_saida. Em feriado so contam os horarios daquele feriado; nos demais dias, os
    // horarios de feriado ficam fora. Mesma sala + dia + hora de inicio conta uma vez (periodos sobrepostos).
    prisma.$queryRawUnsafe<Array<{ modalidade: number | null; mes: bigint; ate_hoje: bigint }>>(`
      SELECT s.cd_modalidade AS modalidade,
             COUNT(DISTINCT (g::date, h.cd_sala, h.dt_inicio)) AS mes,
             COUNT(DISTINCT (g::date, h.cd_sala, h.dt_inicio)) FILTER (WHERE g::date <= $2::date) AS ate_hoje
      FROM generate_series($1::date, ($1::date + interval '1 month' - interval '1 day')::date, interval '1 day') g
      LEFT JOIN feriados fe ON fe.dt_data = g::date AND fe.sn_feriado IS DISTINCT FROM false
      JOIN horarios h ON h.nr_semana = EXTRACT(DOW FROM g)::int + 1
        AND (h.dt_entrada IS NULL OR h.dt_entrada <= g::date) AND (h.dt_saida IS NULL OR h.dt_saida >= g::date)
        AND ((fe.cd_feriado IS NULL AND h.cd_feriado IS NULL) OR (fe.cd_feriado IS NOT NULL AND h.cd_feriado = fe.cd_feriado))
      JOIN salas s ON s.cd_sala = h.cd_sala
      GROUP BY 1`, inicio, hoje),
  ])
  const metas = await lerMetas(mes)
  const ids = [...new Set([...exames.map(x => x.modalidade), ...metas.map(m => m.modalidade), ...vagas.map(v => v.modalidade)].filter(x => x !== null).map(Number))]
  const nomes = ids.length ? await prisma.$queryRaw<Array<{ id: number; nome: string | null }>>`SELECT cd_modalidade AS id, TRIM(ds_modalidade) AS nome FROM modalidades WHERE cd_modalidade = ANY(${ids}::int[])` : []
  const anteriorMes = metas.length ? null : await ultimoMesComMetas(mes)
  return {
    mes, hoje,
    metas,
    metasAnteriores: anteriorMes ? { mes: anteriorMes, metas: await lerMetas(anteriorMes) } : null,
    modalidades: exames.map(r => ({ modalidade: id(r.modalidade), realizados: num(r.realizados), agendados: num(r.agendados), hoje: num(r.hoje) })),
    porDia: porDia.map(r => ({ dia: r.dia, modalidade: id(r.modalidade), realizados: num(r.realizados) })),
    mesAnterior: anterior.map(r => ({ modalidade: id(r.modalidade), total: num(r.total), ateDia: num(r.ate_dia) })),
    dias: dias.map(d => ({ dia: d.dia, util: d.util === true })),
    vagas: vagas.map(v => ({ modalidade: id(v.modalidade), mes: num(v.mes), ateHoje: num(v.ate_hoje) })),
    nomes: Object.fromEntries(nomes.map(n => [Number(n.id), n.nome ?? `Modalidade ${n.id}`])),
    atualizadoEm: new Date().toISOString(),
  }
}

// ---------------- Visitas ----------------

const corpoVisita = z.object({
  tipo: z.enum(['medico', 'instituicao']).default('medico'),
  cdMedico: z.number().int().positive().nullable().optional(),
  instituicao: z.string().trim().max(200).nullable().optional(),
  responsavel: z.string().regex(/^[a-zA-Z0-9_.@-]{1,100}$/).optional(),
  inicio: z.string().datetime({ offset: true }),
  duracaoMin: z.number().int().min(5).max(600).default(30),
  local: z.string().trim().max(200).nullable().optional(),
  objetivo: z.string().trim().max(1000).nullable().optional(),
  status: z.enum(['agendada', 'realizada', 'cancelada', 'nao_realizada']).default('agendada'),
  resultado: z.string().trim().max(2000).nullable().optional(),
}).superRefine((v, ctx) => {
  if (v.tipo === 'medico' && !v.cdMedico) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Escolha o médico.' })
  if (v.tipo === 'instituicao' && !v.instituicao) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Informe a instituição.' })
})
type CorpoVisita = z.infer<typeof corpoVisita>

/** Nome de quem foi visitado: o medico do Clinux ou a instituicao digitada. Null = medico nao encontrado. */
async function alvoVisita(c: CorpoVisita, atual?: { tipo: string; cdMedico: number | null; medicoNome: string }) {
  if (c.tipo === 'instituicao') return { cdMedico: null, nome: c.instituicao!.replace(/\s+/g, ' ') }
  const cd = c.cdMedico!
  const nome = atual?.tipo === 'medico' && atual.cdMedico === cd ? atual.medicoNome : await nomeMedico(cd)
  return nome ? { cdMedico: cd, nome } : null
}
const dadosVisita = (c: CorpoVisita, alvo: { cdMedico: number | null; nome: string }, responsavel: string): DadosVisita => ({
  tipo: c.tipo, cdMedico: alvo.cdMedico, medicoNome: alvo.nome, responsavel, inicio: c.inicio, duracaoMin: c.duracaoMin, status: c.status,
  local: c.local ?? null, objetivo: c.objetivo ?? null, resultado: c.resultado ?? null,
})

async function nomeMedico(cd: number) {
  const r = await prisma.$queryRaw<Array<{ nome: string | null }>>`SELECT TRIM(ds_medico) AS nome FROM medicos WHERE cd_medico = ${cd}`
  return r[0] ? r[0].nome ?? `Médico ${cd}` : null
}

/** Exames encaminhados por dia, por medico solicitante (para o antes x depois das visitas). */
async function serieSolicitantes(medicos: number[], de: string, ate: string) {
  if (!medicos.length) return []
  const rows = await prisma.$queryRaw<Array<{ dia: string; medico: number; exames: bigint; valor: number }>>`
    SELECT to_char(a.dt_data, 'YYYY-MM-DD') AS dia, sol.medico, COUNT(*) AS exames,
           SUM(COALESCE(e.nr_vl_convenio, 0) + COALESCE(e.nr_vl_particular, 0)) AS valor
    FROM ${baseSolicitante}
    WHERE a.dt_data BETWEEN ${de}::date AND ${ate}::date AND a.ds_status IS DISTINCT FROM 1 AND ${realizadoSql()} AND sol.medico = ANY(${medicos}::int[])
    GROUP BY 1, 2`
  return rows.map(r => ({ dia: r.dia, medico: Number(r.medico), exames: num(r.exames), valor: num(r.valor) }))
}

export async function comercialGestaoRoutes(fastify: FastifyInstance) {
  fastify.get('/clinux/comercial/metas', async (request, reply) => {
    const q = z.object({ mes: mesRe.optional(), atualizar: z.string().optional() }).safeParse(request.query)
    if (!q.success) return reply.code(400).send({ error: 'Mês inválido.' })
    const mes = q.data.mes ?? hojeBr().slice(0, 7)
    try { return { ...(await comCache(`m|${mes}`, Boolean(q.data.atualizar), 60_000, () => painelMetas(mes))), gestor: gestor(request.headers) } }
    catch (err) { request.log.error({ err }, 'comercial metas'); return reply.code(500).send({ error: `Erro ao consultar as metas: ${erro(err)}` }) }
  })

  fastify.put('/clinux/comercial/metas/:mes', async (request, reply) => {
    if (!gestor(request.headers)) return reply.code(403).send({ error: 'Somente a gestão comercial altera as metas.' })
    const mes = mesRe.safeParse((request.params as { mes: string }).mes)
    const corpo = z.object({ metas: z.array(z.object({ modalidade: z.number().int().positive(), meta: z.number().int().min(0).max(1_000_000) })).max(500) }).safeParse(request.body)
    if (!mes.success || !corpo.success) return reply.code(400).send({ error: 'Metas inválidas.' })
    await salvarMetas(mes.data, corpo.data.metas, ator(request.headers))
    cache.delete(`m|${mes.data}`)
    return { ok: true }
  })

  fastify.get('/clinux/comercial/visitas', async (request, reply) => {
    const q = z.object({ de: dataIso, ate: dataIso, responsavel: z.string().optional(), medico: z.coerce.number().int().positive().optional() }).safeParse(request.query)
    if (!q.success) return reply.code(400).send({ error: 'Filtros inválidos.' })
    const eu = ator(request.headers), g = gestor(request.headers)
    // Fora da gestao, so as proprias visitas (o filtro de responsavel enviado e ignorado).
    return { visitas: await listarVisitas({ ...q.data, responsavel: g ? q.data.responsavel : eu }), eu, gestor: g }
  })

  fastify.post('/clinux/comercial/visitas', async (request, reply) => {
    const c = corpoVisita.safeParse(request.body)
    if (!c.success) return reply.code(400).send({ error: c.error.issues[0]?.message ?? 'Dados inválidos.' })
    const eu = ator(request.headers)
    const responsavel = gestor(request.headers) && c.data.responsavel ? c.data.responsavel : eu
    const alvo = await alvoVisita(c.data)
    if (!alvo) return reply.code(400).send({ error: 'Médico não encontrado no Clinux.' })
    const visita = await criarVisita(dadosVisita(c.data, alvo, responsavel), eu)
    // Visita marcada pela gestao para outra pessoa: avisa no celular de quem vai fazer.
    if (responsavel !== eu && visita.status === 'agendada') {
      const quando = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(visita.inicio))
      enviarPara(responsavel, { titulo: 'Nova visita agendada para você', corpo: `${visita.medicoNome} - ${quando}`, url: `/comercial/visitas?visita=${visita.id}` })
        .catch(err => request.log.warn({ err }, 'comercial push nova visita'))
    }
    return visita
  })

  fastify.get('/clinux/comercial/visitas/:id', async (request, reply) => {
    const vid = z.coerce.number().int().positive().safeParse((request.params as { id: string }).id)
    if (!vid.success) return reply.code(400).send({ error: 'Visita inválida.' })
    const v = await obterVisita(vid.data)
    if (!v || (!gestor(request.headers) && v.responsavel !== ator(request.headers))) return reply.code(404).send({ error: 'Visita não encontrada.' })
    return v
  })

  fastify.put('/clinux/comercial/visitas/:id', async (request, reply) => {
    const vid = z.coerce.number().int().positive().safeParse((request.params as { id: string }).id)
    const c = corpoVisita.safeParse(request.body)
    if (!vid.success || !c.success) return reply.code(400).send({ error: c.success ? 'Visita inválida.' : c.error.issues[0]?.message ?? 'Dados inválidos.' })
    const atual = await obterVisita(vid.data)
    if (!atual) return reply.code(404).send({ error: 'Visita não encontrada.' })
    const eu = ator(request.headers), g = gestor(request.headers)
    if (!g && atual.responsavel !== eu) return reply.code(403).send({ error: 'Você só pode alterar as suas visitas.' })
    const alvo = await alvoVisita(c.data, atual)
    if (!alvo) return reply.code(400).send({ error: 'Médico não encontrado no Clinux.' })
    const responsavel = g && c.data.responsavel ? c.data.responsavel : atual.responsavel
    return atualizarVisita(vid.data, dadosVisita(c.data, alvo, responsavel), eu)
  })

  fastify.delete('/clinux/comercial/visitas/:id', async (request, reply) => {
    const vid = z.coerce.number().int().positive().safeParse((request.params as { id: string }).id)
    if (!vid.success) return reply.code(400).send({ error: 'Visita inválida.' })
    const atual = await obterVisita(vid.data)
    if (!atual) return reply.code(404).send({ error: 'Visita não encontrada.' })
    if (!gestor(request.headers) && atual.responsavel !== ator(request.headers)) return reply.code(403).send({ error: 'Você só pode excluir as suas visitas.' })
    await excluirVisita(vid.data)
    return { ok: true }
  })

  // Celulares do app do Comercial (notificacoes). O token so e associado ao usuario logado.
  const tokenFcm = z.string().trim().min(20).max(4096).regex(/^[A-Za-z0-9_:\-.]+$/)
  fastify.post('/clinux/comercial/dispositivos', async (request, reply) => {
    const c = z.object({ token: tokenFcm, plataforma: z.enum(['android', 'ios']).default('android') }).safeParse(request.body)
    const eu = ator(request.headers)
    if (!c.success || eu === 'nao_identificado') return reply.code(400).send({ error: 'Dispositivo inválido.' })
    await registrarDispositivo(c.data.token, eu, c.data.plataforma)
    return { ok: true, configurado: pushConfigurado() }
  })
  fastify.delete('/clinux/comercial/dispositivos', async (request, reply) => {
    const c = z.object({ token: tokenFcm }).safeParse(request.body)
    if (!c.success) return reply.code(400).send({ error: 'Dispositivo inválido.' })
    await removerDispositivo(c.data.token)
    return { ok: true }
  })
  fastify.post('/clinux/comercial/dispositivos/teste', async (request, reply) => {
    const eu = ator(request.headers)
    if (eu === 'nao_identificado') return reply.code(400).send({ error: 'Usuário não identificado.' })
    try { return await enviarPara(eu, { titulo: 'Notificações ativas', corpo: 'Você receberá aqui os lembretes das suas visitas.', url: '/comercial/visitas' }) }
    catch (err) { request.log.error({ err }, 'comercial push teste'); return reply.code(502).send({ error: `Falha ao enviar: ${erro(err)}` }) }
  })

  // Usuarios do comercial (para a gestao atribuir visitas) e busca de medicos do Clinux.
  fastify.get('/clinux/comercial/equipe', async () => {
    const users = await PrismaLog.adminUser.findMany({ where: { active: true }, select: { username: true, displayName: true, permissions: true } })
    return { equipe: users.filter(u => u.permissions.includes('*') || u.permissions.includes('COMERCIAL')).map(u => ({ username: u.username, nome: u.displayName ?? u.username })) }
  })

  fastify.get('/clinux/comercial/medicos', async (request, reply) => {
    const q = z.object({ q: z.string().trim().min(2).max(60) }).safeParse(request.query)
    if (!q.success) return reply.code(400).send({ error: 'Digite ao menos 2 letras.' })
    const termo = `%${q.data.q.toUpperCase()}%`
    const rows = await prisma.$queryRaw<Array<{ id: number; nome: string | null; crm: string | null; especialidade: string | null; cidade: string | null }>>`
      SELECT m.cd_medico AS id, TRIM(m.ds_medico) AS nome, COALESCE(NULLIF(TRIM(m.ds_crm_nr), ''), NULLIF(TRIM(m.ds_crm), '')) AS crm,
             COALESCE(NULLIF(TRIM(es.ds_especialidade), ''), NULLIF(TRIM(m.ds_especialidade), '')) AS especialidade, NULLIF(TRIM(m.ds_cidade), '') AS cidade
      FROM medicos m LEFT JOIN especialidades es ON es.cd_especialidade = m.cd_especialidade
      WHERE UPPER(m.ds_medico) LIKE ${termo} OR m.ds_crm_nr LIKE ${termo} OR m.ds_crm LIKE ${termo}
      ORDER BY m.sn_ativo DESC NULLS LAST, 2 LIMIT 25`
    return { medicos: rows.map(r => ({ id: Number(r.id), nome: r.nome ?? `Médico ${r.id}`, crm: r.crm, especialidade: r.especialidade, cidade: r.cidade })) }
  })

  fastify.get('/clinux/comercial/instituicoes', async (request, reply) => {
    const q = z.object({ q: z.string().trim().max(60).default('') }).safeParse(request.query)
    if (!q.success) return reply.code(400).send({ error: 'Busca inválida.' })
    return { instituicoes: await instituicoesVisitadas(q.data.q) }
  })

  // Efeito das visitas realizadas: serie diaria de encaminhamentos dos medicos visitados (90 dias antes ate hoje).
  fastify.get('/clinux/comercial/visitas/efeito', async (request, reply) => {
    const q = z.object({ desde: dataIso.optional(), atualizar: z.string().optional() }).safeParse(request.query)
    if (!q.success) return reply.code(400).send({ error: 'Filtros inválidos.' })
    const hoje = hojeBr()
    const desde = q.data.desde ?? new Date(Date.now() - 365 * 86_400_000).toISOString().slice(0, 10)
    try {
      // Medicos tirados da analise em "Configurar analiticos > Comercial" tambem saem do efeito das visitas.
      const fora = new Set((await lerConfigAnalise('comercial')).medicosExcluidos)
      // Fora da gestao, so o efeito das proprias visitas.
      const so = gestor(request.headers) ? null : ator(request.headers)
      return await comCache(`e|${desde}|${so ?? '*'}|${[...fora].join(',')}`, Boolean(q.data.atualizar), 10 * 60_000, async () => {
        const visitas = (await visitasRealizadas(desde)).filter(v => v.cdMedico !== null && !fora.has(v.cdMedico) && (so === null || v.responsavel === so))
        const inicioSerie = visitas.length ? new Date(Date.parse(visitas[0].inicio) - 91 * 86_400_000).toISOString().slice(0, 10) : hoje
        const serie = await serieSolicitantes([...new Set(visitas.map(v => v.cdMedico as number))], inicioSerie, hoje)
        return { hoje, visitas, serie, atualizadoEm: new Date().toISOString() }
      })
    } catch (err) { request.log.error({ err }, 'comercial efeito'); return reply.code(500).send({ error: `Erro ao calcular o efeito das visitas: ${erro(err)}` }) }
  })
}
