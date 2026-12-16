import { cacheAnalitico } from '../lib/cache-analitico'
import { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { prisma } from '../../config/prismaAnalitico'
import { Prisma } from '../../prisma/app/generated/prisma/client'
import { realizado } from '../lib/realizado-sql'
import { ajustesMedicos, somarAjustes } from '../lib/debitos-medicos'

// Produtividade e repasse medico. Somente leitura: o repasse e calculado e pago no Clinux.
//   Medico          = executor do exame (atendimentos.cd_medico), o mesmo das telas de Desempenho e Laudos.
//   Finalizado      = exame com laudo (dt_laudo, dt_assinado ou dt_publicado).
//   Repasse         = exames.nr_rp_convenio + nr_rp_particular, gravado pelo Clinux apos o exame ser finalizado.
//   Calculado       = exame com valor de repasse, regra de repasse ou data de repasse.
//   Previsao        = para exames ainda sem repasse calculado: producao x percentual efetivo que o medico recebeu
//                     na modalidade nos 180 dias anteriores ao fim do periodo (calculo no front, lib/repasse.ts).
//   Convenio        = fornecedor do plano do exame (planos.cd_fornecedor), o mesmo da tela Comercial.
// Obs.: SQL somente com caracteres LATIN1 (banco do Clinux).

const dataIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const filtros = z.object({
  inicio: dataIso, fim: dataIso,
  medico: z.coerce.number().int().positive().optional(), modalidade: z.coerce.number().int().positive().optional(),
  convenio: z.coerce.number().int().positive().optional(), atualizar: z.string().optional(),
}).superRefine((f, ctx) => {
  if (f.inicio > f.fim) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'A data inicial deve ser anterior à final.' })
  else if ((Date.parse(f.fim) - Date.parse(f.inicio)) / 86_400_000 > 400) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'O período máximo é de 13 meses.' })
})
type Filtros = z.infer<typeof filtros>

const num = (v: unknown) => (v === null || v === undefined ? 0 : Number(v))
const id = (v: unknown) => (v === null || v === undefined ? null : Number(v))

const base = Prisma.sql`
  exames e
  JOIN atendimentos a ON a.cd_atendimento = e.cd_atendimento
  LEFT JOIN procedimentos pr ON pr.cd_procedimento = e.cd_procedimento
  LEFT JOIN salas sl ON sl.cd_sala = a.cd_sala
  LEFT JOIN planos pl ON pl.cd_plano = e.cd_plano`
const modal = Prisma.sql`COALESCE(pr.cd_modalidade, sl.cd_modalidade)`
const finalizado = Prisma.sql`(COALESCE(e.dt_laudo, e.dt_assinado, e.dt_publicado) IS NOT NULL)`
const repasse = Prisma.sql`(COALESCE(e.nr_rp_convenio, 0) + COALESCE(e.nr_rp_particular, 0))`
const calculado = Prisma.sql`(${repasse} > 0 OR e.cd_repasse IS NOT NULL OR e.cd_repasse_particular IS NOT NULL OR e.dt_rp_convenio IS NOT NULL OR e.dt_rp_particular IS NOT NULL)`
const conv = Prisma.sql`COALESCE(e.nr_vl_convenio, 0)`
const part = Prisma.sql`COALESCE(e.nr_vl_particular, 0)`

function onde(f: Filtros, periodo: Prisma.Sql) {
  return Prisma.sql`${periodo} AND a.ds_status IS DISTINCT FROM 1 AND ${realizado()} AND a.cd_medico IS NOT NULL
    ${f.medico ? Prisma.sql`AND a.cd_medico = ${f.medico}` : Prisma.empty}
    ${f.modalidade ? Prisma.sql`AND ${modal} = ${f.modalidade}` : Prisma.empty}
    ${f.convenio ? Prisma.sql`AND pl.cd_fornecedor = ${f.convenio}` : Prisma.empty}`
}

async function produtividade(f: Filtros) {
  const w = onde(f, Prisma.sql`a.dt_data BETWEEN ${f.inicio}::date AND ${f.fim}::date`)
  const [linhas, taxas, mensal, diario, convenios] = await Promise.all([
    // Por medico e modalidade no periodo.
    prisma.$queryRaw<Array<{
      medico: number; modalidade: number | null; exames: bigint; finalizados: bigint; pacientes: bigint; convenio: number; particular: number
      repasse: number; rp_convenio: number; rp_particular: number; calculados: bigint; lancados: bigint
      pend_exames: bigint; pend_fin: bigint; pend_convenio: number; pend_particular: number
    }>>`
      SELECT a.cd_medico AS medico, ${modal} AS modalidade, COUNT(*) AS exames, COUNT(*) FILTER (WHERE ${finalizado}) AS finalizados,
             COUNT(DISTINCT a.cd_paciente) AS pacientes, SUM(${conv}) AS convenio, SUM(${part}) AS particular,
             SUM(${repasse}) AS repasse, SUM(COALESCE(e.nr_rp_convenio, 0)) AS rp_convenio, SUM(COALESCE(e.nr_rp_particular, 0)) AS rp_particular,
             COUNT(*) FILTER (WHERE ${calculado}) AS calculados, COUNT(*) FILTER (WHERE e.cd_lancamento_repasse IS NOT NULL) AS lancados,
             COUNT(*) FILTER (WHERE NOT ${calculado}) AS pend_exames, COUNT(*) FILTER (WHERE NOT ${calculado} AND ${finalizado}) AS pend_fin,
             SUM(CASE WHEN NOT ${calculado} THEN ${conv} ELSE 0 END) AS pend_convenio, SUM(CASE WHEN NOT ${calculado} THEN ${part} ELSE 0 END) AS pend_particular
      FROM ${base} WHERE ${w} GROUP BY 1, 2`,
    // Percentual efetivo dos 180 dias anteriores ao fim (so exames ja calculados), por medico e modalidade.
    prisma.$queryRaw<Array<{ medico: number; modalidade: number | null; exames: bigint; convenio: number; particular: number; rp_convenio: number; rp_particular: number }>>`
      SELECT a.cd_medico AS medico, ${modal} AS modalidade, COUNT(*) AS exames, SUM(${conv}) AS convenio, SUM(${part}) AS particular,
             SUM(COALESCE(e.nr_rp_convenio, 0)) AS rp_convenio, SUM(COALESCE(e.nr_rp_particular, 0)) AS rp_particular
      FROM ${base}
      WHERE a.dt_data > ${f.fim}::date - 180 AND a.dt_data <= ${f.fim}::date AND a.ds_status IS DISTINCT FROM 1 AND ${realizado()} AND a.cd_medico IS NOT NULL AND ${calculado}
      GROUP BY 1, 2`,
    // 12 meses ate o fim: exames e repasse por medico (evolucao).
    prisma.$queryRaw<Array<{ mes: string; medico: number; exames: bigint; producao: number; repasse: number; calculados: bigint }>>`
      SELECT to_char(a.dt_data, 'YYYY-MM') AS mes, a.cd_medico AS medico, COUNT(*) AS exames, SUM(${conv} + ${part}) AS producao,
             SUM(${repasse}) AS repasse, COUNT(*) FILTER (WHERE ${calculado}) AS calculados
      FROM ${base}
      WHERE ${onde(f, Prisma.sql`a.dt_data >= date_trunc('month', ${f.fim}::date) - interval '11 months' AND a.dt_data <= ${f.fim}::date`)}
      GROUP BY 1, 2`,
    prisma.$queryRaw<Array<{ dia: string; exames: bigint; repasse: number }>>`
      SELECT to_char(a.dt_data, 'YYYY-MM-DD') AS dia, COUNT(*) AS exames, SUM(${repasse}) AS repasse
      FROM ${base} WHERE ${w} GROUP BY 1 ORDER BY 1`,
    // Por medico e convenio no periodo (quantos exames cada medico fez de cada convenio).
    prisma.$queryRaw<Array<{ medico: number; convenio: number | null; exames: bigint; finalizados: bigint; producao: number; repasse: number }>>`
      SELECT a.cd_medico AS medico, pl.cd_fornecedor AS convenio, COUNT(*) AS exames, COUNT(*) FILTER (WHERE ${finalizado}) AS finalizados,
             SUM(${conv} + ${part}) AS producao, SUM(${repasse}) AS repasse
      FROM ${base} WHERE ${w} GROUP BY 1, 2`,
  ])
  // Vales (Débitos do Médico) e créditos no período, pela data do lançamento. Se a tabela não existir, segue sem eles.
  const ajustes = somarAjustes(await ajustesMedicos(f.inicio, f.fim, f.medico ? [f.medico] : null).catch(() => []))
  const idsMed = [...new Set([...linhas.map(r => r.medico), ...mensal.map(r => r.medico), ...ajustes.keys()].map(Number))]
  const idsMod = [...new Set([...linhas.map(r => r.modalidade), ...taxas.map(r => r.modalidade)].filter(x => x !== null).map(Number))]
  const idsConv = [...new Set(convenios.map(r => r.convenio).filter(x => x !== null).map(Number))]
  const [meds, mods, convs] = await Promise.all([
    idsMed.length ? prisma.$queryRaw<Array<{ id: number; nome: string | null; crm: string | null }>>`
      SELECT cd_medico AS id, TRIM(ds_medico) AS nome, COALESCE(NULLIF(TRIM(ds_crm_nr), ''), NULLIF(TRIM(ds_crm), '')) AS crm FROM medicos WHERE cd_medico = ANY(${idsMed}::int[])` : [],
    idsMod.length ? prisma.$queryRaw<Array<{ id: number; nome: string | null }>>`SELECT cd_modalidade AS id, TRIM(ds_modalidade) AS nome FROM modalidades WHERE cd_modalidade = ANY(${idsMod}::int[])` : [],
    idsConv.length ? prisma.$queryRaw<Array<{ id: number; nome: string | null }>>`SELECT cd_fornecedor AS id, TRIM(ds_fornecedor) AS nome FROM fornecedores WHERE cd_fornecedor = ANY(${idsConv}::int[])` : [],
  ])
  return {
    periodo: { inicio: f.inicio, fim: f.fim },
    linhas: linhas.map(r => ({
      medico: Number(r.medico), modalidade: id(r.modalidade), exames: num(r.exames), finalizados: num(r.finalizados), pacientes: num(r.pacientes),
      convenio: num(r.convenio), particular: num(r.particular), repasse: num(r.repasse), rpConvenio: num(r.rp_convenio), rpParticular: num(r.rp_particular),
      calculados: num(r.calculados), lancados: num(r.lancados),
      pendente: { exames: num(r.pend_exames), finalizados: num(r.pend_fin), convenio: num(r.pend_convenio), particular: num(r.pend_particular) },
    })),
    taxas: taxas.map(r => ({ medico: Number(r.medico), modalidade: id(r.modalidade), exames: num(r.exames), convenio: num(r.convenio), particular: num(r.particular), rpConvenio: num(r.rp_convenio), rpParticular: num(r.rp_particular) })),
    mensal: mensal.map(r => ({ mes: r.mes, medico: Number(r.medico), exames: num(r.exames), producao: num(r.producao), repasse: num(r.repasse), calculados: num(r.calculados) })),
    diario: diario.map(r => ({ dia: r.dia, exames: num(r.exames), repasse: num(r.repasse) })),
    convenios: convenios.map(r => ({ medico: Number(r.medico), convenio: id(r.convenio), exames: num(r.exames), finalizados: num(r.finalizados), producao: num(r.producao), repasse: num(r.repasse) })),
    ajustes: [...ajustes.entries()].map(([medico, a]) => ({ medico, ...a })),
    nomes: {
      medicos: Object.fromEntries(meds.map(m => [Number(m.id), { nome: m.nome ?? `Médico ${m.id}`, crm: m.crm }])),
      modalidades: Object.fromEntries(mods.map(m => [Number(m.id), m.nome ?? `Modalidade ${m.id}`])),
      convenios: Object.fromEntries(convs.map(c => [Number(c.id), c.nome ?? `Convênio ${c.id}`])),
    },
    atualizadoEm: new Date().toISOString(),
  }
}

const filtrosExames = z.object({ inicio: dataIso, fim: dataIso, medico: z.coerce.number().int().positive(), modalidade: z.coerce.number().int().positive().optional(), convenio: z.coerce.number().int().positive().optional() })

async function examesMedico(f: z.infer<typeof filtrosExames>) {
  const rows = await prisma.$queryRaw<Array<{
    cd_exame: number; data: string; paciente: string | null; procedimento: string | null; modalidade: number | null; convenio: string | null
    vl_convenio: number; vl_particular: number; rp_convenio: number; rp_particular: number; calculado: boolean; finalizado: boolean
    laudo: string | null; dt_repasse: string | null; regra: string | null; lancamento: number | null
  }>>`
    SELECT e.cd_exame, to_char(a.dt_data, 'YYYY-MM-DD') AS data, TRIM(pa.ds_paciente) AS paciente, TRIM(pr.ds_procedimento) AS procedimento,
           ${modal} AS modalidade, TRIM(fo.ds_fornecedor) AS convenio,
           ${conv} AS vl_convenio, ${part} AS vl_particular, COALESCE(e.nr_rp_convenio, 0) AS rp_convenio, COALESCE(e.nr_rp_particular, 0) AS rp_particular,
           ${calculado} AS calculado, ${finalizado} AS finalizado,
           to_char(COALESCE(e.dt_laudo, e.dt_assinado, e.dt_publicado), 'YYYY-MM-DD') AS laudo,
           to_char(COALESCE(e.dt_rp_convenio, e.dt_rp_particular), 'YYYY-MM-DD') AS dt_repasse,
           TRIM(COALESCE(rv.ds_repasse, rvp.ds_repasse)) AS regra, e.cd_lancamento_repasse AS lancamento
    FROM ${base}
    LEFT JOIN pacientes pa ON pa.cd_paciente = a.cd_paciente
    LEFT JOIN fornecedores fo ON fo.cd_fornecedor = pl.cd_fornecedor
    LEFT JOIN repasse_valores rv ON rv.cd_repasse = e.cd_repasse
    LEFT JOIN repasse_valores rvp ON rvp.cd_repasse = e.cd_repasse_particular
    WHERE ${onde({ ...f }, Prisma.sql`a.dt_data BETWEEN ${f.inicio}::date AND ${f.fim}::date`)}
    ORDER BY a.dt_data, e.cd_exame LIMIT 5000`
  return rows.map(r => ({
    cdExame: Number(r.cd_exame), data: r.data, paciente: r.paciente, procedimento: r.procedimento, modalidade: id(r.modalidade), convenio: r.convenio,
    vlConvenio: num(r.vl_convenio), vlParticular: num(r.vl_particular), rpConvenio: num(r.rp_convenio), rpParticular: num(r.rp_particular),
    calculado: r.calculado === true, finalizado: r.finalizado === true, laudo: r.laudo, dataRepasse: r.dt_repasse, regra: r.regra, lancamento: id(r.lancamento),
  }))
}

async function opcoes() {
  const [meds, mods, convs] = await Promise.all([
    prisma.$queryRaw<Array<{ id: number; nome: string | null }>>`
      SELECT m.cd_medico AS id, TRIM(m.ds_medico) AS nome FROM medicos m
      WHERE EXISTS (SELECT 1 FROM atendimentos a WHERE a.cd_medico = m.cd_medico AND a.dt_data >= current_date - 400) ORDER BY 2`,
    prisma.$queryRaw<Array<{ id: number; nome: string | null }>>`SELECT cd_modalidade AS id, TRIM(ds_modalidade) AS nome FROM modalidades ORDER BY 2`,
    prisma.$queryRaw<Array<{ id: number; nome: string | null }>>`
      SELECT DISTINCT fo.cd_fornecedor AS id, TRIM(fo.ds_fornecedor) AS nome FROM planos pl JOIN fornecedores fo ON fo.cd_fornecedor = pl.cd_fornecedor ORDER BY 2`,
  ])
  const l = (x: Array<{ id: number; nome: string | null }>) => x.map(i => ({ id: Number(i.id), nome: i.nome ?? `Código ${i.id}` }))
  return { medicos: l(meds), modalidades: l(mods), convenios: l(convs) }
}

const cache = cacheAnalitico(30)
async function comCache<T>(chave: string, atualizar: boolean, calc: () => Promise<T>) {
  return cache.consultar(chave, 10 * 60_000, atualizar, calc)
}
const erro = (err: unknown) => (err instanceof Error ? err.message.split(/\r?\n/).map(l => l.trim()).filter(Boolean).slice(-2).join(' ') : String(err))

export async function repasseRoutes(fastify: FastifyInstance) {
  fastify.get('/clinux/repasse/produtividade', async (request, reply) => {
    const p = filtros.safeParse(request.query)
    if (!p.success) return reply.code(400).send({ error: p.error.issues[0]?.message ?? 'Filtros inválidos.' })
    try { return await comCache(`p|${JSON.stringify({ ...p.data, atualizar: undefined })}`, Boolean(p.data.atualizar), () => produtividade(p.data)) }
    catch (err) { request.log.error({ err }, 'repasse produtividade'); return reply.code(500).send({ error: `Erro ao consultar a produtividade: ${erro(err)}` }) }
  })
  fastify.get('/clinux/repasse/exames', async (request, reply) => {
    const p = filtrosExames.safeParse(request.query)
    if (!p.success) return reply.code(400).send({ error: p.error.issues[0]?.message ?? 'Filtros inválidos.' })
    try { return { exames: await examesMedico(p.data) } }
    catch (err) { request.log.error({ err }, 'repasse exames'); return reply.code(500).send({ error: `Erro ao consultar os exames: ${erro(err)}` }) }
  })
  // Lançamentos de "Débitos do Médico" (vales) e "Créditos do Médico" no período.
  fastify.get('/clinux/repasse/ajustes', async (request, reply) => {
    const p = z.object({ inicio: dataIso, fim: dataIso, medico: z.coerce.number().int().positive().optional() }).safeParse(request.query)
    if (!p.success || p.data.inicio > p.data.fim) return reply.code(400).send({ error: 'Filtros inválidos.' })
    try { return { ajustes: await ajustesMedicos(p.data.inicio, p.data.fim, p.data.medico ? [p.data.medico] : null) } }
    catch (err) { request.log.error({ err }, 'repasse ajustes'); return reply.code(500).send({ error: `Erro ao consultar os débitos e créditos: ${erro(err)}` }) }
  })
  fastify.get('/clinux/repasse/opcoes', async (request, reply) => {
    try { return await comCache('opcoes', false, opcoes) }
    catch (err) { return reply.code(500).send({ error: erro(err) }) }
  })
}
