// Cada instância tem seu próprio escopo e limite. As métricas nunca incluem filtros.
const contadores = { acertos: 0, calculos: 0, compartilhadas: 0, falhas: 0, emCurso: 0 }
export const metricasCache = () => ({ ...contadores })

export function cacheAnalitico(limite: number) {
  const guardados = new Map<string, { valor: unknown; lidoEm: number; expira: number }>()
  const pendentes = new Map<string, Promise<unknown>>()

  function consultar<T>(chave: string, ms: number, atualizar: boolean, calcular: () => Promise<T>, intervaloMinimo = 0): Promise<T> {
    const pendente = pendentes.get(chave)
    if (pendente) {
      contadores.compartilhadas++
      return pendente as Promise<T>
    }
    const anterior = guardados.get(chave)
    const agora = Date.now()
    if (anterior && agora < anterior.expira && (!atualizar || agora - anterior.lidoEm < intervaloMinimo)) {
      contadores.acertos++
      return Promise.resolve(anterior.valor as T)
    }
    contadores.calculos++
    contadores.emCurso++
    const pedido = Promise.resolve().then(calcular).then(valor => {
      // Uma alteração administrativa pode ter invalidado a leitura enquanto ela rodava.
      if (pendentes.get(chave) === pedido && ms > 0) {
        const lidoEm = Date.now()
        guardados.delete(chave)
        guardados.set(chave, { valor, lidoEm, expira: lidoEm + ms })
        while (guardados.size > limite) guardados.delete(guardados.keys().next().value!)
      }
      return valor
    }, erro => {
      contadores.falhas++
      throw erro
    }).finally(() => {
      contadores.emCurso--
      if (pendentes.get(chave) === pedido) pendentes.delete(chave)
    })
    pendentes.set(chave, pedido)
    return pedido
  }

  return {
    consultar,
    delete(chave: string) { guardados.delete(chave); pendentes.delete(chave) },
    clear() { guardados.clear(); pendentes.clear() },
  }
}
