import path from 'node:path'
import { TELAS } from './ajuda-telas.gerado'
import { COMO_FAZER, CONCEITOS, SINONIMOS } from './ajuda-base'

// Ajudante: responde "onde fica / o que significa / como faço" buscando na base de ajuda (nunca gera texto
// novo nem lê dados de pacientes). Duas buscas combinadas:
//   - por palavras (sempre disponível): termos da pergunta x termos do documento, sem acento e com plural simples;
//   - por significado (modelo multilingual-e5-small rodando no próprio servidor, sem internet depois de baixado).
// Se o modelo não carregar (falta de memória, biblioteca incompatível), o ajudante continua só por palavras.
// Desligar o modelo: AJUDA_IA=0. Pasta do modelo: AJUDA_MODELOS_DIR (padrão ./models).

export type TipoDoc = 'tela' | 'grafico' | 'conceito' | 'como'
export type DocAjuda = {
  id: string; tipo: TipoDoc; titulo: string; texto: string; passos?: string[]
  href: string | null; caminho: string | null; permissao: string | null; telas: string[]
  busca: string
  destaque: string // título, menu e sinônimos: termo achado aqui vale mais que no meio da descrição
}

const telaPor = new Map(TELAS.map(t => [t.href, t]))

export function montarDocs(): DocAjuda[] {
  const docs: DocAjuda[] = []
  for (const t of TELAS) {
    const sin = SINONIMOS[t.href] ?? []
    docs.push({
      id: `tela:${t.href}`, tipo: 'tela', titulo: t.titulo,
      texto: t.descricao + (t.kpis.length ? ` Indicadores: ${t.kpis.join(', ')}.` : ''),
      href: t.href, caminho: t.caminho, permissao: t.permissao, telas: [t.href],
      busca: [t.titulo, t.menu, t.descricao, ...t.kpis, ...t.paineis.map(p => p.titulo), ...sin].join(' . '),
      destaque: [t.titulo, t.menu, ...sin].join(' . '),
    })
    for (const p of t.paineis) docs.push({
      id: `grafico:${t.href}:${p.titulo}`, tipo: 'grafico', titulo: p.titulo,
      texto: p.subtitulo ?? `Gráfico da tela ${t.titulo}.`,
      href: t.href, caminho: t.caminho, permissao: t.permissao, telas: [t.href],
      busca: [p.titulo, p.subtitulo ?? '', t.titulo].join(' . '),
      destaque: p.titulo,
    })
  }
  for (const c of CONCEITOS) {
    const t = c.telas[0] ? telaPor.get(c.telas[0]) : undefined
    docs.push({
      id: `conceito:${c.id}`, tipo: 'conceito', titulo: c.titulo, texto: c.texto,
      href: t?.href ?? null, caminho: t?.caminho ?? null, permissao: t?.permissao ?? null, telas: c.telas,
      busca: [c.titulo, c.texto, ...(c.termos ?? [])].join(' . '),
      destaque: [c.titulo, ...(c.termos ?? [])].join(' . '),
    })
  }
  for (const c of COMO_FAZER) {
    const t = c.href ? telaPor.get(c.href) : undefined
    docs.push({
      id: `como:${c.id}`, tipo: 'como', titulo: c.titulo, texto: c.passos.join(' '), passos: c.passos,
      href: t?.href ?? c.href ?? null, caminho: t?.caminho ?? null, permissao: t?.permissao ?? null, telas: c.href ? [c.href] : [],
      busca: [c.titulo, ...c.passos, ...(c.termos ?? [])].join(' . '),
      destaque: [c.titulo, ...(c.termos ?? [])].join(' . '),
    })
  }
  return docs
}

// ---------------- Busca por palavras ----------------

const PARADAS = new Set(('a o os as um uma uns umas de do da dos das no na nos nas em por para pra com sem e ou que qual quais quanto quantos quanta ' +
  'como onde eu me meu minha voce se ser esta este essa esse isso aqui ali la ver vejo vejo mostra mostrar tela sistema fica ficam tem ter ' +
  'consigo posso faco fazer saber sobre ao aos mais muito pelo pela pelos pelas sao foi era e é nao').split(' '))
export const normalizar = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
const raiz = (w: string) => (w.length > 4 ? w.replace(/(oes|aes|ais|eis|es|s)$/, '') : w)
export const termos = (s: string) => normalizar(s).split(' ').filter(w => w.length > 1 && !PARADAS.has(w)).map(raiz)

type Indice = { docs: DocAjuda[]; termosDoc: Array<Set<string>>; termosDestaque: Array<Set<string>>; idf: Map<string, number> }
export function indexar(docs: DocAjuda[]): Indice {
  const termosDoc = docs.map(d => new Set(termos(`${d.titulo} ${d.busca}`)))
  const df = new Map<string, number>()
  for (const s of termosDoc) for (const w of s) df.set(w, (df.get(w) ?? 0) + 1)
  const idf = new Map([...df.entries()].map(([w, n]) => [w, Math.log(1 + docs.length / n)]))
  return { docs, termosDoc, termosDestaque: docs.map(d => new Set(termos(d.destaque))), idf }
}

/**
 * 0..1: 75% = fração (ponderada pela raridade) dos termos da pergunta que aparecem no documento; 25% = fração que
 * aparece no título/sinônimos (desempata "faltas" -> Atendimento, e não "quanto falta" das Metas); + bônus por frase inteira.
 */
export function pontuarPalavras(ind: Indice, pergunta: string) {
  const q = [...new Set(termos(pergunta))]
  const frase = ` ${normalizar(pergunta)} `
  const total = q.reduce((s, w) => s + (ind.idf.get(w) ?? Math.log(1 + ind.docs.length)), 0)
  return ind.docs.map((d, i) => {
    if (!q.length) return 0
    let s = 0, sd = 0
    for (const w of q) {
      if (ind.termosDoc[i].has(w)) s += ind.idf.get(w) ?? 0
      if (ind.termosDestaque[i].has(w)) sd += ind.idf.get(w) ?? 0
    }
    let p = total > 0 ? 0.75 * (s / total) + 0.25 * (sd / total) : 0
    // Sinônimo/título de várias palavras citado inteiro na pergunta.
    const titulo = normalizar(d.titulo)
    if (titulo.length > 3 && frase.includes(` ${titulo} `)) p += 0.25
    else if (d.tipo === 'tela' && (SINONIMOS[d.href ?? ''] ?? []).some(x => { const n = normalizar(x); return n.includes(' ') && frase.includes(` ${n} `) })) p += 0.2
    return Math.min(1, p)
  })
}

// ---------------- Busca por significado (modelo local) ----------------

type Extrator = (t: string[], o: { pooling: 'mean'; normalize: boolean }) => Promise<{ tolist(): number[][] }>
let estado: 'desligado' | 'carregando' | 'pronto' | 'falhou' = 'desligado'
let extrator: Extrator | null = null
let vetores: number[][] | null = null
let erroModelo: string | null = null

const MODELO = 'Xenova/multilingual-e5-small'
export const pastaModelos = () => process.env.AJUDA_MODELOS_DIR || path.resolve(process.cwd(), 'models')

/** Carrega o modelo uma vez (em segundo plano). Falha = continua só por palavras. */
export async function carregarModelo(docs: DocAjuda[], log?: { info: (m: string) => void; warn: (o: unknown, m: string) => void }) {
  if (process.env.AJUDA_IA === '0' || estado === 'carregando' || estado === 'pronto') return
  estado = 'carregando'
  try {
    const t0 = Date.now()
    const tf = await import('@huggingface/transformers')
    tf.env.cacheDir = pastaModelos()
    tf.env.allowRemoteModels = process.env.AJUDA_BAIXAR_MODELO !== '0'
    const ex = (await tf.pipeline('feature-extraction', MODELO, { dtype: 'q8' })) as unknown as Extrator
    // Gráfico leva o nome da tela junto (sozinho, "Evolução em 12 meses" não diz de quê).
    const passagens = docs.map(d => `passage: ${d.titulo}${d.tipo === 'grafico' && d.caminho ? ` (gráfico em ${d.caminho})` : ''}. ${d.texto}`.slice(0, 1200))
    const v: number[][] = []
    for (let i = 0; i < passagens.length; i += 32) v.push(...(await ex(passagens.slice(i, i + 32), { pooling: 'mean', normalize: true })).tolist())
    extrator = ex; vetores = v; estado = 'pronto'
    log?.info(`Ajudante: modelo carregado (${docs.length} documentos em ${Date.now() - t0} ms)`)
  } catch (err) {
    estado = 'falhou'; erroModelo = err instanceof Error ? err.message.split('\n')[0] : String(err)
    log?.warn({ err }, 'Ajudante: modelo indisponível, usando só a busca por palavras')
  }
}
export const statusModelo = () => ({ estado, erro: erroModelo })

async function pontuarSignificado(pergunta: string) {
  if (estado !== 'pronto' || !extrator || !vetores) return null
  const [q] = (await extrator([`query: ${pergunta}`], { pooling: 'mean', normalize: true })).tolist()
  const cos = vetores.map(v => v.reduce((s, x, k) => s + x * q[k], 0))
  // O e5 dá similaridades comprimidas (≈0,75–0,92): normaliza entre a média e o máximo desta pergunta.
  const media = cos.reduce((s, x) => s + x, 0) / cos.length, max = Math.max(...cos)
  return cos.map(c => (max > media ? Math.max(0, Math.min(1, (c - media) / (max - media))) : 0))
}

// ---------------- API ----------------

let indice: Indice | null = null
export const obterIndice = () => (indice ??= indexar(montarDocs()))

export type Resultado = Omit<DocAjuda, 'busca' | 'telas' | 'destaque'> & { confianca: number }

/** permissoes: se vier, só entram telas, gráficos e conceitos de telas que o usuário pode abrir. */
export async function perguntar(pergunta: string, telaAtual?: string, permissoes?: string[]) {
  const ind = obterIndice()
  const pal = pontuarPalavras(ind, pergunta)
  const sig = await pontuarSignificado(pergunta).catch(() => null)
  const visivel = (d: DocAjuda) => !permissoes || d.permissao === null || permissoes.includes('*') || permissoes.includes(d.permissao)
  const notas = ind.docs.map((d, i) => {
    if (!visivel(d)) return -1
    let n = sig ? 0.5 * sig[i] + 0.5 * pal[i] : pal[i]
    if (telaAtual && d.telas.includes(telaAtual)) n += 0.05
    if (d.tipo === 'grafico') n -= 0.05 // em empate, a tela/conceito explica melhor que um gráfico solto
    return n
  })
  const ordem = notas.map((n, i) => [n, i] as const).sort((a, b) => b[0] - a[0])
  const corte = sig ? 0.45 : 0.3
  const escolhidos: Resultado[] = []
  for (const [n, i] of ordem) {
    if (escolhidos.length >= 5 || n < corte * 0.75) break
    const { busca: _b, telas: _t, destaque: _d, ...d } = ind.docs[i]
    escolhidos.push({ ...d, confianca: Math.round(Math.min(1, n) * 100) / 100 })
  }
  const melhor = ordem[0]?.[0] ?? 0
  return { modo: sig ? 'significado' as const : 'palavras' as const, encontrou: melhor >= corte, resultados: escolhidos }
}

/** Ajuda da tela aberta: o que ela mostra, cada gráfico, conceitos e passo a passo ligados a ela. */
export function ajudaDaTela(href: string) {
  // Página de detalhe (ex.: /faturamento/lotes/123) cai na tela mais próxima do menu.
  let h = href
  while (h && !telaPor.has(h)) h = h.slice(0, h.lastIndexOf('/'))
  const t = telaPor.get(h || '/')
  if (!t) return null
  return {
    tela: { href: t.href, titulo: t.titulo, descricao: t.descricao, caminho: t.caminho, permissao: t.permissao, indicadores: t.kpis },
    graficos: t.paineis,
    conceitos: CONCEITOS.filter(c => c.telas.includes(t.href)).map(c => ({ titulo: c.titulo, texto: c.texto })),
    comoFazer: COMO_FAZER.filter(c => c.href === t.href).map(c => ({ titulo: c.titulo, passos: c.passos })),
  }
}
