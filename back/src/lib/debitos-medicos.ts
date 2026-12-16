import { prisma } from '../../config/prismaAnalitico'
import { Prisma } from '../../prisma/app/generated/prisma/client'

// Vales e créditos dos médicos, como o Clinux registra na tela "Débitos do Médico" (debitos_medicos, ex.:
// "ADIANTAMENTO HONORARIO COMP 12/2026") e "Créditos do Médico" (creditos_medicos). Ligados direto ao médico
// (cd_medico), pela data do lançamento. Somente leitura.
// Líquido estimado do médico = repasse (calculado + previsão) + créditos − débitos.

export type Ajuste = {
  tipo: 'debito' | 'credito'; codigo: number; medico: number; nomeMedico: string | null; data: string | null
  grupo: string | null; valor: number; observacao: string | null; empresa: string | null
}
export type SomaAjustes = { debitos: number; creditos: number; lancamentos: number }

export async function ajustesMedicos(inicio: string, fim: string, medicos?: number[] | null): Promise<Ajuste[]> {
  const filtro = (col: Prisma.Sql) => (medicos && medicos.length ? Prisma.sql`AND ${col} = ANY(${medicos}::int[])` : Prisma.empty)
  const rows = await prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT 'debito' AS tipo, d.cd_codigo AS codigo, d.cd_medico AS medico, TRIM(m.ds_medico) AS nome, to_char(d.dt_debito, 'YYYY-MM-DD') AS data,
           TRIM(g.ds_debito) AS grupo, COALESCE(d.nr_debito, 0) AS valor, TRIM(d.ds_observacao) AS observacao, TRIM(em.ds_empresa) AS empresa
    FROM debitos_medicos d
    LEFT JOIN medicos m ON m.cd_medico = d.cd_medico
    LEFT JOIN debitos_grupos g ON g.cd_debito = d.cd_debito
    LEFT JOIN empresas em ON em.cd_empresa = d.cd_empresa
    WHERE d.cd_medico IS NOT NULL AND d.dt_debito BETWEEN ${inicio}::date AND ${fim}::date ${filtro(Prisma.sql`d.cd_medico`)}
    UNION ALL
    SELECT 'credito', c.cd_codigo, c.cd_medico, TRIM(m.ds_medico), to_char(c.dt_credito, 'YYYY-MM-DD'),
           TRIM(g.ds_credito), COALESCE(c.nr_credito, 0), TRIM(c.ds_observacao), TRIM(em.ds_empresa)
    FROM creditos_medicos c
    LEFT JOIN medicos m ON m.cd_medico = c.cd_medico
    LEFT JOIN creditos_grupos g ON g.cd_credito = c.cd_credito
    LEFT JOIN empresas em ON em.cd_empresa = c.cd_empresa
    WHERE c.dt_credito BETWEEN ${inicio}::date AND ${fim}::date ${filtro(Prisma.sql`c.cd_medico`)}
    ORDER BY 5, 3`
  const txt = (v: unknown) => (v === null || v === undefined || String(v).trim() === '' ? null : String(v).trim())
  return rows.map(r => ({
    tipo: r.tipo === 'credito' ? 'credito' : 'debito', codigo: Number(r.codigo), medico: Number(r.medico), nomeMedico: txt(r.nome), data: txt(r.data),
    grupo: txt(r.grupo), valor: Math.round(Number(r.valor ?? 0) * 100) / 100, observacao: txt(r.observacao), empresa: txt(r.empresa),
  }))
}

/** Soma por médico. */
export function somarAjustes(lista: Ajuste[]): Map<number, SomaAjustes> {
  const m = new Map<number, SomaAjustes>()
  for (const a of lista) {
    const s = m.get(a.medico) ?? { debitos: 0, creditos: 0, lancamentos: 0 }
    if (a.tipo === 'debito') s.debitos += a.valor; else s.creditos += a.valor
    s.lancamentos++
    m.set(a.medico, s)
  }
  for (const s of m.values()) { s.debitos = Math.round(s.debitos * 100) / 100; s.creditos = Math.round(s.creditos * 100) / 100 }
  return m
}
