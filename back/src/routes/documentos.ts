import { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { apagarArquivo, baixarParaMemoria, configB2, infoArquivo, minutosLink, podeVerNoNavegador, tamanhoMaximo, urlDownload, urlEnvio } from '../lib/b2'
import {
  ENTIDADES, ENTIDADES_EQUIPAMENTO, apagarDocumento, apagarVersaoPendente, atualizarDocumento, confirmarEnvio, definirVersaoAtual, duplicados,
  enviosAbandonados, listarCategorias, listarDocumentos, listarEventos, listarVersoes, moverParaLixeira, nomesVinculos, obterDocumento,
  obterEnvioPendente, registrarEvento, reservarEnvio, resumo, salvarCategoria, vincular, vinculoExiste, type DadosDocumento, type Documento, type Entidade,
} from '../lib/documentos-dados'
import { configIA } from '../lib/ia/cloudflare'
import { lerOrdemServico } from '../lib/os-ia'

// Gerenciador de documentos. O arquivo fica no Backblaze B2 (lib/b2.ts): o navegador envia e baixa direto de lá
// com links assinados que expiram; o servidor guarda só a ficha, as versões, os vínculos e o histórico.
//
// Acesso (lista de permissões repassada pelo proxy em x-admin-permissoes; o proxy cria os cabeçalhos do zero):
//   DOCUMENTOS          - ver e baixar todos os documentos (menos os sigilosos).
//   DOCUMENTOS_GERIR    - enviar, editar, excluir, ver os sigilosos e cuidar das categorias.
//   EQUIPAMENTOS        - ver e baixar os documentos ligados a equipamentos e chamados (não sigilosos).
//   EQUIPAMENTOS_GERIR  - enviar e editar documentos ligados SÓ a equipamentos/chamados (não sigilosos).
// Todo ver/baixar fica no histórico do documento.

type Acesso = { todos: boolean; gerirTodos: boolean; equip: boolean; gerirEquip: boolean }
function acesso(req: FastifyRequest): Acesso {
  const h = req.headers['x-admin-permissoes']
  const p = new Set(typeof h === 'string' ? h.split(',').filter(Boolean) : [])
  const tudo = p.has('*')
  return {
    todos: tudo || p.has('DOCUMENTOS') || p.has('DOCUMENTOS_GERIR'), gerirTodos: tudo || p.has('DOCUMENTOS_GERIR'),
    equip: p.has('EQUIPAMENTOS') || p.has('EQUIPAMENTOS_GERIR'), gerirEquip: p.has('EQUIPAMENTOS_GERIR'),
  }
}
const soEquip = (vinculos: Array<{ entidade: Entidade }>) => vinculos.length > 0 && vinculos.every(v => ENTIDADES_EQUIPAMENTO.includes(v.entidade))
const temEquip = (vinculos: Array<{ entidade: Entidade }>) => vinculos.some(v => ENTIDADES_EQUIPAMENTO.includes(v.entidade))
const podeVer = (a: Acesso, d: Pick<Documento, 'sigiloso' | 'vinculos'>) => (d.sigiloso ? a.gerirTodos : a.todos || (a.equip && temEquip(d.vinculos)))
const podeGerir = (a: Acesso, d: Pick<Documento, 'sigiloso' | 'vinculos'>) => a.gerirTodos || (a.gerirEquip && !d.sigiloso && soEquip(d.vinculos))

const ator = (h: Record<string, unknown>) => {
  const a = h['x-admin-actor']
  return typeof a === 'string' && /^[a-zA-Z0-9_.@-]{1,100}$/.test(a) ? a : 'nao_identificado'
}
const erro = (err: unknown) => (err instanceof Error ? err.message.split(/\r?\n/).map(l => l.trim()).filter(Boolean).slice(-2).join(' ') : String(err))

// Formatos aceitos (tipo declarado + extensão). Executáveis, scripts e páginas web ficam de fora.
export const TIPOS_ACEITOS: Record<string, string[]> = {
  'application/pdf': ['pdf'],
  'image/jpeg': ['jpg', 'jpeg'], 'image/png': ['png'], 'image/webp': ['webp'], 'image/gif': ['gif'], 'image/heic': ['heic'], 'image/tiff': ['tif', 'tiff'],
  'application/msword': ['doc'], 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['docx'],
  'application/vnd.ms-excel': ['xls'], 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['xlsx'],
  'application/vnd.ms-powerpoint': ['ppt'], 'application/vnd.openxmlformats-officedocument.presentationml.presentation': ['pptx'],
  'application/vnd.oasis.opendocument.text': ['odt'], 'application/vnd.oasis.opendocument.spreadsheet': ['ods'],
  'text/plain': ['txt'], 'text/csv': ['csv'], 'application/xml': ['xml'], 'text/xml': ['xml'],
  'application/zip': ['zip'], 'application/x-zip-compressed': ['zip'], 'message/rfc822': ['eml'],
}
// O navegador às vezes manda tipo vazio ou genérico: deduz pela extensão.
const PELA_EXTENSAO = Object.fromEntries(Object.entries(TIPOS_ACEITOS).flatMap(([t, exts]) => exts.map(e => [e, t])).reverse()) as Record<string, string>
export function tipoAceito(nome: string, tipo: string): string | null {
  const ext = /\.([a-z0-9]{1,5})$/i.exec(nome)?.[1]?.toLowerCase() ?? ''
  if (TIPOS_ACEITOS[tipo]?.includes(ext)) return tipo
  if ((!tipo || tipo === 'application/octet-stream' || !TIPOS_ACEITOS[tipo]) && PELA_EXTENSAO[ext]) return PELA_EXTENSAO[ext]
  return null
}
const TIPOS_OS = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'])

const idNum = z.coerce.number().int().positive()
const texto = (max: number) => z.string().trim().max(max).nullish().transform(v => v || null)
const dataIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish().transform(v => v ?? null)
const vinculo = z.object({ entidade: z.enum(ENTIDADES), ref: z.string().trim().regex(/^\d{1,10}$/) })
const ficha = z.object({
  titulo: z.string().trim().min(2, 'Dê um título ao documento.').max(200),
  descricao: texto(4000), categoriaId: idNum.nullish().transform(v => v ?? null),
  numero: texto(80), fornecedor: texto(200), dataDocumento: dataIso, validade: dataIso,
  valor: z.coerce.number().min(0).max(1_000_000_000).nullish().transform(v => v ?? null),
  tags: z.array(z.string().trim().toLowerCase().min(1).max(40)).max(20).default([]).transform(t => [...new Set(t)]),
  sigiloso: z.boolean().default(false),
  vinculos: z.array(vinculo).max(30).default([]),
})
const iniciar = z.object({
  nome: z.string().trim().min(1).max(200), tipo: z.string().trim().max(150).default(''),
  tamanho: z.coerce.number().int().positive(), sha256: z.string().regex(/^[a-f0-9]{64}$/).nullish().transform(v => v ?? null),
  documentoId: idNum.nullish().transform(v => v ?? null),
})
const confirmar = z.object({ comentario: texto(500), documentoId: idNum.nullish().transform(v => v ?? null), ficha: ficha.optional() })
const filtro = z.object({
  busca: z.string().trim().max(100).optional(), categoria: idNum.optional(), entidade: z.enum(ENTIDADES).optional(), ref: z.string().regex(/^\d{1,10}$/).optional(),
  tag: z.string().trim().max(40).optional(), validade: z.enum(['vencidos', 'vencendo', 'com_validade']).optional(), lixeira: z.enum(['1']).optional(), escopo: z.enum(['equipamentos']).optional(),
  pagina: z.coerce.number().int().min(1).max(10_000).default(1), porPagina: z.coerce.number().int().min(5).max(200).default(50),
})
const categoria = z.object({
  nome: z.string().trim().min(2).max(80), descricao: texto(300), exigeValidade: z.boolean().default(false),
  ativo: z.boolean().default(true), ordem: z.coerce.number().int().min(0).max(10_000).default(0),
})

/** Confere a ficha (vínculos existentes, validade exigida pela categoria e o que este usuário pode fazer). */
async function validarFicha(a: Acesso, d: DadosDocumento): Promise<string | null> {
  if (!a.gerirTodos) {
    if (!a.gerirEquip) return 'Você não tem permissão para enviar ou alterar documentos.'
    if (d.sigiloso) return 'Só quem gerencia documentos pode marcar um documento como sigiloso.'
    if (!soEquip(d.vinculos)) return 'Com a permissão de equipamentos, o documento precisa estar ligado a um equipamento ou chamado.'
  }
  for (const v of d.vinculos) if (!(await vinculoExiste(v))) return `Vínculo inválido: ${v.entidade} ${v.ref} não existe.`
  if (d.categoriaId) {
    const c = (await listarCategorias()).find(x => x.id === d.categoriaId)
    if (!c) return 'Categoria inválida.'
    if (c.exigeValidade && !d.validade) return `Informe a validade: a categoria "${c.nome}" exige.`
  }
  if (d.validade && d.dataDocumento && d.validade < d.dataDocumento) return 'A validade não pode ser antes da data do documento.'
  return null
}

/** Apaga do B2 os envios não confirmados há mais de 24 h (roda a cada novo envio, sem bloquear). */
let limpando = false
async function limparAbandonados(log: FastifyRequest['log']) {
  if (limpando) return
  limpando = true
  try {
    for (const v of await enviosAbandonados()) { await apagarArquivo(v.chave); await apagarVersaoPendente(v.id) }
  } catch (err) { log.warn({ err }, 'documentos: limpeza de envios abandonados') } finally { limpando = false }
}

export async function documentosRoutes(fastify: FastifyInstance) {
  fastify.addHook('onSend', async (_req, reply, payload) => { reply.header('Cache-Control', 'private, no-store'); return payload })

  // Configuração, categorias, totais e o que o usuário pode fazer.
  fastify.get('/clinux/documentos/config', async request => {
    const a = acesso(request)
    const escopo = a.todos ? undefined : ENTIDADES_EQUIPAMENTO
    const b2 = configB2()
    return {
      armazenamento: b2.ativo, tamanhoMaximo: tamanhoMaximo(), minutosLink: minutosLink(), tiposAceitos: TIPOS_ACEITOS, ia: configIA().ativa,
      categorias: await listarCategorias(), resumo: a.todos || a.equip ? await resumo(escopo, a.gerirTodos) : null,
      pode: { ver: a.todos || a.equip, verTodos: a.todos, gerir: a.gerirTodos || a.gerirEquip, gerirTodos: a.gerirTodos },
    }
  })

  fastify.get('/clinux/documentos', async (request, reply) => {
    const a = acesso(request)
    if (!a.todos && !a.equip) return reply.code(403).send({ error: 'Acesso não permitido.' })
    const q = filtro.safeParse(request.query)
    if (!q.success) return reply.code(400).send({ error: 'Filtros inválidos.' })
    if (q.data.lixeira && !(a.gerirTodos || a.gerirEquip)) return reply.code(403).send({ error: 'A lixeira é só para quem gerencia documentos.' })
    const r = await listarDocumentos({
      busca: q.data.busca || undefined, categoriaId: q.data.categoria, entidade: q.data.entidade, ref: q.data.ref, tag: q.data.tag,
      validade: q.data.validade, lixeira: !!q.data.lixeira, soEntidades: a.todos && !q.data.escopo ? undefined : ENTIDADES_EQUIPAMENTO, verSigilosos: a.gerirTodos,
      limite: q.data.porPagina, deslocamento: (q.data.pagina - 1) * q.data.porPagina,
    })
    const nomes = await nomesVinculos(r.documentos.flatMap(d => d.vinculos))
    return { ...r, nomes, pagina: q.data.pagina, porPagina: q.data.porPagina }
  })

  fastify.get('/clinux/documentos/:id', async (request, reply) => {
    const a = acesso(request)
    const id = idNum.safeParse((request.params as { id: string }).id)
    const d = id.success ? await obterDocumento(id.data) : null
    if (!d || !podeVer(a, d)) return reply.code(404).send({ error: 'Documento não encontrado.' })
    const [versoes, eventos, nomes] = await Promise.all([listarVersoes(d.id), listarEventos(d.id), nomesVinculos(d.vinculos)])
    return { documento: d, versoes: versoes.map(({ chave: _c, ...v }) => v), eventos, nomes, pode: { gerir: podeGerir(a, d) } }
  })

  // Envio, etapa 1: reserva a chave e devolve o link de PUT direto no B2 (15 min).
  fastify.post('/clinux/documentos/envios', async (request, reply) => {
    const a = acesso(request)
    if (!a.gerirTodos && !a.gerirEquip) return reply.code(403).send({ error: 'Você não tem permissão para enviar documentos.' })
    if (!configB2().ativo) return reply.code(503).send({ error: 'O armazenamento de documentos (Backblaze B2) não está configurado no servidor.' })
    const b = iniciar.safeParse(request.body)
    if (!b.success) return reply.code(400).send({ error: 'Arquivo inválido.' })
    const tipo = tipoAceito(b.data.nome, b.data.tipo)
    if (!tipo) return reply.code(400).send({ error: `Formato não aceito (${b.data.nome}). Use PDF, imagem, Office, XML, TXT/CSV ou ZIP.` })
    if (b.data.tamanho > tamanhoMaximo()) return reply.code(413).send({ error: `O arquivo passa do limite de ${Math.round(tamanhoMaximo() / 1048576)} MB.` })
    if (b.data.documentoId) {
      const d = await obterDocumento(b.data.documentoId)
      if (!d || d.excluidoEm || !podeGerir(a, d)) return reply.code(404).send({ error: 'Documento não encontrado.' })
    }
    void limparAbandonados(request.log)
    const r = await reservarEnvio({ nomeArquivo: b.data.nome, tipo, tamanho: b.data.tamanho, sha256: b.data.sha256, documentoId: b.data.documentoId }, ator(request.headers))
    const iguais = b.data.sha256 ? (await duplicados(b.data.sha256)).filter(x => x.id !== b.data.documentoId) : []
    return { envioId: r.versaoId, url: urlEnvio(r.chave), metodo: 'PUT', cabecalhos: { 'Content-Type': tipo }, duplicados: iguais }
  })

  // Envio, etapa 2: confere no B2 que o arquivo chegou (e com o tamanho declarado) e grava a ficha/versão.
  fastify.post('/clinux/documentos/envios/:id/confirmar', async (request, reply) => {
    const a = acesso(request)
    if (!a.gerirTodos && !a.gerirEquip) return reply.code(403).send({ error: 'Você não tem permissão para enviar documentos.' })
    const id = idNum.safeParse((request.params as { id: string }).id)
    const b = confirmar.safeParse(request.body)
    if (!id.success || !b.success) return reply.code(400).send({ error: b.success ? 'Envio inválido.' : b.error.issues[0]?.message ?? 'Dados inválidos.' })
    const por = ator(request.headers)
    const env = await obterEnvioPendente(id.data)
    if (!env || env.enviadoPor !== por) return reply.code(404).send({ error: 'Envio não encontrado ou já confirmado.' })
    let alvo: { documentoId: number } | { novo: DadosDocumento }
    if (b.data.documentoId) {
      const d = await obterDocumento(b.data.documentoId)
      if (!d || d.excluidoEm || !podeGerir(a, d)) return reply.code(404).send({ error: 'Documento não encontrado.' })
      alvo = { documentoId: d.id }
    } else {
      if (!b.data.ficha) return reply.code(400).send({ error: 'Preencha a ficha do documento.' })
      const msg = await validarFicha(a, b.data.ficha)
      if (msg) return reply.code(400).send({ error: msg })
      alvo = { novo: b.data.ficha }
    }
    let info: { tamanho: number } | null
    try { info = await infoArquivo(env.chave) } catch (err) { return reply.code(502).send({ error: erro(err) }) }
    if (!info) return reply.code(409).send({ error: 'O arquivo não chegou ao armazenamento. Envie de novo.' })
    if (info.tamanho !== env.tamanho || info.tamanho > tamanhoMaximo()) {
      await apagarArquivo(env.chave).catch(() => undefined); await apagarVersaoPendente(env.id)
      return reply.code(409).send({ error: 'O arquivo recebido não confere com o enviado (tamanho diferente). Envie de novo.' })
    }
    const documentoId = await confirmarEnvio(env.id, alvo, b.data.comentario, por)
    await registrarEvento(documentoId, env.id, 'documentoId' in alvo ? 'nova_versao' : 'enviou', por, { arquivo: env.nomeArquivo, tamanho: env.tamanho })
    return { documento: await obterDocumento(documentoId) }
  })

  fastify.put('/clinux/documentos/:id', async (request, reply) => {
    const a = acesso(request)
    const id = idNum.safeParse((request.params as { id: string }).id)
    const b = ficha.safeParse(request.body)
    if (!id.success || !b.success) return reply.code(400).send({ error: b.success ? 'Documento inválido.' : b.error.issues[0]?.message ?? 'Dados inválidos.' })
    const d = await obterDocumento(id.data)
    if (!d || d.excluidoEm || !podeGerir(a, d)) return reply.code(404).send({ error: 'Documento não encontrado.' })
    const msg = await validarFicha(a, b.data)
    if (msg) return reply.code(400).send({ error: msg })
    const por = ator(request.headers)
    await atualizarDocumento(d.id, b.data, por)
    const mudou = (Object.keys(b.data) as Array<keyof DadosDocumento>).filter(k => JSON.stringify(b.data[k]) !== JSON.stringify(k === 'vinculos' ? d.vinculos.map(v => ({ entidade: v.entidade, ref: v.ref })) : d[k]))
    if (mudou.length) await registrarEvento(d.id, null, 'editou', por, { campos: mudou })
    return { documento: await obterDocumento(d.id) }
  })

  // Liga o documento a mais um equipamento/chamado (ex.: OS lida pela IA, ao salvar o chamado).
  fastify.post('/clinux/documentos/:id/vinculos', async (request, reply) => {
    const a = acesso(request)
    const id = idNum.safeParse((request.params as { id: string }).id)
    const v = vinculo.safeParse(request.body)
    if (!id.success || !v.success) return reply.code(400).send({ error: 'Vínculo inválido.' })
    const d = await obterDocumento(id.data)
    const novos = d ? [...d.vinculos, v.data] : []
    if (!d || d.excluidoEm || !podeGerir(a, { sigiloso: d.sigiloso, vinculos: novos })) return reply.code(404).send({ error: 'Documento não encontrado.' })
    if (!(await vinculoExiste(v.data))) return reply.code(400).send({ error: 'Vínculo inválido.' })
    await vincular(d.id, v.data)
    await registrarEvento(d.id, null, 'vinculou', ator(request.headers), v.data)
    return { ok: true }
  })

  // Link temporário para ver na aba ou baixar (o arquivo vem direto do B2; nada passa pelo servidor).
  fastify.post('/clinux/documentos/:id/link', async (request, reply) => {
    const a = acesso(request)
    const id = idNum.safeParse((request.params as { id: string }).id)
    const b = z.object({ versaoId: idNum.optional(), modo: z.enum(['ver', 'baixar']).default('ver') }).safeParse(request.body ?? {})
    if (!id.success || !b.success) return reply.code(400).send({ error: 'Pedido inválido.' })
    const d = await obterDocumento(id.data)
    if (!d || !podeVer(a, d) || (d.excluidoEm && !podeGerir(a, d))) return reply.code(404).send({ error: 'Documento não encontrado.' })
    if (!configB2().ativo) return reply.code(503).send({ error: 'O armazenamento de documentos não está configurado no servidor.' })
    const v = (await listarVersoes(d.id)).find(x => (b.data.versaoId ? x.id === b.data.versaoId : x.id === d.versaoAtual?.id))
    if (!v) return reply.code(404).send({ error: 'Versão não encontrada.' })
    const ver = b.data.modo === 'ver'
    await registrarEvento(d.id, v.id, ver ? 'visualizou' : 'baixou', ator(request.headers))
    return { url: urlDownload(v.chave, { nome: v.nomeArquivo, tipo: v.tipo, ver }), abreNoNavegador: ver && podeVerNoNavegador(v.tipo), expiraEmMin: minutosLink() }
  })

  fastify.post('/clinux/documentos/:id/versao-atual', async (request, reply) => {
    const a = acesso(request)
    const id = idNum.safeParse((request.params as { id: string }).id)
    const b = z.object({ versaoId: idNum }).safeParse(request.body)
    if (!id.success || !b.success) return reply.code(400).send({ error: 'Pedido inválido.' })
    const d = await obterDocumento(id.data)
    if (!d || d.excluidoEm || !podeGerir(a, d)) return reply.code(404).send({ error: 'Documento não encontrado.' })
    if (!(await definirVersaoAtual(d.id, b.data.versaoId, ator(request.headers)))) return reply.code(404).send({ error: 'Versão não encontrada.' })
    await registrarEvento(d.id, b.data.versaoId, 'restaurou_versao', ator(request.headers))
    return { documento: await obterDocumento(d.id) }
  })

  // Lixeira (o arquivo continua no B2) e restauração.
  fastify.delete('/clinux/documentos/:id', async (request, reply) => {
    const a = acesso(request)
    const id = idNum.safeParse((request.params as { id: string }).id)
    const d = id.success ? await obterDocumento(id.data) : null
    if (!d || !podeGerir(a, d)) return reply.code(404).send({ error: 'Documento não encontrado.' })
    if (await moverParaLixeira(d.id, ator(request.headers))) await registrarEvento(d.id, null, 'lixeira', ator(request.headers))
    return { ok: true }
  })
  fastify.post('/clinux/documentos/:id/restaurar', async (request, reply) => {
    const a = acesso(request)
    const id = idNum.safeParse((request.params as { id: string }).id)
    const d = id.success ? await obterDocumento(id.data) : null
    if (!d || !podeGerir(a, d)) return reply.code(404).send({ error: 'Documento não encontrado.' })
    if (await moverParaLixeira(d.id, ator(request.headers), true)) await registrarEvento(d.id, null, 'restaurou', ator(request.headers))
    return { ok: true }
  })

  // Exclusão definitiva: só da lixeira e só para quem gerencia todos os documentos. Apaga todas as versões do B2.
  fastify.delete('/clinux/documentos/:id/definitivo', async (request, reply) => {
    const a = acesso(request)
    if (!a.gerirTodos) return reply.code(403).send({ error: 'Só quem gerencia documentos pode excluir definitivamente.' })
    const id = idNum.safeParse((request.params as { id: string }).id)
    const d = id.success ? await obterDocumento(id.data) : null
    if (!d) return reply.code(404).send({ error: 'Documento não encontrado.' })
    if (!d.excluidoEm) return reply.code(409).send({ error: 'Mande para a lixeira antes de excluir definitivamente.' })
    try { for (const v of await listarVersoes(d.id)) await apagarArquivo(v.chave) }
    catch (err) { return reply.code(502).send({ error: `Não consegui apagar o arquivo no armazenamento: ${erro(err)}. Nada foi excluído do sistema.` }) }
    await apagarDocumento(d.id)
    await registrarEvento(null, null, 'excluiu_definitivo', ator(request.headers), { documentoId: d.id, titulo: d.titulo, versoes: d.versoes })
    return { ok: true }
  })

  // IA lê a OS guardada (baixa do B2 para a memória e manda para a Cloudflare, como no "Ler OS com IA").
  fastify.post('/clinux/documentos/:id/ler-os', async (request, reply) => {
    const a = acesso(request)
    if (!configIA().ativa) return reply.code(503).send({ error: 'A IA não está configurada no servidor (CF_ACCOUNT_ID e CF_AI_TOKEN).' })
    const id = idNum.safeParse((request.params as { id: string }).id)
    const d = id.success ? await obterDocumento(id.data) : null
    if (!d || d.excluidoEm || !podeGerir(a, d) || !d.versaoAtual) return reply.code(404).send({ error: 'Documento não encontrado.' })
    if (!TIPOS_OS.has(d.versaoAtual.tipo)) return reply.code(400).send({ error: 'A IA lê OS em PDF, JPG, PNG, WEBP ou DOCX.' })
    if (d.versaoAtual.tamanho > 10 * 1024 * 1024) return reply.code(400).send({ error: 'A IA lê OS de até 10 MB.' })
    const v = (await listarVersoes(d.id)).find(x => x.id === d.versaoAtual!.id)!
    try {
      const r = await lerOrdemServico(await baixarParaMemoria(v.chave, 10 * 1024 * 1024), v.nomeArquivo, v.tipo)
      await registrarEvento(d.id, v.id, 'leu_os', ator(request.headers))
      return r
    } catch (err) { request.log.error({ err }, 'documentos: ler OS'); return reply.code(502).send({ error: erro(err) }) }
  })

  // Categorias (só quem gerencia todos os documentos).
  fastify.post('/clinux/documentos/categorias', async (request, reply) => {
    if (!acesso(request).gerirTodos) return reply.code(403).send({ error: 'Acesso não permitido.' })
    const b = categoria.safeParse(request.body)
    if (!b.success) return reply.code(400).send({ error: b.error.issues[0]?.message ?? 'Categoria inválida.' })
    try { await salvarCategoria(null, b.data) } catch { return reply.code(409).send({ error: 'Já existe uma categoria com esse nome.' }) }
    return { categorias: await listarCategorias() }
  })
  fastify.put('/clinux/documentos/categorias/:id', async (request, reply) => {
    if (!acesso(request).gerirTodos) return reply.code(403).send({ error: 'Acesso não permitido.' })
    const id = idNum.safeParse((request.params as { id: string }).id)
    const b = categoria.safeParse(request.body)
    if (!id.success || !b.success) return reply.code(400).send({ error: b.success ? 'Categoria inválida.' : b.error.issues[0]?.message ?? 'Categoria inválida.' })
    try { if (!(await salvarCategoria(id.data, b.data))) return reply.code(404).send({ error: 'Categoria não encontrada.' }) }
    catch { return reply.code(409).send({ error: 'Já existe uma categoria com esse nome.' }) }
    return { categorias: await listarCategorias() }
  })
}
