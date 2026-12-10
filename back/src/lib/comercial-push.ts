import crypto from 'node:crypto'
import fs from 'node:fs'
import { PrismaLog } from '../../config/prismalog'
import { garantirTabelas as garantirTabelasVisitas } from './comercial-dados'

// Notificações do app do Comercial (Firebase Cloud Messaging, API HTTP v1).
//   comercial_dispositivos - celulares registrados (token do FCM) por usuário.
//   comercial_lembretes    - lembretes já enviados (um por visita, tipo e horário da visita;
//                            se a visita for remarcada, os lembretes voltam a valer).
// Configuração (servidor): FIREBASE_SERVICE_ACCOUNT_FILE = caminho do JSON da conta de serviço,
// ou FIREBASE_SERVICE_ACCOUNT = o JSON (texto ou base64). Sem isso, nada é enviado.

let prontas = false
async function garantirTabelas() {
  if (prontas) return
  await PrismaLog.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS comercial_dispositivos (
    token TEXT PRIMARY KEY, username TEXT NOT NULL, plataforma TEXT NOT NULL DEFAULT 'android',
    criado_em TIMESTAMPTZ NOT NULL DEFAULT now(), visto_em TIMESTAMPTZ NOT NULL DEFAULT now())`)
  await PrismaLog.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS comercial_dispositivos_user ON comercial_dispositivos (username)`)
  await PrismaLog.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS comercial_lembretes (
    visita_id INT NOT NULL, tipo TEXT NOT NULL, inicio TIMESTAMPTZ NOT NULL, enviado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (visita_id, tipo, inicio))`)
  prontas = true
}

export async function registrarDispositivo(token: string, username: string, plataforma: string) {
  await garantirTabelas()
  await PrismaLog.$executeRaw`
    INSERT INTO comercial_dispositivos (token, username, plataforma) VALUES (${token}, ${username}, ${plataforma})
    ON CONFLICT (token) DO UPDATE SET username = EXCLUDED.username, plataforma = EXCLUDED.plataforma, visto_em = now()`
}

export async function removerDispositivo(token: string) {
  await garantirTabelas()
  await PrismaLog.$executeRaw`DELETE FROM comercial_dispositivos WHERE token = ${token}`
}

async function tokensDe(username: string) {
  await garantirTabelas()
  const r = await PrismaLog.$queryRaw<Array<{ token: string }>>`SELECT token FROM comercial_dispositivos WHERE username = ${username}`
  return r.map(x => x.token)
}

// ---------------- Quando avisar ----------------

export type TipoLembrete = 'vespera' | 'proxima' | 'resultado'
const MIN = 60_000
/** Janelas (sem sobreposição): até 24 h antes; até 1 h antes; de 30 min a 24 h depois do fim, se continuar "agendada". */
export function lembreteDevido(v: { inicio: string; duracaoMin: number }, agora: number): TipoLembrete | null {
  const ini = Date.parse(v.inicio)
  const falta = ini - agora
  if (falta > 60 * MIN && falta <= 24 * 60 * MIN) return 'vespera'
  if (falta > 0 && falta <= 60 * MIN) return 'proxima'
  const fim = ini + v.duracaoMin * MIN
  if (agora >= fim + 30 * MIN && agora < fim + 24 * 60 * MIN) return 'resultado'
  return null
}

const TZ = 'America/Sao_Paulo'
const diaBr = (t: number) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(t))
const horaBr = (t: number) => new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(new Date(t))

export function textoLembrete(tipo: TipoLembrete, v: { inicio: string; medicoNome: string; local: string | null }, agora: number) {
  const ini = Date.parse(v.inicio)
  const onde = v.local ? ` - ${v.local}` : ''
  if (tipo === 'vespera') {
    const quando = diaBr(ini) === diaBr(agora) ? 'hoje' : 'amanhã'
    return { titulo: `Visita ${quando} às ${horaBr(ini)}`, corpo: `${v.medicoNome}${onde}` }
  }
  if (tipo === 'proxima') {
    const min = Math.max(1, Math.round((ini - agora) / MIN))
    return { titulo: `Visita em ${min} min (${horaBr(ini)})`, corpo: `${v.medicoNome}${onde}` }
  }
  return { titulo: 'Como foi a visita?', corpo: `Registre o resultado da visita a ${v.medicoNome}.` }
}

// ---------------- Firebase ----------------

type ContaServico = { project_id: string; client_email: string; private_key: string; token_uri?: string }
let conta: ContaServico | null | undefined
function lerConta(): ContaServico | null {
  if (conta !== undefined) return conta
  conta = null
  try {
    const arquivo = process.env.FIREBASE_SERVICE_ACCOUNT_FILE
    let texto = arquivo ? fs.readFileSync(arquivo, 'utf8') : process.env.FIREBASE_SERVICE_ACCOUNT ?? ''
    texto = texto.trim()
    if (texto && !texto.startsWith('{')) texto = Buffer.from(texto, 'base64').toString('utf8')
    if (texto) {
      const j = JSON.parse(texto) as ContaServico
      if (j.project_id && j.client_email && j.private_key) conta = j
    }
  } catch { conta = null }
  return conta
}
export const pushConfigurado = () => Boolean(lerConta())

const b64url = (b: Buffer | string) => Buffer.from(b).toString('base64url')
let acesso: { token: string; expira: number } | null = null
async function tokenAcesso(c: ContaServico) {
  if (acesso && acesso.expira > Date.now() + 60_000) return acesso.token
  const uri = c.token_uri ?? 'https://oauth2.googleapis.com/token'
  const agora = Math.floor(Date.now() / 1000)
  const cab = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const corpo = b64url(JSON.stringify({ iss: c.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: uri, iat: agora, exp: agora + 3600 }))
  const assinatura = crypto.sign('RSA-SHA256', Buffer.from(`${cab}.${corpo}`), c.private_key)
  const r = await fetch(uri, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${cab}.${corpo}.${b64url(assinatura)}` }),
    signal: AbortSignal.timeout(15_000),
  })
  if (!r.ok) throw new Error(`Firebase: falha na autenticação (${r.status})`)
  const j = await r.json() as { access_token: string; expires_in: number }
  acesso = { token: j.access_token, expira: Date.now() + j.expires_in * 1000 }
  return acesso.token
}

export type Mensagem = { titulo: string; corpo: string; url: string }
/** Envia para todos os celulares do usuário. Tokens que o Firebase recusa como inválidos são apagados. */
export async function enviarPara(username: string, m: Mensagem) {
  const c = lerConta()
  if (!c) return { enviados: 0, configurado: false }
  const tokens = await tokensDe(username)
  if (!tokens.length) return { enviados: 0, configurado: true }
  const bearer = await tokenAcesso(c)
  let enviados = 0
  for (const token of tokens) {
    const r = await fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(c.project_id)}/messages:send`, {
      method: 'POST', headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: {
        token, notification: { title: m.titulo, body: m.corpo }, data: { url: m.url },
        android: { priority: 'high', notification: { channel_id: 'visitas', sound: 'default' } },
      } }),
      signal: AbortSignal.timeout(15_000),
    }).catch(() => null)
    if (r?.ok) { enviados++; continue }
    const texto = r ? await r.text().catch(() => '') : ''
    if (r && (r.status === 404 || /UNREGISTERED|registration-token-not-registered|INVALID_ARGUMENT.*token/i.test(texto))) await removerDispositivo(token)
  }
  return { enviados, configurado: true }
}

// ---------------- Rotina de lembretes ----------------

type LinhaVisita = { id: number; responsavel: string; inicio: Date; duracao_min: number; medico_nome: string; local: string | null }

/** Verifica as visitas "agendadas" e envia o lembrete devido de cada uma (uma única vez). */
export async function rodarLembretes(agora = Date.now()) {
  if (!lerConta()) return 0
  await garantirTabelasVisitas()
  await garantirTabelas()
  const visitas = await PrismaLog.$queryRaw<LinhaVisita[]>`
    SELECT v.id, v.responsavel, v.inicio, v.duracao_min, v.medico_nome, v.local
    FROM comercial_visitas v
    WHERE v.status = 'agendada' AND v.inicio BETWEEN ${new Date(agora - 2 * 86_400_000)} AND ${new Date(agora + 86_400_000 + 60_000)}
      AND EXISTS (SELECT 1 FROM comercial_dispositivos d WHERE d.username = v.responsavel)`
  let total = 0
  for (const linha of visitas) {
    const v = { inicio: linha.inicio.toISOString(), duracaoMin: Number(linha.duracao_min), medicoNome: linha.medico_nome, local: linha.local }
    const tipo = lembreteDevido(v, agora)
    if (!tipo) continue
    // Reserva antes de enviar: com dois processos ou rodadas sobrepostas, só um envia.
    const reservado = await PrismaLog.$executeRaw`
      INSERT INTO comercial_lembretes (visita_id, tipo, inicio) VALUES (${Number(linha.id)}, ${tipo}, ${linha.inicio}) ON CONFLICT DO NOTHING`
    if (!reservado) continue
    const t = textoLembrete(tipo, v, agora)
    const r = await enviarPara(linha.responsavel, { titulo: t.titulo, corpo: t.corpo, url: `/comercial/visitas?visita=${Number(linha.id)}` })
    total += r.enviados
  }
  await PrismaLog.$executeRaw`DELETE FROM comercial_lembretes WHERE enviado_em < now() - interval '30 days'`
  await PrismaLog.$executeRaw`DELETE FROM comercial_dispositivos WHERE visto_em < now() - interval '120 days'`
  return total
}
