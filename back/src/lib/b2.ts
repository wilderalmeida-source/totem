import { createHash, createHmac } from 'node:crypto'

// Backblaze B2 pela API compatível com S3, só com links assinados (AWS Signature V4, sem SDK).
// O arquivo NUNCA passa nem fica no nosso servidor:
//   - envio: o navegador faz PUT direto no B2 com um link assinado de poucos minutos;
//   - ver/baixar: o navegador abre um link assinado que expira (padrão 10 min);
//   - o back só confere (HEAD), apaga (DELETE) e, para a IA ler uma OS, baixa para a MEMÓRIA (nunca em disco).
// Bucket privado. Configuração no ambiente do back:
//   B2_ENDPOINT  ex.: s3.us-west-004.backblazeb2.com   (região tirada daqui, ou B2_REGION)
//   B2_BUCKET    nome do bucket
//   B2_KEY_ID / B2_APP_KEY  chave de aplicação restrita a este bucket
//   DOCS_TAMANHO_MAX_MB (padrão 50), DOCS_LINK_MIN (padrão 10)

export type ConfigB2 = { ativo: boolean; endpoint: string; host: string; regiao: string; bucket: string; chaveId: string; chave: string }

export function configB2(): ConfigB2 {
  const endpoint = (process.env.B2_ENDPOINT ?? '').trim().replace(/^https?:\/\//, '').replace(/\/+$/, '')
  const regiao = (process.env.B2_REGION ?? '').trim() || (/^s3\.([a-z0-9-]+)\.backblazeb2\.com$/.exec(endpoint)?.[1] ?? '')
  const bucket = (process.env.B2_BUCKET ?? '').trim()
  const chaveId = (process.env.B2_KEY_ID ?? '').trim()
  const chave = (process.env.B2_APP_KEY ?? '').trim()
  const ativo = /^[a-z0-9.-]+$/i.test(endpoint) && !!regiao && /^[a-z0-9][a-z0-9-]{4,61}$/i.test(bucket) && chaveId.length >= 10 && chave.length >= 20
  return { ativo, endpoint, host: endpoint, regiao, bucket, chaveId, chave }
}

const numeroEnv = (nome: string, padrao: number, min: number, max: number) => {
  const v = Number(process.env[nome])
  return Number.isFinite(v) && v >= min && v <= max ? v : padrao
}
export const tamanhoMaximo = () => numeroEnv('DOCS_TAMANHO_MAX_MB', 50, 1, 500) * 1024 * 1024
export const minutosLink = () => numeroEnv('DOCS_LINK_MIN', 10, 1, 60)

// ---------------- Assinatura V4 (presigned URL) ----------------

/** Codificação da AWS (RFC 3986): só A-Z a-z 0-9 - _ . ~ ficam como estão. */
export const codificar = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
const sha256 = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex')
const hmac = (k: Buffer | string, s: string) => createHmac('sha256', k).update(s, 'utf8').digest()
const dataAmz = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')

export type Assinar = {
  metodo: 'GET' | 'PUT' | 'HEAD' | 'DELETE'; host: string; caminho: string; regiao: string; chaveId: string; chave: string
  expiraSeg: number; query?: Record<string, string>; agora?: Date
}

/** URL assinada (query string) válida por expiraSeg segundos. Corpo não assinado (UNSIGNED-PAYLOAD). */
export function urlAssinada(a: Assinar): string {
  const agora = a.agora ?? new Date()
  const amz = dataAmz(agora), dia = amz.slice(0, 8)
  const escopo = `${dia}/${a.regiao}/s3/aws4_request`
  const q: Record<string, string> = {
    ...(a.query ?? {}),
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${a.chaveId}/${escopo}`,
    'X-Amz-Date': amz,
    'X-Amz-Expires': String(Math.max(1, Math.min(604_800, Math.round(a.expiraSeg)))),
    'X-Amz-SignedHeaders': 'host',
  }
  const canonicaQuery = Object.keys(q).sort().map(k => `${codificar(k)}=${codificar(q[k])}`).join('&')
  const caminho = a.caminho.split('/').map(codificar).join('/')
  const canonica = [a.metodo, caminho, canonicaQuery, `host:${a.host}\n`, 'host', 'UNSIGNED-PAYLOAD'].join('\n')
  const paraAssinar = ['AWS4-HMAC-SHA256', amz, escopo, sha256(canonica)].join('\n')
  const chaveAssinatura = hmac(hmac(hmac(hmac(`AWS4${a.chave}`, dia), a.regiao), 's3'), 'aws4_request')
  const assinatura = createHmac('sha256', chaveAssinatura).update(paraAssinar, 'utf8').digest('hex')
  return `https://${a.host}${caminho}?${canonicaQuery}&X-Amz-Signature=${assinatura}`
}

// ---------------- Operações ----------------

function exigir(): ConfigB2 {
  const c = configB2()
  if (!c.ativo) throw new Error('Armazenamento de documentos (Backblaze B2) não configurado no servidor.')
  return c
}
const chaveValida = (chave: string) => {
  if (!/^[a-zA-Z0-9/_.-]{1,300}$/.test(chave) || chave.includes('..')) throw new Error('Chave de arquivo inválida.')
  return chave
}
const url = (metodo: Assinar['metodo'], chave: string, expiraSeg: number, query?: Record<string, string>) => {
  const c = exigir()
  return urlAssinada({ metodo, host: c.host, caminho: `/${c.bucket}/${chaveValida(chave)}`, regiao: c.regiao, chaveId: c.chaveId, chave: c.chave, expiraSeg, query })
}

/** Link para o navegador enviar o arquivo (PUT com o corpo do arquivo). */
export const urlEnvio = (chave: string, expiraSeg = 15 * 60) => url('PUT', chave, expiraSeg)

/** Nome do arquivo no Content-Disposition (ASCII simples + filename* UTF-8). */
export function disposicao(nome: string, inline: boolean) {
  const ascii = nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')
  return `${inline ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${codificar(nome)}`
}

// Tipos que o navegador pode abrir na própria aba (os demais sempre baixam; HTML/SVG nunca abrem inline).
const ABRE_NO_NAVEGADOR = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'text/plain'])
export const podeVerNoNavegador = (tipo: string) => ABRE_NO_NAVEGADOR.has(tipo)

/** Link temporário para ver (na aba) ou baixar o arquivo, com o nome e o tipo originais. */
export function urlDownload(chave: string, o: { nome: string; tipo: string; ver: boolean; expiraSeg?: number }) {
  const inline = o.ver && podeVerNoNavegador(o.tipo)
  return url('GET', chave, o.expiraSeg ?? minutosLink() * 60, {
    'response-content-disposition': disposicao(o.nome, inline),
    'response-content-type': inline ? o.tipo : 'application/octet-stream',
    'response-cache-control': 'private, no-store',
  })
}

/** Tamanho do arquivo no B2 (null = não existe). */
export async function infoArquivo(chave: string): Promise<{ tamanho: number } | null> {
  const r = await fetch(url('HEAD', chave, 60), { method: 'HEAD', signal: AbortSignal.timeout(15_000) })
  if (r.status === 404) return null
  if (!r.ok) throw new Error(`Backblaze B2: HTTP ${r.status} ao conferir o arquivo.`)
  return { tamanho: Number(r.headers.get('content-length') ?? 0) }
}

export async function apagarArquivo(chave: string): Promise<void> {
  const r = await fetch(url('DELETE', chave, 60), { method: 'DELETE', signal: AbortSignal.timeout(15_000) })
  if (!r.ok && r.status !== 404) throw new Error(`Backblaze B2: HTTP ${r.status} ao apagar o arquivo.`)
}

/** Baixa o arquivo para a memória (uso: IA ler uma OS). Nunca grava em disco. */
export async function baixarParaMemoria(chave: string, maxBytes: number): Promise<Buffer> {
  const r = await fetch(url('GET', chave, 120), { signal: AbortSignal.timeout(60_000) })
  if (!r.ok) throw new Error(`Backblaze B2: HTTP ${r.status} ao baixar o arquivo.`)
  if (Number(r.headers.get('content-length') ?? 0) > maxBytes) throw new Error('Arquivo grande demais para esta operação.')
  const b = Buffer.from(await r.arrayBuffer())
  if (b.length > maxBytes) throw new Error('Arquivo grande demais para esta operação.')
  return b
}
