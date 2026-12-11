import { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { ajudaDaTela, carregarModelo, obterIndice, perguntar, statusModelo } from '../lib/ajuda'

// Ajudante (botão em todas as telas do painel): explica a tela aberta e responde "onde fica / o que é / como faço".
// Só textos da base de ajuda; nenhuma consulta ao Clinux. As perguntas não são gravadas.

const href = z.string().regex(/^\/[a-z0-9\-/]*$/).max(200)

export async function ajudaRoutes(fastify: FastifyInstance) {
  // Carrega o modelo em segundo plano depois que o servidor subir (a primeira pergunta não espera o download).
  fastify.addHook('onReady', async () => {
    setTimeout(() => { void carregarModelo(obterIndice().docs, { info: m => fastify.log.info(m), warn: (o, m) => fastify.log.warn(o, m) }) }, 5_000).unref()
  })

  fastify.get('/clinux/ajuda/perguntar', async (request, reply) => {
    const q = z.object({ q: z.string().trim().min(2).max(200), tela: href.optional() }).safeParse(request.query)
    if (!q.success) return reply.code(400).send({ error: 'Escreva a pergunta (de 2 a 200 caracteres).' })
    return perguntar(q.data.q, q.data.tela)
  })

  fastify.get('/clinux/ajuda/tela', async (request, reply) => {
    const q = z.object({ href }).safeParse(request.query)
    if (!q.success) return reply.code(400).send({ error: 'Tela inválida.' })
    return { ajuda: ajudaDaTela(q.data.href), modelo: statusModelo().estado }
  })

  fastify.get('/clinux/ajuda/status', async () => statusModelo())
}
