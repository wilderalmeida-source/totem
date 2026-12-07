import { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { googleConfigurado, lerAvaliacoesGoogle, lerResumoPlaces, placesConfigurado, type ResultadoGoogle } from '../lib/google-reviews'
import { formsConfigurado, lerRespostasForms, type ResultadoForms } from '../lib/google-forms'

// Dashboard "NPS e avaliações" (Analíticos → Experiência do paciente).
//   NPS interno = respostas do sistema de NPS (pasta nps/), lidas pela rota /api/integracao/respostas dele.
//                 Configuração no env do backend: NPS_URL (ex.: http://192.168.1.103:3000) e NPS_API_TOKEN.
//   Google      = avaliações do perfil no Google Business Profile (ver lib/google-reviews.ts). Sem OAuth, mas com
//                 chave de API (Places), vem só a nota geral, o total e as 5 avaliações mais relevantes (modo "places").
//   Forms       = respostas de um Google Forms (ver lib/google-forms.ts), fonte separada.
// O período anterior (mesmo tamanho, logo antes do início) vem junto para as comparações.
// Nome e telefone dos detratores só saem com o cabeçalho x-nps-contatos: 1, que o proxy do front
// envia apenas para quem tem a permissão NPS_CONTATOS.
// Uma fonte com erro não derruba a outra: o erro vai no campo "erro" daquela fonte.

const dataIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const filtros = z.object({ inicio: dataIso, fim: dataIso, atualizar: z.string().optional() }).superRefine((f, ctx) => {
  if (f.inicio > f.fim) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'A data inicial deve ser anterior à final.' })
  else if ((Date.parse(f.fim) - Date.parse(f.inicio)) / 86_400_000 > 366) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'O período máximo é de 1 ano.' })
})

const FUSO = 'America/Sao_Paulo'
const diaLocal = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso))
const somarDias = (dia: string, n: number) => new Date(Date.parse(`${dia}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)

export function periodoAnterior(inicio: string, fim: string) {
  const dias = Math.round((Date.parse(fim) - Date.parse(inicio)) / 86_400_000) + 1
  return { inicio: somarDias(inicio, -dias), fim: somarDias(inicio, -1) }
}

type RespostaNps = { id: number; protocol?: string | null; score: number; sector: string; comment: string | null; contactName: string | null; contactPhone: string | null; resolved: boolean; createdAt: string }

async function lerNps(inicio: string, fim: string): Promise<RespostaNps[]> {
  const base = process.env.NPS_URL, tokenNps = process.env.NPS_API_TOKEN
  const url = new URL('/api/integracao/respostas', base!.endsWith('/') ? base : `${base}/`)
  url.search = new URLSearchParams({ inicio, fim }).toString()
  let res: Response
  try { res = await fetch(url, { headers: { Authorization: `Bearer ${tokenNps}` }, signal: AbortSignal.timeout(20_000) }) }
  catch { throw new Error(`Sistema de NPS fora do ar ou inacessível em ${url.origin}.`) }
  const j = await res.json().catch(() => ({})) as { respostas?: RespostaNps[]; error?: string }
  if (res.status === 401) throw new Error('O sistema de NPS recusou o token: confira se NPS_API_TOKEN é igual nos dois sistemas.')
  if (res.status === 503) throw new Error('A integração está desligada no sistema de NPS: defina NPS_API_TOKEN lá também.')
  if (res.status === 404) throw new Error('O sistema de NPS não tem a rota de integração: atualize-o (rebuild) com a versão nova do server.js.')
  if (!res.ok || !Array.isArray(j.respostas)) throw new Error(`Sistema de NPS: ${j.error ?? `erro ${res.status}`}.`)
  return j.respostas
}

const cache = new Map<string, { expira: number; lidoEm: number; valor: unknown }>()
/** `forcarAposMs`: o botão Atualizar só refaz a leitura se o valor guardado tiver pelo menos essa idade. */
async function emCache<T>(chave: string, ms: number, forcar: boolean, ler: () => Promise<T>, forcarAposMs = 0): Promise<T> {
  const c = cache.get(chave)
  if (c && c.expira > Date.now() && (!forcar || Date.now() - c.lidoEm < forcarAposMs)) return c.valor as T
  const valor = await ler()
  cache.set(chave, { expira: Date.now() + ms, lidoEm: Date.now(), valor })
  while (cache.size > 40) cache.delete(cache.keys().next().value as string)
  return valor
}

const erroDe = (e: unknown) => (e instanceof Error ? e.message : String(e))

export async function npsRoutes(fastify: FastifyInstance) {
  fastify.get('/clinux/nps/resumo', async (request, reply) => {
    const q = filtros.safeParse(request.query)
    if (!q.success) return reply.code(400).send({ error: q.error.issues[0]?.message ?? 'Período inválido.' })
    const { inicio, fim } = q.data
    const forcar = q.data.atualizar === '1'
    const anterior = periodoAnterior(inicio, fim)
    const contatos = request.headers['x-nps-contatos'] === '1'

    const npsConfigurado = Boolean(process.env.NPS_URL && (process.env.NPS_API_TOKEN ?? '').length >= 32)
    // OAuth (todas as avaliações) tem prioridade; sem ele, a chave de API (Places).
    const gCompleto = googleConfigurado()
    const gPlaces = !gCompleto && placesConfigurado()
    const gConfigurado = gCompleto || gPlaces
    const fConfigurado = formsConfigurado()

    const [nps, google, forms] = await Promise.all([
      npsConfigurado
        ? Promise.all([
            emCache(`nps|${inicio}|${fim}`, 2 * 60_000, forcar, () => lerNps(inicio, fim)),
            emCache(`nps|${anterior.inicio}|${anterior.fim}`, 10 * 60_000, forcar, () => lerNps(anterior.inicio, anterior.fim)),
          ]).then(([atual, ant]) => ({ atual, ant, erro: null as string | null }), e => ({ atual: [], ant: [], erro: erroDe(e) }))
        : Promise.resolve({ atual: [] as RespostaNps[], ant: [] as RespostaNps[], erro: null as string | null }),
      gConfigurado
        ? (gCompleto
            // O Atualizar só relê o Google se a leitura guardada tiver 2 min ou mais: cliques seguidos não gastam cota.
            ? emCache(`google|${anterior.inicio}`, 30 * 60_000, forcar, () => lerAvaliacoesGoogle(anterior.inicio), 2 * 60_000)
            // Places cobra por consulta com avaliações: guarda 6 h, e o Atualizar só refaz depois de 15 min.
            : emCache('google-places', 6 * 60 * 60_000, forcar, () => lerResumoPlaces(), 15 * 60_000))
            .then(r => ({ r, erro: null as string | null }), e => ({ r: null as ResultadoGoogle | null, erro: erroDe(e) }))
        : Promise.resolve({ r: null as ResultadoGoogle | null, erro: null as string | null }),
      fConfigurado
        ? emCache(`forms|${anterior.inicio}`, 5 * 60_000, forcar, () => lerRespostasForms(anterior.inicio))
            .then(r => ({ r, erro: null as string | null }), e => ({ r: null as ResultadoForms | null, erro: erroDe(e) }))
        : Promise.resolve({ r: null as ResultadoForms | null, erro: null as string | null }),
    ])

    const respostas = nps.atual.map(r => ({
      id: r.id, protocolo: r.protocol ?? null, nota: Number(r.score), setor: r.sector, comentario: (r.comment ?? '').trim(), resolvido: Boolean(r.resolved),
      data: r.createdAt, dia: diaLocal(r.createdAt),
      ...(contatos ? { contato: { nome: (r.contactName ?? '').trim(), telefone: (r.contactPhone ?? '').trim() } } : {}),
    }))
    const doGoogle = (google.r?.avaliacoes ?? []).map(a => ({ ...a, dia: diaLocal(a.criadaEm) }))
    const modoGoogle = google.r?.modo ?? (gCompleto ? 'completo' : gPlaces ? 'places' : null)
    const doForms = (forms.r?.respostas ?? []).map(r => ({ id: r.id, nota: r.nota, classe: r.classe, setor: r.setor, comentario: r.comentario, data: r.criadaEm, dia: diaLocal(r.criadaEm) }))

    return reply.header('Cache-Control', 'no-store').send({
      periodo: { inicio, fim }, anterior, contatos,
      nps: {
        configurado: npsConfigurado, erro: nps.erro, respostas,
        anterior: nps.ant.map(r => ({ nota: Number(r.score), setor: r.sector, dia: diaLocal(r.createdAt) })),
      },
      google: {
        configurado: gConfigurado, modo: modoGoogle, erro: google.erro, media: google.r?.media ?? null, total: google.r?.total ?? null, link: google.r?.link ?? null,
        // Modo places: são as 5 "mais relevantes" do Google, de qualquer data, então vão todas, sem recorte de período.
        avaliacoes: modoGoogle === 'places' ? doGoogle : doGoogle.filter(a => a.dia >= inicio && a.dia <= fim),
        anterior: modoGoogle === 'places' ? [] : doGoogle.filter(a => a.dia >= anterior.inicio && a.dia <= anterior.fim).map(a => ({ estrelas: a.estrelas, dia: a.dia })),
      },
      forms: {
        configurado: fConfigurado, erro: forms.erro, titulo: forms.r?.titulo ?? null, escala: forms.r?.escala ?? null,
        respostas: doForms.filter(r => r.dia >= inicio && r.dia <= fim),
        anterior: doForms.filter(r => r.dia >= anterior.inicio && r.dia <= anterior.fim).map(r => ({ classe: r.classe, setor: r.setor, dia: r.dia })),
      },
      atualizadoEm: new Date().toISOString(),
    })
  })
}
