// Consolidação dos erros de atendimento (mesma regra da tela "Erros de atendimento", front/lib/erros.ts):
//  - alterações feitas antes da tolerância (minutos logo após a ficha) não contam, salvo as marcadas "sempre"
//    (ficha não marcada);
//  - várias alterações do mesmo campo do mesmo registro viram um erro só;
//  - campo que voltou ao valor original não é erro; preenchimento de campo vazio conta só se pedido.
// Usado pelo plano de ação. Se a regra mudar na tela, mude aqui também.

export type AlteracaoErro = {
  id: number; cdAtendimento: number; origem: string; coluna: string; registro: number
  antes: string | null; depois: string | null; alteradoEm: string; minutosAposFicha: number; sempre: boolean
}
export type OpcoesConsolidar = { toleranciaMin: number; incluirPreenchimentos: boolean }

const vazio = (v: string | null) => v === null || v.trim() === ''

/** Número de erros por atendimento (só atendimentos com erro aparecem no mapa). */
export function errosPorAtendimento(alteracoes: AlteracaoErro[], o: OpcoesConsolidar): Map<number, number> {
  const ordenadas = alteracoes
    .filter(a => a.sempre || a.minutosAposFicha >= o.toleranciaMin)
    .sort((a, b) => a.alteradoEm.localeCompare(b.alteradoEm) || a.id - b.id)
  const mapa = new Map<string, { cd: number; antes: string | null; depois: string | null; preenchimento: boolean }>()
  for (const a of ordenadas) {
    const k = `${a.cdAtendimento}|${a.origem}|${a.coluna}|${a.registro}`
    const atual = mapa.get(k)
    if (!atual) mapa.set(k, { cd: a.cdAtendimento, antes: a.antes, depois: a.depois, preenchimento: vazio(a.antes) })
    else atual.depois = a.depois
  }
  const porAtendimento = new Map<number, number>()
  for (const e of mapa.values()) {
    if ((e.antes ?? '').trim() === (e.depois ?? '').trim()) continue
    if (!o.incluirPreenchimentos && e.preenchimento) continue
    porAtendimento.set(e.cd, (porAtendimento.get(e.cd) ?? 0) + 1)
  }
  return porAtendimento
}
