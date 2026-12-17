import net from 'node:net'
import { execFile } from 'node:child_process'

// Teste de comunicação com equipamentos DICOM (só demonstra que o equipamento responde; não abre chamado):
//   ping  - ICMP com o "ping" do sistema (no container Alpine, o do busybox). Sem o comando, fica null.
//   porta - conexão TCP na porta DICOM.
//   echo  - C-ECHO (Verification, 1.2.840.10008.1.1): associação, C-ECHO-RQ, C-ECHO-RSP e liberação.
// Só leitura: nenhuma imagem ou dado de paciente trafega.

export type ResultadoEcho = {
  ok: boolean; etapa: 'conexao' | 'associacao' | 'echo' | 'concluido'; status: number | null; ms: number | null; erro: string | null
}
export type ResultadoTeste = {
  host: string; porta: number; aeTitle: string; em: string
  ping: { ok: boolean | null; ms: number | null; erro: string | null }
  tcp: { ok: boolean; ms: number | null; erro: string | null }
  echo: ResultadoEcho
}

const UID_VERIFICACAO = '1.2.840.10008.1.1'
const UID_IMPLICITA_LE = '1.2.840.10008.1.2'
const UID_CONTEXTO = '1.2.840.10008.3.1.1.1'
const UID_IMPLEMENTACAO = '1.2.826.0.1.3680043.10.1234.1'
const VERSAO_IMPLEMENTACAO = 'TOTEM_ECHO_1'

/** Host aceito: IPv4, IPv6 ou nome DNS. Nunca começa com "-" (não vira opção do ping). */
export const hostValido = (h: string) => /^(?!-)[a-zA-Z0-9.-]{1,253}$/.test(h) || (/^[0-9a-fA-F:]{2,39}$/.test(h) && h.includes(':'))
/** AE Title: até 16 caracteres ASCII visíveis, sem barra invertida. */
export const aeValido = (ae: string) => /^[\x20-\x5b\x5d-\x7e]{1,16}$/.test(ae) && ae.trim().length > 0

const ae16 = (ae: string) => Buffer.from(ae.padEnd(16, ' ').slice(0, 16), 'ascii')
const par = (s: string) => (s.length % 2 ? s + '\0' : s)

function item(tipo: number, valor: Buffer) {
  const h = Buffer.alloc(4); h.writeUInt8(tipo, 0); h.writeUInt16BE(valor.length, 2)
  return Buffer.concat([h, valor])
}
const uid = (tipo: number, u: string) => item(tipo, Buffer.from(u, 'ascii'))

export function associateRq(chamado: string, chamador: string, maxPdu = 16384) {
  const contexto = uid(0x10, UID_CONTEXTO)
  const pc = item(0x20, Buffer.concat([Buffer.from([1, 0, 0, 0]), uid(0x30, UID_VERIFICACAO), uid(0x40, UID_IMPLICITA_LE)]))
  const max = Buffer.alloc(4); max.writeUInt32BE(maxPdu, 0)
  const usuario = item(0x50, Buffer.concat([item(0x51, max), uid(0x52, UID_IMPLEMENTACAO), uid(0x55, VERSAO_IMPLEMENTACAO)]))
  const corpo = Buffer.concat([Buffer.from([0, 1, 0, 0]), ae16(chamado), ae16(chamador), Buffer.alloc(32), contexto, pc, usuario])
  const h = Buffer.alloc(6); h.writeUInt8(0x01, 0); h.writeUInt32BE(corpo.length, 2)
  return Buffer.concat([h, corpo])
}

function elemento(grupo: number, el: number, valor: Buffer) {
  const h = Buffer.alloc(8); h.writeUInt16LE(grupo, 0); h.writeUInt16LE(el, 2); h.writeUInt32LE(valor.length, 4)
  return Buffer.concat([h, valor])
}
const us = (n: number) => { const b = Buffer.alloc(2); b.writeUInt16LE(n, 0); return b }

/** C-ECHO-RQ (comando em VR implícita little endian) dentro de um P-DATA-TF. */
export function echoRq(idMensagem = 1) {
  const resto = Buffer.concat([
    elemento(0x0000, 0x0002, Buffer.from(par(UID_VERIFICACAO), 'ascii')),
    elemento(0x0000, 0x0100, us(0x0030)),
    elemento(0x0000, 0x0110, us(idMensagem)),
    elemento(0x0000, 0x0800, us(0x0101)),
  ])
  const tamanho = Buffer.alloc(4); tamanho.writeUInt32LE(resto.length, 0)
  const comando = Buffer.concat([elemento(0x0000, 0x0000, tamanho), resto])
  const pdv = Buffer.alloc(6); pdv.writeUInt32BE(comando.length + 2, 0); pdv.writeUInt8(1, 4); pdv.writeUInt8(0x03, 5)
  const h = Buffer.alloc(6); h.writeUInt8(0x04, 0); h.writeUInt32BE(pdv.length + comando.length, 2)
  return Buffer.concat([h, pdv, comando])
}

export const releaseRq = () => Buffer.from([0x05, 0, 0, 0, 0, 4, 0, 0, 0, 0])

/** Resultado do contexto de apresentação no A-ASSOCIATE-AC (0 = aceito). */
export function resultadoAc(pdu: Buffer): number | null {
  let p = 6 + 68
  while (p + 4 <= pdu.length) {
    const tipo = pdu.readUInt8(p), len = pdu.readUInt16BE(p + 2)
    if (tipo === 0x21) return pdu.readUInt8(p + 4 + 2)
    p += 4 + len
  }
  return null
}

/** Status (0000,0900) de um C-ECHO-RSP num P-DATA-TF. */
export function statusEcho(pdu: Buffer): number | null {
  let p = 6
  while (p + 6 <= pdu.length) {
    const len = pdu.readUInt32BE(p)
    const fim = p + 4 + len
    let q = p + 6
    while (q + 8 <= fim) {
      const g = pdu.readUInt16LE(q), e = pdu.readUInt16LE(q + 2), l = pdu.readUInt32LE(q + 4)
      if (g === 0x0000 && e === 0x0900 && l === 2) return pdu.readUInt16LE(q + 8)
      q += 8 + l
    }
    p = fim
  }
  return null
}

const MOTIVO_RJ: Record<number, string> = {
  1: 'sem motivo informado', 2: 'contexto de aplicação não aceito', 3: 'AE Title de origem não reconhecido', 7: 'AE Title de destino não reconhecido',
}

/** C-ECHO completo. `aeLocal` é o AE Title deste sistema (o equipamento pode exigir que esteja cadastrado nele). */
export function cEcho(host: string, porta: number, aeRemoto: string, aeLocal: string, tempoMs = 6000): Promise<ResultadoEcho> {
  return new Promise(resolve => {
    const inicio = Date.now()
    let etapa: ResultadoEcho['etapa'] = 'conexao'
    let buf = Buffer.alloc(0)
    let terminou = false
    let resposta: Omit<ResultadoEcho, 'etapa'> | null = null
    const sock = net.connect({ host, port: porta })
    const fim = (r: Omit<ResultadoEcho, 'etapa' | 'ms'> & { ms?: number | null }) => {
      if (terminou) return
      terminou = true
      clearTimeout(timer)
      sock.destroy()
      resolve({ etapa, ms: r.ms ?? null, ...r })
    }
    let timer = setTimeout(() => fim({ ok: false, status: null, erro: `Sem resposta em ${tempoMs / 1000} s (${etapa === 'conexao' ? 'conexão' : etapa === 'associacao' ? 'associação' : 'C-ECHO'}).` }), tempoMs)
    sock.on('error', err => fim(resposta ?? { ok: false, status: null, erro: (err as NodeJS.ErrnoException).code === 'ECONNREFUSED' ? 'Conexão recusada: a porta está fechada.' : err.message }))
    sock.on('close', () => fim(resposta ?? { ok: false, status: null, erro: 'O equipamento encerrou a conexão.' }))
    sock.on('connect', () => { etapa = 'associacao'; sock.write(associateRq(aeRemoto, aeLocal)) })
    sock.on('data', d => {
      buf = Buffer.concat([buf, d])
      while (buf.length >= 6) {
        const len = buf.readUInt32BE(2)
        if (buf.length < 6 + len) return
        const pdu = buf.subarray(0, 6 + len)
        buf = buf.subarray(6 + len)
        const tipo = pdu.readUInt8(0)
        if (tipo === 0x02) {
          const r = resultadoAc(pdu)
          if (r !== 0) return fim({ ok: false, status: null, erro: `Associação aceita, mas o C-ECHO foi recusado (resultado ${r ?? '?'}).` })
          etapa = 'echo'; sock.write(echoRq())
        } else if (tipo === 0x03) {
          const motivo = pdu.readUInt8(9)
          return fim({ ok: false, status: null, erro: `Associação recusada: ${MOTIVO_RJ[motivo] ?? `motivo ${motivo}`}.` })
        } else if (tipo === 0x04) {
          // Resposta recebida: pede a liberação (A-RELEASE) e só fecha depois da confirmação (ou de 1,5 s),
          // para o equipamento não registrar queda de conexão no log dele.
          const status = statusEcho(pdu)
          etapa = status === 0 ? 'concluido' : 'echo'
          resposta = { ok: status === 0, status, ms: Date.now() - inicio, erro: status === 0 ? null : `C-ECHO respondeu com status 0x${(status ?? 0xffff).toString(16).padStart(4, '0')}.` }
          sock.write(releaseRq())
          clearTimeout(timer)
          timer = setTimeout(() => fim(resposta!), 1500)
        } else if (tipo === 0x06 && resposta) {
          return fim(resposta)
        } else if (tipo === 0x07) {
          return fim({ ok: false, status: null, erro: 'O equipamento abortou a associação (A-ABORT).' })
        }
      }
    })
  })
}

export function tcp(host: string, porta: number, tempoMs = 4000): Promise<ResultadoTeste['tcp']> {
  return new Promise(resolve => {
    const inicio = Date.now()
    const sock = net.connect({ host, port: porta })
    const fim = (r: ResultadoTeste['tcp']) => { clearTimeout(timer); sock.destroy(); resolve(r) }
    const timer = setTimeout(() => fim({ ok: false, ms: null, erro: 'Sem resposta (tempo esgotado).' }), tempoMs)
    sock.on('connect', () => fim({ ok: true, ms: Date.now() - inicio, erro: null }))
    sock.on('error', err => fim({ ok: false, ms: null, erro: (err as NodeJS.ErrnoException).code === 'ECONNREFUSED' ? 'Porta fechada.' : err.message }))
  })
}

export function ping(host: string): Promise<ResultadoTeste['ping']> {
  const windows = process.platform === 'win32'
  const args = windows ? ['-n', '1', '-w', '2000', host] : ['-c', '1', '-W', '2', host]
  return new Promise(resolve => {
    execFile('ping', args, { timeout: 5000, windowsHide: true }, (err, stdout) => {
      const ms = /(?:time|tempo)[=<]\s*([\d.,]+)\s*ms/i.exec(stdout ?? '')
      if (!err) return resolve({ ok: true, ms: ms ? Math.round(Number(ms[1].replace(',', '.'))) : null, erro: null })
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return resolve({ ok: null, ms: null, erro: 'Comando ping indisponível no servidor.' })
      resolve({ ok: false, ms: null, erro: 'Sem resposta ao ping (o equipamento pode bloquear ICMP).' })
    })
  })
}

export async function testarEquipamento(host: string, porta: number, aeTitle: string, aeLocal = process.env.DICOM_AE_LOCAL?.trim() || 'TOTEM'): Promise<ResultadoTeste> {
  const [p, t] = await Promise.all([ping(host), tcp(host, porta)])
  const echo: ResultadoEcho = t.ok ? await cEcho(host, porta, aeTitle, aeLocal) : { ok: false, etapa: 'conexao', status: null, ms: null, erro: t.erro }
  return { host, porta, aeTitle, em: new Date().toISOString(), ping: p, tcp: t, echo }
}
