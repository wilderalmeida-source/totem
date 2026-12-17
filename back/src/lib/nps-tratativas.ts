import { PrismaLog } from '../../config/prismalog'

// Tratativas do NPS (banco de configurações do totem; nada é gravado no Clinux).
//   nps_tratativas           - situação atual de cada resposta/avaliação tratada (uma por fonte + id na fonte).
//   nps_tratativas_historico - linha do tempo: mudança de situação, anotação, resposta publicada/apagada no Google.
// Fontes: 'pesquisa' (sistema de NPS da clínica), 'google' (Business Profile) e 'forms' (Google Forms).
// dia = data da resposta/avaliação (para ler as tratativas do período da tela). Sem registro = pendente.

export const FONTES = ['pesquisa', 'google', 'forms'] as const
export type FonteTratativa = typeof FONTES[number]
export const STATUS = ['pendente', 'em_andamento', 'resolvida', 'sem_retorno', 'sem_acao'] as const
export type StatusTratativa = typeof STATUS[number]
/** Situações que encerram a tratativa (saem da fila de pendentes). */
export const STATUS_FINAIS: StatusTratativa[] = ['resolvida', 'sem_retorno', 'sem_acao']
export type TipoHistorico = 'status' | 'anotacao' | 'resposta_google' | 'resposta_google_apagada'

export type Tratativa = { status: StatusTratativa; responsavel: string | null; atualizadoEm: string; atualizadoPor: string }
export type EventoHistorico = { id: number; tipo: TipoHistorico; status: StatusTratativa | null; texto: string | null; por: string; em: string }

let prontas = false
export async function garantirTabelas() {
  if (prontas) return
  await PrismaLog.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS nps_tratativas (
    fonte TEXT NOT NULL, ref TEXT NOT NULL, dia DATE NOT NULL, status TEXT NOT NULL, responsavel TEXT,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT now(), criado_por TEXT NOT NULL,
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(), atualizado_por TEXT NOT NULL,
    PRIMARY KEY (fonte, ref))`)
  await PrismaLog.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS nps_tratativas_historico (
    id SERIAL PRIMARY KEY, fonte TEXT NOT NULL, ref TEXT NOT NULL, tipo TEXT NOT NULL, status TEXT, texto TEXT,
    por TEXT NOT NULL, em TIMESTAMPTZ NOT NULL DEFAULT now())`)
  await PrismaLog.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS nps_tratativas_historico_ref ON nps_tratativas_historico (fonte, ref)`)
  await PrismaLog.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS nps_tratativas_dia ON nps_tratativas (dia)`)
  prontas = true
}

type Linha = { fonte: string; ref: string; status: string; responsavel: string | null; atualizado_em: Date; atualizado_por: string }
const paraTratativa = (r: Linha): Tratativa => ({ status: r.status as StatusTratativa, responsavel: r.responsavel, atualizadoEm: r.atualizado_em.toISOString(), atualizadoPor: r.atualizado_por })

/** Tratativas das respostas/avaliações do período (pela data do item), por "fonte:ref". */
export async function lerTratativas(inicio: string, fim: string): Promise<Record<string, Tratativa>> {
  await garantirTabelas()
  const rows = await PrismaLog.$queryRaw<Linha[]>`
    SELECT fonte, ref, status, responsavel, atualizado_em, atualizado_por FROM nps_tratativas WHERE dia BETWEEN ${inicio}::date AND ${fim}::date`
  return Object.fromEntries(rows.map(r => [`${r.fonte}:${r.ref}`, paraTratativa(r)]))
}

export async function lerHistorico(fonte: FonteTratativa, ref: string): Promise<EventoHistorico[]> {
  await garantirTabelas()
  const rows = await PrismaLog.$queryRaw<Array<{ id: number; tipo: string; status: string | null; texto: string | null; por: string; em: Date }>>`
    SELECT id, tipo, status, texto, por, em FROM nps_tratativas_historico WHERE fonte = ${fonte} AND ref = ${ref} ORDER BY em DESC, id DESC LIMIT 200`
  return rows.map(r => ({ id: Number(r.id), tipo: r.tipo as TipoHistorico, status: (r.status as StatusTratativa | null) ?? null, texto: r.texto, por: r.por, em: r.em.toISOString() }))
}

export type DadosTratativa = { fonte: FonteTratativa; ref: string; dia: string; status: StatusTratativa; responsavel: string | null; anotacao: string | null }

/** Grava a situação e registra no histórico o que mudou (situação, responsável e/ou anotação). */
export async function salvarTratativa(d: DadosTratativa, por: string) {
  await garantirTabelas()
  return PrismaLog.$transaction(async tx => {
    const atual = await tx.$queryRaw<Linha[]>`SELECT fonte, ref, status, responsavel, atualizado_em, atualizado_por FROM nps_tratativas WHERE fonte = ${d.fonte} AND ref = ${d.ref} FOR UPDATE`
    const antes = atual[0]
    const mudouStatus = (antes?.status ?? 'pendente') !== d.status
    const mudouResp = (antes?.responsavel ?? null) !== d.responsavel
    if (!mudouStatus && !mudouResp && !d.anotacao) return { tratativa: antes ? paraTratativa(antes) : null, mudouStatus: false }
    const rows = await tx.$queryRaw<Linha[]>`
      INSERT INTO nps_tratativas (fonte, ref, dia, status, responsavel, criado_por, atualizado_por)
      VALUES (${d.fonte}, ${d.ref}, ${d.dia}::date, ${d.status}, ${d.responsavel}, ${por}, ${por})
      ON CONFLICT (fonte, ref) DO UPDATE SET status = EXCLUDED.status, responsavel = EXCLUDED.responsavel, atualizado_em = now(), atualizado_por = EXCLUDED.atualizado_por
      RETURNING fonte, ref, status, responsavel, atualizado_em, atualizado_por`
    if (mudouStatus || mudouResp) {
      const texto = mudouResp ? (d.responsavel ? `Responsável: ${d.responsavel}` : 'Sem responsável') : null
      await tx.$executeRaw`INSERT INTO nps_tratativas_historico (fonte, ref, tipo, status, texto, por) VALUES (${d.fonte}, ${d.ref}, 'status', ${d.status}, ${texto}, ${por})`
    }
    if (d.anotacao) await tx.$executeRaw`INSERT INTO nps_tratativas_historico (fonte, ref, tipo, status, texto, por) VALUES (${d.fonte}, ${d.ref}, 'anotacao', ${d.status}, ${d.anotacao}, ${por})`
    return { tratativa: paraTratativa(rows[0]), mudouStatus }
  })
}

/** Resposta publicada (ou apagada) no Google: vai para o histórico e, se publicada, encerra a tratativa como resolvida se ainda estiver aberta. */
export async function registrarRespostaGoogle(ref: string, dia: string, texto: string | null, por: string) {
  await garantirTabelas()
  return PrismaLog.$transaction(async tx => {
    await tx.$executeRaw`INSERT INTO nps_tratativas_historico (fonte, ref, tipo, texto, por) VALUES ('google', ${ref}, ${texto ? 'resposta_google' : 'resposta_google_apagada'}, ${texto}, ${por})`
    if (!texto) return null
    const rows = await tx.$queryRaw<Linha[]>`
      INSERT INTO nps_tratativas (fonte, ref, dia, status, criado_por, atualizado_por) VALUES ('google', ${ref}, ${dia}::date, 'resolvida', ${por}, ${por})
      ON CONFLICT (fonte, ref) DO UPDATE SET
        status = CASE WHEN nps_tratativas.status IN ('pendente', 'em_andamento') THEN 'resolvida' ELSE nps_tratativas.status END,
        atualizado_em = now(), atualizado_por = EXCLUDED.atualizado_por
      RETURNING fonte, ref, status, responsavel, atualizado_em, atualizado_por`
    return paraTratativa(rows[0])
  })
}
