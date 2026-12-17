import { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { cacheAnalitico } from '../lib/cache-analitico'
import { comparar, janelas, type Resultado } from '../lib/plano-acao-calculo'
import { CATEGORIAS, catalogo, indicador, type Categoria, type FiltrosIndicador } from '../lib/plano-acao-indicadores'
import { STATUS_ACAO, anotar, atualizarAcao, criarAcao, excluirAcao, listarAcoes, listarAndamento, listarTodasAcoes, obterAcao, type DadosAcao } from '../lib/plano-acao-dados'
import { opcoes } from './comercial'

// Plano de ação (Analíticos → cada categoria): ações tomadas e o efeito delas num indicador da categoria,
// comparando os N dias antes do início com os N dias depois (regras em lib/plano-acao-calculo.ts).
// Permissão: a da categoria (o proxy do front confere pelo 2º trecho do caminho). O back confere que a ação
// pertence à categoria do caminho, então quem vê uma categoria não lê nem altera ações de outra.

const dataIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const categoria = z.enum(CATEGORIAS)
const idNum = z.coerce.number().int().positive()
const opcional = z.coerce.number().int().positive().nullish().transform(v => v ?? null)
const texto = (max: number) => z.string().trim().max(max).nullish().transform(v => v || null)

const parametros = z.object({
  indicador: z.string().max(60), inicio: dataIso,
  janela: z.coerce.number().int().min(7).max(120).default(30), carencia: z.coerce.number().int().min(0).max(90).default(0),
  meta: z.coerce.number().finite().nullish().transform(v => (v === undefined ? null : v)),
  modalidade: opcional, convenio: opcional, parametro: z.coerce.number().finite().nullish().transform(v => v ?? null),
})
const acao = parametros.extend({
  titulo: z.string().trim().min(3, 'Dê um título à ação.').max(150), descricao: texto(4000), responsavel: texto(100),
  prazo: dataIso.nullish().transform(v => v ?? null), status: z.enum(STATUS_ACAO).default('planejada'), conclusao: texto(4000),
})
type Parametros = z.infer<typeof parametros>

const ator = (h: Record<string, unknown>) => {
  const a = h['x-admin-actor']
  return typeof a === 'string' && /^[a-zA-Z0-9_.@-]{1,100}$/.test(a) ? a : 'nao_identificado'
}
const erro = (err: unknown) => (err instanceof Error ? err.message.split(/\r?\n/).map(l => l.trim()).filter(Boolean).slice(-2).join(' ') : String(err))
const hojeBr = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())

/** Confere o indicador da categoria e guarda só os filtros que ele aceita. */
function validar(cat: Categoria, p: Parametros): { erro: string } | { filtros: FiltrosIndicador } {
  const ind = indicador(p.indicador)
  if (!ind || ind.categoria !== cat) return { erro: 'Indicador inválido para esta categoria.' }
  const filtros: FiltrosIndicador = {}
  if (ind.filtros.includes('modalidade') && p.modalidade) filtros.modalidade = p.modalidade
  if (ind.filtros.includes('convenio') && p.convenio) filtros.convenio = p.convenio
  if (ind.parametro) {
    const v = p.parametro ?? ind.parametro.padrao
    if (v < ind.parametro.min || v > ind.parametro.max) return { erro: `${ind.parametro.nome}: de ${ind.parametro.min} a ${ind.parametro.max}.` }
    filtros.parametro = v
  }
  return { filtros }
}

const cache = cacheAnalitico(60)

/** Busca a série do indicador nas duas janelas e compara. Cache de 10 min por combinação. */
export async function calcularResultado(cat: Categoria, p: { indicador: string; inicio: string; janela: number; carencia: number; meta: number | null; filtros: FiltrosIndicador }, atualizar = false): Promise<Resultado & { indicador: string }> {
  const ind = indicador(p.indicador)
  if (!ind || ind.categoria !== cat) throw new Error('Indicador inválido para esta categoria.')
  const hoje = hojeBr()
  const j = janelas(p.inicio, p.janela, p.carencia, hoje)
  const fim = j.depois.fim >= j.depois.inicio ? j.depois.fim : j.antes.fim
  const serie = await cache.consultar(JSON.stringify({ i: ind.id, ini: j.antes.inicio, fim, f: p.filtros }), 10 * 60_000, atualizar, () => ind.serie(j.antes.inicio, fim, p.filtros))
  return { indicador: ind.id, ...comparar(serie, { inicioAcao: p.inicio, janela: p.janela, carencia: p.carencia, hoje, melhor: ind.melhor, meta: p.meta }) }
}

export async function planoAcaoRoutes(fastify: FastifyInstance) {
  // Central de ações (Direção, permissão CENTRAL_ACOES): todas as ações de todas as categorias, só leitura.
  // Indicador vai com o nome legível; o resultado (antes × depois) fica na tela da categoria.
  fastify.get('/clinux/central-acoes', async (_request, reply) => {
    try {
      const acoes = await listarTodasAcoes()
      return reply.header('Cache-Control', 'no-store').send({ acoes: acoes.map(a => ({ ...a, indicadorNome: indicador(a.indicador)?.nome ?? a.indicador })) })
    } catch (err) { return reply.code(500).send({ error: `Erro ao ler as ações: ${erro(err)}` }) }
  })
  fastify.get('/clinux/central-acoes/:id/andamento', async (request, reply) => {
    const id = idNum.safeParse((request.params as { id?: string }).id)
    if (!id.success) return reply.code(404).send({ error: 'Ação não encontrada.' })
    try { return { andamento: await listarAndamento(id.data) } }
    catch (err) { return reply.code(500).send({ error: `Erro ao ler o andamento: ${erro(err)}` }) }
  })

  fastify.get('/clinux/plano-acao/:categoria/opcoes', async (request, reply) => {
    const c = categoria.safeParse((request.params as { categoria?: string }).categoria)
    if (!c.success) return reply.code(404).send({ error: 'Categoria inválida.' })
    try {
      const o = await opcoes()
      return { indicadores: catalogo(c.data), status: STATUS_ACAO, modalidades: o.modalidades, convenios: o.convenios }
    } catch (err) { return reply.code(500).send({ error: `Erro ao carregar as opções: ${erro(err)}` }) }
  })

  fastify.get('/clinux/plano-acao/:categoria', async (request, reply) => {
    const c = categoria.safeParse((request.params as { categoria?: string }).categoria)
    if (!c.success) return reply.code(404).send({ error: 'Categoria inválida.' })
    try { return reply.header('Cache-Control', 'no-store').send({ acoes: await listarAcoes(c.data) }) }
    catch (err) { return reply.code(500).send({ error: `Erro ao ler o plano de ação: ${erro(err)}` }) }
  })

  // Prévia do resultado no formulário, antes de salvar.
  fastify.get('/clinux/plano-acao/:categoria/simular', async (request, reply) => {
    const c = categoria.safeParse((request.params as { categoria?: string }).categoria)
    if (!c.success) return reply.code(404).send({ error: 'Categoria inválida.' })
    const q = parametros.safeParse(request.query)
    if (!q.success) return reply.code(400).send({ error: q.error.issues[0]?.message ?? 'Parâmetros inválidos.' })
    const v = validar(c.data, q.data)
    if ('erro' in v) return reply.code(400).send({ error: v.erro })
    try { return await calcularResultado(c.data, { ...q.data, filtros: v.filtros }) }
    catch (err) { request.log.error({ err }, 'plano de ação: simular'); return reply.code(500).send({ error: `Erro ao calcular o resultado: ${erro(err)}` }) }
  })

  fastify.get('/clinux/plano-acao/:categoria/:id/resultado', async (request, reply) => {
    const prm = request.params as { categoria?: string; id?: string }
    const c = categoria.safeParse(prm.categoria), id = idNum.safeParse(prm.id)
    if (!c.success || !id.success) return reply.code(404).send({ error: 'Ação não encontrada.' })
    const a = await obterAcao(c.data, id.data).catch(() => null)
    if (!a) return reply.code(404).send({ error: 'Ação não encontrada.' })
    try { return await calcularResultado(c.data, a, (request.query as { atualizar?: string }).atualizar === '1') }
    catch (err) { request.log.error({ err }, 'plano de ação: resultado'); return reply.code(500).send({ error: `Erro ao calcular o resultado: ${erro(err)}` }) }
  })

  fastify.get('/clinux/plano-acao/:categoria/:id/andamento', async (request, reply) => {
    const prm = request.params as { categoria?: string; id?: string }
    const c = categoria.safeParse(prm.categoria), id = idNum.safeParse(prm.id)
    if (!c.success || !id.success || !(await obterAcao(c.data, id.data).catch(() => null))) return reply.code(404).send({ error: 'Ação não encontrada.' })
    return { andamento: await listarAndamento(id.data) }
  })

  fastify.post('/clinux/plano-acao/:categoria/:id/andamento', async (request, reply) => {
    const prm = request.params as { categoria?: string; id?: string }
    const c = categoria.safeParse(prm.categoria), id = idNum.safeParse(prm.id)
    if (!c.success || !id.success || !(await obterAcao(c.data, id.data).catch(() => null))) return reply.code(404).send({ error: 'Ação não encontrada.' })
    const t = z.object({ texto: z.string().trim().min(1, 'Escreva a anotação.').max(4000) }).safeParse(request.body)
    if (!t.success) return reply.code(400).send({ error: t.error.issues[0]?.message ?? 'Anotação inválida.' })
    await anotar(id.data, t.data.texto, ator(request.headers))
    return { andamento: await listarAndamento(id.data) }
  })

  const salvar = async (cat: string | undefined, idTexto: string | undefined, body: unknown, por: string) => {
    const c = categoria.safeParse(cat)
    if (!c.success) return { status: 404, corpo: { error: 'Categoria inválida.' } }
    const b = acao.safeParse(body)
    if (!b.success) return { status: 400, corpo: { error: b.error.issues[0]?.message ?? 'Dados inválidos.' } }
    const v = validar(c.data, b.data)
    if ('erro' in v) return { status: 400, corpo: { error: v.erro } }
    if (b.data.prazo && b.data.prazo < b.data.inicio) return { status: 400, corpo: { error: 'O prazo não pode ser antes do início.' } }
    const d: DadosAcao = {
      titulo: b.data.titulo, descricao: b.data.descricao, responsavel: b.data.responsavel, indicador: b.data.indicador, filtros: v.filtros,
      inicio: b.data.inicio, prazo: b.data.prazo, janela: b.data.janela, carencia: b.data.carencia, meta: b.data.meta, status: b.data.status, conclusao: b.data.conclusao,
    }
    if (idTexto === undefined) return { status: 200, corpo: { acao: await criarAcao(c.data, d, por) } }
    const id = idNum.safeParse(idTexto)
    const a = id.success ? await atualizarAcao(c.data, id.data, d, por) : null
    return a ? { status: 200, corpo: { acao: a } } : { status: 404, corpo: { error: 'Ação não encontrada.' } }
  }

  fastify.post('/clinux/plano-acao/:categoria', async (request, reply) => {
    try {
      const r = await salvar((request.params as { categoria?: string }).categoria, undefined, request.body, ator(request.headers))
      return reply.code(r.status).send(r.corpo)
    } catch (err) { return reply.code(500).send({ error: `Erro ao salvar a ação: ${erro(err)}` }) }
  })

  fastify.put('/clinux/plano-acao/:categoria/:id', async (request, reply) => {
    const prm = request.params as { categoria?: string; id?: string }
    try {
      const r = await salvar(prm.categoria, prm.id ?? '', request.body, ator(request.headers))
      return reply.code(r.status).send(r.corpo)
    } catch (err) { return reply.code(500).send({ error: `Erro ao salvar a ação: ${erro(err)}` }) }
  })

  fastify.delete('/clinux/plano-acao/:categoria/:id', async (request, reply) => {
    const prm = request.params as { categoria?: string; id?: string }
    const c = categoria.safeParse(prm.categoria), id = idNum.safeParse(prm.id)
    if (!c.success || !id.success) return reply.code(404).send({ error: 'Ação não encontrada.' })
    try { return (await excluirAcao(c.data, id.data)) ? { ok: true } : reply.code(404).send({ error: 'Ação não encontrada.' }) }
    catch (err) { return reply.code(500).send({ error: `Erro ao excluir a ação: ${erro(err)}` }) }
  })
}
