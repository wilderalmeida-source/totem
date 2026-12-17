import { normalizar } from './ajuda-dados/parametros'

// Controle de acesso do Ajudante: o que a pessoa não pode ver nas telas, o Ajudante também não mostra nem comenta.
//  - areaSemAcesso(): a pergunta fala de uma área restrita que o usuário não tem? Responde "sem acesso" sem
//    calcular nada e sem chamar a IA.
//  - podeVerDoc(): a busca de ajuda só devolve telas, gráficos e conceitos de telas que o usuário pode abrir.
// As ferramentas com números já conferem a permissão em ajuda-dados/intencoes.ts e ia/ferramentas.ts.

export const temPermissao = (permissoes: string[], exigidas: string[]) =>
  permissoes.includes('*') || exigidas.some(p => permissoes.includes(p))

type Area = { nome: string; permissoes: string[]; termos: string[] }

// Termos já normalizados (minúsculas, sem acento). Palavra ou expressão inteira; com * no fim = início de palavra.
// Ficaram de fora palavras ambíguas que aparecem em outras áreas (convênio, produção, valor, receber).
export const AREAS: Area[] = [
  // O dashboard da Diretoria também mostra faturamento, glosas, receita, lucro e caixa.
  { nome: 'Faturamento', permissoes: ['FATURAMENTO', 'DIRETORIA'], termos: ['fatur*', 'glosa*', 'lote', 'lotes', 'tiss', 'demonstrativ*'] },
  {
    nome: 'Financeiro', permissoes: ['FINANCEIRO', 'DRE', 'DIRETORIA'],
    termos: ['financeir*', 'dre', 'lucro*', 'prejuizo*', 'despesa*', 'fluxo de caixa', 'contas a pagar', 'contas a receber', 'titulos a receber', 'boleto*', 'inadimpl*', 'saldo*', 'capital de giro', 'conciliac*'],
  },
  { nome: 'Repasse médico', permissoes: ['REPASSE'], termos: ['repasse*', 'honorari*', 'vales'] },
  { nome: 'Comercial', permissoes: ['COMERCIAL'], termos: ['comercial', 'solicitante*', 'visita*', 'encaminhador*'] },
  { nome: 'Diretoria', permissoes: ['DIRETORIA'], termos: ['diretoria', 'orcamento*'] },
  { nome: 'Experiência do paciente (NPS)', permissoes: ['NPS'], termos: ['nps', 'satisfac*', 'reclamac*', 'elogio*', 'google'] },
]

const casa = (q: string, termo: string) => (termo.endsWith('*') ? q.includes(` ${termo.slice(0, -1)}`) : q.includes(` ${termo} `))

/** Nome da primeira área restrita citada na pergunta que o usuário não pode ver (ou null). */
export function areaSemAcesso(pergunta: string, permissoes: string[]): string | null {
  if (permissoes.includes('*')) return null
  const q = ` ${normalizar(pergunta)} `
  return AREAS.find(a => !temPermissao(permissoes, a.permissoes) && a.termos.some(t => casa(q, t)))?.nome ?? null
}

/** Áreas restritas que o usuário pode ver (vai nas instruções da IA). */
export const areasDoUsuario = (permissoes: string[]) => AREAS.filter(a => temPermissao(permissoes, a.permissoes)).map(a => a.nome)

/** Telas sem permissão (null) são de todos; as outras, só de quem tem a permissão da tela. */
export const podeVerDoc = (permissao: string | null, permissoes: string[]) => permissao === null || temPermissao(permissoes, [permissao])

export const mensagemSemAcesso = (area: string) =>
  `Seu usuário não tem acesso a ${area}, então não posso responder sobre isso. Peça a liberação a quem administra os usuários.`
