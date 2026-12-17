// Avaliações do Google (API do Google Business Profile, v4 accounts.locations.reviews).
// Credenciais no env do backend (nunca no front):
//   GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET  → cliente OAuth do projeto no Google Cloud
//   GOOGLE_REFRESH_TOKEN                     → autorização da conta dona do perfil (escopo business.manage)
//   GOOGLE_ACCOUNT_ID, GOOGLE_LOCATION_ID    → números da conta e do local (só os dígitos)
// O acesso à API precisa ser liberado pelo Google (formulário de acesso às APIs do Business Profile).
//
// Alternativa só com CHAVE DE API (Places API New), quando não há OAuth:
//   GOOGLE_PLACES_API_KEY, GOOGLE_PLACE_ID  → dá a nota geral, o total e só as 5 avaliações "mais relevantes"
//   (sem a resposta da clínica e sem todas as avaliações do período). O OAuth, se configurado, tem prioridade.

export type AvaliacaoGoogle = {
  id: string; autor: string; estrelas: number; comentario: string
  criadaEm: string; atualizadaEm: string; resposta: string | null; respondidaEm: string | null
}
export type ModoGoogle = 'completo' | 'places'
export type ResultadoGoogle = { modo: ModoGoogle; media: number | null; total: number | null; avaliacoes: AvaliacaoGoogle[]; link?: string | null }

const ESTRELAS: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 }

export function googleConfigurado(env: NodeJS.ProcessEnv = process.env) {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GOOGLE_REFRESH_TOKEN
    && /^\d+$/.test(env.GOOGLE_ACCOUNT_ID ?? '') && /^\d+$/.test(env.GOOGLE_LOCATION_ID ?? ''))
}

export function placesConfigurado(env: NodeJS.ProcessEnv = process.env) {
  return Boolean(env.GOOGLE_PLACES_API_KEY && /^[A-Za-z0-9_-]{10,}$/.test(env.GOOGLE_PLACE_ID ?? ''))
}

/** Avaliação traduzida pelo Google vem como "texto traduzido (Translated by Google) … (Original) texto original": fica o original. */
export function textoOriginal(comentario: string | undefined): string {
  const t = (comentario ?? '').trim()
  const m = t.match(/\(Original\)\s*([\s\S]*)$/)
  if (m) return m[1].trim()
  return t.replace(/\s*\(Translated by Google\)[\s\S]*$/, '').trim()
}

type ReviewApi = {
  reviewId?: string; name?: string; reviewer?: { displayName?: string; isAnonymous?: boolean }; starRating?: string; comment?: string
  createTime?: string; updateTime?: string; reviewReply?: { comment?: string; updateTime?: string }
}

export function converterAvaliacao(r: ReviewApi): AvaliacaoGoogle | null {
  const estrelas = ESTRELAS[r.starRating ?? '']
  if (!estrelas || !r.createTime) return null
  return {
    // reviewId é o que a API usa para responder; sem ele, o último trecho do name (accounts/…/reviews/<id>).
    id: r.reviewId ?? r.name?.split('/').pop() ?? `${r.createTime}-${r.reviewer?.displayName ?? ''}`,
    autor: r.reviewer?.isAnonymous ? 'Anônimo' : (r.reviewer?.displayName?.trim() || 'Anônimo'),
    estrelas, comentario: textoOriginal(r.comment),
    criadaEm: r.createTime, atualizadaEm: r.updateTime ?? r.createTime,
    resposta: r.reviewReply?.comment?.trim() || null, respondidaEm: r.reviewReply?.updateTime ?? null,
  }
}

let token: { valor: string; expira: number } | null = null

async function accessToken(env: NodeJS.ProcessEnv, f: typeof fetch) {
  if (token && token.expira > Date.now() + 60_000) return token.valor
  const res = await f('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID!, client_secret: env.GOOGLE_CLIENT_SECRET!, refresh_token: env.GOOGLE_REFRESH_TOKEN!, grant_type: 'refresh_token' }),
    signal: AbortSignal.timeout(15_000),
  })
  const j = await res.json().catch(() => ({})) as { access_token?: string; expires_in?: number; error?: string; error_description?: string }
  if (!res.ok || !j.access_token) {
    // invalid_grant = refresh token revogado/expirado (ex.: app OAuth em modo "teste" expira em 7 dias).
    throw new Error(j.error === 'invalid_grant' ? 'A autorização do Google expirou ou foi revogada. Gere um novo GOOGLE_REFRESH_TOKEN.' : `Falha ao autenticar no Google (${j.error ?? res.status}).`)
  }
  token = { valor: j.access_token, expira: Date.now() + (j.expires_in ?? 3600) * 1000 }
  return token.valor
}

/**
 * Lê as avaliações da mais recente para a mais antiga e para quando chega numa anterior a `desde` (YYYY-MM-DD).
 * Até 120 páginas de 50 (6.000 avaliações) por consulta: cobre 12 meses + o período anterior com folga.
 */
export async function lerAvaliacoesGoogle(desde: string, env: NodeJS.ProcessEnv = process.env, f: typeof fetch = fetch): Promise<ResultadoGoogle> {
  const bearer = await accessToken(env, f)
  const base = `https://mybusiness.googleapis.com/v4/accounts/${env.GOOGLE_ACCOUNT_ID}/locations/${env.GOOGLE_LOCATION_ID}/reviews`
  const avaliacoes: AvaliacaoGoogle[] = []
  let media: number | null = null, total: number | null = null, pagina: string | undefined
  for (let i = 0; i < 120; i++) {
    const qs = new URLSearchParams({ pageSize: '50', orderBy: 'updateTime desc', ...(pagina ? { pageToken: pagina } : {}) })
    const res = await f(`${base}?${qs}`, { headers: { Authorization: `Bearer ${bearer}` }, signal: AbortSignal.timeout(20_000) })
    const j = await res.json().catch(() => ({})) as { reviews?: ReviewApi[]; averageRating?: number; totalReviewCount?: number; nextPageToken?: string; error?: { message?: string; status?: string } }
    if (!res.ok) {
      if (res.status === 401) token = null
      const motivo = res.status === 403 ? 'acesso negado — confira se o Google liberou a API do Business Profile para o projeto e se a conta autorizada administra o perfil'
        : res.status === 404 ? 'conta ou local não encontrado — confira GOOGLE_ACCOUNT_ID e GOOGLE_LOCATION_ID'
        : res.status === 429 ? 'limite de consultas da API atingido — tente mais tarde'
        : (j.error?.message ?? `erro ${res.status}`)
      throw new Error(`Google: ${motivo}.`)
    }
    if (i === 0) { media = typeof j.averageRating === 'number' ? j.averageRating : null; total = typeof j.totalReviewCount === 'number' ? j.totalReviewCount : null }
    let chegouNoInicio = false
    for (const r of j.reviews ?? []) {
      const a = converterAvaliacao(r)
      if (!a) continue
      // Ordem por atualização: se a atualização é anterior ao início, a criação também é, e as próximas também.
      if (a.atualizadaEm.slice(0, 10) < desde) { chegouNoInicio = true; break }
      avaliacoes.push(a)
    }
    if (chegouNoInicio || !j.nextPageToken) break
    pagina = j.nextPageToken
  }
  return { modo: 'completo', media, total, avaliacoes }
}

type PlaceApi = {
  rating?: number; userRatingCount?: number; googleMapsUri?: string
  reviews?: Array<{ name?: string; rating?: number; text?: { text?: string }; originalText?: { text?: string }; authorAttribution?: { displayName?: string }; publishTime?: string }>
  error?: { message?: string; status?: string }
}

/**
 * Places API (New) com chave de API: nota geral, total e as até 5 avaliações que o Google considera mais relevantes.
 * O campo "reviews" é cobrado como SKU Enterprise + Atmosphere: por isso a rota guarda o resultado por horas.
 */
export async function lerResumoPlaces(env: NodeJS.ProcessEnv = process.env, f: typeof fetch = fetch): Promise<ResultadoGoogle> {
  const url = `https://places.googleapis.com/v1/places/${encodeURIComponent(env.GOOGLE_PLACE_ID ?? '')}?languageCode=pt-BR`
  let res: Response
  try {
    res = await f(url, { headers: { 'X-Goog-Api-Key': env.GOOGLE_PLACES_API_KEY ?? '', 'X-Goog-FieldMask': 'rating,userRatingCount,googleMapsUri,reviews' }, signal: AbortSignal.timeout(20_000) })
  } catch { throw new Error('Google: sem conexão com a Places API.') }
  const j = await res.json().catch(() => ({})) as PlaceApi
  if (!res.ok) {
    const motivo = res.status === 403 ? 'chave de API recusada — ative a "Places API (New)" no projeto do Google Cloud e confira as restrições da chave (IP do servidor / APIs permitidas)'
      : res.status === 404 || (res.status === 400 && /place id|not found|invalid/i.test(j.error?.message ?? '')) ? 'local não encontrado — confira GOOGLE_PLACE_ID'
      : res.status === 429 ? 'limite de consultas da API atingido — tente mais tarde'
      : (j.error?.message ?? `erro ${res.status}`)
    throw new Error(`Google: ${motivo}.`)
  }
  const avaliacoes: AvaliacaoGoogle[] = []
  for (const r of j.reviews ?? []) {
    const estrelas = Math.round(Number(r.rating))
    if (!(estrelas >= 1 && estrelas <= 5) || !r.publishTime) continue
    avaliacoes.push({
      id: r.name ?? `${r.publishTime}-${r.authorAttribution?.displayName ?? ''}`,
      autor: r.authorAttribution?.displayName?.trim() || 'Anônimo', estrelas,
      comentario: (r.originalText?.text ?? r.text?.text ?? '').trim(),
      criadaEm: r.publishTime, atualizadaEm: r.publishTime, resposta: null, respondidaEm: null,
    })
  }
  return {
    modo: 'places', media: typeof j.rating === 'number' ? j.rating : null, total: typeof j.userRatingCount === 'number' ? j.userRatingCount : null,
    avaliacoes, link: typeof j.googleMapsUri === 'string' && j.googleMapsUri.startsWith('https://') ? j.googleMapsUri : null,
  }
}

// ---------------- Responder avaliações (só no modo completo, OAuth com escopo business.manage) ----------------

/** Id da avaliação aceito na URL da API (o reviewId do Google: letras, números, _ e -). */
export const idAvaliacaoValido = (id: string) => /^[A-Za-z0-9_-]{5,300}$/.test(id)
export const LIMITE_RESPOSTA = 4096

async function pedirResposta(reviewId: string, metodo: 'PUT' | 'DELETE', texto: string | null, env: NodeJS.ProcessEnv, f: typeof fetch) {
  if (!googleConfigurado(env)) throw new Error('Responder pelo sistema precisa do acesso completo do Google Business Profile (OAuth).')
  if (!idAvaliacaoValido(reviewId)) throw new Error('Avaliação inválida.')
  const bearer = await accessToken(env, f)
  const url = `https://mybusiness.googleapis.com/v4/accounts/${env.GOOGLE_ACCOUNT_ID}/locations/${env.GOOGLE_LOCATION_ID}/reviews/${reviewId}/reply`
  let res: Response
  try {
    res = await f(url, {
      method: metodo, headers: { Authorization: `Bearer ${bearer}`, ...(texto !== null ? { 'Content-Type': 'application/json' } : {}) },
      ...(texto !== null ? { body: JSON.stringify({ comment: texto }) } : {}), signal: AbortSignal.timeout(20_000),
    })
  } catch { throw new Error('Google: sem conexão para publicar a resposta.') }
  const j = await res.json().catch(() => ({})) as { comment?: string; updateTime?: string; error?: { message?: string } }
  if (!res.ok) {
    if (res.status === 401) token = null
    const motivo = res.status === 403 ? 'acesso negado — a conta autorizada precisa ser proprietária ou administradora do perfil'
      : res.status === 404 ? 'avaliação não encontrada (pode ter sido apagada pelo autor)'
      : res.status === 429 ? 'limite de consultas da API atingido — tente mais tarde'
      : (j.error?.message ?? `erro ${res.status}`)
    throw new Error(`Google: ${motivo}.`)
  }
  return j
}

/** Publica (ou substitui) a resposta da clínica. Fica pública na hora no Google Maps e na Pesquisa. */
export async function responderAvaliacao(reviewId: string, texto: string, env: NodeJS.ProcessEnv = process.env, f: typeof fetch = fetch) {
  const t = texto.trim()
  if (!t || t.length > LIMITE_RESPOSTA) throw new Error(`A resposta deve ter de 1 a ${LIMITE_RESPOSTA} caracteres.`)
  const j = await pedirResposta(reviewId, 'PUT', t, env, f)
  return { resposta: j.comment?.trim() || t, respondidaEm: j.updateTime ?? new Date().toISOString() }
}

export async function apagarResposta(reviewId: string, env: NodeJS.ProcessEnv = process.env, f: typeof fetch = fetch) {
  await pedirResposta(reviewId, 'DELETE', null, env, f)
}

/** Para os testes: esquece o token em memória. */
export function _limparToken() { token = null }
