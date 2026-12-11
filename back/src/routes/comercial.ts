import { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { prisma } from '../../config/prismaDB'
import { Prisma } from '../../prisma/app/generated/prisma/client'
import { lerConfigAnalise } from '../lib/config-analises'
import { realizado } from '../lib/realizado-sql'

// Comercial — médicos solicitantes: quem encaminha pacientes, quanto representa na produção e quem está deixando
// de encaminhar. Solicitante = médico do exame (exames.cd_medico); sem ele, o primeiro de exames_solicitantes.
// Valor = produção do exame (convênio + particular). Atendimentos cancelados ficam fora.

const dataIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const filtros = z.object({
  inicio: dataIso, fim: dataIso,
  convenio: z.coerce.number().int().positive().optional(), modalidade: z.coerce.number().int().positive().optional(),
  atualizar: z.string().optional(),
}).superRefine((f, ctx) => {
  if (f.inicio > f.fim) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'A data inicial deve ser anterior à final.' })
  else if ((Date.parse(f.fim) - Date.parse(f.inicio)) / 86_400_000 > 731) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'O período máximo é de 2 anos.' })
})
type Filtros = z.infer<typeof filtros> & { excluidos?: number[] }

const num = (v: unknown) => (v === null || v === undefined ? 0 : Number(v))
const id = (v: unknown) => (v === null || v === undefined ? null : Number(v))

// Exames com o solicitante (alias e, a, pr, sl, pl; sol = médico solicitante).
export const baseSolicitante = Prisma.sql`
  exames e
  JOIN atendimentos a ON a.cd_atendimento = e.cd_atendimento
  LEFT JOIN procedimentos pr ON pr.cd_procedimento = e.cd_procedimento
  LEFT JOIN salas sl ON sl.cd_sala = a.cd_sala
  LEFT JOIN planos pl ON pl.cd_plano = e.cd_plano
  CROSS JOIN LATERAL (
    SELECT COALESCE(e.cd_medico, (SELECT MIN(s.cd_medico) FROM exames_solicitantes s WHERE s.cd_exame = e.cd_exame)) AS medico
  ) sol`
const valor = Prisma.sql`(COALESCE(e.nr_vl_convenio, 0) + COALESCE(e.nr_vl_particular, 0))`
// Medicos tirados da analise em "Configurar analiticos > Comercial": seus exames nao entram (nem nos totais).
// Exames sem solicitante continuam contando.
const filtroExtra = (f: Filtros) => Prisma.sql`a.ds_status IS DISTINCT FROM 1 AND ${realizado()}
  ${f.excluidos?.length ? Prisma.sql`AND (sol.medico IS NULL OR NOT sol.medico = ANY(${f.excluidos}::int[]))` : Prisma.empty}
  ${f.convenio ? Prisma.sql`AND pl.cd_fornecedor = ${f.convenio}` : Prisma.empty}
  ${f.modalidade ? Prisma.sql`AND COALESCE(pr.cd_modalidade, sl.cd_modalidade) = ${f.modalidade}` : Prisma.empty}`

async function solicitantes(f: Filtros) {
  const extra = filtroExtra(f)
  const periodo = Prisma.sql`a.dt_data BETWEEN ${f.inicio}::date AND ${f.fim}::date AND ${extra}`
  const [periodoRows, totais, mensal, historico, modalidades, convenios] = await Promise.all([
    // Por médico no período: exames, pacientes distintos e valor.
    prisma.$queryRaw<Array<{ medico: number | null; exames: bigint; pacientes: bigint; valor: number; convenio: number; particular: number }>>`
      SELECT sol.medico, COUNT(*) AS exames, COUNT(DISTINCT a.cd_paciente) AS pacientes, SUM(${valor}) AS valor,
             SUM(COALESCE(e.nr_vl_convenio, 0)) AS convenio, SUM(COALESCE(e.nr_vl_particular, 0)) AS particular
      FROM ${baseSolicitante} WHERE ${periodo} GROUP BY 1`,
    prisma.$queryRaw<Array<{ exames: bigint; pacientes: bigint; valor: number; sem_solicitante: bigint }>>`
      SELECT COUNT(*) AS exames, COUNT(DISTINCT a.cd_paciente) AS pacientes, SUM(${valor}) AS valor,
             COUNT(*) FILTER (WHERE sol.medico IS NULL) AS sem_solicitante
      FROM ${baseSolicitante} WHERE ${periodo}`,
    // Série mensal de 24 meses até o fim do período (base de média, crescimento, queda e parada).
    prisma.$queryRaw<Array<{ mes: string; medico: number; exames: bigint; pacientes: bigint; valor: number }>>`
      SELECT to_char(a.dt_data, 'YYYY-MM') AS mes, sol.medico, COUNT(*) AS exames, COUNT(DISTINCT a.cd_paciente) AS pacientes, SUM(${valor}) AS valor
      FROM ${baseSolicitante}
      WHERE a.dt_data >= date_trunc('month', ${f.fim}::date) - interval '23 months' AND a.dt_data <= ${f.fim}::date AND ${extra} AND sol.medico IS NOT NULL
      GROUP BY 1, 2`,
    // Primeiro e último encaminhamento (até hoje, 3 anos de histórico), independentemente do período.
    prisma.$queryRaw<Array<{ medico: number; primeiro: string; ultimo: string }>>`
      SELECT sol.medico, to_char(MIN(a.dt_data), 'YYYY-MM-DD') AS primeiro, to_char(MAX(a.dt_data), 'YYYY-MM-DD') AS ultimo
      FROM ${baseSolicitante}
      WHERE a.dt_data >= current_date - 1095 AND a.dt_data <= current_date AND ${extra} AND sol.medico IS NOT NULL
      GROUP BY 1`,
    prisma.$queryRaw<Array<{ medico: number; modalidade: number | null; exames: bigint; valor: number }>>`
      SELECT sol.medico, COALESCE(pr.cd_modalidade, sl.cd_modalidade) AS modalidade, COUNT(*) AS exames, SUM(${valor}) AS valor
      FROM ${baseSolicitante} WHERE ${periodo} AND sol.medico IS NOT NULL GROUP BY 1, 2`,
    prisma.$queryRaw<Array<{ medico: number; convenio: number | null; exames: bigint; valor: number }>>`
      SELECT sol.medico, pl.cd_fornecedor AS convenio, COUNT(*) AS exames, SUM(${valor}) AS valor
      FROM ${baseSolicitante} WHERE ${periodo} AND sol.medico IS NOT NULL GROUP BY 1, 2`,
  ])

  const ids = [...new Set([...periodoRows.map(r => r.medico), ...mensal.map(r => r.medico), ...historico.map(r => r.medico)].filter(x => x !== null).map(Number))]
  const idsMod = [...new Set(modalidades.map(r => r.modalidade).filter(x => x !== null).map(Number))]
  const idsConv = [...new Set(convenios.map(r => r.convenio).filter(x => x !== null).map(Number))]
  const [medicos, nMod, nConv] = await Promise.all([
    ids.length ? prisma.$queryRaw<Array<{ id: number; nome: string | null; crm: string | null; uf: string | null; especialidade: string | null; cidade: string | null; telefone: string | null; celular: string | null; email: string | null; ativo: boolean | null }>>`
      SELECT m.cd_medico AS id, TRIM(m.ds_medico) AS nome,
             COALESCE(NULLIF(TRIM(m.ds_crm_nr), ''), NULLIF(TRIM(m.ds_crm), '')) AS crm, NULLIF(TRIM(m.ds_crm_uf), '') AS uf,
             COALESCE(NULLIF(TRIM(es.ds_especialidade), ''), NULLIF(TRIM(m.ds_especialidade), '')) AS especialidade,
             NULLIF(TRIM(m.ds_cidade), '') AS cidade,
             COALESCE(NULLIF(TRIM(m.ds_telefone), ''), NULLIF(TRIM(m.ds_telefone01), '')) AS telefone, NULLIF(TRIM(m.ds_celular), '') AS celular,
             NULLIF(TRIM(m.ds_email), '') AS email, m.sn_ativo AS ativo
      FROM medicos m LEFT JOIN especialidades es ON es.cd_especialidade = m.cd_especialidade
      WHERE m.cd_medico = ANY(${ids}::int[])` : [],
    idsMod.length ? prisma.$queryRaw<Array<{ id: number; nome: string | null }>>`SELECT cd_modalidade AS id, TRIM(ds_modalidade) AS nome FROM modalidades WHERE cd_modalidade = ANY(${idsMod}::int[])` : [],
    idsConv.length ? prisma.$queryRaw<Array<{ id: number; nome: string | null }>>`SELECT cd_fornecedor AS id, TRIM(ds_fornecedor) AS nome FROM fornecedores WHERE cd_fornecedor = ANY(${idsConv}::int[])` : [],
  ])
  const t = totais[0]
  const mapa = (l: Array<{ id: number; nome: string | null }>) => Object.fromEntries(l.map(x => [Number(x.id), x.nome ?? `Código ${x.id}`]))
  return {
    periodo: { inicio: f.inicio, fim: f.fim },
    hoje: new Date().toISOString().slice(0, 10),
    totais: { exames: num(t?.exames), pacientes: num(t?.pacientes), valor: num(t?.valor), semSolicitante: num(t?.sem_solicitante) },
    periodoMedicos: periodoRows.map(r => ({ medico: id(r.medico), exames: num(r.exames), pacientes: num(r.pacientes), valor: num(r.valor), convenio: num(r.convenio), particular: num(r.particular) })),
    mensal: mensal.map(r => ({ mes: r.mes, medico: Number(r.medico), exames: num(r.exames), pacientes: num(r.pacientes), valor: num(r.valor) })),
    historico: historico.map(r => ({ medico: Number(r.medico), primeiro: r.primeiro, ultimo: r.ultimo })),
    modalidades: modalidades.map(r => ({ medico: Number(r.medico), modalidade: id(r.modalidade), exames: num(r.exames), valor: num(r.valor) })),
    convenios: convenios.map(r => ({ medico: Number(r.medico), convenio: id(r.convenio), exames: num(r.exames), valor: num(r.valor) })),
    medicos: Object.fromEntries(medicos.map(m => [Number(m.id), { nome: m.nome ?? `Médico ${m.id}`, crm: m.crm, uf: m.uf, especialidade: m.especialidade, cidade: m.cidade, telefone: m.telefone, celular: m.celular, email: m.email, ativo: m.ativo === true }])),
    nomes: { modalidades: mapa(nMod), convenios: mapa(nConv) },
    atualizadoEm: new Date().toISOString(),
  }
}

async function opcoes() {
  const [conv, mod] = await Promise.all([
    prisma.$queryRaw<Array<{ id: number; nome: string | null }>>`
      SELECT DISTINCT fo.cd_fornecedor AS id, TRIM(fo.ds_fornecedor) AS nome FROM planos pl JOIN fornecedores fo ON fo.cd_fornecedor = pl.cd_fornecedor ORDER BY 2`,
    prisma.$queryRaw<Array<{ id: number; nome: string | null }>>`SELECT cd_modalidade AS id, TRIM(ds_modalidade) AS nome FROM modalidades ORDER BY 2`,
  ])
  const l = (x: Array<{ id: number; nome: string | null }>) => x.map(i => ({ id: Number(i.id), nome: i.nome ?? `Código ${i.id}` }))
  return { convenios: l(conv), modalidades: l(mod) }
}

const cache = new Map<string, { expira: number; valor: unknown }>()
async function comCache<T>(chave: string, atualizar: boolean, calc: () => Promise<T>) {
  const g = cache.get(chave)
  if (!atualizar && g && g.expira > Date.now()) return g.valor as T
  const valor = await calc()
  cache.delete(chave); cache.set(chave, { expira: Date.now() + 15 * 60_000, valor })
  while (cache.size > 20) cache.delete(cache.keys().next().value as string)
  return valor
}

export async function comercialRoutes(fastify: FastifyInstance) {
  fastify.get('/clinux/comercial/solicitantes', async (request, reply) => {
    const p = filtros.safeParse(request.query)
    if (!p.success) return reply.code(400).send({ error: p.error.issues[0]?.message ?? 'Filtros inválidos.' })
    try {
      const { medicosExcluidos: excluidos } = await lerConfigAnalise('comercial')
      const f = { ...p.data, excluidos }
      return await comCache(JSON.stringify({ ...f, atualizar: undefined }), Boolean(p.data.atualizar), () => solicitantes(f))
    }
    catch (err) {
      request.log.error({ err }, 'comercial solicitantes')
      const msg = err instanceof Error ? err.message.split(/\r?\n/).map(l => l.trim()).filter(Boolean).slice(-2).join(' ') : String(err)
      return reply.code(500).send({ error: `Erro ao consultar os solicitantes: ${msg}` })
    }
  })
  fastify.get('/clinux/comercial/opcoes', async () => comCache('opcoes', false, opcoes))
}
