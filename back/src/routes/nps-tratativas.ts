import { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { apagarResposta, googleConfigurado, idAvaliacaoValido, LIMITE_RESPOSTA, responderAvaliacao } from '../lib/google-reviews'
import { FONTES, STATUS, STATUS_FINAIS, lerHistorico, lerTratativas, registrarRespostaGoogle, salvarTratativa } from '../lib/nps-tratativas'
import { configIA, textoCloudflare } from '../lib/ia/cloudflare'
import { mascararContatos } from '../lib/ia/anonimizar'
import { esquecerLeituras } from './nps'

// Tratativas do NPS e resposta às avaliações do Google (Analíticos → NPS e avaliações).
//   Ver as tratativas: permissão NPS (o proxy do front confere).
//   Registrar tratativa: NPS_TRATAR. Publicar/apagar resposta no Google e pedir rascunho à IA: NPS_RESPONDER.
//   O proxy confere a permissão e repassa x-nps-tratar / x-nps-responder; o back confere de novo.
// Pesquisa da clínica: ao encerrar (resolvida, sem retorno, sem ação) marca "resolvido" no sistema de NPS; ao reabrir, desmarca.
// Rascunho da IA: só a nota e o comentário (com contatos mascarados) vão para a Cloudflare; nunca o nome do autor.
//   Pergunta e resposta não são registradas em log.

const dataIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const ref = z.string().trim().min(1).max(300)
const periodo = z.object({ inicio: dataIso, fim: dataIso })
const historico = z.object({ fonte: z.enum(FONTES), ref })
const tratativa = z.object({
  fonte: z.enum(FONTES), ref, dia: dataIso, status: z.enum(STATUS),
  responsavel: z.string().trim().max(100).nullish().transform(v => v || null),
  anotacao: z.string().trim().max(2000).nullish().transform(v => v || null),
})
const resposta = z.object({ id: z.string().refine(idAvaliacaoValido, 'Avaliação inválida.'), dia: dataIso, texto: z.string().trim().min(1, 'Escreva a resposta.').max(LIMITE_RESPOSTA, `Máximo de ${LIMITE_RESPOSTA} caracteres.`) })
const apagar = z.object({ id: z.string().refine(idAvaliacaoValido, 'Avaliação inválida.'), dia: dataIso })
const rascunho = z.object({ estrelas: z.coerce.number().int().min(1).max(5), comentario: z.string().max(4000).default('') })

const ator = (h: Record<string, unknown>) => {
  const a = h['x-admin-actor']
  return typeof a === 'string' && /^[a-zA-Z0-9_.@-]{1,100}$/.test(a) ? a : 'nao_identificado'
}
const pode = (h: Record<string, unknown>) => ({ tratar: h['x-nps-tratar'] === '1', responder: h['x-nps-responder'] === '1' })
const erro = (err: unknown) => (err instanceof Error ? err.message.split(/\r?\n/).map(l => l.trim()).filter(Boolean).slice(-2).join(' ') : String(err))
const contatoClinica = () => (process.env.NPS_CONTATO_CLINICA ?? '').trim().slice(0, 200) || null

/** Marca/desmarca "resolvido" no sistema de NPS. Falha não desfaz a tratativa: volta como aviso. */
export async function sincronizarPesquisa(id: string, resolvido: boolean, env: NodeJS.ProcessEnv = process.env, f: typeof fetch = fetch): Promise<string | null> {
  const base = env.NPS_URL, token = env.NPS_API_TOKEN ?? ''
  if (!base || token.length < 32) return 'Sistema de NPS não conectado: a situação ficou só no Totem.'
  if (!/^\d{1,12}$/.test(id)) return 'Resposta da pesquisa inválida.'
  const url = new URL(`/api/integracao/respostas/${id}/resolvido`, base.endsWith('/') ? base : `${base}/`)
  try {
    const r = await f(url, { method: 'PATCH', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ resolved: resolvido }), signal: AbortSignal.timeout(15_000) })
    if (r.ok) return null
    if (r.status === 404) return 'O sistema de NPS não tem a rota de tratativa (atualize-o) ou a resposta não existe: a situação ficou só no Totem.'
    return `O sistema de NPS recusou a atualização (erro ${r.status}): a situação ficou só no Totem.`
  } catch { return 'Sistema de NPS fora do ar: a situação ficou só no Totem.' }
}

const PROMPT_RASCUNHO = `Você escreve respostas públicas de uma clínica de diagnóstico por imagem às avaliações do Google.
Regras obrigatórias (sigilo em saúde, CFM e LGPD):
- Nunca confirme nem dê a entender que o autor é ou foi paciente. Não cite exame, data, resultado, laudo, médico, setor de atendimento específico nem nome de pessoa.
- Não repita dados pessoais do comentário.
- Avaliação positiva: agradeça de forma calorosa e breve.
- Avaliação negativa ou neutra: agradeça o retorno, lamente a experiência relatada sem admitir fatos, diga que a clínica leva o retorno a sério e convide a pessoa a falar com a clínica pelo canal informado.
- Português do Brasil, tom cordial e profissional, de 2 a 4 frases, até 600 caracteres, sem assinatura com nome, sem emojis.
Responda só com o texto da resposta.`

export async function npsTratativasRoutes(fastify: FastifyInstance) {
  fastify.get('/clinux/nps/tratativas', async (request, reply) => {
    const q = periodo.safeParse(request.query)
    if (!q.success) return reply.code(400).send({ error: 'Período inválido.' })
    try {
      return reply.header('Cache-Control', 'no-store').send({
        tratativas: await lerTratativas(q.data.inicio, q.data.fim), finais: STATUS_FINAIS,
        pode: pode(request.headers), googleResponde: googleConfigurado(), ia: configIA().ativa, contatoClinica: contatoClinica(),
      })
    } catch (err) {
      request.log.error({ err }, 'tratativas do NPS')
      return reply.code(500).send({ error: `Erro ao ler as tratativas: ${erro(err)}` })
    }
  })

  fastify.get('/clinux/nps/tratativas/historico', async (request, reply) => {
    const q = historico.safeParse(request.query)
    if (!q.success) return reply.code(400).send({ error: 'Pedido inválido.' })
    try { return { historico: await lerHistorico(q.data.fonte, q.data.ref) } }
    catch (err) { return reply.code(500).send({ error: `Erro ao ler o histórico: ${erro(err)}` }) }
  })

  fastify.put('/clinux/nps/tratativas', async (request, reply) => {
    if (!pode(request.headers).tratar) return reply.code(403).send({ error: 'Sem permissão para registrar tratativas.' })
    const b = tratativa.safeParse(request.body)
    if (!b.success) return reply.code(400).send({ error: b.error.issues[0]?.message ?? 'Dados inválidos.' })
    try {
      const r = await salvarTratativa(b.data, ator(request.headers))
      let aviso: string | null = null
      if (b.data.fonte === 'pesquisa' && r.mudouStatus) {
        aviso = await sincronizarPesquisa(b.data.ref, STATUS_FINAIS.includes(b.data.status))
        if (!aviso) esquecerLeituras()
      }
      return { tratativa: r.tratativa, aviso }
    } catch (err) {
      request.log.error({ err }, 'salvar tratativa do NPS')
      return reply.code(500).send({ error: `Erro ao salvar a tratativa: ${erro(err)}` })
    }
  })

  fastify.put('/clinux/nps/google/resposta', async (request, reply) => {
    if (!pode(request.headers).responder) return reply.code(403).send({ error: 'Sem permissão para responder no Google.' })
    const b = resposta.safeParse(request.body)
    if (!b.success) return reply.code(400).send({ error: b.error.issues[0]?.message ?? 'Dados inválidos.' })
    let publicada: { resposta: string; respondidaEm: string }
    try { publicada = await responderAvaliacao(b.data.id, b.data.texto) }
    catch (err) { return reply.code(502).send({ error: erro(err) }) }
    esquecerLeituras()
    // Já está publicada: se o registro falhar, avisa, mas não devolve erro (não pode parecer que não publicou).
    try {
      const t = await registrarRespostaGoogle(b.data.id, b.data.dia, publicada.resposta, ator(request.headers))
      return { ...publicada, tratativa: t, aviso: null }
    } catch (err) {
      request.log.error({ err }, 'registrar resposta do Google')
      return { ...publicada, tratativa: null, aviso: 'Resposta publicada no Google, mas não foi possível registrar no histórico.' }
    }
  })

  fastify.delete('/clinux/nps/google/resposta', async (request, reply) => {
    if (!pode(request.headers).responder) return reply.code(403).send({ error: 'Sem permissão para responder no Google.' })
    const q = apagar.safeParse(request.query)
    if (!q.success) return reply.code(400).send({ error: q.error.issues[0]?.message ?? 'Dados inválidos.' })
    try { await apagarResposta(q.data.id) }
    catch (err) { return reply.code(502).send({ error: erro(err) }) }
    esquecerLeituras()
    try { await registrarRespostaGoogle(q.data.id, q.data.dia, null, ator(request.headers)) }
    catch (err) { request.log.error({ err }, 'registrar resposta apagada do Google') }
    return { ok: true }
  })

  fastify.post('/clinux/nps/google/rascunho', async (request, reply) => {
    if (!pode(request.headers).responder) return reply.code(403).send({ error: 'Sem permissão para responder no Google.' })
    if (!configIA().ativa) return reply.code(503).send({ error: 'IA não configurada no servidor.' })
    const b = rascunho.safeParse(request.body)
    if (!b.success) return reply.code(400).send({ error: 'Dados inválidos.' })
    const canal = contatoClinica() ?? 'os canais oficiais de atendimento da clínica'
    try {
      const texto = await textoCloudflare([
        { role: 'system', content: PROMPT_RASCUNHO },
        { role: 'user', content: `Canal de contato da clínica: ${canal}\nNota: ${b.data.estrelas} de 5 estrelas\nComentário: ${mascararContatos(b.data.comentario.trim()) || '(sem comentário, só a nota)'}` },
      ], AbortSignal.timeout(30_000))
      return { texto: texto.replace(/^["“]|["”]$/g, '').slice(0, LIMITE_RESPOSTA) }
    } catch (err) {
      return reply.code(502).send({ error: `Não foi possível gerar o rascunho: ${erro(err)}` })
    }
  })
}
