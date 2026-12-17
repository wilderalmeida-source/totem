import { PrismaLog } from '../../config/prismalog'
import type { ResultadoTeste } from './dicom-echo'

// Equipamentos (banco de configurações do totem; nada é gravado no Clinux). Tabelas criadas na primeira chamada.
//   equipamentos            - cadastro: tipo (pictograma), sala, fabricante, modelo, série, rede DICOM (IP, AE Title, porta).
//   equipamento_chamados    - falhas e manutenções: OS, empresa, técnico, início e fim da indisponibilidade.
// Situação do equipamento (sem abrir chamado automático): chamado de falha aberto = "falha"; chamado em atendimento
// ou de manutenção aberto = "manutencao"; sem chamado aberto = "ok"; inativo = "inativo".

export const TIPOS_EQUIPAMENTO = ['rm', 'tc', 'rx', 'us', 'mg', 'do', 'cr', 'pet', 'ecg', 'injetora', 'impressora', 'estacao', 'outro'] as const
export type TipoEquipamento = typeof TIPOS_EQUIPAMENTO[number]
export const TIPOS_CHAMADO = ['falha', 'manutencao'] as const
export const STATUS_CHAMADO = ['aberto', 'em_atendimento', 'resolvido', 'cancelado'] as const
export type StatusChamado = typeof STATUS_CHAMADO[number]
export type Situacao = 'ok' | 'manutencao' | 'falha' | 'inativo'

export type Equipamento = {
  id: number; nome: string; tipo: TipoEquipamento; sala: string | null; modalidade: string | null
  fabricante: string | null; modelo: string | null; numeroSerie: string | null; patrimonio: string | null
  estacao: string | null; software: string | null; instalacao: string | null
  ip: string | null; aeTitle: string | null; porta: number | null; ativo: boolean; observacao: string | null
  ultimoTeste: ResultadoTeste | null; criadoEm: string; criadoPor: string; atualizadoEm: string; atualizadoPor: string
}
export type DadosEquipamento = Omit<Equipamento, 'id' | 'ultimoTeste' | 'criadoEm' | 'criadoPor' | 'atualizadoEm' | 'atualizadoPor'>

export type Chamado = {
  id: number; equipamentoId: number; tipo: typeof TIPOS_CHAMADO[number]; status: StatusChamado
  numeroOs: string | null; empresa: string | null; tecnico: string | null
  inicio: string; fim: string | null; indisponivel: boolean
  descricao: string | null; causa: string | null; solucao: string | null; pecas: string | null; custo: number | null
  origem: 'manual' | 'ia'; criadoEm: string; criadoPor: string; atualizadoEm: string; atualizadoPor: string
}
export type DadosChamado = Omit<Chamado, 'id' | 'criadoEm' | 'criadoPor' | 'atualizadoEm' | 'atualizadoPor'>

// Criação das tabelas uma vez só: chamadas simultâneas (ex.: duas consultas em paralelo na primeira vez) esperam
// a mesma promessa. Dois CREATE TABLE IF NOT EXISTS ao mesmo tempo dão erro 23505 no Postgres.
let criando: Promise<void> | null = null
async function criarTabelas() {
  await PrismaLog.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS equipamentos (
    id SERIAL PRIMARY KEY, nome TEXT NOT NULL, tipo TEXT NOT NULL, sala TEXT, modalidade TEXT,
    fabricante TEXT, modelo TEXT, numero_serie TEXT, patrimonio TEXT, estacao TEXT, software TEXT, instalacao DATE,
    ip TEXT, ae_title TEXT, porta INT, ativo BOOLEAN NOT NULL DEFAULT TRUE, observacao TEXT, ultimo_teste JSONB,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT now(), criado_por TEXT NOT NULL,
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(), atualizado_por TEXT NOT NULL)`)
  await PrismaLog.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS equipamento_chamados (
    id SERIAL PRIMARY KEY, equipamento_id INT NOT NULL REFERENCES equipamentos(id) ON DELETE CASCADE,
    tipo TEXT NOT NULL, status TEXT NOT NULL, numero_os TEXT, empresa TEXT, tecnico TEXT,
    inicio TIMESTAMPTZ NOT NULL, fim TIMESTAMPTZ, indisponivel BOOLEAN NOT NULL DEFAULT TRUE,
    descricao TEXT, causa TEXT, solucao TEXT, pecas TEXT, custo NUMERIC, origem TEXT NOT NULL DEFAULT 'manual',
    criado_em TIMESTAMPTZ NOT NULL DEFAULT now(), criado_por TEXT NOT NULL,
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(), atualizado_por TEXT NOT NULL)`)
  await PrismaLog.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS equipamento_chamados_equip ON equipamento_chamados (equipamento_id, inicio)`)
}
function garantirTabelas(): Promise<void> {
  criando ??= criarTabelas().catch(async err => {
    // Outra instância criou ao mesmo tempo: tenta de novo uma vez (agora as tabelas já existem).
    if (String((err as { message?: string })?.message ?? err).includes('23505')) return criarTabelas()
    throw err
  }).catch(err => { criando = null; throw err })
  return criando
}

type LinhaEq = {
  id: number; nome: string; tipo: string; sala: string | null; modalidade: string | null; fabricante: string | null; modelo: string | null
  numero_serie: string | null; patrimonio: string | null; estacao: string | null; software: string | null; instalacao: string | null
  ip: string | null; ae_title: string | null; porta: number | null; ativo: boolean; observacao: string | null; ultimo_teste: unknown
  criado_em: Date; criado_por: string; atualizado_em: Date; atualizado_por: string
}
const paraEq = (r: LinhaEq): Equipamento => ({
  id: Number(r.id), nome: r.nome, tipo: (TIPOS_EQUIPAMENTO as readonly string[]).includes(r.tipo) ? r.tipo as TipoEquipamento : 'outro',
  sala: r.sala, modalidade: r.modalidade, fabricante: r.fabricante, modelo: r.modelo, numeroSerie: r.numero_serie, patrimonio: r.patrimonio,
  estacao: r.estacao, software: r.software, instalacao: r.instalacao, ip: r.ip, aeTitle: r.ae_title, porta: r.porta === null ? null : Number(r.porta),
  ativo: r.ativo, observacao: r.observacao, ultimoTeste: (r.ultimo_teste && typeof r.ultimo_teste === 'object' ? r.ultimo_teste : null) as ResultadoTeste | null,
  criadoEm: r.criado_em.toISOString(), criadoPor: r.criado_por, atualizadoEm: r.atualizado_em.toISOString(), atualizadoPor: r.atualizado_por,
})
const COL_EQ = `id, nome, tipo, sala, modalidade, fabricante, modelo, numero_serie, patrimonio, estacao, software, to_char(instalacao, 'YYYY-MM-DD') AS instalacao,
  ip, ae_title, porta, ativo, observacao, ultimo_teste, criado_em, criado_por, atualizado_em, atualizado_por`

type LinhaCh = {
  id: number; equipamento_id: number; tipo: string; status: string; numero_os: string | null; empresa: string | null; tecnico: string | null
  inicio: Date; fim: Date | null; indisponivel: boolean; descricao: string | null; causa: string | null; solucao: string | null
  pecas: string | null; custo: unknown; origem: string; criado_em: Date; criado_por: string; atualizado_em: Date; atualizado_por: string
}
const paraCh = (r: LinhaCh): Chamado => ({
  id: Number(r.id), equipamentoId: Number(r.equipamento_id), tipo: r.tipo === 'manutencao' ? 'manutencao' : 'falha',
  status: (STATUS_CHAMADO as readonly string[]).includes(r.status) ? r.status as StatusChamado : 'aberto',
  numeroOs: r.numero_os, empresa: r.empresa, tecnico: r.tecnico, inicio: r.inicio.toISOString(), fim: r.fim ? r.fim.toISOString() : null,
  indisponivel: r.indisponivel, descricao: r.descricao, causa: r.causa, solucao: r.solucao, pecas: r.pecas,
  custo: r.custo === null || r.custo === undefined ? null : Number(r.custo), origem: r.origem === 'ia' ? 'ia' : 'manual',
  criadoEm: r.criado_em.toISOString(), criadoPor: r.criado_por, atualizadoEm: r.atualizado_em.toISOString(), atualizadoPor: r.atualizado_por,
})
const COL_CH = `id, equipamento_id, tipo, status, numero_os, empresa, tecnico, inicio, fim, indisponivel, descricao, causa, solucao, pecas, custo, origem,
  criado_em, criado_por, atualizado_em, atualizado_por`

/** Situação do equipamento pelos chamados abertos. */
export function situacao(eq: Pick<Equipamento, 'ativo'>, abertos: Array<Pick<Chamado, 'tipo' | 'status'>>): Situacao {
  if (!eq.ativo) return 'inativo'
  const ab = abertos.filter(c => c.status === 'aberto' || c.status === 'em_atendimento')
  if (ab.some(c => c.tipo === 'falha' && c.status === 'aberto')) return 'falha'
  return ab.length ? 'manutencao' : 'ok'
}

export async function listarEquipamentos() {
  await garantirTabelas()
  const eqs = (await PrismaLog.$queryRawUnsafe<LinhaEq[]>(`SELECT ${COL_EQ} FROM equipamentos ORDER BY ativo DESC, nome`)).map(paraEq)
  const abertos = (await PrismaLog.$queryRawUnsafe<LinhaCh[]>(`SELECT ${COL_CH} FROM equipamento_chamados WHERE status IN ('aberto', 'em_atendimento') ORDER BY inicio`)).map(paraCh)
  return eqs.map(e => {
    const meus = abertos.filter(c => c.equipamentoId === e.id)
    return { ...e, situacao: situacao(e, meus), chamadosAbertos: meus.map(c => ({ id: c.id, tipo: c.tipo, status: c.status, inicio: c.inicio, numeroOs: c.numeroOs, descricao: c.descricao })) }
  })
}

export async function obterEquipamento(id: number) {
  await garantirTabelas()
  const r = await PrismaLog.$queryRawUnsafe<LinhaEq[]>(`SELECT ${COL_EQ} FROM equipamentos WHERE id = $1`, id)
  return r[0] ? paraEq(r[0]) : null
}

const valoresEq = (d: DadosEquipamento) => [d.nome, d.tipo, d.sala, d.modalidade, d.fabricante, d.modelo, d.numeroSerie, d.patrimonio, d.estacao, d.software, d.instalacao, d.ip, d.aeTitle, d.porta, d.ativo, d.observacao]

export async function criarEquipamento(d: DadosEquipamento, por: string) {
  await garantirTabelas()
  const r = await PrismaLog.$queryRawUnsafe<LinhaEq[]>(`
    INSERT INTO equipamentos (nome, tipo, sala, modalidade, fabricante, modelo, numero_serie, patrimonio, estacao, software, instalacao, ip, ae_title, porta, ativo, observacao, criado_por, atualizado_por)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::date, $12, $13, $14, $15, $16, $17, $17) RETURNING ${COL_EQ}`, ...valoresEq(d), por)
  return paraEq(r[0])
}

export async function atualizarEquipamento(id: number, d: DadosEquipamento, por: string) {
  await garantirTabelas()
  const r = await PrismaLog.$queryRawUnsafe<LinhaEq[]>(`
    UPDATE equipamentos SET nome = $1, tipo = $2, sala = $3, modalidade = $4, fabricante = $5, modelo = $6, numero_serie = $7, patrimonio = $8,
      estacao = $9, software = $10, instalacao = $11::date, ip = $12, ae_title = $13, porta = $14, ativo = $15, observacao = $16,
      atualizado_em = now(), atualizado_por = $17
    WHERE id = $18 RETURNING ${COL_EQ}`, ...valoresEq(d), por, id)
  return r[0] ? paraEq(r[0]) : null
}

export async function excluirEquipamento(id: number) {
  await garantirTabelas()
  return (await PrismaLog.$executeRawUnsafe(`DELETE FROM equipamentos WHERE id = $1`, id)) > 0
}

export async function salvarTeste(id: number, t: ResultadoTeste) {
  await garantirTabelas()
  await PrismaLog.$executeRawUnsafe(`UPDATE equipamentos SET ultimo_teste = $2::jsonb WHERE id = $1`, id, JSON.stringify(t))
}

/** Chamados que tocam o período [inicio, fim] (datas), ou todos de um equipamento. Abertos entram sempre. */
export async function listarChamados(f: { inicio?: string; fim?: string; equipamentoId?: number | null }) {
  await garantirTabelas()
  const cond: string[] = [], vals: unknown[] = []
  if (f.equipamentoId) { vals.push(f.equipamentoId); cond.push(`equipamento_id = $${vals.length}`) }
  if (f.inicio && f.fim) {
    vals.push(f.inicio, f.fim)
    cond.push(`(inicio < ($${vals.length}::date + 1)::timestamp AT TIME ZONE 'America/Sao_Paulo'
      AND (fim IS NULL OR fim >= ($${vals.length - 1}::date)::timestamp AT TIME ZONE 'America/Sao_Paulo') OR status IN ('aberto', 'em_atendimento'))`)
  }
  const rows = await PrismaLog.$queryRawUnsafe<LinhaCh[]>(`SELECT ${COL_CH} FROM equipamento_chamados ${cond.length ? `WHERE ${cond.join(' AND ')}` : ''} ORDER BY inicio DESC, id DESC LIMIT 2000`, ...vals)
  return rows.map(paraCh)
}

const valoresCh = (d: DadosChamado) => [d.equipamentoId, d.tipo, d.status, d.numeroOs, d.empresa, d.tecnico, d.inicio, d.fim, d.indisponivel, d.descricao, d.causa, d.solucao, d.pecas, d.custo, d.origem]

export async function criarChamado(d: DadosChamado, por: string) {
  await garantirTabelas()
  const r = await PrismaLog.$queryRawUnsafe<LinhaCh[]>(`
    INSERT INTO equipamento_chamados (equipamento_id, tipo, status, numero_os, empresa, tecnico, inicio, fim, indisponivel, descricao, causa, solucao, pecas, custo, origem, criado_por, atualizado_por)
    VALUES ($1, $2, $3, $4, $5, $6, $7::timestamptz, $8::timestamptz, $9, $10, $11, $12, $13, $14::numeric, $15, $16, $16) RETURNING ${COL_CH}`, ...valoresCh(d), por)
  return paraCh(r[0])
}

export async function atualizarChamado(id: number, d: DadosChamado, por: string) {
  await garantirTabelas()
  const r = await PrismaLog.$queryRawUnsafe<LinhaCh[]>(`
    UPDATE equipamento_chamados SET equipamento_id = $1, tipo = $2, status = $3, numero_os = $4, empresa = $5, tecnico = $6, inicio = $7::timestamptz,
      fim = $8::timestamptz, indisponivel = $9, descricao = $10, causa = $11, solucao = $12, pecas = $13, custo = $14::numeric, origem = $15,
      atualizado_em = now(), atualizado_por = $16
    WHERE id = $17 RETURNING ${COL_CH}`, ...valoresCh(d), por, id)
  return r[0] ? paraCh(r[0]) : null
}

export async function excluirChamado(id: number) {
  await garantirTabelas()
  return (await PrismaLog.$executeRawUnsafe(`DELETE FROM equipamento_chamados WHERE id = $1`, id)) > 0
}
