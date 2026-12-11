import { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { prisma } from '../../config/prismaDB'
import { lerConfigAnalise, type ConfigAnalise } from '../lib/config-analises'
import { chegouTexto } from '../lib/realizado-sql'
import { agendaFutura, painelAtendimento, type LinhaAtendimento, type LinhaVaga } from '../lib/atendimento'

// Dashboard de atendimento (Analíticos → Recepção): vagas, agendados, compareceram, faltas, cancelados e encaixes
// por dia, hora, modalidade, sala, médico, convênio e funcionário que agendou. Somente leitura no Clinux.
// Regras em lib/atendimento.ts. Usa as exclusões de "Configurar analíticos > Máquinas e agenda".
// Obs.: SQL somente com caracteres LATIN1 (banco do Clinux).

const dataIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const id = z.coerce.number().int().positive().optional()
const filtros = z.object({
  inicio: dataIso, fim: dataIso, modalidade: id, sala: id, medico: id, convenio: id, atualizar: z.string().optional(),
}).superRefine((f, ctx) => {
  if (f.inicio > f.fim) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'A data inicial deve ser anterior à final.' })
  else if ((Date.parse(f.fim) - Date.parse(f.inicio)) / 86_400_000 > 92) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Nesta tela o período máximo é de 3 meses.' })
})

const hojeBr = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
const somaDias = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
const n = (v: unknown) => (v === null || v === undefined ? null : Number(v))

async function linhas(inicio: string, fim: string, cfg: ConfigAnalise): Promise<LinhaAtendimento[]> {
  const chegou = chegouTexto('a')
  const rows = await prisma.$queryRawUnsafe<Array<{
    data: string; hora: number | null; sala: number; modalidade: number | null; medico: number | null; convenio: number | null; paciente: number | null
    cancelado: boolean; chegou: boolean; encaixe: boolean; antecedencia: number | null; motivo: number | null; marcou: number | null
    exames: bigint; faturados: bigint; valor: number | null; valor_faturados: number | null
  }>>(`
    SELECT to_char(a.dt_data, 'YYYY-MM-DD') AS data, FLOOR(EXTRACT(EPOCH FROM a.dt_hora) / 60.0)::int AS hora,
           a.cd_sala AS sala, sl.cd_modalidade AS modalidade, a.cd_medico AS medico, ex.convenio, a.cd_paciente AS paciente,
           (COALESCE(a.ds_status = 1, false) OR a.dt_cancelado IS NOT NULL) AS cancelado,
           ${chegou} AS chegou, COALESCE(a.sn_extra, false) AS encaixe,
           CASE WHEN a.dt_agendamento IS NOT NULL THEN a.dt_data::date - a.dt_agendamento::date END AS antecedencia,
           a.cd_cancelamento AS motivo, a.cd_funcionario_marcacao AS marcou,
           COALESCE(ex.exames, 0) AS exames, COALESCE(ex.faturados, 0) AS faturados, ex.valor, ex.valor_faturados
    FROM atendimentos a
    JOIN salas sl ON sl.cd_sala = a.cd_sala
    LEFT JOIN LATERAL (
      SELECT COUNT(*) AS exames, COUNT(*) FILTER (WHERE e.cd_lancamento IS NOT NULL) AS faturados,
             SUM(COALESCE(e.nr_vl_convenio, 0) + COALESCE(e.nr_vl_particular, 0)) AS valor,
             SUM(CASE WHEN e.cd_lancamento IS NOT NULL THEN COALESCE(e.nr_vl_convenio, 0) + COALESCE(e.nr_vl_particular, 0) ELSE 0 END) AS valor_faturados,
             (array_agg(pl.cd_fornecedor ORDER BY e.cd_exame))[1] AS convenio
      FROM exames e LEFT JOIN planos pl ON pl.cd_plano = e.cd_plano
      WHERE e.cd_atendimento = a.cd_atendimento AND COALESCE(e.cd_procedimento, 0) <> ALL($6::int[])
    ) ex ON true
    WHERE a.dt_data >= $1::date AND a.dt_data <= $2::date
      AND a.cd_paciente IS NOT NULL AND a.cd_bloqueio IS NULL
      AND COALESCE(sl.cd_modalidade, 0) <> ALL($3::int[])
      AND COALESCE(a.cd_medico, 0) <> ALL($4::int[])
      AND COALESCE(ex.convenio, 0) <> ALL($5::int[])`,
  inicio, fim, cfg.modalidadesExcluidas, cfg.medicosExcluidos, cfg.conveniosExcluidos, cfg.procedimentosExcluidos)
  return rows.map(r => {
    // Compareceu = chegou ou algum exame ja em fatura; realizados = todos os exames se chegou, senao so os faturados.
    const faturados = Number(r.faturados), compareceu = r.chegou === true || faturados > 0
    return {
      data: r.data, hora: n(r.hora), sala: Number(r.sala), modalidade: n(r.modalidade), medico: n(r.medico), convenio: n(r.convenio), paciente: n(r.paciente),
      cancelado: r.cancelado === true, compareceu, encaixe: r.encaixe === true, antecedencia: n(r.antecedencia), motivo: n(r.motivo), marcou: n(r.marcou),
      exames: Number(r.exames), examesRealizados: r.chegou ? Number(r.exames) : faturados, valor: Number((r.chegou ? r.valor : r.valor_faturados) ?? 0),
    }
  })
}

// Vagas da grade (mesma regra da tela de metas do comercial): cada linha de horarios e uma vaga valida entre
// dt_entrada e dt_saida; em feriado so contam os horarios daquele feriado. Mesma sala + dia + hora conta uma vez.
// Modalidades e medicos tirados da analise saem tambem das vagas (senao a ocupacao fica artificialmente baixa).
async function vagas(inicio: string, fim: string, cfg: ConfigAnalise): Promise<LinhaVaga[]> {
  const rows = await prisma.$queryRawUnsafe<Array<{ data: string; sala: number; modalidade: number | null; medico: number | null; vagas: bigint }>>(`
    SELECT to_char(g::date, 'YYYY-MM-DD') AS data, h.cd_sala AS sala, s.cd_modalidade AS modalidade, h.cd_medico AS medico, COUNT(DISTINCT h.dt_inicio) AS vagas
    FROM generate_series($1::date, $2::date, interval '1 day') g
    LEFT JOIN feriados fe ON fe.dt_data = g::date AND fe.sn_feriado IS DISTINCT FROM false
    JOIN horarios h ON h.nr_semana = EXTRACT(DOW FROM g)::int + 1
      AND (h.dt_entrada IS NULL OR h.dt_entrada <= g::date) AND (h.dt_saida IS NULL OR h.dt_saida >= g::date)
      AND ((fe.cd_feriado IS NULL AND h.cd_feriado IS NULL) OR (fe.cd_feriado IS NOT NULL AND h.cd_feriado = fe.cd_feriado))
    JOIN salas s ON s.cd_sala = h.cd_sala
    WHERE COALESCE(s.cd_modalidade, 0) <> ALL($3::int[]) AND COALESCE(h.cd_medico, 0) <> ALL($4::int[])
    GROUP BY g::date, h.cd_sala, s.cd_modalidade, h.cd_medico`, inicio, fim, cfg.modalidadesExcluidas, cfg.medicosExcluidos)
  return rows.map(r => ({ data: r.data, sala: Number(r.sala), modalidade: n(r.modalidade), medico: n(r.medico), vagas: Number(r.vagas) }))
}

async function nomes(tabela: string, colId: string, colNome: string, ids: Array<number | null>) {
  const l = [...new Set(ids.filter((x): x is number => x !== null))]
  if (!l.length) return {}
  const rows = await prisma.$queryRawUnsafe<Array<{ id: number; nome: string | null }>>(
    `SELECT ${colId} AS id, TRIM(${colNome}) AS nome FROM ${tabela} WHERE ${colId} = ANY($1::int[])`, l)
  return Object.fromEntries(rows.map(r => [Number(r.id), r.nome || `Código ${r.id}`])) as Record<number, string>
}

const cache = new Map<string, { expira: number; valor: unknown }>()
async function comCache<T>(chave: string, atualizar: boolean, calc: () => Promise<T>) {
  const g = cache.get(chave)
  if (!atualizar && g && g.expira > Date.now()) return g.valor as T
  const valor = await calc()
  cache.delete(chave); cache.set(chave, { expira: Date.now() + 5 * 60_000, valor })
  while (cache.size > 20) cache.delete(cache.keys().next().value as string)
  return valor
}
const erro = (err: unknown) => (err instanceof Error ? err.message.split(/\r?\n/).map(l => l.trim()).filter(Boolean).slice(-2).join(' ') : String(err))

export async function atendimentoDashRoutes(fastify: FastifyInstance) {
  fastify.get('/clinux/dashboard/atendimento', async (request, reply) => {
    const p = filtros.safeParse(request.query)
    if (!p.success) return reply.code(400).send({ error: p.error.issues[0]?.message ?? 'Filtros inválidos.' })
    const { inicio, fim, atualizar, ...f } = p.data
    const hoje = hojeBr(), ateFuturo = somaDias(hoje, 13)
    try {
      const cfg = await lerConfigAnalise('maquinas')
      const chaveCfg = JSON.stringify(cfg)
      // Linhas e vagas ficam em cache por periodo; os filtros sao aplicados em memoria (trocar filtro e rapido).
      const [lp, vp, lf, vf] = await Promise.all([
        comCache(`l|${inicio}|${fim}|${chaveCfg}`, Boolean(atualizar), () => linhas(inicio, fim, cfg)),
        comCache(`v|${inicio}|${fim}|${chaveCfg}`, Boolean(atualizar), () => vagas(inicio, fim, cfg)),
        comCache(`l|${hoje}|${ateFuturo}|${chaveCfg}`, Boolean(atualizar), () => linhas(hoje, ateFuturo, cfg)),
        comCache(`v|${hoje}|${ateFuturo}|${chaveCfg}`, Boolean(atualizar), () => vagas(hoje, ateFuturo, cfg)),
      ])
      const painel = painelAtendimento(lp, vp, hoje, f)
      const [nSalas, nMedicos, nModalidades, nConvenios, nFuncionarios, nMotivos] = await Promise.all([
        nomes('salas', 'cd_sala', 'ds_sala', [...lp.map(l => l.sala), ...vp.map(v => v.sala)]),
        nomes('medicos', 'cd_medico', 'ds_medico', [...lp.map(l => l.medico), ...vp.map(v => v.medico)]),
        nomes('modalidades', 'cd_modalidade', 'ds_modalidade', [...lp.map(l => l.modalidade), ...vp.map(v => v.modalidade)]),
        nomes('fornecedores', 'cd_fornecedor', 'ds_fornecedor', lp.map(l => l.convenio)),
        nomes('funcionarios', 'cd_funcionario', 'ds_funcionario', painel.porFuncionario.map(g => g.chave)),
        nomes('atendimentos_cancelamentos', 'cd_cancelamento', 'ds_cancelamento', painel.motivos.map(m => m.motivo)),
      ])
      return {
        periodo: { inicio, fim }, hoje, filtros: f,
        ...painel,
        futuro: agendaFutura(lf, vf, hoje, f),
        nomes: { salas: nSalas, medicos: nMedicos, modalidades: nModalidades, convenios: nConvenios, funcionarios: nFuncionarios, motivos: nMotivos },
        atualizadoEm: new Date().toISOString(),
      }
    } catch (err) {
      request.log.error({ err }, 'dashboard de atendimento')
      return reply.code(500).send({ error: `Erro ao consultar o atendimento: ${erro(err)}` })
    }
  })
}
