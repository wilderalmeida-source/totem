import { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { aeValido, hostValido, testarEquipamento } from '../lib/dicom-echo'
import { lerDadosDicom } from '../lib/dicom-tags'
import { configIA } from '../lib/ia/cloudflare'
import { lerOrdemServico } from '../lib/os-ia'
import {
  STATUS_CHAMADO, TIPOS_CHAMADO, TIPOS_EQUIPAMENTO, atualizarChamado, atualizarEquipamento, criarChamado, criarEquipamento, excluirChamado,
  excluirEquipamento, listarChamados, listarEquipamentos, obterEquipamento, salvarTeste, type DadosChamado, type DadosEquipamento,
} from '../lib/equipamentos-dados'

// Equipamentos (Analíticos → Equipamentos). Permissões conferidas no proxy do front:
//   EQUIPAMENTOS       - ver cadastro, chamados e disponibilidade; testar a comunicação (ping, porta, C-ECHO).
//   EQUIPAMENTOS_GERIR - cadastrar/alterar/excluir equipamentos e chamados, ler arquivo DICOM e ler OS com IA.
// Disponibilidade = tempo sem chamado com equipamento indisponível (cálculo no front, lib/equipamentos.ts).

const dataIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const idNum = z.coerce.number().int().positive()
const texto = (max: number) => z.string().trim().max(max).nullish().transform(v => v || null)

const equipamento = z.object({
  nome: z.string().trim().min(2, 'Informe o nome do equipamento.').max(150),
  tipo: z.enum(TIPOS_EQUIPAMENTO), sala: texto(100), modalidade: texto(60),
  fabricante: texto(150), modelo: texto(150), numeroSerie: texto(80), patrimonio: texto(60),
  estacao: texto(100), software: texto(150), instalacao: dataIso.nullish().transform(v => v ?? null),
  ip: texto(253).refine(v => v === null || hostValido(v), 'IP ou nome do equipamento inválido.'),
  aeTitle: texto(16).refine(v => v === null || aeValido(v), 'AE Title: até 16 caracteres, sem acento.'),
  porta: z.coerce.number().int().min(1).max(65535).nullish().transform(v => v ?? null),
  ativo: z.boolean().default(true), observacao: texto(2000),
})

const dataHora = z.string().trim().min(10, 'Informe a data e a hora.').max(40)
const chamado = z.object({
  equipamentoId: idNum, tipo: z.enum(TIPOS_CHAMADO), status: z.enum(STATUS_CHAMADO),
  numeroOs: texto(60), empresa: texto(150), tecnico: texto(150),
  inicio: dataHora, fim: dataHora.nullish().transform(v => v ?? null), indisponivel: z.boolean().default(true),
  descricao: texto(4000), causa: texto(4000), solucao: texto(4000), pecas: texto(2000),
  custo: z.coerce.number().min(0).max(10_000_000).nullish().transform(v => v ?? null),
  origem: z.enum(['manual', 'ia']).default('manual'),
})

const teste = z.object({ ip: z.string().trim().max(253), aeTitle: z.string().trim().max(16), porta: z.coerce.number().int().min(1).max(65535) })
const arquivo = (maxBytes: number) => z.object({
  nome: z.string().trim().min(1).max(200), tipo: z.string().trim().max(100).default('application/octet-stream'),
  conteudo: z.string().max(Math.ceil(maxBytes / 3) * 4 + 4).regex(/^[A-Za-z0-9+/=]+$/, 'Arquivo inválido.'),
})

const ator = (h: Record<string, unknown>) => {
  const a = h['x-admin-actor']
  return typeof a === 'string' && /^[a-zA-Z0-9_.@-]{1,100}$/.test(a) ? a : 'nao_identificado'
}
const erro = (err: unknown) => (err instanceof Error ? err.message.split(/\r?\n/).map(l => l.trim()).filter(Boolean).slice(-2).join(' ') : String(err))
const primeiro = (e: z.ZodError) => e.issues[0]?.message ?? 'Dados inválidos.'

/** Regras do chamado: resolvido sem fim recebe agora; fim não pode ser antes do início. */
// Data sem fuso ("2026-12-17T10:00", como vem do formulário ou da IA) = horário de Brasília (sem horário de verão desde 2019).
export const comFuso = (v: string) => new Date(/(Z|[+-]\d{2}:?\d{2})$/i.test(v) ? v : `${v.length === 10 ? `${v}T00:00` : v}-03:00`)

export function prepararChamado(b: z.infer<typeof chamado>, agora = new Date()): { erro: string } | { dados: DadosChamado } {
  const inicio = comFuso(b.inicio)
  let fim = b.fim ? comFuso(b.fim) : null
  if (Number.isNaN(inicio.getTime()) || (fim && Number.isNaN(fim.getTime()))) return { erro: 'Data e hora inválidas.' }
  if (b.status === 'resolvido' && !fim) fim = agora
  if (fim && fim < inicio) return { erro: 'O fim da parada não pode ser antes do início.' }
  if (inicio.getTime() > agora.getTime() + 24 * 3_600_000) return { erro: 'O início não pode ser no futuro.' }
  return { dados: { ...b, inicio: inicio.toISOString(), fim: fim ? fim.toISOString() : null } }
}

const TIPOS_OS = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'])

export async function equipamentosRoutes(fastify: FastifyInstance) {
  fastify.get('/clinux/equipamentos', async (_request, reply) => {
    try { return reply.header('Cache-Control', 'no-store').send({ equipamentos: await listarEquipamentos(), iaAtiva: configIA().ativa, tipos: TIPOS_EQUIPAMENTO }) }
    catch (err) { return reply.code(500).send({ error: `Erro ao ler os equipamentos: ${erro(err)}` }) }
  })

  fastify.post('/clinux/equipamentos', async (request, reply) => {
    const b = equipamento.safeParse(request.body)
    if (!b.success) return reply.code(400).send({ error: primeiro(b.error) })
    try { return { equipamento: await criarEquipamento(b.data as DadosEquipamento, ator(request.headers)) } }
    catch (err) { return reply.code(500).send({ error: `Erro ao salvar o equipamento: ${erro(err)}` }) }
  })

  fastify.put('/clinux/equipamentos/:id', async (request, reply) => {
    const id = idNum.safeParse((request.params as { id?: string }).id)
    const b = equipamento.safeParse(request.body)
    if (!id.success) return reply.code(404).send({ error: 'Equipamento não encontrado.' })
    if (!b.success) return reply.code(400).send({ error: primeiro(b.error) })
    try {
      const e = await atualizarEquipamento(id.data, b.data as DadosEquipamento, ator(request.headers))
      return e ? { equipamento: e } : reply.code(404).send({ error: 'Equipamento não encontrado.' })
    } catch (err) { return reply.code(500).send({ error: `Erro ao salvar o equipamento: ${erro(err)}` }) }
  })

  fastify.delete('/clinux/equipamentos/:id', async (request, reply) => {
    const id = idNum.safeParse((request.params as { id?: string }).id)
    if (!id.success) return reply.code(404).send({ error: 'Equipamento não encontrado.' })
    try { return (await excluirEquipamento(id.data)) ? { ok: true } : reply.code(404).send({ error: 'Equipamento não encontrado.' }) }
    catch (err) { return reply.code(500).send({ error: `Erro ao excluir o equipamento: ${erro(err)}` }) }
  })

  // Teste de comunicação de um equipamento cadastrado (grava o último resultado) ou dos dados do formulário.
  fastify.post('/clinux/equipamentos/:id/testar', async (request, reply) => {
    const id = idNum.safeParse((request.params as { id?: string }).id)
    const e = id.success ? await obterEquipamento(id.data).catch(() => null) : null
    if (!e) return reply.code(404).send({ error: 'Equipamento não encontrado.' })
    if (!e.ip || !e.aeTitle || !e.porta) return reply.code(400).send({ error: 'Cadastre o IP, o AE Title e a porta para testar.' })
    const t = await testarEquipamento(e.ip, e.porta, e.aeTitle)
    await salvarTeste(e.id, t).catch(() => undefined)
    return { teste: t }
  })
  fastify.post('/clinux/equipamentos/testar', async (request, reply) => {
    const b = teste.safeParse(request.body)
    if (!b.success || !hostValido(b.data.ip) || !aeValido(b.data.aeTitle)) return reply.code(400).send({ error: 'Informe IP, AE Title e porta válidos.' })
    return { teste: await testarEquipamento(b.data.ip, b.data.porta, b.data.aeTitle) }
  })

  // Dados do aparelho a partir de uma imagem DICOM dele (o navegador manda só o começo do arquivo).
  fastify.post('/clinux/equipamentos/ler-dicom', { bodyLimit: 3 * 1024 * 1024 }, async (request, reply) => {
    const b = arquivo(2 * 1024 * 1024).safeParse(request.body)
    if (!b.success) return reply.code(400).send({ error: 'Envie o arquivo DICOM (até 2 MB do início do arquivo).' })
    try { return { dados: lerDadosDicom(Buffer.from(b.data.conteudo, 'base64')) } }
    catch (err) { return reply.code(400).send({ error: erro(err) }) }
  })

  fastify.get('/clinux/equipamentos/chamados', async (request, reply) => {
    const q = z.object({ inicio: dataIso.optional(), fim: dataIso.optional(), equipamento: idNum.optional() }).safeParse(request.query)
    if (!q.success) return reply.code(400).send({ error: 'Filtros inválidos.' })
    try { return reply.header('Cache-Control', 'no-store').send({ chamados: await listarChamados({ inicio: q.data.inicio, fim: q.data.fim, equipamentoId: q.data.equipamento ?? null }) }) }
    catch (err) { return reply.code(500).send({ error: `Erro ao ler os chamados: ${erro(err)}` }) }
  })

  fastify.post('/clinux/equipamentos/chamados', async (request, reply) => {
    const b = chamado.safeParse(request.body)
    if (!b.success) return reply.code(400).send({ error: primeiro(b.error) })
    const p = prepararChamado(b.data)
    if ('erro' in p) return reply.code(400).send({ error: p.erro })
    if (!(await obterEquipamento(p.dados.equipamentoId).catch(() => null))) return reply.code(400).send({ error: 'Equipamento não encontrado.' })
    try { return { chamado: await criarChamado(p.dados, ator(request.headers)) } }
    catch (err) { return reply.code(500).send({ error: `Erro ao salvar o chamado: ${erro(err)}` }) }
  })

  fastify.put('/clinux/equipamentos/chamados/:id', async (request, reply) => {
    const id = idNum.safeParse((request.params as { id?: string }).id)
    const b = chamado.safeParse(request.body)
    if (!id.success) return reply.code(404).send({ error: 'Chamado não encontrado.' })
    if (!b.success) return reply.code(400).send({ error: primeiro(b.error) })
    const p = prepararChamado(b.data)
    if ('erro' in p) return reply.code(400).send({ error: p.erro })
    try {
      const c = await atualizarChamado(id.data, p.dados, ator(request.headers))
      return c ? { chamado: c } : reply.code(404).send({ error: 'Chamado não encontrado.' })
    } catch (err) { return reply.code(500).send({ error: `Erro ao salvar o chamado: ${erro(err)}` }) }
  })

  fastify.delete('/clinux/equipamentos/chamados/:id', async (request, reply) => {
    const id = idNum.safeParse((request.params as { id?: string }).id)
    if (!id.success) return reply.code(404).send({ error: 'Chamado não encontrado.' })
    try { return (await excluirChamado(id.data)) ? { ok: true } : reply.code(404).send({ error: 'Chamado não encontrado.' }) }
    catch (err) { return reply.code(500).send({ error: `Erro ao excluir o chamado: ${erro(err)}` }) }
  })

  // OS com IA: o documento vai para a Cloudflare (conversão em texto + extração). Devolve campos sugeridos; nada é salvo.
  fastify.post('/clinux/equipamentos/chamados/ler-os', { bodyLimit: 14 * 1024 * 1024 }, async (request, reply) => {
    if (!configIA().ativa) return reply.code(503).send({ error: 'A IA não está configurada no servidor (CF_ACCOUNT_ID e CF_AI_TOKEN).' })
    const b = arquivo(10 * 1024 * 1024).safeParse(request.body)
    if (!b.success) return reply.code(400).send({ error: 'Envie a OS em PDF, imagem (JPG/PNG) ou Word, com até 10 MB.' })
    if (!TIPOS_OS.has(b.data.tipo)) return reply.code(400).send({ error: 'Formato não aceito. Use PDF, JPG, PNG, WEBP ou DOCX.' })
    try { return await lerOrdemServico(Buffer.from(b.data.conteudo, 'base64'), b.data.nome, b.data.tipo) }
    catch (err) { request.log.error({ err }, 'equipamentos: ler OS'); return reply.code(502).send({ error: erro(err) }) }
  })

  // Disponibilidade: equipamentos + chamados que tocam o período (o front calcula o tempo parado).
  fastify.get('/clinux/equipamentos/disponibilidade', async (request, reply) => {
    const q = z.object({ inicio: dataIso, fim: dataIso }).safeParse(request.query)
    if (!q.success || q.data.inicio > q.data.fim) return reply.code(400).send({ error: 'Período inválido.' })
    if ((Date.parse(q.data.fim) - Date.parse(q.data.inicio)) / 86_400_000 > 731) return reply.code(400).send({ error: 'O período máximo é de 2 anos.' })
    try {
      const [equipamentos, chamados] = await Promise.all([listarEquipamentos(), listarChamados({ inicio: q.data.inicio, fim: q.data.fim })])
      return reply.header('Cache-Control', 'no-store').send({ periodo: q.data, equipamentos, chamados, agora: new Date().toISOString() })
    } catch (err) { return reply.code(500).send({ error: `Erro ao calcular a disponibilidade: ${erro(err)}` }) }
  })
}
