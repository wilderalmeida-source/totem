#!/usr/bin/env node
// Gera src/lib/ajuda-telas.gerado.ts a partir do front: telas do menu (front/lib/admin-sections.ts) e,
// para cada tela, os títulos/subtítulos dos gráficos (<Painel titulo="..." subtitulo="...">) e dos indicadores
// (<Kpi titulo="...">) encontrados na página e nos componentes que ela importa.
// Rodar depois de criar ou mudar telas:  node scripts/gerar-ajuda.cjs   (a partir da pasta back)
const fs = require('node:fs')
const path = require('node:path')

const FRONT = path.resolve(__dirname, '..', '..', 'front')
const SAIDA = path.resolve(__dirname, '..', 'src', 'lib', 'ajuda-telas.gerado.ts')

const ler = f => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n')
const desc = s => s.replace(/\\'/g, "'")

const fonteSecoes = ler(path.join(FRONT, 'lib', 'admin-sections.ts'))
// Rótulos das categorias dos Analíticos (CATEGORIAS_ANALITICOS), para montar o caminho no menu.
const categorias = Object.fromEntries([...fonteSecoes.matchAll(/^\s+([a-z]+): \{ href: '[^']+', label: '([^']+)'/gm)].map(m => [m[1], m[2]]))
const caminho = (area, categoria, menu) => {
  if (area === 'analiticos') return categoria && categorias[categoria] ? `Analíticos › ${categorias[categoria]} › ${menu}` : `Analíticos › ${menu}`
  if (area === 'totem') return `Totem › ${menu}`
  if (area === 'sistema') return `Menu lateral › ${menu}`
  return menu === 'Central' ? 'Central (página inicial)' : `Central › ${menu}`
}
const secoes = []
for (const m of fonteSecoes.matchAll(/\{\s*href:\s*'([^']+)',\s*label:\s*'((?:[^'\\]|\\.)*)',\s*title:\s*'((?:[^'\\]|\\.)*)',\s*description:\s*'((?:[^'\\]|\\.)*)',[^}]*?permission:\s*(null|'[A-Z_]+')[^}]*?area:\s*'([a-z]+)'(?:,\s*categoria:\s*'([a-z]+)')?/g)) {
  const menu = desc(m[2])
  secoes.push({ href: m[1], menu, titulo: desc(m[3]), descricao: desc(m[4]), permissao: m[5] === 'null' ? null : m[5].slice(1, -1), area: m[6], caminho: caminho(m[6], m[7], menu) })
}

function resolver(origem, spec) {
  let base
  if (spec.startsWith('@/')) base = path.join(FRONT, spec.slice(2))
  else if (spec.startsWith('.')) base = path.resolve(path.dirname(origem), spec)
  else return null
  for (const c of [`${base}.tsx`, `${base}.ts`, path.join(base, 'index.tsx')]) if (fs.existsSync(c)) return c
  return null
}

// Componentes genéricos (definem Painel/Kpi, não são telas).
const IGNORAR = /components[\\/](admin|dashboard[\\/](wait-charts|laudos-charts|diretoria-charts|carregando))/
function arquivosDaTela(pagina, prof = 0, vistos = new Set()) {
  if (!pagina || vistos.has(pagina) || IGNORAR.test(pagina)) return vistos
  vistos.add(pagina)
  if (prof >= 3) return vistos
  for (const m of ler(pagina).matchAll(/from\s+["']([^"']+)["']/g)) {
    const f = resolver(pagina, m[1])
    if (f && /components|app/.test(f)) arquivosDaTela(f, prof + 1, vistos)
  }
  return vistos
}

// Telas que são abas de um mesmo componente (FinanceiroTela): de cada arquivo, só o trecho daquela aba.
// arquivo -> nome da função a manter, ou null para ignorar o arquivo inteiro.
const RECORTE = {
  '/financeiro': { 'FinanceiroTela.tsx': 'VisaoGeral', 'contas-pagar.tsx': null, 'ExamesAuditoria.tsx': null },
  '/financeiro/receber': { 'FinanceiroTela.tsx': 'ContasReceber', 'contas-pagar.tsx': null, 'ExamesAuditoria.tsx': null },
  '/financeiro/pagar': { 'FinanceiroTela.tsx': null, 'ExamesAuditoria.tsx': null },
  '/financeiro/exames': { 'FinanceiroTela.tsx': null, 'contas-pagar.tsx': null },
}
function recortar(href, arquivo, src) {
  const r = RECORTE[href]
  const nome = path.basename(arquivo)
  if (!r || !(nome in r)) return src
  if (r[nome] === null) return ''
  const ini = src.search(new RegExp(`\\nfunction ${r[nome]}\\b`))
  if (ini < 0) return ''
  const fim = src.slice(ini + 1).search(/\n(export )?function /)
  return fim < 0 ? src.slice(ini) : src.slice(ini, ini + 1 + fim)
}

const attr = (tag, nome) => (tag.match(new RegExp(`\\b${nome}="([^"]+)"`)) ?? [])[1] ?? null
function extrair(href, arquivos) {
  const paineis = [], kpis = []
  for (const f of arquivos) {
    const src = recortar(href, f, ler(f))
    for (const m of src.matchAll(/<Painel\b([^>]{0,900}?)>/gs)) {
      const titulo = attr(m[1], 'titulo')
      if (titulo && !paineis.some(p => p.titulo === titulo)) paineis.push({ titulo, subtitulo: attr(m[1], 'subtitulo') })
    }
    for (const m of src.matchAll(/<Kpi\b([^>]{0,900}?)\/>/gs)) {
      const titulo = attr(m[1], 'titulo')
      if (titulo && !kpis.includes(titulo)) kpis.push(titulo)
    }
  }
  return { paineis, kpis }
}

const telas = secoes.map(s => {
  const pagina = resolver(path.join(FRONT, 'app', 'x'), `./${s.href.replace(/^\//, '')}/page`.replace('/./', '/'))
    ?? (fs.existsSync(path.join(FRONT, 'app', ...s.href.split('/').filter(Boolean), 'page.tsx')) ? path.join(FRONT, 'app', ...s.href.split('/').filter(Boolean), 'page.tsx') : null)
  return { ...s, ...extrair(s.href, pagina ? arquivosDaTela(pagina) : new Set()) }
})

const corpo = `// ARQUIVO GERADO por scripts/gerar-ajuda.cjs a partir do front. Não editar à mão: rode o script de novo.
// Textos complementares (sinônimos, conceitos, "como fazer") ficam em ajuda-base.ts.

export type TelaGerada = {
  href: string; menu: string; titulo: string; descricao: string; permissao: string | null; area: string; caminho: string
  paineis: Array<{ titulo: string; subtitulo: string | null }>; kpis: string[]
}

export const TELAS: TelaGerada[] = ${JSON.stringify(telas, null, 2)}
`
fs.writeFileSync(SAIDA, corpo)
console.log(`${telas.length} telas, ${telas.reduce((s, t) => s + t.paineis.length, 0)} gráficos, ${telas.reduce((s, t) => s + t.kpis.length, 0)} indicadores -> ${path.relative(process.cwd(), SAIDA)}`)
