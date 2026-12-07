// Dashboard "NPS e avaliações": cálculo do NPS (regras puras, sem DOM).
// NPS = % promotores − % detratores, de −100 a +100.
//   Pesquisa da clínica (nota 0 a 10): 9–10 promotor, 7–8 neutro, 0–6 detrator (metodologia padrão do NPS).
//   Google (1 a 5 estrelas): 5 promotor, 4 neutro, 1–3 detrator. É uma ESTIMATIVA: o Google não pergunta
//   "recomendaria?", então o número do Google serve para acompanhar a tendência, não para comparar 1:1.

export type Classe = 'promotor' | 'neutro' | 'detrator'
export type RespostaNps = { id: number; protocolo?: string | null; nota: number; setor: string; comentario: string; resolvido: boolean; data: string; dia: string; contato?: { nome: string; telefone: string } }
export type AvaliacaoGoogle = { id: string; autor: string; estrelas: number; comentario: string; criadaEm: string; atualizadaEm: string; resposta: string | null; respondidaEm: string | null; dia: string }
export type RespostaForms = { id: string; nota: number; classe: Classe; setor: string; comentario: string; data: string; dia: string }
export type RespostaDashboardNps = {
  periodo: { inicio: string; fim: string }; anterior: { inicio: string; fim: string }; contatos: boolean
  nps: { configurado: boolean; erro: string | null; respostas: RespostaNps[]; anterior: Array<{ nota: number; setor: string; dia: string }> }
  // modo "completo" = API do Business Profile (OAuth, todas as avaliações); "places" = chave de API (nota, total e 5 mais relevantes).
  google: { configurado: boolean; modo?: 'completo' | 'places' | null; erro: string | null; media: number | null; total: number | null; link?: string | null; avaliacoes: AvaliacaoGoogle[]; anterior: Array<{ estrelas: number; dia: string }> }
  forms?: { configurado: boolean; erro: string | null; titulo: string | null; escala: { min: number; max: number } | null; respostas: RespostaForms[]; anterior: Array<{ classe: Classe; setor: string; dia: string }> }
  atualizadoEm: string
}

export const classeNota = (nota: number): Classe => (nota >= 9 ? 'promotor' : nota >= 7 ? 'neutro' : 'detrator')
export const classeEstrelas = (estrelas: number): Classe => (estrelas >= 5 ? 'promotor' : estrelas === 4 ? 'neutro' : 'detrator')

export type Contagem = { total: number; promotores: number; neutros: number; detratores: number; pctPromotores: number; pctNeutros: number; pctDetratores: number; nps: number | null }

export function contar(classes: Classe[]): Contagem {
  const total = classes.length
  const promotores = classes.filter(c => c === 'promotor').length
  const detratores = classes.filter(c => c === 'detrator').length
  const neutros = total - promotores - detratores
  const pct = (n: number) => (total ? (n / total) * 100 : 0)
  return {
    total, promotores, neutros, detratores,
    pctPromotores: pct(promotores), pctNeutros: pct(neutros), pctDetratores: pct(detratores),
    nps: total ? Math.round(pct(promotores) - pct(detratores)) : null,
  }
}

/** Zonas usuais de classificação do NPS. */
export function zonaNps(nps: number | null): { nome: string; cor: string } {
  if (nps === null) return { nome: 'sem respostas', cor: '#94a3b8' }
  if (nps >= 75) return { nome: 'Zona de excelência', cor: '#10b981' }
  if (nps >= 50) return { nome: 'Zona de qualidade', cor: '#22c55e' }
  if (nps >= 0) return { nome: 'Zona de aperfeiçoamento', cor: '#f59e0b' }
  return { nome: 'Zona crítica', cor: '#ef4444' }
}

export const textoNps = (nps: number | null) => (nps === null ? '—' : nps > 0 ? `+${nps}` : nps < 0 ? `−${Math.abs(nps)}` : '0')

/** Diferença em pontos do NPS (null se algum lado não tem respostas). */
export const variacaoPontos = (atual: number | null, anterior: number | null) => (atual === null || anterior === null ? null : atual - anterior)

export type Granularidade = 'dia' | 'semana' | 'mes'
const diasEntre = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000)
export const granularidade = (inicio: string, fim: string): Granularidade => (diasEntre(inicio, fim) <= 14 ? 'dia' : diasEntre(inicio, fim) <= 120 ? 'semana' : 'mes')

const somar = (dia: string, n: number) => new Date(Date.parse(`${dia}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
/** Segunda-feira da semana do dia. */
export function inicioSemana(dia: string) {
  const dow = new Date(`${dia}T12:00:00Z`).getUTCDay()
  return somar(dia, -((dow + 6) % 7))
}
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const chaveDe = (dia: string, g: Granularidade) => (g === 'dia' ? dia : g === 'semana' ? inicioSemana(dia) : dia.slice(0, 7))
const rotuloDe = (chave: string, g: Granularidade) => {
  if (g === 'mes') return `${MESES[Number(chave.slice(5, 7)) - 1]}/${chave.slice(2, 4)}`
  const [, m, d] = chave.split('-')
  return g === 'semana' ? `sem ${d}/${m}` : `${d}/${m}`
}

export type PontoSerie = { chave: string; rotulo: string; interno: Contagem; google: Contagem }

/** Série do período com todos os intervalos (vazios inclusive), para o gráfico de evolução. */
export function serie(interno: Array<{ dia: string; classe: Classe }>, google: Array<{ dia: string; classe: Classe }>, inicio: string, fim: string, g = granularidade(inicio, fim)): PontoSerie[] {
  const chaves: string[] = []
  for (let d = inicio; d <= fim; d = somar(d, 1)) { const k = chaveDe(d, g); if (chaves[chaves.length - 1] !== k) chaves.push(k) }
  const agrupar = (itens: Array<{ dia: string; classe: Classe }>) => {
    const m = new Map<string, Classe[]>()
    for (const i of itens) { const k = chaveDe(i.dia, g); m.set(k, [...(m.get(k) ?? []), i.classe]) }
    return m
  }
  const a = agrupar(interno), b = agrupar(google)
  return chaves.map(k => ({ chave: k, rotulo: rotuloDe(k, g), interno: contar(a.get(k) ?? []), google: contar(b.get(k) ?? []) }))
}

export type GrupoSetor = Contagem & { setor: string; media: number; anterior: number | null; variacao: number | null }

export function porSetor(respostas: Array<{ nota: number; setor: string }>, anteriores: Array<{ nota: number; setor: string }> = []): GrupoSetor[] {
  const setores = [...new Set(respostas.map(r => r.setor))]
  return setores.map(setor => {
    const doSetor = respostas.filter(r => r.setor === setor)
    const c = contar(doSetor.map(r => classeNota(r.nota)))
    const ant = contar(anteriores.filter(r => r.setor === setor).map(r => classeNota(r.nota))).nps
    return { ...c, setor, media: doSetor.reduce((s, r) => s + r.nota, 0) / doSetor.length, anterior: ant, variacao: variacaoPontos(c.nps, ant) }
  }).sort((x, y) => y.total - x.total || x.setor.localeCompare(y.setor))
}

// ---------- Todas as fontes juntas: ranking geral e comentários por recorte ----------

export type Fonte = 'pesquisa' | 'google' | 'forms'

/** Nome de setor comparável entre fontes: "Raio-X", "raio-x " e "RAIO-X" viram o mesmo. */
export const chaveSetor = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

export type ItemMisto =
  | { fonte: 'pesquisa'; id: string; classe: Classe; data: string; dia: string; setor: string | null; comentario: string; r: RespostaNps }
  | { fonte: 'google'; id: string; classe: Classe; data: string; dia: string; setor: null; comentario: string; r: AvaliacaoGoogle }
  | { fonte: 'forms'; id: string; classe: Classe; data: string; dia: string; setor: string | null; comentario: string; r: RespostaForms }

/** Junta as três fontes numa lista só, da mais recente para a mais antiga. */
export function misturar(pesquisa: RespostaNps[], google: AvaliacaoGoogle[], forms: RespostaForms[]): ItemMisto[] {
  const itens: ItemMisto[] = [
    ...pesquisa.map(r => ({ fonte: 'pesquisa' as const, id: `p${r.id}`, classe: classeNota(r.nota), data: r.data, dia: r.dia, setor: r.setor, comentario: r.comentario, r })),
    ...google.map(r => ({ fonte: 'google' as const, id: `g${r.id}`, classe: classeEstrelas(r.estrelas), data: r.criadaEm, dia: r.dia, setor: null, comentario: r.comentario, r })),
    ...forms.map(r => ({ fonte: 'forms' as const, id: `f${r.id}`, classe: r.classe, data: r.data, dia: r.dia, setor: r.setor, comentario: r.comentario, r })),
  ]
  return itens.sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0))
}

/** Recorte clicado no dashboard (todas as condições informadas precisam valer). */
export type Foco = { titulo: string; fontes?: Fonte[]; classe?: Classe; setor?: string; nota?: number; estrelas?: number; periodo?: { chave: string; g: Granularidade } }

export const chavePeriodo = (dia: string, g: Granularidade) => chaveDe(dia, g)

export function filtrarFoco(itens: ItemMisto[], foco: Foco): ItemMisto[] {
  const setor = foco.setor !== undefined ? chaveSetor(foco.setor) : null
  return itens.filter(i =>
    (!foco.fontes || foco.fontes.includes(i.fonte))
    && (!foco.classe || i.classe === foco.classe)
    && (setor === null || (i.setor !== null && chaveSetor(i.setor) === setor))
    && (foco.nota === undefined || (i.fonte === 'pesquisa' && i.r.nota === foco.nota))
    && (foco.estrelas === undefined || (i.fonte === 'google' && i.r.estrelas === foco.estrelas))
    && (!foco.periodo || chaveDe(i.dia, foco.periodo.g) === foco.periodo.chave))
}

/** Abaixo disso o NPS do setor oscila demais: fica no fim do ranking, sem posição. */
export const MINIMO_RANKING = 5

export type LinhaRanking = { setor: string; pesquisa: Contagem; forms: Contagem; geral: Contagem; anterior: number | null; variacao: number | null; posicao: number | null }

/**
 * Ranking geral por setor: junta pesquisa da clínica e Google Forms pelo nome do setor (sem diferenciar maiúsculas
 * e acentos). Cada resposta pesa igual. Ordena pelo NPS geral; empate, quem tem mais respostas. Setores com menos de
 * MINIMO_RANKING respostas e "Sem setor" ficam no fim, sem posição.
 */
export function rankingSetores(
  pesquisa: Array<{ nota: number; setor: string }>, forms: Array<{ classe: Classe; setor: string }>,
  antPesquisa: Array<{ nota: number; setor: string }> = [], antForms: Array<{ classe: Classe; setor: string }> = [],
): LinhaRanking[] {
  const grupos = new Map<string, { nomes: Map<string, number>; p: Classe[]; f: Classe[]; ant: Classe[] }>()
  const grupo = (setor: string) => {
    const k = chaveSetor(setor || 'Sem setor')
    if (!grupos.has(k)) grupos.set(k, { nomes: new Map(), p: [], f: [], ant: [] })
    const g = grupos.get(k)!
    const nome = (setor || 'Sem setor').trim()
    g.nomes.set(nome, (g.nomes.get(nome) ?? 0) + 1)
    return g
  }
  for (const r of pesquisa) grupo(r.setor).p.push(classeNota(r.nota))
  for (const r of forms) grupo(r.setor).f.push(r.classe)
  const antPorChave = new Map<string, Classe[]>()
  for (const r of [...antPesquisa.map(r => ({ setor: r.setor, classe: classeNota(r.nota) })), ...antForms]) {
    const k = chaveSetor(r.setor || 'Sem setor'); antPorChave.set(k, [...(antPorChave.get(k) ?? []), r.classe])
  }
  const linhas = [...grupos.entries()].map(([k, g]) => {
    const geral = contar([...g.p, ...g.f])
    const anterior = contar(antPorChave.get(k) ?? []).nps
    // Nome mais usado entre as grafias do mesmo setor.
    const setor = [...g.nomes.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0]
    return { setor, pesquisa: contar(g.p), forms: contar(g.f), geral, anterior, variacao: variacaoPontos(geral.nps, anterior), posicao: null as number | null, k }
  })
  const entra = (l: { geral: Contagem; k: string }) => l.geral.total >= MINIMO_RANKING && l.k !== 'sem setor'
  const ranqueados = linhas.filter(entra).sort((a, b) => (b.geral.nps ?? 0) - (a.geral.nps ?? 0) || b.geral.total - a.geral.total || a.setor.localeCompare(b.setor))
  ranqueados.forEach((l, i) => { l.posicao = i + 1 })
  const resto = linhas.filter(l => !entra(l)).sort((a, b) => b.geral.total - a.geral.total || a.setor.localeCompare(b.setor))
  return [...ranqueados, ...resto].map(l => { const { k, ...resto2 } = l; void k; return resto2 })
}

export const distribuicaoNotas =(respostas: Array<{ nota: number }>) => Array.from({ length: 11 }, (_, nota) => ({ nota, total: respostas.filter(r => r.nota === nota).length, classe: classeNota(nota) }))
export const distribuicaoEstrelas = (avaliacoes: Array<{ estrelas: number }>) => [5, 4, 3, 2, 1].map(estrelas => ({ estrelas, total: avaliacoes.filter(a => a.estrelas === estrelas).length, classe: classeEstrelas(estrelas) }))

export const media = (valores: number[]) => (valores.length ? valores.reduce((s, v) => s + v, 0) / valores.length : null)

/** CSV (separador ;, com BOM para o Excel) das respostas da pesquisa. Contato só se veio do servidor. */
export function csvRespostas(respostas: RespostaNps[]) {
  const comContato = respostas.some(r => r.contato)
  const cab = ['Protocolo', 'Data', 'Nota', 'Classificação', 'Setor', 'Comentário', 'Resolvido', ...(comContato ? ['Nome', 'Telefone'] : [])]
  const rotulo: Record<Classe, string> = { promotor: 'Promotor', neutro: 'Neutro', detrator: 'Detrator' }
  const linhas = respostas.map(r => [
    r.protocolo ?? '', new Date(r.data).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }), String(r.nota), rotulo[classeNota(r.nota)], r.setor, r.comentario,
    r.resolvido ? 'Sim' : 'Não', ...(comContato ? [r.contato?.nome ?? '', r.contato?.telefone ?? ''] : []),
  ])
  // Proteção contra fórmula no Excel: célula começando com = + - @ ganha um apóstrofo.
  const cel = (v: string) => `"${(/^[=+\-@]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`
  return `﻿${[cab, ...linhas].map(l => l.map(cel).join(';')).join('\r\n')}`
}
