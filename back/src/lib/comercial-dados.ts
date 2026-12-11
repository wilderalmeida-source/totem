import { PrismaLog } from '../../config/prismalog'

// Dados próprios do Comercial (banco de configurações do totem; o Clinux não é alterado):
//   comercial_metas   - meta mensal de quantidade de exames por modalidade.
//   comercial_visitas - agenda de visitas do comercial aos médicos solicitantes e a instituições.
//                       tipo 'medico': cd_medico + medico_nome (nome do Clinux).
//                       tipo 'instituicao': cd_medico nulo e medico_nome = nome da instituição (não entra no efeito das visitas).

let prontas = false
export async function garantirTabelas() {
  if (prontas) return
  await PrismaLog.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS comercial_metas (
    mes CHAR(7) NOT NULL, cd_modalidade INT NOT NULL, meta INT NOT NULL,
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(), atualizado_por TEXT NOT NULL,
    PRIMARY KEY (mes, cd_modalidade))`)
  await PrismaLog.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS comercial_visitas (
    id SERIAL PRIMARY KEY, cd_medico INT NOT NULL, medico_nome TEXT NOT NULL, responsavel TEXT NOT NULL,
    inicio TIMESTAMPTZ NOT NULL, duracao_min INT NOT NULL DEFAULT 30, local TEXT, objetivo TEXT,
    status TEXT NOT NULL DEFAULT 'agendada', resultado TEXT, realizada_em TIMESTAMPTZ,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT now(), criado_por TEXT NOT NULL,
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(), atualizado_por TEXT NOT NULL)`)
  await PrismaLog.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS comercial_visitas_inicio ON comercial_visitas (inicio)`)
  await PrismaLog.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS comercial_visitas_medico ON comercial_visitas (cd_medico)`)
  // Visitas a instituicoes (sem medico do Clinux). Colunas novas com valor padrao: as visitas ja gravadas continuam como 'medico'.
  await PrismaLog.$executeRawUnsafe(`ALTER TABLE comercial_visitas ADD COLUMN IF NOT EXISTS tipo TEXT NOT NULL DEFAULT 'medico'`)
  await PrismaLog.$executeRawUnsafe(`ALTER TABLE comercial_visitas ALTER COLUMN cd_medico DROP NOT NULL`)
  prontas = true
}

// ---------------- Metas ----------------

export async function lerMetas(mes: string) {
  await garantirTabelas()
  const rows = await PrismaLog.$queryRaw<Array<{ cd_modalidade: number; meta: number; atualizado_em: Date; atualizado_por: string }>>`
    SELECT cd_modalidade, meta, atualizado_em, atualizado_por FROM comercial_metas WHERE mes = ${mes}`
  return rows.map(r => ({ modalidade: Number(r.cd_modalidade), meta: Number(r.meta), atualizadoEm: r.atualizado_em.toISOString(), atualizadoPor: r.atualizado_por }))
}

/** Substitui as metas do mês (modalidade sem meta ou meta 0 = removida). */
export async function salvarMetas(mes: string, metas: Array<{ modalidade: number; meta: number }>, por: string) {
  await garantirTabelas()
  await PrismaLog.$transaction(async tx => {
    await tx.$executeRaw`DELETE FROM comercial_metas WHERE mes = ${mes}`
    for (const m of metas.filter(x => x.meta > 0)) {
      await tx.$executeRaw`INSERT INTO comercial_metas (mes, cd_modalidade, meta, atualizado_por) VALUES (${mes}, ${m.modalidade}, ${m.meta}, ${por})`
    }
  })
}

/** Último mês anterior com metas cadastradas (para copiar). */
export async function ultimoMesComMetas(antesDe: string) {
  await garantirTabelas()
  const r = await PrismaLog.$queryRaw<Array<{ mes: string }>>`SELECT MAX(mes) AS mes FROM comercial_metas WHERE mes < ${antesDe}`
  return r[0]?.mes?.trim() ?? null
}

// ---------------- Visitas ----------------

export type StatusVisita = 'agendada' | 'realizada' | 'cancelada' | 'nao_realizada'
export type TipoVisita = 'medico' | 'instituicao'
/** medicoNome = nome de quem foi visitado: o médico ou a instituição. */
export type Visita = {
  id: number; tipo: TipoVisita; cdMedico: number | null; medicoNome: string; responsavel: string; inicio: string; duracaoMin: number
  local: string | null; objetivo: string | null; status: StatusVisita; resultado: string | null; realizadaEm: string | null
  criadoEm: string; criadoPor: string; atualizadoEm: string; atualizadoPor: string
}
type LinhaVisita = {
  id: number; tipo: string | null; cd_medico: number | null; medico_nome: string; responsavel: string; inicio: Date; duracao_min: number; local: string | null; objetivo: string | null
  status: string; resultado: string | null; realizada_em: Date | null; criado_em: Date; criado_por: string; atualizado_em: Date; atualizado_por: string
}
const paraVisita = (r: LinhaVisita): Visita => ({
  id: Number(r.id), tipo: r.tipo === 'instituicao' ? 'instituicao' : 'medico', cdMedico: r.cd_medico === null ? null : Number(r.cd_medico), medicoNome: r.medico_nome, responsavel: r.responsavel, inicio: r.inicio.toISOString(),
  duracaoMin: Number(r.duracao_min), local: r.local, objetivo: r.objetivo, status: r.status as StatusVisita, resultado: r.resultado,
  realizadaEm: r.realizada_em ? r.realizada_em.toISOString() : null, criadoEm: r.criado_em.toISOString(), criadoPor: r.criado_por,
  atualizadoEm: r.atualizado_em.toISOString(), atualizadoPor: r.atualizado_por,
})

export async function listarVisitas(f: { de: string; ate: string; responsavel?: string; medico?: number }) {
  await garantirTabelas()
  const rows = await PrismaLog.$queryRaw<LinhaVisita[]>`
    SELECT * FROM comercial_visitas
    WHERE inicio >= ${f.de}::date AND inicio < ${f.ate}::date + 1
      AND (${f.responsavel ?? null}::text IS NULL OR responsavel = ${f.responsavel ?? null})
      AND (${f.medico ?? null}::int IS NULL OR cd_medico = ${f.medico ?? null})
    ORDER BY inicio`
  return rows.map(paraVisita)
}

export async function visitasRealizadas(desde: string) {
  await garantirTabelas()
  const rows = await PrismaLog.$queryRaw<LinhaVisita[]>`
    SELECT * FROM comercial_visitas
    WHERE status = 'realizada' AND tipo = 'medico' AND cd_medico IS NOT NULL AND inicio >= ${desde}::date ORDER BY inicio`
  return rows.map(paraVisita)
}

export async function obterVisita(id: number) {
  await garantirTabelas()
  const r = await PrismaLog.$queryRaw<LinhaVisita[]>`SELECT * FROM comercial_visitas WHERE id = ${id}`
  return r[0] ? paraVisita(r[0]) : null
}

export type DadosVisita = { tipo: TipoVisita; cdMedico: number | null; medicoNome: string; responsavel: string; inicio: string; duracaoMin: number; local: string | null; objetivo: string | null; status: StatusVisita; resultado: string | null }

export async function criarVisita(v: DadosVisita, por: string) {
  await garantirTabelas()
  const r = await PrismaLog.$queryRaw<LinhaVisita[]>`
    INSERT INTO comercial_visitas (tipo, cd_medico, medico_nome, responsavel, inicio, duracao_min, local, objetivo, status, resultado, realizada_em, criado_por, atualizado_por)
    VALUES (${v.tipo}, ${v.cdMedico}::int, ${v.medicoNome}, ${v.responsavel}, ${v.inicio}::timestamptz, ${v.duracaoMin}, ${v.local}, ${v.objetivo}, ${v.status}, ${v.resultado},
            ${v.status === 'realizada' ? new Date() : null}, ${por}, ${por})
    RETURNING *`
  return paraVisita(r[0])
}

export async function atualizarVisita(id: number, v: DadosVisita, por: string) {
  await garantirTabelas()
  const r = await PrismaLog.$queryRaw<LinhaVisita[]>`
    UPDATE comercial_visitas SET tipo = ${v.tipo}, cd_medico = ${v.cdMedico}::int, medico_nome = ${v.medicoNome}, responsavel = ${v.responsavel}, inicio = ${v.inicio}::timestamptz,
      duracao_min = ${v.duracaoMin}, local = ${v.local}, objetivo = ${v.objetivo}, status = ${v.status}, resultado = ${v.resultado},
      realizada_em = CASE WHEN ${v.status} = 'realizada' THEN COALESCE(realizada_em, now()) ELSE NULL END,
      atualizado_em = now(), atualizado_por = ${por}
    WHERE id = ${id} RETURNING *`
  return r[0] ? paraVisita(r[0]) : null
}

/** Instituições já visitadas (para sugerir o nome e evitar grafias diferentes). */
export async function instituicoesVisitadas(termo: string) {
  await garantirTabelas()
  const rows = await PrismaLog.$queryRaw<Array<{ nome: string; visitas: bigint }>>`
    SELECT medico_nome AS nome, COUNT(*) AS visitas FROM comercial_visitas
    WHERE tipo = 'instituicao' AND medico_nome ILIKE ${`%${termo}%`}
    GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 15`
  return rows.map(r => ({ nome: r.nome, visitas: Number(r.visitas) }))
}

export async function excluirVisita(id: number) {
  await garantirTabelas()
  await PrismaLog.$executeRaw`DELETE FROM comercial_visitas WHERE id = ${id}`
}
