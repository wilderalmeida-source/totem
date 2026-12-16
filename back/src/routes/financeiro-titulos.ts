import { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { prisma } from '../../config/prismaAnalitico'
import { Prisma } from '../../prisma/app/generated/prisma/client'
import { parcelas, semAjuste } from '../lib/financeiro-sql'
import { separarDia, type Titulo } from '../lib/contas-pagar-titulos'

// Contas a pagar título a título (somente leitura): detalhe dos rankings da aba Contas a pagar e contas do dia.
// Mesmos critérios dos rankings (routes/financeiro.ts): pagos no período pela data do pagamento, com o rateio
// de centro de custo; em aberto hoje pelo centro do título.

const dataIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const MAX_LINHAS = 500
const hojeBr = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
const num = (v: unknown) => (v === null || v === undefined ? 0 : Math.round(Number(v) * 100) / 100)
const txt = (v: unknown) => (v === null || v === undefined || String(v).trim() === '' ? null : String(v).trim())

const filtrosTitulos = z.object({
  base: z.enum(['pago', 'aberto']),
  dimensao: z.enum(['fornecedor', 'categoria', 'conta', 'centro', 'forma']),
  chave: z.string().trim().min(1).max(120),
  inicio: dataIso.optional(), fim: dataIso.optional(),
}).superRefine((f, ctx) => {
  if (f.base === 'pago' && (!f.inicio || !f.fim)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Informe o período.' })
  if (f.inicio && f.fim && (f.inicio > f.fim || (Date.parse(f.fim) - Date.parse(f.inicio)) / 86_400_000 > 366)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Período inválido (máximo 1 ano).' })
  if (f.base === 'aberto' && f.dimensao === 'forma') ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Forma de pagamento só existe depois do pagamento.' })
  if (['fornecedor', 'conta', 'centro'].includes(f.dimensao) && f.chave !== '-' && !/^\d{1,9}$/.test(f.chave)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Chave inválida.' })
})

// Colunas comuns. Peso do rateio (w.f) e centro efetivo (centro) vêm de cada consulta.
const colunas = Prisma.sql`
  l.cd_lancamento AS lancamento, TRIM(fn.ds_fornecedor) AS fornecedor, TRIM(c.ds_conta) AS conta, TRIM(g.ds_grupo) AS grupo,
  TRIM(cc.ds_centro) AS centro, TRIM(l.ds_historico) AS historico, TRIM(l.ds_documento) AS documento,
  to_char(l.dt_emissao, 'YYYY-MM-DD') AS emissao, to_char(p.dt_vencimento, 'YYYY-MM-DD') AS vencimento, to_char(p.dt_realizacao, 'YYYY-MM-DD') AS pagamento,
  COALESCE(p.nr_previsto, 0) * w.f AS previsto, COALESCE(p.nr_realizado, 0) * w.f AS pago,
  (COALESCE(p.nr_juro, 0) + COALESCE(p.nr_mora, 0)) * w.f AS acrescimos, COALESCE(p.nr_desconto, 0) * w.f AS desconto,
  TRIM(fo.ds_forma) AS forma, TRIM(b.ds_banco) AS banco,
  EXISTS (SELECT 1 FROM medicos m WHERE m.cd_fornecedor = l.cd_fornecedor AND (
    upper(COALESCE(l.ds_historico, '')) ~ '(^|[^A-Z])(VALE|ADIANT)'
    OR EXISTS (SELECT 1 FROM debitos_medicos d WHERE d.cd_medico = m.cd_medico
                 AND abs(COALESCE(d.nr_debito, 0) - COALESCE(p.nr_realizado, p.nr_previsto, 0)) < 0.01
                 AND d.dt_debito BETWEEN COALESCE(p.dt_realizacao, p.dt_vencimento) - 5 AND COALESCE(p.dt_realizacao, p.dt_vencimento) + 5))) AS vale`
const juncoes = Prisma.sql`
  LEFT JOIN fornecedores fn ON fn.cd_fornecedor = l.cd_fornecedor
  LEFT JOIN lancamentos_formas fo ON fo.cd_forma = p.cd_forma
  LEFT JOIN bancos b ON b.cd_banco = p.cd_banco`

type Linha = Record<string, unknown>
const paraTitulo = (r: Linha): Titulo => ({
  lancamento: Number(r.lancamento), fornecedor: txt(r.fornecedor), conta: txt(r.conta), grupo: txt(r.grupo), centro: txt(r.centro),
  historico: txt(r.historico), documento: txt(r.documento), emissao: txt(r.emissao), vencimento: txt(r.vencimento), pagamento: txt(r.pagamento),
  previsto: num(r.previsto), pago: num(r.pago), acrescimos: num(r.acrescimos), desconto: num(r.desconto), forma: txt(r.forma), banco: txt(r.banco),
  vale: r.vale === true,
})

function filtroDimensao(dimensao: string, chave: string) {
  const idOuNulo = (col: Prisma.Sql) => (chave === '-' ? Prisma.sql`${col} IS NULL` : Prisma.sql`${col} = ${Number(chave)}`)
  switch (dimensao) {
    case 'fornecedor': return idOuNulo(Prisma.sql`l.cd_fornecedor`)
    case 'conta': return idOuNulo(Prisma.sql`l.cd_conta`)
    case 'centro': return idOuNulo(Prisma.sql`x.centro`)
    case 'categoria': return Prisma.sql`COALESCE(TRIM(g.ds_grupo), 'Sem grupo') = ${chave}`
    default: return Prisma.sql`COALESCE(NULLIF(TRIM(fo.ds_forma), ''), 'Não informada') = ${chave}`
  }
}

export async function financeiroTitulosRoutes(fastify: FastifyInstance) {
  // Títulos de um item dos rankings (ex.: conta HONORARIOS MEDICOS, pagos no período).
  fastify.get('/clinux/financeiro/pagar/titulos', async (request, reply) => {
    const q = filtrosTitulos.safeParse(request.query)
    if (!q.success) return reply.code(400).send({ error: q.error.issues[0]?.message ?? 'Filtros inválidos.' })
    const { base, dimensao, chave, inicio, fim } = q.data
    const filtro = filtroDimensao(dimensao, chave)
    const consulta = base === 'pago'
      ? Prisma.sql`
          WITH rt AS (SELECT cd_lancamento, cd_centro, COALESCE(NULLIF(nr_valor, 0), nr_rateio, 0) AS peso FROM lancamentos_rateios),
               tot AS (SELECT cd_lancamento, SUM(peso) AS total FROM rt GROUP BY 1)
          SELECT ${colunas}
          FROM ${parcelas}
          LEFT JOIN tot ON tot.cd_lancamento = l.cd_lancamento
          LEFT JOIN rt ON rt.cd_lancamento = l.cd_lancamento
          CROSS JOIN LATERAL (SELECT CASE WHEN tot.cd_lancamento IS NULL THEN 1.0 ELSE COALESCE(rt.peso / NULLIF(tot.total, 0), 0) END AS f) w
          CROSS JOIN LATERAL (SELECT COALESCE(rt.cd_centro, l.cd_centro) AS centro) x
          LEFT JOIN centro_custos cc ON cc.cd_centro = x.centro
          ${juncoes}
          WHERE g.sn_despesa IS TRUE AND p.dt_realizacao BETWEEN ${inicio}::date AND ${fim}::date AND ${semAjuste} AND ${filtro}
            AND w.f <> 0`
      : Prisma.sql`
          SELECT ${colunas}
          FROM ${parcelas}
          CROSS JOIN LATERAL (SELECT 1.0 AS f) w
          CROSS JOIN LATERAL (SELECT l.cd_centro AS centro) x
          LEFT JOIN centro_custos cc ON cc.cd_centro = x.centro
          ${juncoes}
          WHERE g.sn_despesa IS TRUE AND p.dt_realizacao IS NULL AND p.dt_vencimento IS NOT NULL
            AND COALESCE(p.nr_previsto, 0) <> 0 AND ${semAjuste} AND ${filtro}`
    const campo = base === 'pago' ? Prisma.sql`pago` : Prisma.sql`previsto`
    const rows = await prisma.$queryRaw<Linha[]>`
      SELECT t.*, COUNT(*) OVER () AS total_linhas, SUM(${campo}) OVER () AS total_valor,
        COUNT(*) FILTER (WHERE vale) OVER () AS n_vales, SUM(${campo}) FILTER (WHERE vale) OVER () AS valor_vales
      FROM (${consulta}) t
      ORDER BY ${base === 'pago' ? Prisma.sql`pago DESC` : Prisma.sql`vencimento, previsto DESC`}, lancamento
      LIMIT ${MAX_LINHAS}`
    const titulos = rows.map(paraTitulo)
    return {
      base, dimensao, chave, periodo: base === 'pago' ? { inicio, fim } : null,
      total: { titulos: Number(rows[0]?.total_linhas ?? 0), valor: num(rows[0]?.total_valor) },
      limite: MAX_LINHAS,
      vales: { titulos: Number(rows[0]?.n_vales ?? 0), valor: num(rows[0]?.valor_vales) },
      titulos,
    }
  })

  // Contas do dia: pagas no dia, que vencem no dia e vencidas antes do dia ainda em aberto.
  fastify.get('/clinux/financeiro/pagar/dia', async (request, reply) => {
    const q = z.object({ data: dataIso.optional() }).safeParse(request.query)
    if (!q.success) return reply.code(400).send({ error: 'Data inválida.' })
    const dia = q.data.data ?? hojeBr()
    const rows = await prisma.$queryRaw<Linha[]>`
      WITH base AS (
        SELECT ${colunas}
        FROM ${parcelas}
        CROSS JOIN LATERAL (SELECT 1.0 AS f) w
        CROSS JOIN LATERAL (SELECT l.cd_centro AS centro) x
        LEFT JOIN centro_custos cc ON cc.cd_centro = x.centro
        ${juncoes}
        WHERE g.sn_despesa IS TRUE AND ${semAjuste} AND COALESCE(p.nr_previsto, p.nr_realizado, 0) <> 0
          AND (p.dt_realizacao = ${dia}::date OR p.dt_vencimento = ${dia}::date
               OR (p.dt_realizacao IS NULL AND p.dt_vencimento < ${dia}::date))
      ), marcadas AS (
        SELECT base.*, pagamento = ${dia} AS paga, vencimento = ${dia} AS vence,
          pagamento IS NULL AND vencimento < ${dia} AS vencida
        FROM base
      ), numeradas AS (
        SELECT marcadas.*,
          COUNT(*) FILTER (WHERE paga) OVER () AS n_pagas, SUM(pago) FILTER (WHERE paga) OVER () AS v_pagas,
          COUNT(*) FILTER (WHERE vence) OVER () AS n_vencem, SUM(previsto) FILTER (WHERE vence) OVER () AS v_vencem,
          COUNT(*) FILTER (WHERE vence AND pagamento IS NULL) OVER () AS n_abertas,
          SUM(previsto) FILTER (WHERE vence AND pagamento IS NULL) OVER () AS v_abertas,
          COUNT(*) FILTER (WHERE vencida) OVER () AS n_vencidas, SUM(previsto) FILTER (WHERE vencida) OVER () AS v_vencidas,
          COUNT(*) FILTER (WHERE paga AND vale) OVER () AS n_vales, SUM(pago) FILTER (WHERE paga AND vale) OVER () AS v_vales,
          ROW_NUMBER() OVER (PARTITION BY paga ORDER BY pago DESC, lancamento) AS ordem_pagas,
          ROW_NUMBER() OVER (PARTITION BY vence ORDER BY pagamento IS NOT NULL, previsto DESC, lancamento) AS ordem_vencem,
          ROW_NUMBER() OVER (PARTITION BY vencida ORDER BY vencimento, previsto DESC, lancamento) AS ordem_vencidas
        FROM marcadas
      )
      SELECT * FROM numeradas
      WHERE (paga AND ordem_pagas <= 3000) OR (vence AND ordem_vencem <= 3000) OR (vencida AND ordem_vencidas <= 3000)`
    const listas = separarDia(rows.map(paraTitulo), dia)
    const total = (grupo: string) => ({
      titulos: Number(rows[0]?.['n_' + grupo] ?? 0), valor: num(rows[0]?.['v_' + grupo]),
    })
    const grupo = (nome: 'pagas' | 'vencem' | 'vencidas') => ({ ...total(nome), lista: listas[nome].lista.slice(0, 3000) })
    return {
      dia, hoje: hojeBr(), limiteAtingido: ['pagas', 'vencem', 'vencidas'].some(k => total(k).titulos > 3000),
      pagas: grupo('pagas'), vencem: { ...grupo('vencem'), abertas: total('abertas') },
      vencidas: grupo('vencidas'), vales: total('vales'),
    }
  })
}
