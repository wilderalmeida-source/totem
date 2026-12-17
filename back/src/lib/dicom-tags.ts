// Lê, de um arquivo DICOM (imagem exportada pelo equipamento), só os dados do aparelho:
// fabricante, modelo, número de série, estação, versão de software, modalidade, instituição e o AE Title de origem.
// Nada do paciente é lido ou devolvido: a leitura para antes do grupo 0x0019 (dados do paciente ficam no grupo 0x0010,
// que é pulado sem decodificar). O navegador manda só o começo do arquivo (os dados do aparelho ficam no início).

export type DadosDicom = {
  modalidade: string | null; fabricante: string | null; modelo: string | null; numeroSerie: string | null
  estacao: string | null; software: string | null; instituicao: string | null; departamento: string | null; aeOrigem: string | null
}

const ALVOS: Record<string, keyof DadosDicom> = {
  '00080060': 'modalidade', '00080070': 'fabricante', '00081090': 'modelo', '00181000': 'numeroSerie',
  '00081010': 'estacao', '00181020': 'software', '00080080': 'instituicao', '00081040': 'departamento', '00020016': 'aeOrigem',
}
const VR_LONGO = new Set(['OB', 'OD', 'OF', 'OL', 'OV', 'OW', 'SQ', 'SV', 'UC', 'UN', 'UR', 'UT', 'UV'])
const INDEFINIDO = 0xffffffff

const hex = (g: number, e: number) => g.toString(16).padStart(4, '0') + e.toString(16).padStart(4, '0')
const texto = (b: Buffer) => b.toString('latin1').replace(/\0/g, '').split('\\').map(s => s.trim()).filter(Boolean).join(' / ') || null

class Leitor {
  constructor(readonly b: Buffer, public implicita: boolean) {}

  /** Pula uma sequência de tamanho indefinido (itens até o delimitador FFFE,E0DD). */
  pularSequencia(p: number): number {
    while (p + 8 <= this.b.length) {
      const g = this.b.readUInt16LE(p), e = this.b.readUInt16LE(p + 2), l = this.b.readUInt32LE(p + 4)
      p += 8
      if (g === 0xfffe && e === 0xe0dd) return p
      if (g === 0xfffe && e === 0xe000) p = l === INDEFINIDO ? this.elementos(p, this.b.length, null, true) : p + l
      else throw new Error('Sequência DICOM malformada.')
    }
    return this.b.length
  }

  /** Lê elementos de p até fim. dentroItem: para no delimitador de item (FFFE,E00D). Fora de item, para no grupo > 0x0018. */
  elementos(p: number, fim: number, saida: DadosDicom | null, dentroItem = false): number {
    while (p + 8 <= fim) {
      const g = this.b.readUInt16LE(p), e = this.b.readUInt16LE(p + 2)
      if (g === 0xfffe) { const l = this.b.readUInt32LE(p + 4); p += 8; if (e === 0xe00d) return p; p += l === INDEFINIDO ? 0 : l; continue }
      if (!dentroItem && g > 0x0018) return p
      // Fim do meta (grupo 0002, sempre VR explícita): daqui em diante vale a sintaxe de transferência do arquivo.
      if (g !== 0x0002 && this.metaVisto && !this.depoisDoMeta) { this.depoisDoMeta = true; this.implicita = this.implicitaDepoisDoMeta }
      if (g === 0x0002) this.metaVisto = true
      let vr = '', len: number
      if (this.implicita && g !== 0x0002) { len = this.b.readUInt32LE(p + 4); p += 8 }
      else {
        vr = this.b.toString('latin1', p + 4, p + 6)
        if (VR_LONGO.has(vr)) { len = this.b.readUInt32LE(p + 8); p += 12 } else { len = this.b.readUInt16LE(p + 6); p += 8 }
      }
      if (len === INDEFINIDO) { p = this.pularSequencia(p); continue }
      if (p + len > this.b.length) return this.b.length
      const chave = ALVOS[hex(g, e)]
      if (chave && saida && !dentroItem && vr !== 'SQ') saida[chave] = texto(this.b.subarray(p, p + len))
      if (g === 0x0002 && e === 0x0010) this.implicitaDepoisDoMeta = texto(this.b.subarray(p, p + len)) === '1.2.840.10008.1.2'
      p += len
    }
    return p
  }
  implicitaDepoisDoMeta = false
  metaVisto = false
  depoisDoMeta = false
}

export function lerDadosDicom(b: Buffer): DadosDicom {
  const saida: DadosDicom = { modalidade: null, fabricante: null, modelo: null, numeroSerie: null, estacao: null, software: null, instituicao: null, departamento: null, aeOrigem: null }
  const comPreambulo = b.length >= 132 && b.toString('latin1', 128, 132) === 'DICM'
  if (!comPreambulo && !(b.length >= 8 && b.readUInt16LE(0) === 0x0008)) throw new Error('O arquivo não parece ser DICOM (falta a marca "DICM").')
  // Sem preâmbulo (arquivo "cru"): normalmente VR implícita little endian.
  const r = new Leitor(b, !comPreambulo)
  r.elementos(comPreambulo ? 132 : 0, b.length, saida)
  return saida
}
