import { createSign } from 'node:crypto'

// Respostas de um Google Forms (API do Google Forms), como fonte separada no dashboard de NPS.
//   GOOGLE_FORM_ID  → o código do formulário na URL de edição: docs.google.com/forms/d/<ID>/edit
// A "Google Forms API" precisa estar ativada no projeto. Duas formas de acesso:
//   1) OAuth (recomendado, sem chave para baixar): o mesmo GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET das avaliações e
//      um refresh token autorizado TAMBÉM com os escopos do Forms (forms.body.readonly e forms.responses.readonly).
//      Usa GOOGLE_FORMS_REFRESH_TOKEN se existir; senão, o próprio GOOGLE_REFRESH_TOKEN. A conta que autorizou
//      precisa ser dona ou editora do formulário.
//   2) Conta de serviço (tem prioridade se configurada): GOOGLE_SA_EMAIL ("client_email" do JSON) e
//      GOOGLE_SA_PRIVATE_KEY ("private_key", entre aspas, com os \n); o formulário precisa ser compartilhado com ela.
// As perguntas são achadas sozinhas (nota = pergunta de escala; setor = múltipla escolha com "setor" no
// título; comentário = parágrafo). Se o formulário for diferente, informe parte do título da pergunta:
//   GOOGLE_FORM_PERGUNTA_NOTA, GOOGLE_FORM_PERGUNTA_SETOR, GOOGLE_FORM_PERGUNTA_COMENTARIO

export type Classe = 'promotor' | 'neutro' | 'detrator'
export type RespostaForms = { id: string; nota: number; classe: Classe; setor: string; comentario: string; criadaEm: string }
export type ResultadoForms = { titulo: string; escala: { min: number; max: number }; respostas: RespostaForms[] }

const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const ESCOPOS = 'https://www.googleapis.com/auth/forms.body.readonly https://www.googleapis.com/auth/forms.responses.readonly'

type Acesso = 'conta-servico' | 'oauth'
function acesso(env: NodeJS.ProcessEnv): Acesso | null {
  if (env.GOOGLE_SA_EMAIL && env.GOOGLE_SA_PRIVATE_KEY) return 'conta-servico'
  if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && (env.GOOGLE_FORMS_REFRESH_TOKEN || env.GOOGLE_REFRESH_TOKEN)) return 'oauth'
  return null
}

export function formsConfigurado(env: NodeJS.ProcessEnv = process.env) {
  return Boolean(acesso(env) && /^[A-Za-z0-9_-]{20,}$/.test(env.GOOGLE_FORM_ID ?? ''))
}

/**
 * Promotor / neutro / detrator conforme a escala da pergunta:
 *   até 10 (0–10 ou 1–10): regra padrão do NPS, 9–10 / 7–8 / 0–6;
 *   até 5 (1–5): como estrelas, 5 / 4 / 1–3;
 *   outra escala: proporcional (topo 10% promotor, de 70% a 90% neutro).
 */
export function classificar(nota: number, min: number, max: number): Classe {
  if (max === 10) return nota >= 9 ? 'promotor' : nota >= 7 ? 'neutro' : 'detrator'
  if (max === 5) return nota >= 5 ? 'promotor' : nota === 4 ? 'neutro' : 'detrator'
  const p = max > min ? (nota - min) / (max - min) : 0
  return p >= 0.9 ? 'promotor' : p >= 0.7 ? 'neutro' : 'detrator'
}

type PerguntaApi = { questionId?: string; scaleQuestion?: { low?: number; high?: number }; ratingQuestion?: { ratingScaleLevel?: number }; choiceQuestion?: { type?: string }; textQuestion?: { paragraph?: boolean } }
type ItemApi = { title?: string; questionItem?: { question?: PerguntaApi } }
export type Mapa = { nota: { id: string; titulo: string; min: number; max: number } | null; setor: string | null; comentario: string | null }

const sem = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Acha as perguntas de nota, setor e comentário no formulário. */
export function mapearPerguntas(items: ItemApi[], env: NodeJS.ProcessEnv = process.env): Mapa {
  const perguntas = items.flatMap(i => (i.questionItem?.question?.questionId ? [{ titulo: (i.title ?? '').trim(), q: i.questionItem.question }] : []))
  const porTitulo = (trecho: string | undefined) => (trecho?.trim() ? perguntas.find(p => sem(p.titulo).includes(sem(trecho.trim()))) : undefined)
  const escala = (q: PerguntaApi) => (q.scaleQuestion ? { min: q.scaleQuestion.low ?? 0, max: q.scaleQuestion.high ?? 0 } : q.ratingQuestion ? { min: 1, max: q.ratingQuestion.ratingScaleLevel ?? 5 } : null)

  const escalas = perguntas.filter(p => escala(p.q)?.max)
  const nota = porTitulo(env.GOOGLE_FORM_PERGUNTA_NOTA)
    ?? escalas.find(p => /recomend/.test(sem(p.titulo)))
    ?? [...escalas].sort((a, b) => (escala(b.q)!.max - escala(a.q)!.max))[0]
  const e = nota ? escala(nota.q) : null

  const setor = porTitulo(env.GOOGLE_FORM_PERGUNTA_SETOR)
    ?? perguntas.find(p => p.q.choiceQuestion && /setor|area|unidade|departamento|servico|exame/.test(sem(p.titulo)))
  const paragrafos = perguntas.filter(p => p.q.textQuestion)
  const comentario = porTitulo(env.GOOGLE_FORM_PERGUNTA_COMENTARIO)
    ?? paragrafos.find(p => p.q.textQuestion?.paragraph && /coment|motiv|sugest|observ|conte|porque|por que/.test(sem(p.titulo)))
    ?? paragrafos.find(p => p.q.textQuestion?.paragraph)
    ?? paragrafos.find(p => /coment|motiv|sugest|observ/.test(sem(p.titulo)))

  return {
    nota: nota && e && e.max > e.min ? { id: nota.q.questionId!, titulo: nota.titulo, min: e.min, max: e.max } : null,
    setor: setor?.q.questionId ?? null,
    comentario: comentario?.q.questionId ?? null,
  }
}

type RespostaApi = { responseId?: string; createTime?: string; lastSubmittedTime?: string; answers?: Record<string, { textAnswers?: { answers?: Array<{ value?: string }> } }> }

const valor = (r: RespostaApi, id: string | null) => (id ? (r.answers?.[id]?.textAnswers?.answers ?? []).map(a => (a.value ?? '').trim()).filter(Boolean).join(', ') : '')

export function converterRespostas(respostas: RespostaApi[], mapa: Mapa): RespostaForms[] {
  if (!mapa.nota) return []
  const { id, min, max } = mapa.nota
  return respostas.flatMap(r => {
    const nota = Number(valor(r, id))
    const criadaEm = r.createTime ?? r.lastSubmittedTime
    if (!criadaEm || !Number.isFinite(nota) || valor(r, id) === '' || nota < min || nota > max) return []
    return [{ id: r.responseId ?? criadaEm, nota, classe: classificar(nota, min, max), setor: valor(r, mapa.setor) || 'Sem setor', comentario: valor(r, mapa.comentario), criadaEm }]
  })
}

let token: { valor: string; expira: number; dono: string } | null = null

async function pedirToken(corpo: URLSearchParams, f: typeof fetch) {
  let res: Response
  try {
    res = await f(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: corpo, signal: AbortSignal.timeout(15_000) })
  } catch { throw new Error('Google Forms: sem conexão com o Google.') }
  return { res, j: await res.json().catch(() => ({})) as { access_token?: string; expires_in?: number; error?: string } }
}

/** Refresh token OAuth (o mesmo cliente das avaliações do Google), sem chave de conta de serviço. */
async function tokenOAuth(env: NodeJS.ProcessEnv, f: typeof fetch) {
  const refresh = env.GOOGLE_FORMS_REFRESH_TOKEN || env.GOOGLE_REFRESH_TOKEN || ''
  const dono = `oauth:${refresh.slice(-12)}`
  if (token && token.dono === dono && token.expira > Date.now() + 60_000) return token.valor
  const { res, j } = await pedirToken(new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID!, client_secret: env.GOOGLE_CLIENT_SECRET!, refresh_token: refresh, grant_type: 'refresh_token' }), f)
  if (!res.ok || !j.access_token) {
    throw new Error(j.error === 'invalid_grant'
      ? 'Google Forms: a autorização expirou ou foi revogada — gere um novo refresh token no OAuth Playground.'
      : `Google Forms: falha ao autenticar (${j.error ?? res.status}).`)
  }
  token = { valor: j.access_token, expira: Date.now() + (j.expires_in ?? 3600) * 1000, dono }
  return token.valor
}

async function tokenContaServico(env: NodeJS.ProcessEnv, f: typeof fetch) {
  const dono = `sa:${env.GOOGLE_SA_EMAIL ?? ''}`
  if (token && token.dono === dono && token.expira > Date.now() + 60_000) return token.valor
  const agora = Math.floor(Date.now() / 1000)
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
  const corpo = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: env.GOOGLE_SA_EMAIL, scope: ESCOPOS, aud: TOKEN_URL, iat: agora, exp: agora + 3600 })}`
  let assinatura: string
  try {
    // No .env a chave costuma vir com "\n" escrito: vira quebra de linha de verdade.
    // Algumas versões do Docker Compose deixam as aspas do .env no valor: tira aspas das pontas também.
    const chave = (env.GOOGLE_SA_PRIVATE_KEY ?? '').trim().replace(/^(["'])([\s\S]*)\1$/, '$2').replace(/\\n/g, '\n')
    assinatura = createSign('RSA-SHA256').update(corpo).sign(chave, 'base64url')
  } catch {
    throw new Error('Google Forms: GOOGLE_SA_PRIVATE_KEY inválida — copie o campo "private_key" do arquivo JSON da conta de serviço, entre aspas.')
  }
  const { res, j } = await pedirToken(new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${corpo}.${assinatura}` }), f)
  if (!res.ok || !j.access_token) {
    throw new Error(j.error === 'invalid_grant'
      ? 'Google Forms: a conta de serviço foi recusada — confira GOOGLE_SA_EMAIL, a chave (pode ter sido apagada no Google Cloud) e o relógio do servidor.'
      : `Google Forms: falha ao autenticar (${j.error ?? res.status}).`)
  }
  token = { valor: j.access_token, expira: Date.now() + (j.expires_in ?? 3600) * 1000, dono }
  return token.valor
}

async function pedir<T>(url: string, bearer: string, f: typeof fetch, modo: Acesso): Promise<T> {
  let res: Response
  try { res = await f(url, { headers: { Authorization: `Bearer ${bearer}` }, signal: AbortSignal.timeout(20_000) }) }
  catch { throw new Error('Google Forms: sem conexão com o Google.') }
  const j = await res.json().catch(() => ({})) as T & { error?: { message?: string } }
  if (!res.ok) {
    if (res.status === 401) token = null
    const msg = j.error?.message ?? ''
    const motivo = res.status === 403 && /scope/i.test(msg) ? 'o refresh token não tem permissão do Forms — gere outro no OAuth Playground marcando também forms.body.readonly e forms.responses.readonly'
      : res.status === 403 && /has not been used|is disabled|SERVICE_DISABLED/i.test(msg) ? 'a "Google Forms API" não está ativada no projeto do Google Cloud'
      : res.status === 403 ? (modo === 'oauth'
          ? 'sem acesso ao formulário — a conta Google que autorizou precisa ser dona ou editora dele (e a "Google Forms API" precisa estar ativada)'
          : 'sem acesso ao formulário — compartilhe-o com o e-mail da conta de serviço (GOOGLE_SA_EMAIL) e ative a "Google Forms API" no projeto')
      : res.status === 404 ? 'formulário não encontrado — confira GOOGLE_FORM_ID (o código entre /d/ e /edit na URL de edição)'
      : res.status === 429 ? 'limite de consultas da API atingido — tente mais tarde'
      : (j.error?.message ?? `erro ${res.status}`)
    throw new Error(`Google Forms: ${motivo}.`)
  }
  return j
}

/** Lê o formulário e as respostas enviadas a partir de `desde` (AAAA-MM-DD, dia de São Paulo). */
export async function lerRespostasForms(desde: string, env: NodeJS.ProcessEnv = process.env, f: typeof fetch = fetch): Promise<ResultadoForms> {
  const modo = acesso(env) ?? 'oauth'
  const bearer = modo === 'conta-servico' ? await tokenContaServico(env, f) : await tokenOAuth(env, f)
  const base = `https://forms.googleapis.com/v1/forms/${env.GOOGLE_FORM_ID}`
  const form = await pedir<{ info?: { title?: string; documentTitle?: string }; items?: ItemApi[] }>(base, bearer, f, modo)
  const mapa = mapearPerguntas(form.items ?? [], env)
  if (!mapa.nota) throw new Error('Google Forms: não achei a pergunta de nota (escala ou classificação) — defina GOOGLE_FORM_PERGUNTA_NOTA com parte do título da pergunta.')

  const brutas: RespostaApi[] = []
  let pagina: string | undefined
  // São Paulo não tem horário de verão desde 2019: o dia começa às 03:00 UTC.
  const filtro = `timestamp >= ${desde}T03:00:00Z`
  for (let i = 0; i < 20; i++) {
    const qs = new URLSearchParams({ pageSize: '5000', filter: filtro, ...(pagina ? { pageToken: pagina } : {}) })
    const j = await pedir<{ responses?: RespostaApi[]; nextPageToken?: string }>(`${base}/responses?${qs}`, bearer, f, modo)
    brutas.push(...(j.responses ?? []))
    if (!j.nextPageToken) break
    pagina = j.nextPageToken
  }
  return { titulo: form.info?.title?.trim() || form.info?.documentTitle?.trim() || 'Google Forms', escala: { min: mapa.nota.min, max: mapa.nota.max }, respostas: converterRespostas(brutas, mapa) }
}

/** Para os testes: esquece o token em memória. */
export function _limparTokenForms() { token = null }
