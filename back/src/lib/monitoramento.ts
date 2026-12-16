import type { Pool } from 'pg'
import { statfs } from 'node:fs/promises'
import { metricasCache } from './cache-analitico'

export const sinais = { listen: false, tcp: false, ultimoTcp: null as string | null }
const amostras = new Map<string, { ms: number; status: number; em: number }[]>()
const janela = 5 * 60_000

// Só recebe o padrão da rota registrada. Nunca guarda URLs, filtros ou identificadores.
export function medir(rota: string, ms: number, status: number) {
  if (!rota.startsWith('/clinux/') || rota.startsWith('/clinux/audit/') || !Number.isFinite(ms)) return
  const lista = amostras.get(rota) ?? []
  lista.push({ ms, status, em: Date.now() })
  if (lista.length > 500) lista.shift()
  amostras.set(rota, lista)
}

export function desempenho(agora = Date.now()) {
  return Array.from(amostras, ([rota, itens]) => {
    const recentes = itens.filter(i => agora - i.em < janela)
    const tempos = recentes.map(i => i.ms).sort((a, b) => a - b)
    const n = tempos.length
    const p50 = n ? Math.round((tempos[Math.floor((n - 1) / 2)] + tempos[Math.floor(n / 2)]) / 2) : 0
    const p95 = Math.round(tempos[Math.ceil(.95 * n) - 1] ?? 0)
    return { rota, amostras: recentes.length, p50, p95,
      falhas: recentes.filter(i => i.status >= 500).length, rejeitadas: recentes.filter(i => i.status >= 400 && i.status < 500).length }
  }).filter(r => r.amostras).sort((a, b) => b.p95 - a.p95)
}

export function conexoes(pool: Pool) {
  return { usadas: pool.totalCount - pool.idleCount, limite: pool.options.max, fila: pool.waitingCount }
}

// Enquanto uma sondagem estiver pendente nunca enfileira outra, mesmo após o prazo de resposta.
export function sonda(consultar: () => Promise<unknown>) {
  let pedido: Promise<number | null> | undefined
  let ultimo: number | null = null
  let proxima = 0
  return async () => {
    if (Date.now() < proxima) return ultimo
    if (!pedido) {
      const inicio = performance.now()
      pedido = Promise.resolve().then(consultar).then(() => Math.round(performance.now() - inicio), () => null)
        .then(ms => { ultimo = ms; proxima = Date.now() + 15_000; pedido = undefined; return ms })
    }
    let timer: NodeJS.Timeout | undefined
    try {
      return await Promise.race([pedido, new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), 2000) })])
    } finally { clearTimeout(timer) }
  }
}

export async function indicadores() {
  const disco = await statfs(process.env.AUDIT_QUEUE_DIR ?? 'data/audit-outbox').catch(() => null)
  return {
    em: new Date().toISOString(), segundos: Math.floor(process.uptime()),
    memoriaMB: Math.round(process.memoryUsage.rss() / 1048576),
    livreGB: disco ? Math.round(disco.bavail * disco.bsize / 1073741824 * 10) / 10 : null,
    ...sinais, cache: metricasCache(), rotas: desempenho(),
  }
}
