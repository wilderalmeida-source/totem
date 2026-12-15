import { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { ajudaDaTela, carregarModelo, obterIndice, perguntar, statusModelo } from '../lib/ajuda'
import { responderComDados } from '../lib/ajuda-dados/intencoes'
import { diagnosticoVales } from '../lib/ajuda-dados/consultas'
import { configIA } from '../lib/ia/cloudflare'
import { iaDisponivel, reservarUso, responderComIA } from '../lib/ia/orquestrador'

// Ajudante (botão em todas as telas do painel): explica a tela aberta e responde "onde fica / o que é / como faço".
// Textos da base de ajuda e, para as perguntas do catálogo (lib/ajuda-dados), números agregados do Clinux
// (somente leitura, sem dados de paciente), conferindo a permissão de quem pergunta. As perguntas não são gravadas.

const href = z.string().regex(/^\/[a-z0-9\-/]*$/).max(200)
const permissoes = (h: Record<string, unknown>) => (typeof h['x-admin-permissoes'] === 'string' ? h['x-admin-permissoes'].split(',').filter(Boolean) : [])
const hojeBr = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
const erro = (err: unknown) => (err instanceof Error ? err.message.split(/\r?\n/).map(l => l.trim()).filter(Boolean).slice(-1).join(' ') : String(err))

export async function ajudaRoutes(fastify: FastifyInstance) {
  // Carrega o modelo em segundo plano depois que o servidor subir (a primeira pergunta não espera o download).
  fastify.addHook('onReady', async () => {
    setTimeout(() => { void carregarModelo(obterIndice().docs, { info: m => fastify.log.info(m), warn: (o, m) => fastify.log.warn(o, m) }) }, 5_000).unref()
  })

  fastify.get('/clinux/ajuda/perguntar', async (request, reply) => {
    const q = z.object({ q: z.string().trim().min(2).max(200), tela: href.optional() }).safeParse(request.query)
    if (!q.success) return reply.code(400).send({ error: 'Escreva a pergunta (de 2 a 200 caracteres).' })
    // Pergunta de números (catálogo): responde com dados; a busca na ajuda vem junto (telas e conceitos ligados).
    let dados = null, semPermissao = false, erroDados: string | null = null
    try {
      const r = await responderComDados(q.data.q, hojeBr(), permissoes(request.headers))
      if (r && 'semPermissao' in r) semPermissao = true
      else dados = r
    } catch (err) { request.log.error({ err }, 'ajudante com dados'); erroDados = `Não consegui calcular agora: ${erro(err)}` }
    return { ...(await perguntar(q.data.q, q.data.tela)), dados, semPermissao, erroDados }
  })

  fastify.get('/clinux/ajuda/tela', async (request, reply) => {
    const q = z.object({ href }).safeParse(request.query)
    if (!q.success) return reply.code(400).send({ error: 'Tela inválida.' })
    return { ajuda: ajudaDaTela(q.data.href), modelo: statusModelo().estado }
  })

  fastify.get('/clinux/ajuda/status', async () => ({ ...statusModelo(), iaNuvem: iaDisponivel() }))

  // Pergunta livre à IA na nuvem (só saída HTTPS para a Cloudflare). Nomes viram códigos antes de sair;
  // a IA só usa as ferramentas que o usuário pode usar. Nem a pergunta nem a resposta são gravadas.
  fastify.get('/clinux/ajuda/ia', async (request, reply) => {
    if (!iaDisponivel()) return reply.code(503).send({ error: 'A IA na nuvem não está configurada neste servidor.' })
    const q = z.object({ q: z.string().trim().min(3).max(300), tela: href.optional() }).safeParse(request.query)
    if (!q.success) return reply.code(400).send({ error: 'Escreva a pergunta (de 3 a 300 caracteres).' })
    const usuario = typeof request.headers['x-admin-actor'] === 'string' ? request.headers['x-admin-actor'] : request.ip
    const limite = reservarUso(usuario, hojeBr())
    if (limite) return reply.code(429).send({ error: limite })
    const r = await responderComIA({ pergunta: q.data.q, hoje: hojeBr(), permissoes: permissoes(request.headers), tela: q.data.tela })
    // Só metadados no log (sem pergunta, resposta ou nomes).
    request.log.info({ ia: { modelo: configIA().modelo, ferramentas: r.ferramentas, foraDoEscopo: !!r.foraDoEscopo, falhou: !!r.aviso } }, 'ajudante IA')
    return r
  })

  // Diagnóstico para descobrir como os vales dos médicos são lançados (contas a pagar dos fornecedores dos médicos).
  fastify.get('/clinux/ajuda/diagnostico-vales', async (request, reply) => {
    const p = permissoes(request.headers)
    if (!p.includes('*') && !p.includes('REPASSE') && !p.includes('FINANCEIRO')) return reply.code(403).send({ error: 'Acesso não permitido.' })
    const rows = await diagnosticoVales(180)
    return { contas: rows.map(r => ({ conta: r.conta, grupo: r.grupo, lancamentos: Number(r.lancamentos), valor: Number(r.valor ?? 0), comVale: Number(r.com_vale), exemplo: r.exemplo })) }
  })
}
