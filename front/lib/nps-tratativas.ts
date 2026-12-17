// Tratativas do NPS: regras puras usadas pela tela "NPS e avaliações".
import type { ItemMisto } from './nps'

export type StatusTratativa = 'pendente' | 'em_andamento' | 'resolvida' | 'sem_retorno' | 'sem_acao'
export type Tratativa = { status: StatusTratativa; responsavel: string | null; atualizadoEm: string; atualizadoPor: string }
export type EventoHistorico = { id: number; tipo: 'status' | 'anotacao' | 'resposta_google' | 'resposta_google_apagada'; status: StatusTratativa | null; texto: string | null; por: string; em: string }
export type RespostaTratativas = {
  tratativas: Record<string, Tratativa>; finais: StatusTratativa[]
  pode: { tratar: boolean; responder: boolean }; googleResponde: boolean; ia: boolean; contatoClinica: string | null
}

export const STATUS_TRATATIVA: Array<{ id: StatusTratativa; nome: string; cor: string; fundo: string }> = [
  { id: 'pendente', nome: 'Pendente', cor: '#b91c1c', fundo: '#fef2f2' },
  { id: 'em_andamento', nome: 'Em andamento', cor: '#b45309', fundo: '#fffbeb' },
  { id: 'resolvida', nome: 'Resolvida', cor: '#047857', fundo: '#ecfdf5' },
  { id: 'sem_retorno', nome: 'Sem retorno do paciente', cor: '#475569', fundo: '#f1f5f9' },
  { id: 'sem_acao', nome: 'Não precisa de ação', cor: '#475569', fundo: '#f1f5f9' },
]
export const FINAIS: StatusTratativa[] = ['resolvida', 'sem_retorno', 'sem_acao']
export const infoStatus = (s: StatusTratativa) => STATUS_TRATATIVA.find(x => x.id === s) ?? STATUS_TRATATIVA[0]

/** Referência da resposta/avaliação na fonte (o que vai para o back). */
export function refDoItem(i: ItemMisto): { fonte: ItemMisto['fonte']; ref: string; dia: string } {
  return { fonte: i.fonte, ref: String(i.r.id), dia: i.dia }
}
export const chaveTratativa = (i: ItemMisto) => `${i.fonte}:${String(i.r.id)}`

/**
 * Situação do item. Sem registro no Totem:
 *  - pesquisa marcada como resolvida no sistema de NPS = resolvida;
 *  - avaliação do Google já respondida pela clínica = resolvida.
 */
export function statusDoItem(i: ItemMisto, mapa: Record<string, Tratativa>): StatusTratativa {
  const t = mapa[chaveTratativa(i)]
  if (t) return t.status
  if (i.fonte === 'pesquisa' && i.r.resolvido) return 'resolvida'
  if (i.fonte === 'google' && i.r.resposta) return 'resolvida'
  return 'pendente'
}

/** Precisa de tratativa: detratores de qualquer fonte e avaliações do Google sem resposta da clínica. */
export function precisaTratar(i: ItemMisto) {
  return i.classe === 'detrator' || (i.fonte === 'google' && !i.r.resposta)
}

/** Fila de pendentes: precisam de tratativa e não estão encerrados; os mais antigos primeiro (esperando há mais tempo). */
export function filaPendentes(itens: ItemMisto[], mapa: Record<string, Tratativa>) {
  return itens.filter(i => precisaTratar(i) && !FINAIS.includes(statusDoItem(i, mapa)))
    .sort((a, b) => (a.classe === 'detrator' ? 0 : 1) - (b.classe === 'detrator' ? 0 : 1) || (a.data < b.data ? -1 : a.data > b.data ? 1 : 0))
}

export const diasEsperando = (dataIso: string, agora = Date.now()) => Math.max(0, Math.floor((agora - Date.parse(dataIso)) / 86_400_000))

// ---------------- Resposta pública no Google ----------------

/**
 * Termos que podem expor que a pessoa é paciente ou detalhes do atendimento (sigilo em saúde, CFM e LGPD).
 * É só um alerta: quem responde decide.
 */
const TERMOS_SENSIVEIS: Array<[RegExp, string]> = [
  [/\bexames?\b/i, 'exame'], [/\bresultados?\b/i, 'resultado'], [/\blaudos?\b/i, 'laudo'], [/\bdiagn[oó]stic/i, 'diagnóstico'],
  [/\bprontu[aá]rio/i, 'prontuário'], [/\bprotocolo\b/i, 'protocolo'], [/\bdr\.?\s|\bdra\.?\s|\bdoutora?\b|\bm[eé]dic[oa]\b/i, 'médico'],
  [/\bseu atendimento\b|\bsua consulta\b|\bsua visita\b|\bquando esteve\b|\bno dia \d/i, 'confirma o atendimento'],
  [/\b(ultrassom|ultrassonografia|tomografia|resson[aâ]ncia|mamografia|raio[- ]?x|densitometria|ecocardiograma)\b/i, 'tipo de exame'],
  [/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/, 'data'],
]
export function termosSensiveis(texto: string): string[] {
  return [...new Set(TERMOS_SENSIVEIS.filter(([re]) => re.test(texto)).map(([, nome]) => nome))]
}

export const LIMITE_RESPOSTA = 4096

/** Modelos de resposta já escritos dentro da regra de sigilo. {contato} = canal da clínica. */
export function modelosResposta(contato: string | null) {
  const canal = contato || 'nossos canais oficiais de atendimento'
  return [
    { id: 'agradecimento', nome: 'Agradecimento (positiva)', texto: 'Muito obrigado pela sua avaliação! Ficamos felizes com o seu retorno e seguimos à disposição sempre que precisar.' },
    { id: 'neutra', nome: 'Agradecimento com melhoria (neutra)', texto: `Obrigado pela sua avaliação. Seu retorno nos ajuda a melhorar continuamente. Se quiser compartilhar mais detalhes, fale com a gente por ${canal}.` },
    { id: 'desculpas', nome: 'Desculpas e convite para contato (negativa)', texto: `Lamentamos que a sua experiência não tenha sido a esperada. Levamos cada retorno a sério e gostaríamos de entender melhor o que aconteceu. Por favor, fale com a gente por ${canal}.` },
    { id: 'sem-texto', nome: 'Só nota, sem comentário', texto: 'Obrigado por dedicar um momento para nos avaliar. Seguimos à disposição.' },
  ]
}

export function modeloSugerido(estrelas: number) {
  return estrelas >= 5 ? 'agradecimento' : estrelas === 4 ? 'neutra' : 'desculpas'
}
