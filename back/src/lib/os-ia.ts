import { documentoParaTexto, textoCloudflare, type MensagemIA } from './ia/cloudflare'

// Leitura de Ordem de Serviço (OS) com IA: o documento vira texto (Cloudflare tomarkdown) e a IA devolve os campos
// do chamado em JSON. Nada é gravado aqui: os campos voltam para o formulário, e a pessoa confere antes de salvar.

export type CamposOS = {
  numeroOs: string | null; tipo: 'falha' | 'manutencao' | null; empresa: string | null; tecnico: string | null
  inicio: string | null; fim: string | null; descricao: string | null; causa: string | null; solucao: string | null
  pecas: string | null; custo: number | null; equipamento: { nome: string | null; modelo: string | null; numeroSerie: string | null }
}

const LIMITE_TEXTO = 12_000

const INSTRUCOES = `Você extrai dados de Ordens de Serviço (OS) de manutenção de equipamentos médicos de diagnóstico por imagem.
Responda SOMENTE com um objeto JSON, sem texto antes ou depois, com estas chaves:
{"numeroOs": texto|null, "tipo": "falha"|"manutencao"|null, "empresa": texto|null, "tecnico": texto|null,
 "inicio": "AAAA-MM-DDTHH:MM"|null, "fim": "AAAA-MM-DDTHH:MM"|null, "descricao": texto|null, "causa": texto|null,
 "solucao": texto|null, "pecas": texto|null, "custo": número|null,
 "equipamento": {"nome": texto|null, "modelo": texto|null, "numeroSerie": texto|null}}
Regras: "tipo" = "falha" para manutenção corretiva/defeito/quebra; "manutencao" para preventiva, calibração ou inspeção.
"inicio" = abertura do chamado ou início da parada; "fim" = conclusão/liberação do equipamento.
"descricao" = defeito relatado; "causa" = causa encontrada; "solucao" = serviço executado. "custo" em reais, só o número.
Use apenas o que está no documento. Se não houver a informação, use null. Datas no formato brasileiro DD/MM/AAAA viram AAAA-MM-DD.`

const txt = (v: unknown, max = 2000) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)
const dataHora = (v: unknown) => {
  const s = txt(v, 40)
  if (!s) return null
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(s)
  if (!m) return null
  const d = `${m[1]}-${m[2]}-${m[3]}T${m[4] ?? '00'}:${m[5] ?? '00'}`
  return Number.isNaN(Date.parse(d)) ? null : d
}

/** Primeiro objeto JSON do texto da IA (ela às vezes cerca com ``` ou escreve antes). */
export function extrairJson(texto: string): Record<string, unknown> | null {
  const limpo = texto.replace(/```(?:json)?/gi, '')
  const i = limpo.indexOf('{'), j = limpo.lastIndexOf('}')
  if (i < 0 || j <= i) return null
  try { const o = JSON.parse(limpo.slice(i, j + 1)); return o && typeof o === 'object' && !Array.isArray(o) ? o as Record<string, unknown> : null }
  catch { return null }
}

/** Normaliza a resposta da IA nos campos do chamado (tipos conferidos, textos limitados). */
export function normalizarCampos(o: Record<string, unknown>): CamposOS {
  const eq = (o.equipamento && typeof o.equipamento === 'object' ? o.equipamento : {}) as Record<string, unknown>
  const custo = typeof o.custo === 'number' ? o.custo : typeof o.custo === 'string' ? Number(o.custo.replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')) : NaN
  const tipo = o.tipo === 'falha' || o.tipo === 'manutencao' ? o.tipo : null
  let inicio = dataHora(o.inicio), fim = dataHora(o.fim)
  if (inicio && fim && fim < inicio) [inicio, fim] = [fim, inicio]
  return {
    numeroOs: txt(o.numeroOs, 60), tipo, empresa: txt(o.empresa, 150), tecnico: txt(o.tecnico, 150), inicio, fim,
    descricao: txt(o.descricao), causa: txt(o.causa), solucao: txt(o.solucao), pecas: txt(o.pecas, 1000),
    custo: Number.isFinite(custo) && custo >= 0 && custo < 10_000_000 ? Math.round(custo * 100) / 100 : null,
    equipamento: { nome: txt(eq.nome, 150), modelo: txt(eq.modelo, 150), numeroSerie: txt(eq.numeroSerie, 80) },
  }
}

export async function lerOrdemServico(arquivo: Buffer, nome: string, tipoArquivo: string): Promise<{ campos: CamposOS; texto: string }> {
  const sinal = AbortSignal.timeout(60_000)
  const texto = (await documentoParaTexto(arquivo, nome, tipoArquivo, sinal)).slice(0, LIMITE_TEXTO)
  const mensagens: MensagemIA[] = [{ role: 'system', content: INSTRUCOES }, { role: 'user', content: `Documento da OS:\n\n${texto}` }]
  const resposta = await textoCloudflare(mensagens, sinal, 900, 0.1)
  const obj = extrairJson(resposta)
  if (!obj) throw new Error('A IA não devolveu os campos da OS. Tente de novo ou preencha à mão.')
  return { campos: normalizarCampos(obj), texto }
}
