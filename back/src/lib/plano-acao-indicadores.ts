import { prisma } from '../../config/prismaAnalitico'
import { Prisma } from '../../prisma/app/generated/prisma/client'
import { lerConfigAnalise } from './config-analises'
import { situacao } from './atendimento'
import { valorGlosa } from './glosa-sql'
import { parcelas, semAjuste } from './financeiro-sql'
import type { Melhor, Ponto } from './plano-acao-calculo'
import { ctes } from '../routes/dashboard'
import { dentroDaAnalise, fichasAtendimento } from '../routes/desempenho'
import { linhas as linhasAtendimento } from '../routes/atendimento-dash'
import { linhas as linhasLaudos, tempoLaudo } from '../routes/laudos'
import { exames, onde } from '../routes/faturamento'

// Indicadores que o plano de ação sabe medir, por categoria dos Analíticos. Cada um devolve a série diária
// { dia, num, den } com as MESMAS regras e exclusões da tela de origem (consultas reaproveitadas de lá).
// Somente leitura no Clinux. Obs.: SQL somente com caracteres LATIN1.

export const CATEGORIAS = ['recepcao', 'direcao', 'comercial', 'faturamento', 'financeiro'] as const
export type Categoria = typeof CATEGORIAS[number]
export type Unidade = 'min' | 'h' | '%' | 'dias' | 'R$' | 'qtd' | 'por100'
export type FiltrosIndicador = { modalidade?: number | null; convenio?: number | null; parametro?: number | null }
export type Indicador = {
  id: string; categoria: Categoria; nome: string; descricao: string; tela: string; unidade: Unidade; melhor: Melhor
  filtros: Array<'modalidade' | 'convenio'>
  parametro?: { nome: string; padrao: number; min: number; max: number }
  aviso?: string
  serie: (inicio: string, fim: string, f: FiltrosIndicador) => Promise<Ponto[]>
}

const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v))
const hojeBr = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
type LinhaDia = { dia: string; num: unknown; den: unknown }
const pontos = (rows: LinhaDia[]): Ponto[] => rows.map(r => ({ dia: r.dia, num: n(r.num), den: n(r.den) })).filter(p => p.den > 0)

/** Agrupa linhas em memória por dia. */
function porDia<T>(itens: T[], dia: (x: T) => string, valor: (x: T) => { num: number; den: number } | null): Ponto[] {
  const m = new Map<string, Ponto>()
  for (const x of itens) {
    const v = valor(x)
    if (!v) continue
    const d = dia(x), p = m.get(d) ?? { dia: d, num: 0, den: 0 }
    p.num += v.num; p.den += v.den; m.set(d, p)
  }
  return [...m.values()].sort((a, b) => (a.dia < b.dia ? -1 : 1))
}

// ---------------- Recepção ----------------

function espera(servico: 'atendimento' | 'agendamento' | 'entrega', limite: number | null) {
  return async (inicio: string, fim: string, f: FiltrosIndicador) => {
    const { modalidadesTotem: totem, modalidadesExcluidas: excluidas } = await lerConfigAnalise('espera')
    const num = limite === null ? Prisma.sql`SUM(f.minutos)` : Prisma.sql`100.0 * COUNT(*) FILTER (WHERE f.minutos <= ${limite})`
    return pontos(await prisma.$queryRaw<LinhaDia[]>`
      ${ctes({ inicio, fim, modalidade: f.modalidade ?? null, servico, totem, excluidas })}
      SELECT f.data AS dia, ${num} AS num, COUNT(*) AS den FROM finalizadas f GROUP BY f.data`)
  }
}

async function tempoFicha(inicio: string, fim: string, f: FiltrosIndicador) {
  const cfg = await lerConfigAnalise('desempenho')
  const rows = (await fichasAtendimento(inicio, fim, cfg.modalidadesTotem)).filter(dentroDaAnalise(cfg))
  return porDia(rows, r => r.data, r => (Number(r.ficha) >= 0 && (!f.modalidade || Number(r.cd_modalidade) === f.modalidade) ? { num: Number(r.ficha), den: 1 } : null))
}

async function faltas(inicio: string, fim: string, f: FiltrosIndicador) {
  const cfg = await lerConfigAnalise('maquinas')
  const hoje = hojeBr()
  const rows = await linhasAtendimento(inicio, fim, cfg)
  // Faltas ÷ (compareceram + faltas), só dias encerrados (mesma regra do dashboard de atendimento).
  return porDia(rows.filter(l => !f.modalidade || l.modalidade === f.modalidade), l => l.data, l => {
    const s = situacao(l, hoje)
    return s === 'falta' ? { num: 100, den: 1 } : s === 'compareceu' ? { num: 0, den: 1 } : null
  })
}

// ---------------- Direção (laudos) ----------------

async function laudosDoPeriodo(inicio: string, fim: string, f: FiltrosIndicador) {
  const cfg = await lerConfigAnalise('laudos')
  const rows = await linhasLaudos(inicio, fim, cfg)
  return rows.filter(r => (r.cd_medico === null || !cfg.medicosExcluidos.includes(Number(r.cd_medico)))
    && (!f.modalidade || Number(r.cd_modalidade) === f.modalidade) && r.data >= inicio && r.data <= fim)
}
const laudo = (r: { tipo: string; finalizado: boolean }) => r.tipo === 'laudo' && r.finalizado === true

async function tempoMedioLaudo(inicio: string, fim: string, f: FiltrosIndicador) {
  return porDia(await laudosDoPeriodo(inicio, fim, f), r => r.data, r => {
    const h = laudo(r) ? tempoLaudo(r.horas === null ? null : Number(r.horas)) : null
    return h === null ? null : { num: h, den: 1 }
  })
}
async function laudosNoPrazo(inicio: string, fim: string, f: FiltrosIndicador) {
  return porDia(await laudosDoPeriodo(inicio, fim, f), r => r.data, r =>
    (laudo(r) && r.prazo !== null && r.atraso_horas !== null ? { num: Number(r.atraso_horas) > 0 ? 0 : 100, den: 1 } : null))
}
/** Correções (revisão/retificação finalizadas, ou reconvocações feitas) por 100 laudos finalizados. */
function correcoesPor100(tipos: string[], soFinalizadas: boolean) {
  return async (inicio: string, fim: string, f: FiltrosIndicador) =>
    porDia(await laudosDoPeriodo(inicio, fim, f), r => r.data, r =>
      laudo(r) ? { num: 0, den: 1 } : tipos.includes(r.tipo) && (!soFinalizadas || r.finalizado) ? { num: 100, den: 0 } : null)
}

// ---------------- Comercial e faturamento (exames) ----------------

function exameSerie(campo: 'exames' | 'producao' | 'pacientes' | 'ticket') {
  return async (inicio: string, fim: string, f: FiltrosIndicador) => {
    const w = onde({ inicio, fim, base: 'realizacao', convenio: f.convenio ?? undefined, modalidade: f.modalidade ?? undefined })
    const valor = Prisma.sql`COALESCE(e.nr_vl_convenio, 0) + COALESCE(e.nr_vl_particular, 0)`
    const sel = campo === 'exames' ? Prisma.sql`COUNT(*) AS num, 1 AS den`
      : campo === 'producao' ? Prisma.sql`SUM(${valor}) AS num, 1 AS den`
      : campo === 'pacientes' ? Prisma.sql`COUNT(DISTINCT a.cd_paciente) AS num, 1 AS den`
      : Prisma.sql`SUM(${valor}) AS num, COUNT(*) AS den`
    return pontos(await prisma.$queryRaw<LinhaDia[]>`SELECT to_char(a.dt_data, 'YYYY-MM-DD') AS dia, ${sel} FROM ${exames} WHERE ${w} GROUP BY 1`)
  }
}

function faturaSerie(campo: 'prazo' | 'glosa' | 'faturado') {
  return async (inicio: string, fim: string, f: FiltrosIndicador) => {
    const w = onde({ inicio, fim, base: 'envio', convenio: f.convenio ?? undefined, modalidade: f.modalidade ?? undefined })
    const sel = campo === 'prazo' ? Prisma.sql`SUM(f.dt_emissao - a.dt_data) AS num, COUNT(*) AS den`
      : campo === 'glosa' ? Prisma.sql`100.0 * SUM(${valorGlosa}) AS num, SUM(COALESCE(e.nr_vl_convenio, 0)) AS den`
      : Prisma.sql`SUM(COALESCE(e.nr_vl_convenio, 0)) AS num, 1 AS den`
    return pontos(await prisma.$queryRaw<LinhaDia[]>`SELECT to_char(f.dt_emissao, 'YYYY-MM-DD') AS dia, ${sel} FROM ${exames} WHERE ${w} AND f.cd_lancamento IS NOT NULL GROUP BY 1`)
  }
}

// ---------------- Financeiro ----------------

function financeiroSerie(campo: 'recebido_prazo' | 'prazo_recebimento' | 'pago_atraso' | 'perdas') {
  return async (inicio: string, fim: string) => {
    const receita = campo !== 'pago_atraso'
    const sel = campo === 'recebido_prazo' ? Prisma.sql`100.0 * SUM(CASE WHEN p.dt_realizacao <= p.dt_vencimento THEN COALESCE(p.nr_realizado, 0) ELSE 0 END) AS num, SUM(COALESCE(p.nr_realizado, 0)) AS den`
      : campo === 'prazo_recebimento' ? Prisma.sql`SUM((p.dt_realizacao - l.dt_emissao) * COALESCE(p.nr_realizado, 0)) AS num, SUM(COALESCE(p.nr_realizado, 0)) AS den`
      : campo === 'pago_atraso' ? Prisma.sql`100.0 * SUM(CASE WHEN p.dt_realizacao > p.dt_vencimento THEN COALESCE(p.nr_realizado, 0) ELSE 0 END) AS num, SUM(COALESCE(p.nr_realizado, 0)) AS den`
      : Prisma.sql`SUM(COALESCE(p.nr_perda, 0)) AS num, 1 AS den`
    return pontos(await prisma.$queryRaw<LinhaDia[]>`
      SELECT to_char(p.dt_realizacao, 'YYYY-MM-DD') AS dia, ${sel}
      FROM ${parcelas}
      WHERE p.dt_realizacao BETWEEN ${inicio}::date AND ${fim}::date AND ${semAjuste}
        AND ${receita ? Prisma.sql`g.sn_despesa IS NOT TRUE` : Prisma.sql`g.sn_despesa IS TRUE`}
        ${campo !== 'perdas' ? Prisma.sql`AND p.dt_vencimento IS NOT NULL` : Prisma.empty}
      GROUP BY 1`)
  }
}

// ---------------- Catálogo ----------------

const AVISO_MATURACAO = 'A glosa só aparece quando o convênio devolve o demonstrativo (30 a 90 dias). Para ações recentes o "depois" ainda está incompleto.'

export const INDICADORES: Indicador[] = [
  { id: 'espera_atendimento', categoria: 'recepcao', nome: 'Tempo médio de espera no atendimento', tela: 'Tempo de espera', unidade: 'min', melhor: 'menor', filtros: ['modalidade'],
    descricao: 'Da senha emitida no totem até o paciente ser chamado no atendimento.', serie: espera('atendimento', null) },
  { id: 'espera_meta', categoria: 'recepcao', nome: '% atendidos dentro do tempo de espera', tela: 'Tempo de espera', unidade: '%', melhor: 'maior', filtros: ['modalidade'],
    parametro: { nome: 'Tempo máximo de espera (min)', padrao: 15, min: 1, max: 240 },
    descricao: 'Pacientes do atendimento chamados em até X minutos.', serie: (i, fim, f) => espera('atendimento', f.parametro ?? 15)(i, fim, f) },
  { id: 'espera_agendamento', categoria: 'recepcao', nome: 'Tempo médio de espera no agendamento', tela: 'Tempo de espera', unidade: 'min', melhor: 'menor', filtros: ['modalidade'],
    descricao: 'Senha "Agendar exames" no totem até ser chamado.', serie: espera('agendamento', null) },
  { id: 'espera_entrega', categoria: 'recepcao', nome: 'Tempo médio de espera na entrega de exames', tela: 'Tempo de espera', unidade: 'min', melhor: 'menor', filtros: ['modalidade'],
    descricao: 'Senha "Entrega de exames" no totem até ser atendido.', serie: espera('entrega', null) },
  { id: 'tempo_ficha', categoria: 'recepcao', nome: 'Tempo médio de ficha', tela: 'Desempenho da recepção', unidade: 'min', melhor: 'menor', filtros: ['modalidade'],
    descricao: 'Da chamada da senha até a ficha do atendimento concluída.', serie: tempoFicha },
  { id: 'faltas', categoria: 'recepcao', nome: '% de faltas', tela: 'Atendimento e agenda', unidade: '%', melhor: 'menor', filtros: ['modalidade'],
    descricao: 'Agendados que não compareceram ÷ (compareceram + faltas), só dias encerrados.', serie: faltas },

  { id: 'tempo_laudo', categoria: 'direcao', nome: 'Tempo médio de laudo', tela: 'Laudos', unidade: 'h', melhor: 'menor', filtros: ['modalidade'],
    descricao: 'Da saída do paciente até o laudo pronto (laudos finalizados, pela data do laudo).', serie: tempoMedioLaudo },
  { id: 'laudos_prazo', categoria: 'direcao', nome: '% de laudos no prazo', tela: 'Laudos', unidade: '%', melhor: 'maior', filtros: ['modalidade'],
    descricao: 'Laudos finalizados até a data de entrega prometida.', serie: laudosNoPrazo },
  { id: 'correcoes', categoria: 'direcao', nome: 'Revisões e retificações por 100 laudos', tela: 'Laudos', unidade: 'por100', melhor: 'menor', filtros: ['modalidade'],
    descricao: 'Correções de laudo finalizadas para cada 100 laudos finalizados.', serie: correcoesPor100(['revisao', 'retificacao'], true) },
  { id: 'reconvocacoes', categoria: 'direcao', nome: 'Reconvocações por 100 laudos', tela: 'Laudos', unidade: 'por100', melhor: 'menor', filtros: ['modalidade'],
    descricao: 'Pacientes reconvocados para cada 100 laudos finalizados.', serie: correcoesPor100(['reconvocacao'], false) },

  { id: 'exames_dia', categoria: 'comercial', nome: 'Exames realizados por dia', tela: 'Produção de exames', unidade: 'qtd', melhor: 'maior', filtros: ['modalidade', 'convenio'],
    descricao: 'Exames realizados (sem cancelados) por dia com movimento.', serie: exameSerie('exames') },
  { id: 'pacientes_dia', categoria: 'comercial', nome: 'Pacientes atendidos por dia', tela: 'Produção de exames', unidade: 'qtd', melhor: 'maior', filtros: ['modalidade', 'convenio'],
    descricao: 'Pacientes distintos com exame realizado, por dia com movimento.', serie: exameSerie('pacientes') },
  { id: 'producao_dia', categoria: 'comercial', nome: 'Produção por dia (R$)', tela: 'Produção de exames', unidade: 'R$', melhor: 'maior', filtros: ['modalidade', 'convenio'],
    descricao: 'Valor de convênio + particular dos exames realizados, por dia com movimento.', serie: exameSerie('producao') },
  { id: 'ticket_medio', categoria: 'comercial', nome: 'Ticket médio por exame (R$)', tela: 'Produção de exames', unidade: 'R$', melhor: 'maior', filtros: ['modalidade', 'convenio'],
    descricao: 'Produção ÷ exames realizados.', serie: exameSerie('ticket') },

  { id: 'prazo_faturar', categoria: 'faturamento', nome: 'Dias do exame até a fatura', tela: 'Visão geral do faturamento', unidade: 'dias', melhor: 'menor', filtros: ['modalidade', 'convenio'],
    descricao: 'Tempo médio entre a realização do exame e a emissão da fatura (pela data da fatura).', serie: faturaSerie('prazo') },
  { id: 'glosa', categoria: 'faturamento', nome: '% de glosa', tela: 'Glosas e recursos', unidade: '%', melhor: 'menor', filtros: ['modalidade', 'convenio'], aviso: AVISO_MATURACAO,
    descricao: 'Glosa ÷ valor faturado, pela data da fatura.', serie: faturaSerie('glosa') },
  { id: 'faturado_dia', categoria: 'faturamento', nome: 'Faturado por dia (R$)', tela: 'Visão geral do faturamento', unidade: 'R$', melhor: 'maior', filtros: ['modalidade', 'convenio'],
    descricao: 'Valor de convênio faturado por dia de emissão de fatura.', serie: faturaSerie('faturado') },

  { id: 'recebido_prazo', categoria: 'financeiro', nome: '% recebido até o vencimento', tela: 'Contas a receber', unidade: '%', melhor: 'maior', filtros: [],
    descricao: 'Valor recebido até a data de vencimento ÷ total recebido no dia.', serie: financeiroSerie('recebido_prazo') },
  { id: 'prazo_recebimento', categoria: 'financeiro', nome: 'Prazo médio de recebimento', tela: 'Contas a receber', unidade: 'dias', melhor: 'menor', filtros: [],
    descricao: 'Dias da emissão do título ao recebimento, ponderado pelo valor.', serie: financeiroSerie('prazo_recebimento') },
  { id: 'pago_atraso', categoria: 'financeiro', nome: '% pago depois do vencimento', tela: 'Contas a pagar', unidade: '%', melhor: 'menor', filtros: [],
    descricao: 'Valor pago depois da data de vencimento ÷ total pago no dia.', serie: financeiroSerie('pago_atraso') },
  { id: 'perdas', categoria: 'financeiro', nome: 'Perdas no recebimento por dia (R$)', tela: 'Contas a receber', unidade: 'R$', melhor: 'menor', filtros: [],
    descricao: 'Valor lançado como perda nos recebimentos, por dia com movimento.', serie: financeiroSerie('perdas') },
]

export const indicador = (id: string) => INDICADORES.find(i => i.id === id) ?? null
export const catalogo = (categoria: Categoria) => INDICADORES.filter(i => i.categoria === categoria).map(({ serie: _s, ...i }) => i)
