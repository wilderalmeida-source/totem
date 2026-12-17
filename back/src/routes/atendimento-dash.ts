import { cacheAnalitico } from '../lib/cache-analitico'
import { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { prisma } from '../../config/prismaAnalitico'
import { lerConfigAnalise, type ConfigAnalise } from '../lib/config-analises'
import { chegouTexto } from '../lib/realizado-sql'
import { agendaFutura, painelAtendimento, painelReagendamentos, type LinhaAtendimento, type LinhaReagendamento, type LinhaVaga } from '../lib/atendimento'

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

export async function linhas(inicio: string, fim: string, cfg: ConfigAnalise): Promise<LinhaAtendimento[]> {
  const chegou = chegouTexto('a')
  const rows = await prisma.$queryRawUnsafe<Array<{
    data: string; hora: number | null; sala: number; modalidade: number | null; medico: number | null; convenio: number | null; paciente: number | null
    cancelado: boolean; chegou: boolean; encaixe: boolean; antecedencia: number | null; motivo: number | null; marcou: number | null
    exames: bigint; faturados: bigint; valor: number | null; valor_faturados: number | null
  }>>(`
    SELECT to_char(a.dt_data, 'YYYY-MM-DD') AS data, FLOOR(EXTRACT(EPOCH FROM a.dt_hora) / 60.0)::int AS hora,
           a.cd_sala AS sala, sl.cd_modalidade AS modalidade, a.cd_medico AS medico, ex.convenio, a.cd_paciente AS paciente,
           (COALESCE(a.ds_status = 1, false) OR a.dt_cancelado IS NOT NULL) AS cancelado,
           ${chegou} AS chegou, (a.cd_horario IS NULL OR COALESCE(a.sn_extra, false)) AS encaixe,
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

// Lista para contato (faltas e cancelamentos), com as mesmas regras do painel. Mostra paciente e telefone porque e
// para a recepcao ligar; so carrega quando a pessoa abre a lista (permissao Dashboard). Limite de 1000 linhas.
// "Novo agendamento" = outro atendimento do paciente, nao cancelado, numa data posterior ou marcado depois do
// cancelamento/da falta (remarcou).
export type LinhaPendencia = {
  atendimento: number; data: string; hora: string | null; paciente: string | null; celular: string | null; telefone: string | null
  sala: string | null; modalidade: string | null; medico: string | null; convenio: string | null; exames: string | null
  motivo: string | null; observacao: string | null; canceladoEm: string | null; canceladoPor: string | null; agendadoPor: string | null
  novoAgendamento: string | null
}
export async function pendencias(inicio: string, fim: string, tipo: 'falta' | 'cancelado', hoje: string, cfg: ConfigAnalise, f: { modalidade?: number; sala?: number; medico?: number; convenio?: number }) {
  const chegou = chegouTexto('a')
  const cancelado = '(COALESCE(a.ds_status = 1, false) OR a.dt_cancelado IS NOT NULL)'
  // $11 (hoje) aparece nos dois casos: o Postgres recusa parametro enviado e nao usado.
  const condicao = tipo === 'cancelado' ? `${cancelado} AND $11::date IS NOT NULL` : `NOT ${cancelado} AND a.dt_data < $11::date AND NOT ${chegou} AND COALESCE(ex.faturados, 0) = 0`
  const rows = await prisma.$queryRawUnsafe<Array<Record<string, string | number | null>>>(`
    SELECT a.cd_atendimento AS atendimento, to_char(a.dt_data, 'YYYY-MM-DD') AS data, to_char(a.dt_hora, 'HH24:MI') AS hora,
           TRIM(COALESCE(NULLIF(TRIM(p.ds_paciente_social), ''), p.ds_paciente)) AS paciente,
           COALESCE(NULLIF(TRIM(p.ds_celular), ''), NULLIF(TRIM(p.ds_celular_web), '')) AS celular, NULLIF(TRIM(p.ds_telefone), '') AS telefone,
           TRIM(sl.ds_sala) AS sala, TRIM(mo.ds_modalidade) AS modalidade, TRIM(me.ds_medico) AS medico, TRIM(fo.ds_fornecedor) AS convenio, ex.exames,
           TRIM(ca.ds_cancelamento) AS motivo, NULLIF(TRIM(a.ds_cancelamento), '') AS observacao,
           to_char(a.dt_cancelado, 'YYYY-MM-DD"T"HH24:MI') AS cancelado_em, TRIM(fc.ds_funcionario) AS cancelado_por, TRIM(fm.ds_funcionario) AS agendado_por,
           nv.data AS novo_agendamento
    FROM atendimentos a
    JOIN salas sl ON sl.cd_sala = a.cd_sala
    LEFT JOIN modalidades mo ON mo.cd_modalidade = sl.cd_modalidade
    LEFT JOIN pacientes p ON p.cd_paciente = a.cd_paciente
    LEFT JOIN medicos me ON me.cd_medico = a.cd_medico
    LEFT JOIN LATERAL (
      SELECT COUNT(*) FILTER (WHERE e.cd_lancamento IS NOT NULL) AS faturados,
             string_agg(DISTINCT TRIM(pr.ds_procedimento), ', ') AS exames,
             (array_agg(pl.cd_fornecedor ORDER BY e.cd_exame))[1] AS convenio
      FROM exames e
      LEFT JOIN planos pl ON pl.cd_plano = e.cd_plano
      LEFT JOIN procedimentos pr ON pr.cd_procedimento = e.cd_procedimento
      WHERE e.cd_atendimento = a.cd_atendimento AND COALESCE(e.cd_procedimento, 0) <> ALL($6::int[])
    ) ex ON true
    LEFT JOIN fornecedores fo ON fo.cd_fornecedor = ex.convenio
    LEFT JOIN atendimentos_cancelamentos ca ON ca.cd_cancelamento = a.cd_cancelamento
    LEFT JOIN funcionarios fc ON fc.cd_funcionario = a.cd_funcionario_cancelado
    LEFT JOIN funcionarios fm ON fm.cd_funcionario = a.cd_funcionario_marcacao
    LEFT JOIN LATERAL (
      SELECT to_char(MIN(a2.dt_data), 'YYYY-MM-DD') AS data
      FROM atendimentos a2
      WHERE a2.cd_paciente = a.cd_paciente AND a2.cd_atendimento <> a.cd_atendimento AND a2.cd_bloqueio IS NULL
        AND NOT (COALESCE(a2.ds_status = 1, false) OR a2.dt_cancelado IS NOT NULL)
        AND (a2.dt_data > a.dt_data OR a2.dt_agendamento >= COALESCE(a.dt_cancelado, a.dt_data::timestamp + interval '1 day'))
    ) nv ON true
    WHERE a.dt_data >= $1::date AND a.dt_data <= $2::date
      AND a.cd_paciente IS NOT NULL AND a.cd_bloqueio IS NULL
      AND COALESCE(sl.cd_modalidade, 0) <> ALL($3::int[])
      AND COALESCE(a.cd_medico, 0) <> ALL($4::int[])
      AND COALESCE(ex.convenio, 0) <> ALL($5::int[])
      AND ($7::int IS NULL OR sl.cd_modalidade = $7) AND ($8::int IS NULL OR a.cd_sala = $8)
      AND ($9::int IS NULL OR a.cd_medico = $9) AND ($10::int IS NULL OR ex.convenio = $10)
      AND ${condicao}
    ORDER BY a.dt_data DESC, a.dt_hora NULLS LAST, a.cd_atendimento
    LIMIT 1001`,
  inicio, fim, cfg.modalidadesExcluidas, cfg.medicosExcluidos, cfg.conveniosExcluidos, cfg.procedimentosExcluidos,
  f.modalidade ?? null, f.sala ?? null, f.medico ?? null, f.convenio ?? null, hoje)
  const txt = (v: unknown) => (v === null || v === undefined || v === '' ? null : String(v))
  const linhasP: LinhaPendencia[] = rows.slice(0, 1000).map(r => ({
    atendimento: Number(r.atendimento), data: String(r.data), hora: txt(r.hora), paciente: txt(r.paciente), celular: txt(r.celular), telefone: txt(r.telefone),
    sala: txt(r.sala), modalidade: txt(r.modalidade), medico: txt(r.medico), convenio: txt(r.convenio), exames: txt(r.exames),
    motivo: txt(r.motivo), observacao: txt(r.observacao), canceladoEm: txt(r.cancelado_em), canceladoPor: txt(r.cancelado_por), agendadoPor: txt(r.agendado_por),
    novoAgendamento: txt(r.novo_agendamento),
  }))
  return { linhas: linhasP, limitado: rows.length > 1000 }
}

// Reagendamentos = transferencias do Clinux (regra em lib/atendimento.ts). Cada transferencia esta no log do Clinux
// (campo "D. Transferencia" ou dt_transferido; compara so as letras). Sem log para o atendimento, usa a ultima
// transferencia gravada nele (dt_transferido). O atendimento transferido fica com a data nova, que nao e anterior
// a transferencia: por isso basta olhar atendimentos com data a partir do inicio do periodo (usa o indice de dt_data).
const CAMPOS_TRANSFERENCIA = ['dtransferncia', 'dtransferencia', 'dttransferido', 'dtransferido']
export async function reagendamentos(inicio: string, fim: string, cfg: ConfigAnalise): Promise<LinhaReagendamento[]> {
  const rows = await prisma.$queryRawUnsafe<Array<{
    atendimento: number; dia: string; sala: number; modalidade: number | null; medico: number | null; convenio: number | null; motivo: number | null; funcionario: number | null
  }>>(`
    WITH cand AS (
      SELECT a.cd_atendimento, a.dt_transferido, a.cd_funcionario_transferencia, a.cd_motivo_transferencia, a.cd_sala, a.cd_medico
      FROM atendimentos a
      WHERE a.dt_data >= $1::date - 7 AND a.dt_transferido >= $1::date
        AND a.cd_paciente IS NOT NULL AND a.cd_bloqueio IS NULL
    ),
    logs AS (
      SELECT c.cd_atendimento, l.dt_log, l.cd_funcionario, TRIM(l.ds_after) AS depois
      FROM cand c
      JOIN log_clinux l ON l.cd_key = c.cd_atendimento
      WHERE LOWER(TRIM(l.ds_table)) = 'atendimentos'
        AND regexp_replace(LOWER(l.ds_field), '[^a-z]', '', 'g') = ANY($7::text[])
        AND COALESCE(TRIM(l.ds_after), '') <> ''
    ),
    unicos AS (
      SELECT DISTINCT ON (cd_atendimento, depois) cd_atendimento, dt_log AS em, cd_funcionario AS funcionario
      FROM logs ORDER BY cd_atendimento, depois, dt_log
    ),
    tr AS (
      SELECT cd_atendimento, em, funcionario FROM unicos WHERE em >= $1::date AND em < $2::date + 1
      UNION ALL
      SELECT c.cd_atendimento, c.dt_transferido, c.cd_funcionario_transferencia FROM cand c
      WHERE c.dt_transferido < $2::date + 1 AND NOT EXISTS (SELECT 1 FROM logs g WHERE g.cd_atendimento = c.cd_atendimento)
    )
    SELECT tr.cd_atendimento AS atendimento, to_char(tr.em, 'YYYY-MM-DD') AS dia, c.cd_sala AS sala, sl.cd_modalidade AS modalidade,
           c.cd_medico AS medico, ex.convenio, c.cd_motivo_transferencia AS motivo, COALESCE(tr.funcionario, c.cd_funcionario_transferencia) AS funcionario
    FROM tr
    JOIN cand c ON c.cd_atendimento = tr.cd_atendimento
    JOIN salas sl ON sl.cd_sala = c.cd_sala
    LEFT JOIN LATERAL (
      SELECT (array_agg(pl.cd_fornecedor ORDER BY e.cd_exame))[1] AS convenio
      FROM exames e LEFT JOIN planos pl ON pl.cd_plano = e.cd_plano
      WHERE e.cd_atendimento = c.cd_atendimento AND COALESCE(e.cd_procedimento, 0) <> ALL($6::int[])
    ) ex ON true
    WHERE COALESCE(sl.cd_modalidade, 0) <> ALL($3::int[])
      AND COALESCE(c.cd_medico, 0) <> ALL($4::int[])
      AND COALESCE(ex.convenio, 0) <> ALL($5::int[])`,
  inicio, fim, cfg.modalidadesExcluidas, cfg.medicosExcluidos, cfg.conveniosExcluidos, cfg.procedimentosExcluidos, CAMPOS_TRANSFERENCIA)
  return rows.map(r => ({
    atendimento: Number(r.atendimento), dia: r.dia, sala: Number(r.sala), modalidade: n(r.modalidade), medico: n(r.medico),
    convenio: n(r.convenio), motivo: n(r.motivo), funcionario: n(r.funcionario),
  }))
}

// Producao realizada do periodo (card da visao geral financeira): mesma regra de linhas(), mas agregada no banco,
// para aceitar periodos longos. Valor = todos os exames se o paciente chegou, senao so os ja faturados.
export async function producaoRealizada(inicio: string, fim: string, cfg: ConfigAnalise) {
  const chegou = chegouTexto('a')
  const rows = await prisma.$queryRawUnsafe<Array<{ valor: number | null; exames: bigint | null; antecedencia: number | null }>>(`
    SELECT SUM(CASE WHEN x.chegou THEN COALESCE(x.valor, 0) ELSE COALESCE(x.valor_faturados, 0) END) AS valor,
           SUM(CASE WHEN x.chegou THEN x.exames ELSE x.faturados END) AS exames,
           AVG(x.antecedencia) FILTER (WHERE NOT x.cancelado AND x.antecedencia >= 0) AS antecedencia
    FROM (
      SELECT ${chegou} AS chegou, (COALESCE(a.ds_status = 1, false) OR a.dt_cancelado IS NOT NULL) AS cancelado,
             CASE WHEN a.dt_agendamento IS NOT NULL THEN a.dt_data::date - a.dt_agendamento::date END AS antecedencia,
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
        AND COALESCE(ex.convenio, 0) <> ALL($5::int[])
    ) x`,
  inicio, fim, cfg.modalidadesExcluidas, cfg.medicosExcluidos, cfg.conveniosExcluidos, cfg.procedimentosExcluidos)
  const r = rows[0]
  return {
    valor: Math.round(Number(r?.valor ?? 0) * 100) / 100,
    exames: Number(r?.exames ?? 0),
    antecedenciaMedia: r?.antecedencia === null || r?.antecedencia === undefined ? null : Math.round(Number(r.antecedencia) * 10) / 10,
  }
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

const cache = cacheAnalitico(20)
async function comCache<T>(chave: string, atualizar: boolean, calc: () => Promise<T>) {
  return cache.consultar(chave, 5 * 60_000, atualizar, calc)
}
const erro = (err: unknown) => (err instanceof Error ? err.message.split(/\r?\n/).map(l => l.trim()).filter(Boolean).slice(-2).join(' ') : String(err))

export async function atendimentoDashRoutes(fastify: FastifyInstance) {
  fastify.get('/clinux/dashboard/atendimento/pendencias', async (request, reply) => {
    const p = filtros.and(z.object({ tipo: z.enum(['falta', 'cancelado']) })).safeParse(request.query)
    if (!p.success) return reply.code(400).send({ error: p.error.issues[0]?.message ?? 'Filtros inválidos.' })
    const { inicio, fim, tipo, modalidade, sala, medico, convenio } = p.data
    try {
      const cfg = await lerConfigAnalise('maquinas')
      return { tipo, hoje: hojeBr(), ...(await pendencias(inicio, fim, tipo, hojeBr(), cfg, { modalidade, sala, medico, convenio })) }
    } catch (err) {
      request.log.error({ err }, 'faltas e cancelamentos do atendimento')
      return reply.code(500).send({ error: `Erro ao listar: ${erro(err)}` })
    }
  })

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
      // Comparação: período anterior com o mesmo número de dias. Com período que vai além de hoje, as medidas que
      // dependem do dia já ter passado (compareceram, faltas, comparecimento) comparam o mesmo número de dias decorridos.
      const dias = Math.round((Date.parse(fim) - Date.parse(inicio)) / 86_400_000) + 1
      const antInicio = somaDias(inicio, -dias), antFim = somaDias(inicio, -1)
      const decorridos = hoje < inicio ? 0 : Math.min(dias, Math.round((Date.parse(hoje) - Date.parse(inicio)) / 86_400_000))
      const antDecorridoFim = somaDias(antInicio, decorridos - 1)
      let anterior: Record<string, number | null> | null = null
      try {
        const [la, va, ra] = await Promise.all([
          comCache(`l|${antInicio}|${antFim}|${chaveCfg}`, Boolean(atualizar), () => linhas(antInicio, antFim, cfg)),
          comCache(`v|${antInicio}|${antFim}|${chaveCfg}`, Boolean(atualizar), () => vagas(antInicio, antFim, cfg)),
          comCache(`r|${antInicio}|${antFim}|${chaveCfg}`, Boolean(atualizar), () => reagendamentos(antInicio, antFim, cfg)).catch(() => null),
        ])
        const tot = painelAtendimento(la, va, hoje, f).totais
        const dec = decorridos >= dias ? tot : decorridos > 0 ? painelAtendimento(la.filter(l => l.data <= antDecorridoFim), va.filter(v => v.data <= antDecorridoFim), hoje, f).totais : null
        anterior = {
          vagas: tot.vagas, agendados: tot.agendados, ocupacao: tot.ocupacao, cancelados: tot.cancelados,
          compareceram: dec?.compareceram ?? null, faltas: dec?.faltas ?? null, comparecimento: dec?.comparecimento ?? null,
          reagendamentos: ra ? painelReagendamentos(ra, f).total : null,
        }
      } catch (err) { request.log.warn({ err }, 'comparação do atendimento') }
      // Reagendamentos: se a consulta falhar, o resto da tela continua (o painel mostra o aviso).
      let reag: ReturnType<typeof painelReagendamentos> | null = null, erroReagendamentos: string | null = null
      try {
        reag = painelReagendamentos(await comCache(`r|${inicio}|${fim}|${chaveCfg}`, Boolean(atualizar), () => reagendamentos(inicio, fim, cfg)), f)
      } catch (err) {
        request.log.error({ err }, 'reagendamentos do atendimento')
        erroReagendamentos = `Não consegui calcular os reagendamentos: ${erro(err)}`
      }
      const [nSalas, nMedicos, nModalidades, nConvenios, nFuncionarios, nMotivos, nMotivosTransf] = await Promise.all([
        nomes('salas', 'cd_sala', 'ds_sala', [...lp.map(l => l.sala), ...vp.map(v => v.sala)]),
        nomes('medicos', 'cd_medico', 'ds_medico', [...lp.map(l => l.medico), ...vp.map(v => v.medico)]),
        nomes('modalidades', 'cd_modalidade', 'ds_modalidade', [...lp.map(l => l.modalidade), ...vp.map(v => v.modalidade)]),
        nomes('fornecedores', 'cd_fornecedor', 'ds_fornecedor', lp.map(l => l.convenio)),
        nomes('funcionarios', 'cd_funcionario', 'ds_funcionario', [...painel.porFuncionario.map(g => g.chave), ...(reag?.porFuncionario.map(g => g.chave) ?? [])]),
        nomes('atendimentos_cancelamentos', 'cd_cancelamento', 'ds_cancelamento', painel.motivos.map(m => m.motivo)),
        nomes('atendimentos_transferencias', 'cd_motivo_transferencia', 'ds_motivo_transferencia', reag?.porMotivo.map(m => m.chave) ?? []),
      ])
      return {
        periodo: { inicio, fim }, hoje, filtros: f,
        ...painel,
        futuro: agendaFutura(lf, vf, hoje, f),
        reagendamentos: reag, erroReagendamentos,
        anterior, periodoAnterior: { inicio: antInicio, fim: antFim, decorridosFim: decorridos > 0 && decorridos < dias ? antDecorridoFim : null },
        nomes: { salas: nSalas, medicos: nMedicos, modalidades: nModalidades, convenios: nConvenios, funcionarios: nFuncionarios, motivos: nMotivos, motivosTransferencia: nMotivosTransf },
        atualizadoEm: new Date().toISOString(),
      }
    } catch (err) {
      request.log.error({ err }, 'dashboard de atendimento')
      return reply.code(500).send({ error: `Erro ao consultar o atendimento: ${erro(err)}` })
    }
  })
}
