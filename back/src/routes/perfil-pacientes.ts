import { cacheAnalitico } from '../lib/cache-analitico'
import { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { prisma } from '../../config/prismaAnalitico'
import { Prisma } from '../../prisma/app/generated/prisma/client'
import { realizado } from '../lib/realizado-sql'
import { opcoes } from './comercial'

// Perfil epidemiológico (Analíticos > Recepção): exames mais realizados, sexo e idade de quem a clínica atende.
// Somente leitura e só números agregados: nenhum nome, CPF ou contato de paciente sai daqui.
//   Exame      = exame realizado (regra única de lib/realizado-sql), atendimento não cancelado, pela data do exame.
//   Paciente   = conta UMA vez no período, com a idade no PRIMEIRO exame do período (sem dupla contagem).
//   Sexo       = pacientes.ds_sexo: M, F; o resto (vazio, outro código) = não informado (I).
//   Idade      = anos completos entre dt_nascimento e a data do exame. Sem nascimento, nascimento depois do exame
//                ou mais de 110 anos = não informada (cadastro inconsistente).
//   Faixas     = FAIXAS abaixo (as mesmas do front, lib/perfil-pacientes.ts).
// Obs.: SQL somente com caracteres LATIN1 (banco do Clinux).

const dataIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const filtros = z.object({
  inicio: dataIso, fim: dataIso,
  modalidade: z.coerce.number().int().positive().optional(), convenio: z.coerce.number().int().positive().optional(),
  atualizar: z.string().optional(),
}).superRefine((f, ctx) => {
  if (f.inicio > f.fim) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'A data inicial deve ser anterior à final.' })
  else if ((Date.parse(f.fim) - Date.parse(f.inicio)) / 86_400_000 > 400) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'O período máximo é de 13 meses.' })
})
type Filtros = z.infer<typeof filtros>

// Início de cada faixa (anos). A última vai até 110.
export const FAIXAS = [0, 12, 18, 30, 40, 50, 60, 70, 80] as const

const base = Prisma.sql`
  exames e
  JOIN atendimentos a ON a.cd_atendimento = e.cd_atendimento
  LEFT JOIN pacientes p ON p.cd_paciente = a.cd_paciente
  LEFT JOIN procedimentos pr ON pr.cd_procedimento = e.cd_procedimento
  LEFT JOIN salas sl ON sl.cd_sala = a.cd_sala
  LEFT JOIN planos pl ON pl.cd_plano = e.cd_plano`
const modal = Prisma.sql`COALESCE(pr.cd_modalidade, sl.cd_modalidade)`
const sexo = Prisma.sql`CASE WHEN UPPER(TRIM(p.ds_sexo)) IN ('M', 'F') THEN UPPER(TRIM(p.ds_sexo)) ELSE 'I' END`
// Idade em anos completos na data do exame; NULL quando o cadastro nao permite calcular.
const idade = Prisma.sql`(CASE WHEN p.dt_nascimento IS NULL OR p.dt_nascimento > a.dt_data THEN NULL
  WHEN date_part('year', age(a.dt_data, p.dt_nascimento)) > 110 THEN NULL
  ELSE date_part('year', age(a.dt_data, p.dt_nascimento))::int END)`
// Indice da faixa (0..8) de uma expressao de idade, ou -1 sem idade.
const faixaDe = (expr: Prisma.Sql) => Prisma.sql`(CASE ${Prisma.join(
  FAIXAS.map((ini, i) => ({ ini, i })).reverse().map(({ ini, i }) => Prisma.sql`WHEN ${expr} >= ${Prisma.raw(String(ini))} THEN ${Prisma.raw(String(i))}`), ' ',
)} ELSE -1 END)`

function onde(f: Filtros) {
  return Prisma.sql`a.dt_data BETWEEN ${f.inicio}::date AND ${f.fim}::date AND a.ds_status IS DISTINCT FROM 1 AND ${realizado()}
    AND a.cd_paciente IS NOT NULL
    ${f.modalidade ? Prisma.sql`AND ${modal} = ${f.modalidade}` : Prisma.empty}
    ${f.convenio ? Prisma.sql`AND pl.cd_fornecedor = ${f.convenio}` : Prisma.empty}`
}

const num = (v: unknown) => (v === null || v === undefined ? 0 : Number(v))
const id = (v: unknown) => (v === null || v === undefined ? null : Number(v))

async function perfil(f: Filtros) {
  const w = onde(f)
  const [exames, pacientes] = await Promise.all([
    // Exames por procedimento x sexo x faixa (o front filtra o ranking ao clicar em sexo ou faixa).
    prisma.$queryRaw<Array<{ procedimento: number | null; modalidade: number | null; sexo: string; faixa: number; exames: bigint; valor: number }>>`
      SELECT e.cd_procedimento AS procedimento, ${modal} AS modalidade, ${sexo} AS sexo, ${faixaDe(idade)} AS faixa,
             COUNT(*) AS exames, SUM(COALESCE(e.nr_vl_convenio, 0) + COALESCE(e.nr_vl_particular, 0)) AS valor
      FROM ${base} WHERE ${w} GROUP BY 1, 2, 3, 4`,
    // Pacientes distintos: idade no primeiro exame do periodo, por ano de idade e sexo.
    prisma.$queryRaw<Array<{ idade: number | null; sexo: string; pacientes: bigint; exames: bigint }>>`
      WITH pac AS (
        SELECT a.cd_paciente, MIN(a.dt_data) AS primeira, COUNT(*) AS exames
        FROM ${base} WHERE ${w} GROUP BY 1
      )
      SELECT x.idade, x.sexo, COUNT(*) AS pacientes, SUM(x.exames) AS exames
      FROM (
        SELECT pac.exames, ${sexo} AS sexo,
               (CASE WHEN p.dt_nascimento IS NULL OR p.dt_nascimento > pac.primeira THEN NULL
                     WHEN date_part('year', age(pac.primeira, p.dt_nascimento)) > 110 THEN NULL
                     ELSE date_part('year', age(pac.primeira, p.dt_nascimento))::int END) AS idade
        FROM pac LEFT JOIN pacientes p ON p.cd_paciente = pac.cd_paciente
      ) x
      GROUP BY 1, 2`,
  ])
  const idsProc = [...new Set(exames.map(r => r.procedimento).filter(x => x !== null).map(Number))]
  const idsMod = [...new Set(exames.map(r => r.modalidade).filter(x => x !== null).map(Number))]
  const [nProc, nMod] = await Promise.all([
    idsProc.length ? prisma.$queryRaw<Array<{ id: number; nome: string | null }>>`SELECT cd_procedimento AS id, TRIM(ds_procedimento) AS nome FROM procedimentos WHERE cd_procedimento = ANY(${idsProc}::int[])` : [],
    idsMod.length ? prisma.$queryRaw<Array<{ id: number; nome: string | null }>>`SELECT cd_modalidade AS id, TRIM(ds_modalidade) AS nome FROM modalidades WHERE cd_modalidade = ANY(${idsMod}::int[])` : [],
  ])
  const mapa = (l: Array<{ id: number; nome: string | null }>, rot: string) => Object.fromEntries(l.map(x => [Number(x.id), x.nome || `${rot} ${x.id}`]))
  return {
    periodo: { inicio: f.inicio, fim: f.fim },
    faixas: FAIXAS,
    exames: exames.map(r => ({ procedimento: id(r.procedimento), modalidade: id(r.modalidade), sexo: r.sexo as 'M' | 'F' | 'I', faixa: Number(r.faixa), exames: num(r.exames), valor: num(r.valor) })),
    pacientes: pacientes.map(r => ({ idade: id(r.idade), sexo: r.sexo as 'M' | 'F' | 'I', pacientes: num(r.pacientes), exames: num(r.exames) })),
    nomes: { procedimentos: mapa(nProc, 'Procedimento'), modalidades: mapa(nMod, 'Modalidade') },
    atualizadoEm: new Date().toISOString(),
  }
}

const cache = cacheAnalitico(20)
const erro = (err: unknown) => (err instanceof Error ? err.message.split(/\r?\n/).map(l => l.trim()).filter(Boolean).slice(-2).join(' ') : String(err))


export async function perfilPacientesRoutes(fastify: FastifyInstance) {
  // Modalidades e convênios dos filtros (permissão DASHBOARD, sem depender da do Comercial).
  fastify.get('/clinux/dashboard/perfil-pacientes/opcoes', async () => {
    return cache.consultar('opcoes', 15 * 60_000, false, opcoes)
  })
  fastify.get('/clinux/dashboard/perfil-pacientes', async (request, reply) => {
    const p = filtros.safeParse(request.query)
    if (!p.success) return reply.code(400).send({ error: p.error.issues[0]?.message ?? 'Filtros inválidos.' })
    const chave = JSON.stringify({ ...p.data, atualizar: undefined })
    try {
      return await cache.consultar(chave, 10 * 60_000, Boolean(p.data.atualizar), () => perfil(p.data))
    } catch (err) {
      request.log.error({ err }, 'perfil dos pacientes')
      return reply.code(500).send({ error: `Erro ao consultar o perfil epidemiológico: ${erro(err)}` })
    }
  })
}
