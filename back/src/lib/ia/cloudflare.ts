// Cliente da Cloudflare Workers AI. Só faz chamadas de SAÍDA (HTTPS para api.cloudflare.com): nenhuma porta
// ou túnel é aberto para a aplicação. Fica desligado enquanto CF_ACCOUNT_ID e CF_AI_TOKEN não estiverem no
// ambiente do back. Usa o endpoint compatível com OpenAI (chat com "tools").

export type MensagemIA =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: ChamadaFerramenta[] }
  | { role: 'tool'; tool_call_id: string; content: string }
export type ChamadaFerramenta = { id: string; type: 'function'; function: { name: string; arguments: string } }
export type DefinicaoFerramenta = { type: 'function'; function: { name: string; description: string; parameters: Record<string, unknown> } }
export type RespostaChat = { texto: string | null; chamadas: ChamadaFerramenta[] }
export type FuncaoChat = (mensagens: MensagemIA[], ferramentas: DefinicaoFerramenta[], sinal: AbortSignal) => Promise<RespostaChat>

export const MODELO_PADRAO = '@cf/meta/llama-3.3-70b-instruct-fp8-fast'

export function configIA() {
  const conta = process.env.CF_ACCOUNT_ID?.trim() ?? ''
  const token = process.env.CF_AI_TOKEN?.trim() ?? ''
  const modelo = process.env.CF_AI_MODEL?.trim() || MODELO_PADRAO
  const ativa = /^[a-f0-9]{32}$/i.test(conta) && token.length >= 20 && process.env.AJUDA_IA_NUVEM !== '0'
  return { ativa, conta, token, modelo }
}

/** Algumas versões do Llama devolvem a chamada como JSON no texto em vez de "tool_calls". */
export function chamadaNoTexto(texto: string | null, nomes: string[]): ChamadaFerramenta[] {
  if (!texto) return []
  const bruto = texto.trim().replace(/^```(?:json)?\s*|\s*```$/g, '').replace(/^<\|python_tag\|>/, '')
  if (!bruto.startsWith('{') && !bruto.startsWith('[')) return []
  try {
    const j = JSON.parse(bruto) as unknown
    const lista = Array.isArray(j) ? j : [j]
    const chamadas = lista.map((c, i) => {
      const o = c as { name?: unknown; parameters?: unknown; arguments?: unknown }
      if (typeof o.name !== 'string' || !nomes.includes(o.name)) return null
      const args = o.parameters ?? o.arguments ?? {}
      return { id: `texto_${i}`, type: 'function' as const, function: { name: o.name, arguments: typeof args === 'string' ? args : JSON.stringify(args) } }
    })
    return chamadas.every(Boolean) ? (chamadas as ChamadaFerramenta[]) : []
  } catch { return [] }
}

/** A Workers AI valida o corpo com um schema estrito: todo "content" precisa ser texto (null é rejeitado com
 *  "Type mismatch of '/messages/N/content'"), inclusive na mensagem do assistente que só pediu ferramentas. */
export function paraCloudflare(mensagens: MensagemIA[]) {
  return mensagens.map(m => {
    if (m.role === 'assistant') {
      return {
        role: 'assistant', content: m.content ?? '',
        ...(m.tool_calls?.length ? { tool_calls: m.tool_calls.map(c => ({ id: c.id, type: 'function', function: { name: c.function.name, arguments: c.function.arguments || '{}' } })) } : {}),
      }
    }
    if (m.role === 'tool') return { role: 'tool', tool_call_id: m.tool_call_id, content: String(m.content ?? '') }
    return { role: m.role, content: String(m.content ?? '') }
  })
}

export const chatCloudflare: FuncaoChat = async (mensagens, ferramentas, sinal) => {
  const cfg = configIA()
  if (!cfg.ativa) throw new Error('IA na nuvem não configurada.')
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${cfg.conta}/ai/v1/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: cfg.modelo, messages: paraCloudflare(mensagens), ...(ferramentas.length ? { tools: ferramentas, tool_choice: 'auto' } : {}), temperature: 0.1, max_tokens: 700 }),
    signal: sinal,
  })
  const corpo = await res.json().catch(() => null) as {
    choices?: Array<{ message?: { content?: string | null; tool_calls?: ChamadaFerramenta[] } }>
    errors?: Array<{ message?: string }>; error?: { message?: string } | string
  } | null
  if (!res.ok || !corpo) {
    const msg = corpo?.errors?.[0]?.message ?? (typeof corpo?.error === 'string' ? corpo.error : corpo?.error?.message) ?? `HTTP ${res.status}`
    throw new Error(`Cloudflare Workers AI: ${msg}`)
  }
  const m = corpo.choices?.[0]?.message
  const nomes = ferramentas.map(f => f.function.name)
  const chamadas = (m?.tool_calls ?? []).filter(c => c?.function?.name && nomes.includes(c.function.name))
    .map((c, i) => ({ id: c.id || `chamada_${i}`, type: 'function' as const, function: { name: c.function.name, arguments: c.function.arguments || '{}' } }))
  if (chamadas.length) return { texto: m?.content ?? null, chamadas }
  const doTexto = chamadaNoTexto(m?.content ?? null, nomes)
  return doTexto.length ? { texto: null, chamadas: doTexto } : { texto: m?.content ?? null, chamadas: [] }
}

/** Texto simples, sem ferramentas (ex.: rascunho de resposta a uma avaliação). */
export async function textoCloudflare(mensagens: MensagemIA[], sinal: AbortSignal, maxTokens = 400, temperatura = 0.4): Promise<string> {
  const cfg = configIA()
  if (!cfg.ativa) throw new Error('IA na nuvem não configurada.')
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${cfg.conta}/ai/v1/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: cfg.modelo, messages: paraCloudflare(mensagens), temperature: temperatura, max_tokens: maxTokens }),
    signal: sinal,
  })
  const corpo = await res.json().catch(() => null) as { choices?: Array<{ message?: { content?: string | null } }>; errors?: Array<{ message?: string }> } | null
  if (!res.ok || !corpo) throw new Error(`Cloudflare Workers AI: ${corpo?.errors?.[0]?.message ?? `HTTP ${res.status}`}`)
  return (corpo.choices?.[0]?.message?.content ?? '').trim()
}

/** Converte um documento (PDF, imagem, Word...) em texto/markdown pela Cloudflare (endpoint tomarkdown).
 *  Imagens são descritas por um modelo de visão da própria Cloudflare. */
export async function documentoParaTexto(arquivo: Buffer, nome: string, tipo: string, sinal: AbortSignal): Promise<string> {
  const cfg = configIA()
  if (!cfg.ativa) throw new Error('IA na nuvem não configurada.')
  const form = new FormData()
  form.append('files', new Blob([new Uint8Array(arquivo)], { type: tipo }), nome)
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${cfg.conta}/ai/tomarkdown`, {
    method: 'POST', headers: { Authorization: `Bearer ${cfg.token}` }, body: form, signal: sinal,
  })
  const corpo = await res.json().catch(() => null) as { result?: unknown; errors?: Array<{ message?: string }> } | null
  if (!res.ok || !corpo) throw new Error(`Cloudflare (conversão do documento): ${corpo?.errors?.[0]?.message ?? `HTTP ${res.status}`}`)
  const lista = (Array.isArray(corpo.result) ? corpo.result : [corpo.result]) as Array<{ data?: unknown; error?: unknown } | null>
  const texto = lista.map(r => (typeof r?.data === 'string' ? r.data : '')).join('\n').trim()
  if (!texto) {
    const e = lista.find(r => r?.error)?.error
    throw new Error(typeof e === 'string' ? `Não foi possível ler o documento: ${e}` : 'O documento não tem texto legível.')
  }
  return texto
}
