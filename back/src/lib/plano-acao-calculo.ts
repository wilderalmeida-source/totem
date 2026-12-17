// Plano de ação: cálculo do efeito de uma ação num indicador (antes × depois). Funções puras.
//
// Cada indicador vira uma série diária { dia, num, den }: o valor de um período é soma(num) ÷ soma(den).
//   Média (ex.: espera em minutos): num = soma dos minutos, den = quantidade.
//   Percentual (ex.: % no prazo):   num = itens que atendem × 100, den = itens.
//   Por dia (ex.: exames por dia):  num = total do dia, den = 1 (só dias com movimento).
// Janela: "antes" = os N dias anteriores ao início da ação; "depois" = N dias a partir do início + carência
// (tempo para a ação fazer efeito), limitado a ontem. Mesmo tamanho dos dois lados sempre que já houver dados.
// Consistência: teste t de Welch sobre os valores diários (|t| ≥ 2 ≈ 95%). É uma estimativa: outros fatores
// (sazonalidade, feriados, mudanças simultâneas) também mexem no indicador.

export type Ponto = { dia: string; num: number; den: number }
export type Melhor = 'menor' | 'maior'
export type Periodo = { inicio: string; fim: string; valor: number | null; dias: number; base: number }
export type Efeito = 'melhorou' | 'piorou' | 'estavel' | 'sem_dados' | 'aguardando'
export type Resultado = {
  antes: Periodo; depois: Periodo
  variacao: number | null; variacaoPct: number | null
  efeito: Efeito; consistente: boolean; t: number | null
  meta: { valor: number; antes: boolean | null; depois: boolean | null } | null
  semanas: Array<{ semana: string; valor: number | null; lado: 'antes' | 'depois' | 'carencia' }>
}

const DIA = 86_400_000
export const somaDias = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * DIA).toISOString().slice(0, 10)
export const diasEntre = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / DIA)
const arred = (v: number, casas = 2) => Math.round(v * 10 ** casas) / 10 ** casas

/** Janelas de comparação. `hoje` = dia atual (São Paulo): o depois vai no máximo até ontem. */
export function janelas(inicioAcao: string, janela: number, carencia: number, hoje: string) {
  const antes = { inicio: somaDias(inicioAcao, -janela), fim: somaDias(inicioAcao, -1) }
  const iniDepois = somaDias(inicioAcao, carencia)
  const ontem = somaDias(hoje, -1)
  const fimDepois = [somaDias(iniDepois, janela - 1), ontem].sort()[0]
  return { antes, depois: { inicio: iniDepois, fim: fimDepois }, carencia: carencia > 0 ? { inicio: inicioAcao, fim: somaDias(iniDepois, -1) } : null }
}

function periodo(serie: Ponto[], inicio: string, fim: string): Periodo & { diarios: number[] } {
  if (fim < inicio) return { inicio, fim, valor: null, dias: 0, base: 0, diarios: [] }
  const dentro = serie.filter(p => p.dia >= inicio && p.dia <= fim && p.den > 0)
  const num = dentro.reduce((s, p) => s + p.num, 0), den = dentro.reduce((s, p) => s + p.den, 0)
  return { inicio, fim, valor: den > 0 ? arred(num / den) : null, dias: dentro.length, base: den, diarios: dentro.map(p => p.num / p.den) }
}

/** Teste t de Welch entre duas amostras (null se faltar dado ou variância). */
export function welch(a: number[], b: number[]): number | null {
  if (a.length < 3 || b.length < 3) return null
  const media = (x: number[]) => x.reduce((s, v) => s + v, 0) / x.length
  const variancia = (x: number[], m: number) => x.reduce((s, v) => s + (v - m) ** 2, 0) / (x.length - 1)
  const ma = media(a), mb = media(b)
  const erro = Math.sqrt(variancia(a, ma) / a.length + variancia(b, mb) / b.length)
  if (!erro) return ma === mb ? 0 : null
  return arred((mb - ma) / erro)
}

/** Segunda-feira da semana do dia. */
export function semanaDe(dia: string) {
  const dow = new Date(`${dia}T12:00:00Z`).getUTCDay()
  return somaDias(dia, -((dow + 6) % 7))
}

/**
 * Compara o indicador antes × depois da ação.
 * `limiarPct`: variação mínima (em % do valor de antes) para não ser "estável".
 */
export function comparar(serie: Ponto[], o: { inicioAcao: string; janela: number; carencia: number; hoje: string; melhor: Melhor; meta: number | null; limiarPct?: number }): Resultado {
  const j = janelas(o.inicioAcao, o.janela, o.carencia, o.hoje)
  const antes = periodo(serie, j.antes.inicio, j.antes.fim)
  const depois = periodo(serie, j.depois.inicio, j.depois.fim)
  const limiar = o.limiarPct ?? 5
  const variacao = antes.valor !== null && depois.valor !== null ? arred(depois.valor - antes.valor) : null
  const variacaoPct = variacao !== null && antes.valor ? arred((variacao / Math.abs(antes.valor)) * 100, 1) : null
  const t = welch(antes.diarios, depois.diarios)
  let efeito: Efeito
  if (j.depois.fim < j.depois.inicio) efeito = 'aguardando'
  else if (variacao === null) efeito = 'sem_dados'
  else {
    const relevante = variacaoPct === null ? variacao !== 0 : Math.abs(variacaoPct) >= limiar
    const bom = o.melhor === 'menor' ? variacao < 0 : variacao > 0
    efeito = !relevante ? 'estavel' : bom ? 'melhorou' : 'piorou'
  }
  const atinge = (v: number | null) => (o.meta === null || v === null ? null : o.melhor === 'menor' ? v <= o.meta : v >= o.meta)

  // Série semanal para o gráfico (da semana do início do "antes" à do fim do "depois").
  const porSemana = new Map<string, { num: number; den: number }>()
  for (const p of serie) {
    if (p.dia < j.antes.inicio || p.dia > (j.depois.fim >= j.depois.inicio ? j.depois.fim : j.antes.fim) || p.den <= 0) continue
    const s = semanaDe(p.dia), g = porSemana.get(s) ?? { num: 0, den: 0 }
    g.num += p.num; g.den += p.den; porSemana.set(s, g)
  }
  const semanas: Resultado['semanas'] = []
  const ultima = semanaDe(j.depois.fim >= j.depois.inicio ? j.depois.fim : j.antes.fim)
  for (let s = semanaDe(j.antes.inicio); s <= ultima; s = somaDias(s, 7)) {
    const g = porSemana.get(s)
    const lado = s < semanaDe(o.inicioAcao) ? 'antes' : j.carencia && s < semanaDe(j.depois.inicio) ? 'carencia' : 'depois'
    semanas.push({ semana: s, valor: g && g.den > 0 ? arred(g.num / g.den) : null, lado })
  }

  const limpa = ({ diarios: _d, ...p }: Periodo & { diarios: number[] }): Periodo => p
  return {
    antes: limpa(antes), depois: limpa(depois), variacao, variacaoPct, efeito,
    consistente: t !== null && Math.abs(t) >= 2 && (efeito === 'melhorou' || efeito === 'piorou'), t,
    meta: o.meta === null ? null : { valor: o.meta, antes: atinge(antes.valor), depois: atinge(depois.valor) },
    semanas,
  }
}
