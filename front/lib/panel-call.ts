export type PanelCall = {
  id: string
  name: string
  guicheNumero: string
  guicheNome: string
  recepcao: string
  calledAt: string
  fullName?: string
  modalidade?: string
  localizacao?: string
  cdModalidade?: number   // código da modalidade (avisos da modalidade)
}

/** Keep call identity and display fields together when TCP and TTS arrive separately. */
export function parsePanelCall(value: unknown): PanelCall | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const input = value as Record<string, unknown>
  const limits = {
    id: 100,
    name: 200,
    guicheNumero: 30,
    guicheNome: 200,
    recepcao: 200,
    calledAt: 100,
  }
  const result = {} as PanelCall
  for (const key of Object.keys(limits) as (keyof typeof limits)[]) {
    const field = input[key]
    if (typeof field !== 'string' || field.length > limits[key]) return null
    result[key] = field.trim()
  }
  if (!result.id || !result.name) return null
  for (const key of ['fullName', 'modalidade', 'localizacao'] as const) {
    if (input[key] === undefined) continue
    if (typeof input[key] !== 'string' || input[key].length > 200) return null
    result[key] = input[key].trim()
  }
  if (input.cdModalidade !== undefined && input.cdModalidade !== null) {
    if (typeof input.cdModalidade !== 'number' || !Number.isInteger(input.cdModalidade) || input.cdModalidade <= 0) return null
    result.cdModalidade = input.cdModalidade
  }
  return result
}

const normalizar = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/** Linha abaixo do guichê no painel (localização ou recepção). Omitida quando o nome do guichê já a contém,
 * ex.: guichê "Recepção 1 Térreo - Guichê 1" com recepção "Recepção 1". */
export function localDoChamado(call: Pick<PanelCall, 'guicheNome' | 'recepcao' | 'localizacao'>): string | null {
  const local = (call.localizacao || call.recepcao || '').trim()
  if (!local) return null
  const nome = normalizar(call.guicheNome || '')
  const alvo = normalizar(local)
  return alvo && ` ${nome} `.includes(` ${alvo} `) ? null : local
}
