import { PrismaLog } from '../../config/prismalog'
import type { Categoria, FiltrosIndicador } from './plano-acao-indicadores'

// Plano de ação (banco de configurações do totem; nada é gravado no Clinux).
//   plano_acao            - cada ação: categoria dos Analíticos, indicador que deve mexer, quando começou a valer,
//                           janela de comparação (dias antes × depois), carência e meta.
//   plano_acao_andamento  - linha do tempo da ação: anotações e mudanças de situação.

export const STATUS_ACAO = ['planejada', 'em_andamento', 'concluida', 'cancelada'] as const
export type StatusAcao = typeof STATUS_ACAO[number]

export type Acao = {
  id: number; categoria: Categoria; titulo: string; descricao: string | null; responsavel: string | null
  indicador: string; filtros: FiltrosIndicador; inicio: string; prazo: string | null
  janela: number; carencia: number; meta: number | null; status: StatusAcao; conclusao: string | null
  criadoEm: string; criadoPor: string; atualizadoEm: string; atualizadoPor: string
}
export type DadosAcao = Omit<Acao, 'id' | 'categoria' | 'criadoEm' | 'criadoPor' | 'atualizadoEm' | 'atualizadoPor'>
export type Andamento = { id: number; tipo: 'criada' | 'status' | 'anotacao' | 'alteracao'; status: StatusAcao | null; texto: string | null; por: string; em: string }

// Criação das tabelas uma vez só: chamadas simultâneas (ex.: duas consultas em paralelo na primeira vez) esperam
// a mesma promessa. Dois CREATE TABLE IF NOT EXISTS ao mesmo tempo dão erro 23505 no Postgres.
let criando: Promise<void> | null = null
async function criarTabelas() {
  await PrismaLog.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS plano_acao (
    id SERIAL PRIMARY KEY, categoria TEXT NOT NULL, titulo TEXT NOT NULL, descricao TEXT, responsavel TEXT,
    indicador TEXT NOT NULL, filtros JSONB NOT NULL DEFAULT '{}'::jsonb, inicio DATE NOT NULL, prazo DATE,
    janela INT NOT NULL DEFAULT 30, carencia INT NOT NULL DEFAULT 0, meta NUMERIC, status TEXT NOT NULL DEFAULT 'planejada', conclusao TEXT,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT now(), criado_por TEXT NOT NULL,
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(), atualizado_por TEXT NOT NULL)`)
  await PrismaLog.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS plano_acao_categoria ON plano_acao (categoria, inicio)`)
  await PrismaLog.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS plano_acao_andamento (
    id SERIAL PRIMARY KEY, acao_id INT NOT NULL REFERENCES plano_acao(id) ON DELETE CASCADE,
    tipo TEXT NOT NULL, status TEXT, texto TEXT, por TEXT NOT NULL, em TIMESTAMPTZ NOT NULL DEFAULT now())`)
  await PrismaLog.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS plano_acao_andamento_acao ON plano_acao_andamento (acao_id)`)
}
export function garantirTabelas(): Promise<void> {
  criando ??= criarTabelas().catch(async err => {
    // Outra instância criou ao mesmo tempo: tenta de novo uma vez (agora as tabelas já existem).
    if (String((err as { message?: string })?.message ?? err).includes('23505')) return criarTabelas()
    throw err
  }).catch(err => { criando = null; throw err })
  return criando
}

type Linha = {
  id: number; categoria: string; titulo: string; descricao: string | null; responsavel: string | null; indicador: string; filtros: unknown
  inicio: Date | string; prazo: Date | string | null; janela: number; carencia: number; meta: unknown; status: string; conclusao: string | null
  criado_em: Date; criado_por: string; atualizado_em: Date; atualizado_por: string
}
const dia = (v: Date | string | null) => (v === null ? null : typeof v === 'string' ? v.slice(0, 10) : v.toISOString().slice(0, 10))
const paraAcao = (r: Linha): Acao => ({
  id: Number(r.id), categoria: r.categoria as Categoria, titulo: r.titulo, descricao: r.descricao, responsavel: r.responsavel,
  indicador: r.indicador, filtros: (r.filtros && typeof r.filtros === 'object' ? r.filtros : {}) as FiltrosIndicador,
  inicio: dia(r.inicio)!, prazo: dia(r.prazo), janela: Number(r.janela), carencia: Number(r.carencia),
  meta: r.meta === null || r.meta === undefined ? null : Number(r.meta), status: r.status as StatusAcao, conclusao: r.conclusao,
  criadoEm: r.criado_em.toISOString(), criadoPor: r.criado_por, atualizadoEm: r.atualizado_em.toISOString(), atualizadoPor: r.atualizado_por,
})
// DATE sai como texto para não sofrer com fuso na conversão.
const COLUNAS = `id, categoria, titulo, descricao, responsavel, indicador, filtros, to_char(inicio, 'YYYY-MM-DD') AS inicio, to_char(prazo, 'YYYY-MM-DD') AS prazo,
  janela, carencia, meta, status, conclusao, criado_em, criado_por, atualizado_em, atualizado_por`

export async function listarAcoes(categoria: Categoria) {
  await garantirTabelas()
  const rows = await PrismaLog.$queryRawUnsafe<Linha[]>(`SELECT ${COLUNAS} FROM plano_acao WHERE categoria = $1 ORDER BY inicio DESC, id DESC`, categoria)
  return rows.map(paraAcao)
}

/** Central de ações (Direção): as ações de todas as categorias, com a data da última movimentação. */
export async function listarTodasAcoes() {
  await garantirTabelas()
  const rows = await PrismaLog.$queryRawUnsafe<Array<Linha & { ultima_mov: Date | null; anotacoes: number }>>(`
    SELECT x.*,
      (SELECT max(n.em) FROM plano_acao_andamento n WHERE n.acao_id = x.id) AS ultima_mov,
      (SELECT count(*)::int FROM plano_acao_andamento n WHERE n.acao_id = x.id AND n.tipo = 'anotacao') AS anotacoes
    FROM (SELECT ${COLUNAS} FROM plano_acao) x ORDER BY x.inicio DESC, x.id DESC`)
  return rows.map(r => ({ ...paraAcao(r), ultimaMovimentacao: (r.ultima_mov ?? r.atualizado_em).toISOString(), anotacoes: Number(r.anotacoes) }))
}

export async function obterAcao(categoria: Categoria, id: number) {
  await garantirTabelas()
  const rows = await PrismaLog.$queryRawUnsafe<Linha[]>(`SELECT ${COLUNAS} FROM plano_acao WHERE categoria = $1 AND id = $2`, categoria, id)
  return rows[0] ? paraAcao(rows[0]) : null
}

export async function criarAcao(categoria: Categoria, d: DadosAcao, por: string) {
  await garantirTabelas()
  return PrismaLog.$transaction(async tx => {
    const rows = await tx.$queryRawUnsafe<Linha[]>(`
      INSERT INTO plano_acao (categoria, titulo, descricao, responsavel, indicador, filtros, inicio, prazo, janela, carencia, meta, status, conclusao, criado_por, atualizado_por)
      VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::date, $8::date, $9, $10, $11::numeric, $12, $13, $14, $14)
      RETURNING ${COLUNAS}`,
    categoria, d.titulo, d.descricao, d.responsavel, d.indicador, JSON.stringify(d.filtros), d.inicio, d.prazo, d.janela, d.carencia, d.meta, d.status, d.conclusao, por)
    await tx.$executeRawUnsafe(`INSERT INTO plano_acao_andamento (acao_id, tipo, status, por) VALUES ($1, 'criada', $2, $3)`, Number(rows[0].id), d.status, por)
    return paraAcao(rows[0])
  })
}

export async function atualizarAcao(categoria: Categoria, id: number, d: DadosAcao, por: string) {
  await garantirTabelas()
  return PrismaLog.$transaction(async tx => {
    const antes = await tx.$queryRawUnsafe<Linha[]>(`SELECT ${COLUNAS} FROM plano_acao WHERE categoria = $1 AND id = $2 FOR UPDATE`, categoria, id)
    if (!antes[0]) return null
    const rows = await tx.$queryRawUnsafe<Linha[]>(`
      UPDATE plano_acao SET titulo = $3, descricao = $4, responsavel = $5, indicador = $6, filtros = $7::jsonb, inicio = $8::date, prazo = $9::date,
        janela = $10, carencia = $11, meta = $12::numeric, status = $13, conclusao = $14, atualizado_em = now(), atualizado_por = $15
      WHERE categoria = $1 AND id = $2 RETURNING ${COLUNAS}`,
    categoria, id, d.titulo, d.descricao, d.responsavel, d.indicador, JSON.stringify(d.filtros), d.inicio, d.prazo, d.janela, d.carencia, d.meta, d.status, d.conclusao, por)
    const a = paraAcao(antes[0])
    if (a.status !== d.status) await tx.$executeRawUnsafe(`INSERT INTO plano_acao_andamento (acao_id, tipo, status, por) VALUES ($1, 'status', $2, $3)`, id, d.status, por)
    const mudou = (['titulo', 'indicador', 'inicio', 'janela', 'carencia', 'meta'] as const).filter(k => a[k] !== d[k])
      .concat(JSON.stringify(a.filtros) !== JSON.stringify(d.filtros) ? ['filtros' as never] : [])
    if (mudou.length) await tx.$executeRawUnsafe(`INSERT INTO plano_acao_andamento (acao_id, tipo, texto, por) VALUES ($1, 'alteracao', $2, $3)`, id, `Alterado: ${mudou.join(', ')}`, por)
    return paraAcao(rows[0])
  })
}

export async function excluirAcao(categoria: Categoria, id: number) {
  await garantirTabelas()
  return (await PrismaLog.$executeRawUnsafe(`DELETE FROM plano_acao WHERE categoria = $1 AND id = $2`, categoria, id)) > 0
}

export async function listarAndamento(id: number): Promise<Andamento[]> {
  await garantirTabelas()
  const rows = await PrismaLog.$queryRawUnsafe<Array<{ id: number; tipo: string; status: string | null; texto: string | null; por: string; em: Date }>>(
    `SELECT id, tipo, status, texto, por, em FROM plano_acao_andamento WHERE acao_id = $1 ORDER BY em DESC, id DESC LIMIT 200`, id)
  return rows.map(r => ({ id: Number(r.id), tipo: r.tipo as Andamento['tipo'], status: (r.status as StatusAcao | null) ?? null, texto: r.texto, por: r.por, em: r.em.toISOString() }))
}

export async function anotar(id: number, texto: string, por: string) {
  await garantirTabelas()
  await PrismaLog.$executeRawUnsafe(`INSERT INTO plano_acao_andamento (acao_id, tipo, texto, por) VALUES ($1, 'anotacao', $2, $3)`, id, texto, por)
}
