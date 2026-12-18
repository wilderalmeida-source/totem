import { randomUUID } from 'node:crypto'
import { PrismaLog } from '../../config/prismalog'

// Gerenciador de documentos (banco de configurações do totem; o ARQUIVO fica no Backblaze B2, ver lib/b2.ts).
//   documentos_categorias - tipos de documento (nota fiscal, contrato, OS...), editáveis.
//   documentos            - ficha do documento: título, categoria, número, fornecedor, datas, validade, valor, etiquetas,
//                           sigiloso; lixeira por excluido_em (exclusão definitiva só a partir da lixeira).
//   documentos_versoes    - cada arquivo enviado (o documento aponta para a versão atual). Chave no B2 sem o nome
//                           do arquivo (docs/AAAA/MM/uuid); nome, tipo, tamanho e SHA-256 ficam aqui.
//                           status 'pendente' = link de envio gerado e ainda não confirmado (limpa em 24 h).
//   documentos_vinculos   - a que o documento pertence (equipamento, chamado, ...): um documento, vários vínculos.
//   documentos_eventos    - histórico: envio, nova versão, visualização, download, edição, lixeira, restauração.

export const ENTIDADES = ['equipamento', 'chamado'] as const
export type Entidade = typeof ENTIDADES[number]
/** Vínculos que pertencem ao módulo de equipamentos (quem só tem permissão de equipamentos vê esses documentos). */
export const ENTIDADES_EQUIPAMENTO: readonly Entidade[] = ['equipamento', 'chamado']

export type Categoria = { id: number; nome: string; descricao: string | null; exigeValidade: boolean; ativo: boolean; ordem: number }
export type Vinculo = { entidade: Entidade; ref: string; nome?: string | null }
export type Versao = {
  id: number; numero: number; nomeArquivo: string; tipo: string; tamanho: number; sha256: string | null
  comentario: string | null; enviadoPor: string; enviadoEm: string
}
export type Documento = {
  id: number; titulo: string; descricao: string | null; categoriaId: number | null; categoria: string | null
  numero: string | null; fornecedor: string | null; dataDocumento: string | null; validade: string | null; valor: number | null
  tags: string[]; sigiloso: boolean; versaoAtual: Versao | null; versoes: number; vinculos: Vinculo[]
  excluidoEm: string | null; excluidoPor: string | null; criadoEm: string; criadoPor: string; atualizadoEm: string; atualizadoPor: string
}
export type DadosDocumento = {
  titulo: string; descricao: string | null; categoriaId: number | null; numero: string | null; fornecedor: string | null
  dataDocumento: string | null; validade: string | null; valor: number | null; tags: string[]; sigiloso: boolean; vinculos: Vinculo[]
}

const CATEGORIAS_PADRAO: Array<[string, boolean]> = [
  ['Nota fiscal', false], ['Contrato', true], ['Contrato de manutenção', true], ['Ordem de serviço (OS)', false],
  ['Relatório / laudo técnico', false], ['Certificado de calibração', true], ['Garantia', true], ['Manual', false],
  ['Alvará / licença', true], ['Proposta / orçamento', false], ['Outros', false],
]

let criando: Promise<void> | null = null
async function criarTabelas() {
  await PrismaLog.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS documentos_categorias (
    id SERIAL PRIMARY KEY, nome TEXT NOT NULL UNIQUE, descricao TEXT, exige_validade BOOLEAN NOT NULL DEFAULT FALSE,
    ativo BOOLEAN NOT NULL DEFAULT TRUE, ordem INT NOT NULL DEFAULT 0)`)
  await PrismaLog.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS documentos (
    id SERIAL PRIMARY KEY, titulo TEXT NOT NULL, descricao TEXT, categoria_id INT REFERENCES documentos_categorias(id) ON DELETE SET NULL,
    numero TEXT, fornecedor TEXT, data_documento DATE, validade DATE, valor NUMERIC, tags TEXT[] NOT NULL DEFAULT '{}',
    sigiloso BOOLEAN NOT NULL DEFAULT FALSE, versao_atual INT, excluido_em TIMESTAMPTZ, excluido_por TEXT,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT now(), criado_por TEXT NOT NULL,
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(), atualizado_por TEXT NOT NULL)`)
  await PrismaLog.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS documentos_versoes (
    id SERIAL PRIMARY KEY, documento_id INT REFERENCES documentos(id) ON DELETE CASCADE, numero INT NOT NULL DEFAULT 1,
    chave TEXT NOT NULL UNIQUE, nome_arquivo TEXT NOT NULL, tipo TEXT NOT NULL, tamanho BIGINT NOT NULL, sha256 TEXT,
    status TEXT NOT NULL DEFAULT 'pendente', comentario TEXT, enviado_por TEXT NOT NULL,
    enviado_em TIMESTAMPTZ NOT NULL DEFAULT now(), confirmado_em TIMESTAMPTZ)`)
  await PrismaLog.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS documentos_vinculos (
    documento_id INT NOT NULL REFERENCES documentos(id) ON DELETE CASCADE, entidade TEXT NOT NULL, ref TEXT NOT NULL,
    PRIMARY KEY (documento_id, entidade, ref))`)
  await PrismaLog.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS documentos_eventos (
    id BIGSERIAL PRIMARY KEY, documento_id INT REFERENCES documentos(id) ON DELETE CASCADE, versao_id INT,
    tipo TEXT NOT NULL, detalhe JSONB, por TEXT NOT NULL, em TIMESTAMPTZ NOT NULL DEFAULT now())`)
  await PrismaLog.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS documentos_vinculos_ref ON documentos_vinculos (entidade, ref)`)
  await PrismaLog.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS documentos_versoes_doc ON documentos_versoes (documento_id, numero)`)
  await PrismaLog.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS documentos_versoes_sha ON documentos_versoes (sha256) WHERE status = 'ok'`)
  await PrismaLog.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS documentos_eventos_doc ON documentos_eventos (documento_id, em DESC)`)
  await PrismaLog.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS documentos_validade ON documentos (validade) WHERE excluido_em IS NULL`)
  for (const [i, [nome, validade]] of CATEGORIAS_PADRAO.entries()) {
    await PrismaLog.$executeRawUnsafe(`INSERT INTO documentos_categorias (nome, exige_validade, ordem) VALUES ($1, $2, $3) ON CONFLICT (nome) DO NOTHING`, nome, validade, i * 10)
  }
}
export function garantirTabelas(): Promise<void> {
  criando ??= criarTabelas().catch(async err => {
    if (String((err as { message?: string })?.message ?? err).includes('23505')) return criarTabelas()
    throw err
  }).catch(err => { criando = null; throw err })
  return criando
}

const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : v === null || v === undefined ? null : String(v))
const dia = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : v === null || v === undefined ? null : String(v).slice(0, 10))
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v))

// ---------------- Categorias ----------------

export async function listarCategorias(): Promise<Categoria[]> {
  await garantirTabelas()
  const rows = await PrismaLog.$queryRawUnsafe<Array<Record<string, unknown>>>(`SELECT * FROM documentos_categorias ORDER BY ordem, nome`)
  return rows.map(r => ({ id: Number(r.id), nome: String(r.nome), descricao: (r.descricao as string) ?? null, exigeValidade: r.exige_validade === true, ativo: r.ativo === true, ordem: Number(r.ordem) }))
}
export async function salvarCategoria(id: number | null, d: Omit<Categoria, 'id'>) {
  await garantirTabelas()
  if (id) {
    const n = await PrismaLog.$executeRawUnsafe(`UPDATE documentos_categorias SET nome = $2, descricao = $3, exige_validade = $4, ativo = $5, ordem = $6 WHERE id = $1`, id, d.nome, d.descricao, d.exigeValidade, d.ativo, d.ordem)
    return n > 0
  }
  await PrismaLog.$executeRawUnsafe(`INSERT INTO documentos_categorias (nome, descricao, exige_validade, ativo, ordem) VALUES ($1, $2, $3, $4, $5)`, d.nome, d.descricao, d.exigeValidade, d.ativo, d.ordem)
  return true
}

// ---------------- Documentos ----------------

const SELECT_DOC = `
  SELECT d.*, c.nome AS categoria,
         v.id AS v_id, v.numero AS v_numero, v.nome_arquivo AS v_nome, v.tipo AS v_tipo, v.tamanho AS v_tamanho, v.sha256 AS v_sha,
         v.comentario AS v_comentario, v.enviado_por AS v_por, v.enviado_em AS v_em,
         (SELECT COUNT(*) FROM documentos_versoes x WHERE x.documento_id = d.id AND x.status = 'ok') AS versoes,
         COALESCE((SELECT json_agg(json_build_object('entidade', l.entidade, 'ref', l.ref) ORDER BY l.entidade, l.ref) FROM documentos_vinculos l WHERE l.documento_id = d.id), '[]'::json) AS vinculos
  FROM documentos d
  LEFT JOIN documentos_categorias c ON c.id = d.categoria_id
  LEFT JOIN documentos_versoes v ON v.id = d.versao_atual`

function paraDocumento(r: Record<string, unknown>): Documento {
  return {
    id: Number(r.id), titulo: String(r.titulo), descricao: (r.descricao as string) ?? null,
    categoriaId: num(r.categoria_id), categoria: (r.categoria as string) ?? null,
    numero: (r.numero as string) ?? null, fornecedor: (r.fornecedor as string) ?? null,
    dataDocumento: dia(r.data_documento), validade: dia(r.validade), valor: num(r.valor),
    tags: Array.isArray(r.tags) ? (r.tags as string[]) : [], sigiloso: r.sigiloso === true,
    versaoAtual: r.v_id === null || r.v_id === undefined ? null : {
      id: Number(r.v_id), numero: Number(r.v_numero), nomeArquivo: String(r.v_nome), tipo: String(r.v_tipo), tamanho: Number(r.v_tamanho),
      sha256: (r.v_sha as string) ?? null, comentario: (r.v_comentario as string) ?? null, enviadoPor: String(r.v_por), enviadoEm: iso(r.v_em)!,
    },
    versoes: Number(r.versoes ?? 0),
    vinculos: (Array.isArray(r.vinculos) ? r.vinculos : []) as Vinculo[],
    excluidoEm: iso(r.excluido_em), excluidoPor: (r.excluido_por as string) ?? null,
    criadoEm: iso(r.criado_em)!, criadoPor: String(r.criado_por), atualizadoEm: iso(r.atualizado_em)!, atualizadoPor: String(r.atualizado_por),
  }
}

export type FiltroDocumentos = {
  busca?: string; categoriaId?: number; entidade?: Entidade; ref?: string; tag?: string
  validade?: 'vencidos' | 'vencendo' | 'com_validade'; lixeira?: boolean
  /** Escopo de acesso: só documentos ligados a estas entidades (quem não tem a permissão de documentos). */
  soEntidades?: readonly Entidade[]; verSigilosos: boolean; limite: number; deslocamento: number
}

export async function listarDocumentos(f: FiltroDocumentos): Promise<{ documentos: Documento[]; total: number }> {
  await garantirTabelas()
  const cond: string[] = [f.lixeira ? 'd.excluido_em IS NOT NULL' : 'd.excluido_em IS NULL', 'd.versao_atual IS NOT NULL']
  const args: unknown[] = []
  const p = (v: unknown) => { args.push(v); return `$${args.length}` }
  if (!f.verSigilosos) cond.push('NOT d.sigiloso')
  if (f.soEntidades) cond.push(`EXISTS (SELECT 1 FROM documentos_vinculos l WHERE l.documento_id = d.id AND l.entidade = ANY(${p([...f.soEntidades])}::text[]))`)
  if (f.categoriaId) cond.push(`d.categoria_id = ${p(f.categoriaId)}`)
  if (f.entidade) cond.push(`EXISTS (SELECT 1 FROM documentos_vinculos l WHERE l.documento_id = d.id AND l.entidade = ${p(f.entidade)}${f.ref ? ` AND l.ref = ${p(f.ref)}` : ''})`)
  if (f.tag) cond.push(`${p(f.tag.toLowerCase())} = ANY(d.tags)`)
  if (f.validade === 'vencidos') cond.push(`d.validade < CURRENT_DATE`)
  if (f.validade === 'vencendo') cond.push(`d.validade BETWEEN CURRENT_DATE AND CURRENT_DATE + 30`)
  if (f.validade === 'com_validade') cond.push(`d.validade IS NOT NULL`)
  if (f.busca) {
    const b = p(`%${f.busca.replace(/[\\%_]/g, m => `\\${m}`)}%`)
    cond.push(`(d.titulo ILIKE ${b} OR d.descricao ILIKE ${b} OR d.numero ILIKE ${b} OR d.fornecedor ILIKE ${b}
      OR array_to_string(d.tags, ' ') ILIKE ${b}
      OR EXISTS (SELECT 1 FROM documentos_versoes x WHERE x.documento_id = d.id AND x.status = 'ok' AND x.nome_arquivo ILIKE ${b}))`)
  }
  const onde = cond.join(' AND ')
  const [rows, total] = await Promise.all([
    PrismaLog.$queryRawUnsafe<Array<Record<string, unknown>>>(`${SELECT_DOC} WHERE ${onde} ORDER BY d.atualizado_em DESC, d.id DESC LIMIT ${p(f.limite)} OFFSET ${p(f.deslocamento)}`, ...args),
    PrismaLog.$queryRawUnsafe<Array<{ n: bigint }>>(`SELECT COUNT(*) AS n FROM documentos d WHERE ${onde}`, ...args.slice(0, args.length - 2)),
  ])
  return { documentos: rows.map(paraDocumento), total: Number(total[0]?.n ?? 0) }
}

export async function obterDocumento(id: number): Promise<Documento | null> {
  await garantirTabelas()
  const rows = await PrismaLog.$queryRawUnsafe<Array<Record<string, unknown>>>(`${SELECT_DOC} WHERE d.id = $1`, id)
  return rows[0] ? paraDocumento(rows[0]) : null
}

export async function listarVersoes(documentoId: number): Promise<Array<Versao & { chave: string }>> {
  const rows = await PrismaLog.$queryRawUnsafe<Array<Record<string, unknown>>>(
    `SELECT * FROM documentos_versoes WHERE documento_id = $1 AND status = 'ok' ORDER BY numero DESC`, documentoId)
  return rows.map(r => ({
    id: Number(r.id), numero: Number(r.numero), nomeArquivo: String(r.nome_arquivo), tipo: String(r.tipo), tamanho: Number(r.tamanho),
    sha256: (r.sha256 as string) ?? null, comentario: (r.comentario as string) ?? null, enviadoPor: String(r.enviado_por), enviadoEm: iso(r.enviado_em)!, chave: String(r.chave),
  }))
}

export async function listarEventos(documentoId: number, limite = 100) {
  const rows = await PrismaLog.$queryRawUnsafe<Array<Record<string, unknown>>>(
    `SELECT e.*, v.numero AS versao FROM documentos_eventos e LEFT JOIN documentos_versoes v ON v.id = e.versao_id
     WHERE e.documento_id = $1 ORDER BY e.em DESC, e.id DESC LIMIT $2`, documentoId, limite)
  return rows.map(r => ({ id: Number(r.id), tipo: String(r.tipo), versao: num(r.versao), detalhe: r.detalhe ?? null, por: String(r.por), em: iso(r.em)! }))
}

export async function registrarEvento(documentoId: number | null, versaoId: number | null, tipo: string, por: string, detalhe?: unknown) {
  await PrismaLog.$executeRawUnsafe(`INSERT INTO documentos_eventos (documento_id, versao_id, tipo, detalhe, por) VALUES ($1, $2, $3, $4::jsonb, $5)`,
    documentoId, versaoId, tipo, detalhe === undefined ? null : JSON.stringify(detalhe), por)
}

// ---------------- Envio (duas etapas) ----------------

/** Reserva a chave no B2 para um envio. A versão fica 'pendente' até ser confirmada. */
export async function reservarEnvio(d: { nomeArquivo: string; tipo: string; tamanho: number; sha256: string | null; documentoId: number | null }, por: string) {
  await garantirTabelas()
  const agora = new Date()
  const chave = `docs/${agora.getUTCFullYear()}/${String(agora.getUTCMonth() + 1).padStart(2, '0')}/${randomUUID()}`
  const rows = await PrismaLog.$queryRawUnsafe<Array<{ id: number }>>(
    `INSERT INTO documentos_versoes (documento_id, chave, nome_arquivo, tipo, tamanho, sha256, enviado_por)
     VALUES (NULL, $1, $2, $3, $4, $5, $6) RETURNING id`, chave, d.nomeArquivo, d.tipo, d.tamanho, d.sha256, por)
  return { versaoId: Number(rows[0].id), chave, documentoId: d.documentoId }
}

export async function obterEnvioPendente(versaoId: number) {
  const rows = await PrismaLog.$queryRawUnsafe<Array<Record<string, unknown>>>(`SELECT * FROM documentos_versoes WHERE id = $1 AND status = 'pendente'`, versaoId)
  const r = rows[0]
  return r ? { id: Number(r.id), chave: String(r.chave), nomeArquivo: String(r.nome_arquivo), tipo: String(r.tipo), tamanho: Number(r.tamanho), sha256: (r.sha256 as string) ?? null, enviadoPor: String(r.enviado_por) } : null
}

/** Documentos ativos que já têm um arquivo idêntico (mesmo SHA-256). */
export async function duplicados(sha256: string) {
  await garantirTabelas()
  const rows = await PrismaLog.$queryRawUnsafe<Array<{ id: number; titulo: string }>>(
    `SELECT DISTINCT d.id, d.titulo FROM documentos_versoes v JOIN documentos d ON d.id = v.documento_id
     WHERE v.sha256 = $1 AND v.status = 'ok' AND d.excluido_em IS NULL ORDER BY d.id LIMIT 5`, sha256)
  return rows.map(r => ({ id: Number(r.id), titulo: r.titulo }))
}

async function gravarVinculos(tx: typeof PrismaLog, documentoId: number, vinculos: Vinculo[]) {
  await tx.$executeRawUnsafe(`DELETE FROM documentos_vinculos WHERE documento_id = $1`, documentoId)
  for (const v of vinculos) await tx.$executeRawUnsafe(`INSERT INTO documentos_vinculos (documento_id, entidade, ref) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, documentoId, v.entidade, v.ref)
}

/** Confirma o envio: cria o documento (ou nova versão de um existente) e aponta a versão atual. */
export async function confirmarEnvio(versaoId: number, alvo: { documentoId: number } | { novo: DadosDocumento }, comentario: string | null, por: string): Promise<number> {
  return PrismaLog.$transaction(async tx => {
    let documentoId: number
    if ('novo' in alvo) {
      const d = alvo.novo
      const rows = await tx.$queryRawUnsafe<Array<{ id: number }>>(
        `INSERT INTO documentos (titulo, descricao, categoria_id, numero, fornecedor, data_documento, validade, valor, tags, sigiloso, criado_por, atualizado_por)
         VALUES ($1, $2, $3, $4, $5, $6::date, $7::date, $8, $9::text[], $10, $11, $11) RETURNING id`,
        d.titulo, d.descricao, d.categoriaId, d.numero, d.fornecedor, d.dataDocumento, d.validade, d.valor, d.tags, d.sigiloso, por)
      documentoId = Number(rows[0].id)
      await gravarVinculos(tx as typeof PrismaLog, documentoId, d.vinculos)
    } else documentoId = alvo.documentoId
    const prox = await tx.$queryRawUnsafe<Array<{ n: number }>>(`SELECT COALESCE(MAX(numero), 0) + 1 AS n FROM documentos_versoes WHERE documento_id = $1 AND status = 'ok'`, documentoId)
    await tx.$executeRawUnsafe(`UPDATE documentos_versoes SET documento_id = $2, numero = $3, status = 'ok', comentario = $4, confirmado_em = now() WHERE id = $1`,
      versaoId, documentoId, Number(prox[0].n), comentario)
    await tx.$executeRawUnsafe(`UPDATE documentos SET versao_atual = $2, atualizado_em = now(), atualizado_por = $3 WHERE id = $1`, documentoId, versaoId, por)
    return documentoId
  })
}

export async function atualizarDocumento(id: number, d: DadosDocumento, por: string) {
  await PrismaLog.$transaction(async tx => {
    await tx.$executeRawUnsafe(
      `UPDATE documentos SET titulo = $2, descricao = $3, categoria_id = $4, numero = $5, fornecedor = $6, data_documento = $7::date,
         validade = $8::date, valor = $9, tags = $10::text[], sigiloso = $11, atualizado_em = now(), atualizado_por = $12 WHERE id = $1`,
      id, d.titulo, d.descricao, d.categoriaId, d.numero, d.fornecedor, d.dataDocumento, d.validade, d.valor, d.tags, d.sigiloso, por)
    await gravarVinculos(tx as typeof PrismaLog, id, d.vinculos)
  })
}

/** Liga um documento a mais uma entidade (ex.: OS lida pela IA ligada ao chamado salvo). */
export async function vincular(id: number, v: Vinculo) {
  await PrismaLog.$executeRawUnsafe(`INSERT INTO documentos_vinculos (documento_id, entidade, ref) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, id, v.entidade, v.ref)
}

export async function definirVersaoAtual(id: number, versaoId: number, por: string) {
  const n = await PrismaLog.$executeRawUnsafe(
    `UPDATE documentos SET versao_atual = $2, atualizado_em = now(), atualizado_por = $3
     WHERE id = $1 AND EXISTS (SELECT 1 FROM documentos_versoes v WHERE v.id = $2 AND v.documento_id = $1 AND v.status = 'ok')`, id, versaoId, por)
  return n > 0
}

export async function moverParaLixeira(id: number, por: string, restaurar = false) {
  const n = await PrismaLog.$executeRawUnsafe(
    restaurar ? `UPDATE documentos SET excluido_em = NULL, excluido_por = NULL, atualizado_em = now(), atualizado_por = $2 WHERE id = $1 AND excluido_em IS NOT NULL`
      : `UPDATE documentos SET excluido_em = now(), excluido_por = $2 WHERE id = $1 AND excluido_em IS NULL`, id, por)
  return n > 0
}

/** Apaga o registro (versões e vínculos em cascata). Os arquivos no B2 devem ser apagados ANTES pela rota. */
export async function apagarDocumento(id: number) {
  await PrismaLog.$executeRawUnsafe(`DELETE FROM documentos WHERE id = $1`, id)
}

/** Envios não confirmados há mais de 24 h (link usado ou não): a rota apaga do B2 e depois daqui. */
export async function enviosAbandonados() {
  await garantirTabelas()
  const rows = await PrismaLog.$queryRawUnsafe<Array<{ id: number; chave: string }>>(
    `SELECT id, chave FROM documentos_versoes WHERE status = 'pendente' AND enviado_em < now() - interval '24 hours' ORDER BY id LIMIT 50`)
  return rows.map(r => ({ id: Number(r.id), chave: r.chave }))
}
export async function apagarVersaoPendente(id: number) {
  await PrismaLog.$executeRawUnsafe(`DELETE FROM documentos_versoes WHERE id = $1 AND status = 'pendente'`, id)
}

/** Totais para o topo da tela (no escopo do usuário). */
export async function resumo(soEntidades: readonly Entidade[] | undefined, verSigilosos: boolean) {
  await garantirTabelas()
  const cond = ['d.excluido_em IS NULL', 'd.versao_atual IS NOT NULL', ...(verSigilosos ? [] : ['NOT d.sigiloso'])]
  const args: unknown[] = []
  if (soEntidades) { args.push([...soEntidades]); cond.push(`EXISTS (SELECT 1 FROM documentos_vinculos l WHERE l.documento_id = d.id AND l.entidade = ANY($1::text[]))`) }
  const rows = await PrismaLog.$queryRawUnsafe<Array<Record<string, unknown>>>(`
    SELECT COUNT(*) AS total, COALESCE(SUM(v.tamanho), 0) AS bytes,
           COUNT(*) FILTER (WHERE d.validade < CURRENT_DATE) AS vencidos,
           COUNT(*) FILTER (WHERE d.validade BETWEEN CURRENT_DATE AND CURRENT_DATE + 30) AS vencendo
    FROM documentos d JOIN documentos_versoes v ON v.id = d.versao_atual WHERE ${cond.join(' AND ')}`, ...args)
  const r = rows[0] ?? {}
  return { total: Number(r.total ?? 0), bytes: Number(r.bytes ?? 0), vencidos: Number(r.vencidos ?? 0), vencendo: Number(r.vencendo ?? 0) }
}

/** Nomes para mostrar os vínculos (equipamento e chamado ficam nas tabelas do módulo de equipamentos). */
export async function nomesVinculos(vinculos: Vinculo[]): Promise<Record<string, string>> {
  const ids = (e: Entidade) => [...new Set(vinculos.filter(v => v.entidade === e).map(v => Number(v.ref)).filter(Number.isInteger))]
  const out: Record<string, string> = {}
  const eq = ids('equipamento'), ch = ids('chamado')
  try {
    if (eq.length) for (const r of await PrismaLog.$queryRawUnsafe<Array<{ id: number; nome: string }>>(`SELECT id, nome FROM equipamentos WHERE id = ANY($1::int[])`, eq)) out[`equipamento:${r.id}`] = r.nome
    if (ch.length) {
      for (const r of await PrismaLog.$queryRawUnsafe<Array<{ id: number; os: string | null; nome: string; inicio: Date }>>(
        `SELECT c.id, c.numero_os AS os, e.nome, c.inicio FROM equipamento_chamados c JOIN equipamentos e ON e.id = c.equipamento_id WHERE c.id = ANY($1::int[])`, ch)) {
        out[`chamado:${r.id}`] = `${r.os ? `OS ${r.os}` : `Chamado ${r.id}`} · ${r.nome} · ${r.inicio.toISOString().slice(0, 10).split('-').reverse().join('/')}`
      }
    }
  } catch { /* módulo de equipamentos ainda sem tabelas */ }
  return out
}

/** O vínculo aponta para algo que existe? */
export async function vinculoExiste(v: Vinculo): Promise<boolean> {
  const id = Number(v.ref)
  if (!Number.isInteger(id) || id <= 0) return false
  const tabela = v.entidade === 'equipamento' ? 'equipamentos' : 'equipamento_chamados'
  try { return (await PrismaLog.$queryRawUnsafe<Array<{ ok: number }>>(`SELECT 1 AS ok FROM ${tabela} WHERE id = $1`, id)).length > 0 }
  catch { return false }
}
