// Plano de ação: tipos e regras de exibição (cálculo do efeito fica no back, lib/plano-acao-calculo.ts).

export type CategoriaPlano = 'recepcao' | 'direcao' | 'comercial' | 'faturamento' | 'financeiro'
export const CATEGORIAS_PLANO: Record<CategoriaPlano, { nome: string; exemplo: string }> = {
  recepcao: { nome: 'Recepção', exemplo: 'Ex.: abrir um segundo guichê no pico da manhã para baixar a espera do atendimento.' },
  direcao: { nome: 'Direção', exemplo: 'Ex.: escala extra de laudo à tarde para melhorar o % de laudos no prazo.' },
  comercial: { nome: 'Comercial', exemplo: 'Ex.: campanha com os médicos de ortopedia para aumentar os exames de ressonância.' },
  faturamento: { nome: 'Faturamento', exemplo: 'Ex.: conferência das guias antes do envio para reduzir a glosa.' },
  financeiro: { nome: 'Financeiro', exemplo: 'Ex.: lembrete de vencimento por WhatsApp para aumentar o recebido no prazo.' },
}
export const ehCategoriaPlano = (c: string): c is CategoriaPlano => c in CATEGORIAS_PLANO

export type Unidade = 'min' | 'h' | '%' | 'dias' | 'R$' | 'qtd' | 'por100'
export type IndicadorPlano = {
  id: string; nome: string; descricao: string; tela: string; unidade: Unidade; melhor: 'menor' | 'maior'
  filtros: Array<'modalidade' | 'convenio'>; parametro?: { nome: string; padrao: number; min: number; max: number }; aviso?: string
}
export type StatusAcao = 'planejada' | 'em_andamento' | 'concluida' | 'cancelada'
export type Acao = {
  id: number; categoria: CategoriaPlano; titulo: string; descricao: string | null; responsavel: string | null
  indicador: string; filtros: { modalidade?: number; convenio?: number; parametro?: number }; inicio: string; prazo: string | null
  janela: number; carencia: number; meta: number | null; status: StatusAcao; conclusao: string | null
  criadoEm: string; criadoPor: string; atualizadoEm: string; atualizadoPor: string
}
export type Efeito = 'melhorou' | 'piorou' | 'estavel' | 'sem_dados' | 'aguardando'
export type Periodo = { inicio: string; fim: string; valor: number | null; dias: number; base: number }
export type Resultado = {
  indicador: string; antes: Periodo; depois: Periodo; variacao: number | null; variacaoPct: number | null
  efeito: Efeito; consistente: boolean; t: number | null
  meta: { valor: number; antes: boolean | null; depois: boolean | null } | null
  semanas: Array<{ semana: string; valor: number | null; lado: 'antes' | 'depois' | 'carencia' }>
}
export type Andamento = { id: number; tipo: 'criada' | 'status' | 'anotacao' | 'alteracao'; status: StatusAcao | null; texto: string | null; por: string; em: string }

export const STATUS_ACAO: Record<StatusAcao, { nome: string; cor: string; fundo: string }> = {
  planejada: { nome: 'Planejada', cor: '#475569', fundo: '#f1f5f9' },
  em_andamento: { nome: 'Em andamento', cor: '#1d4ed8', fundo: '#eff6ff' },
  concluida: { nome: 'Concluída', cor: '#047857', fundo: '#ecfdf5' },
  cancelada: { nome: 'Cancelada', cor: '#94a3b8', fundo: '#f8fafc' },
}

export const EFEITO: Record<Efeito, { nome: string; cor: string; fundo: string }> = {
  melhorou: { nome: 'Melhorou', cor: '#047857', fundo: '#ecfdf5' },
  piorou: { nome: 'Piorou', cor: '#b91c1c', fundo: '#fef2f2' },
  estavel: { nome: 'Sem mudança relevante', cor: '#475569', fundo: '#f1f5f9' },
  sem_dados: { nome: 'Sem dados', cor: '#94a3b8', fundo: '#f8fafc' },
  aguardando: { nome: 'Aguardando resultado', cor: '#b45309', fundo: '#fffbeb' },
}

/** Texto do efeito com a força da evidência. */
export function textoEfeito(r: Pick<Resultado, 'efeito' | 'consistente'>) {
  if (r.efeito === 'melhorou' || r.efeito === 'piorou') return `${EFEITO[r.efeito].nome}${r.consistente ? ' · diferença consistente' : ' · pode ser variação normal'}`
  return EFEITO[r.efeito].nome
}

export function formatarValor(v: number | null, u: Unidade) {
  if (v === null || !Number.isFinite(v)) return '—'
  const num = (casas: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: casas })
  switch (u) {
    case 'min': return `${num(1)} min`
    case 'h': return `${num(1)} h`
    case '%': return `${num(1)}%`
    case 'dias': return `${num(1)} dias`
    case 'R$': return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: v >= 1000 ? 0 : 2 })
    case 'por100': return `${num(2)} /100`
    default: return num(1)
  }
}

/** Variação absoluta com sinal, na unidade (pontos para %). */
export function formatarVariacao(v: number | null, u: Unidade) {
  if (v === null) return '—'
  const s = v > 0 ? '+' : v < 0 ? '−' : ''
  const abs = Math.abs(v)
  return u === '%' ? `${s}${abs.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} pts` : `${s}${formatarValor(abs, u)}`
}

/** Prazo vencido: tem prazo, já passou e a ação não foi concluída nem cancelada. */
export const atrasada = (a: Pick<Acao, 'prazo' | 'status'>, hoje: string) => Boolean(a.prazo && a.prazo < hoje && (a.status === 'planejada' || a.status === 'em_andamento'))

export type ResumoPlano = { total: number; abertas: number; atrasadas: number; melhoraram: number; pioraram: number; semEfeito: number; aguardando: number }
export function resumoPlano(acoes: Acao[], resultados: Record<number, Resultado | undefined>, hoje: string): ResumoPlano {
  const validas = acoes.filter(a => a.status !== 'cancelada')
  const efeito = (a: Acao) => resultados[a.id]?.efeito
  return {
    total: validas.length,
    abertas: validas.filter(a => a.status === 'planejada' || a.status === 'em_andamento').length,
    atrasadas: validas.filter(a => atrasada(a, hoje)).length,
    melhoraram: validas.filter(a => efeito(a) === 'melhorou').length,
    pioraram: validas.filter(a => efeito(a) === 'piorou').length,
    semEfeito: validas.filter(a => efeito(a) === 'estavel').length,
    aguardando: validas.filter(a => efeito(a) === 'aguardando').length,
  }
}
