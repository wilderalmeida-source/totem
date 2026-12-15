import { prisma } from '../../../config/prismaDB'
import { Prisma } from '../../../prisma/app/generated/prisma/client'
import { realizado } from '../realizado-sql'
import type { Opcao, Periodo, Turno } from './parametros'

// Consultas do Ajudante com dados (somente leitura no Clinux, sempre agregadas: nenhum dado de paciente sai daqui).
// Regras iguais às telas: exame realizado (realizado-sql), cancelado fora, médico executor = atendimentos.cd_medico.
// Obs.: SQL somente com caracteres LATIN1 (banco do Clinux).

const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v))
const modal = Prisma.sql`COALESCE(pr.cd_modalidade, sl.cd_modalidade)`
const base = Prisma.sql`exames e JOIN atendimentos a ON a.cd_atendimento = e.cd_atendimento
  LEFT JOIN procedimentos pr ON pr.cd_procedimento = e.cd_procedimento LEFT JOIN salas sl ON sl.cd_sala = a.cd_sala`
const valido = Prisma.sql`a.ds_status IS DISTINCT FROM 1 AND ${realizado()}`
const porModal = (m?: number | null) => (m ? Prisma.sql`AND ${modal} = ${m}` : Prisma.empty)
const porMedico = (m?: number | null) => (m ? Prisma.sql`AND a.cd_medico = ${m}` : Prisma.empty)

// ---------------- Listas (para reconhecer nomes na pergunta), em cache por 1 hora ----------------
let listas: { expira: number; medicos: Opcao[]; modalidades: Opcao[] } | null = null
export async function obterListas() {
  if (listas && listas.expira > Date.now()) return listas
  const [medicos, modalidades] = await Promise.all([
    prisma.$queryRaw<Array<{ id: number; nome: string | null }>>`
      SELECT m.cd_medico AS id, TRIM(m.ds_medico) AS nome FROM medicos m
      WHERE EXISTS (SELECT 1 FROM atendimentos a WHERE a.cd_medico = m.cd_medico AND a.dt_data >= current_date - 400)`,
    prisma.$queryRaw<Array<{ id: number; nome: string | null }>>`SELECT cd_modalidade AS id, TRIM(ds_modalidade) AS nome FROM modalidades`,
  ])
  const l = (x: Array<{ id: number; nome: string | null }>) => x.filter(i => i.nome).map(i => ({ id: Number(i.id), nome: i.nome as string }))
  listas = { expira: Date.now() + 3_600_000, medicos: l(medicos), modalidades: l(modalidades) }
  return listas
}

// ---------------- 1. Exames por médico ----------------
/** Exames realizados por médico executor em vários períodos de uma vez (uma coluna por período). */
export async function examesPorMedico(per: Periodo[], o: { medico?: number | null; modalidade?: number | null }) {
  const ini = per.reduce((m, p) => (p.inicio < m ? p.inicio : m), per[0].inicio)
  const fim = per.reduce((m, p) => (p.fim > m ? p.fim : m), per[0].fim)
  const cols = Prisma.join(per.map((p, i) => Prisma.sql`COUNT(*) FILTER (WHERE a.dt_data BETWEEN ${p.inicio}::date AND ${p.fim}::date) AS ${Prisma.raw(`p${i}`)}`), ', ')
  const rows = await prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT a.cd_medico AS medico, TRIM(m.ds_medico) AS nome, ${cols}
    FROM ${base} LEFT JOIN medicos m ON m.cd_medico = a.cd_medico
    WHERE a.dt_data BETWEEN ${ini}::date AND ${fim}::date AND ${valido} AND a.cd_medico IS NOT NULL ${porMedico(o.medico)} ${porModal(o.modalidade)}
    GROUP BY 1, 2`
  return rows.map(r => ({ medico: n(r.medico), nome: String(r.nome ?? `Médico ${r.medico}`), valores: per.map((_, i) => n(r[`p${i}`])) }))
}

// ---------------- 2. Repasse (calculado + previsão) e possíveis vales ----------------
const repasseSql = Prisma.sql`(COALESCE(e.nr_rp_convenio, 0) + COALESCE(e.nr_rp_particular, 0))`
const calculado = Prisma.sql`(${repasseSql} > 0 OR e.cd_repasse IS NOT NULL OR e.cd_repasse_particular IS NOT NULL OR e.dt_rp_convenio IS NOT NULL OR e.dt_rp_particular IS NOT NULL)`
const MINIMO_BASE = 5 // mesmo mínimo da tela de repasse (lib/repasse.ts do front)

/** Mesma conta da tela "Produtividade e repasse médico": calculado pelo Clinux + previsão dos exames ainda sem repasse. */
export async function repassePorMedico(p: Periodo, medico?: number | null) {
  const [linhas, taxas] = await Promise.all([
    prisma.$queryRaw<Array<{ medico: number; nome: string | null; modalidade: number | null; exames: bigint; repasse: number; pend: bigint; pc: number; pp: number }>>`
      SELECT a.cd_medico AS medico, TRIM(m.ds_medico) AS nome, ${modal} AS modalidade, COUNT(*) AS exames, SUM(${repasseSql}) AS repasse,
             COUNT(*) FILTER (WHERE NOT ${calculado}) AS pend,
             SUM(CASE WHEN NOT ${calculado} THEN COALESCE(e.nr_vl_convenio, 0) ELSE 0 END) AS pc,
             SUM(CASE WHEN NOT ${calculado} THEN COALESCE(e.nr_vl_particular, 0) ELSE 0 END) AS pp
      FROM ${base} LEFT JOIN medicos m ON m.cd_medico = a.cd_medico
      WHERE a.dt_data BETWEEN ${p.inicio}::date AND ${p.fim}::date AND ${valido} AND a.cd_medico IS NOT NULL ${porMedico(medico)}
      GROUP BY 1, 2, 3`,
    prisma.$queryRaw<Array<{ medico: number; modalidade: number | null; exames: bigint; conv: number; part: number; rpc: number; rpp: number }>>`
      SELECT a.cd_medico AS medico, ${modal} AS modalidade, COUNT(*) AS exames, SUM(COALESCE(e.nr_vl_convenio, 0)) AS conv, SUM(COALESCE(e.nr_vl_particular, 0)) AS part,
             SUM(COALESCE(e.nr_rp_convenio, 0)) AS rpc, SUM(COALESCE(e.nr_rp_particular, 0)) AS rpp
      FROM ${base}
      WHERE a.dt_data > ${p.fim}::date - 180 AND a.dt_data <= ${p.fim}::date AND ${valido} AND a.cd_medico IS NOT NULL AND ${calculado}
      GROUP BY 1, 2`,
  ])
  const razao = (a: number, b: number) => (b > 0 ? a / b : null)
  const doMedico = new Map<string, { c: number | null; p: number | null }>(), daModal = new Map<string, { ex: number; conv: number; part: number; rpc: number; rpp: number }>()
  for (const t of taxas) {
    if (n(t.exames) >= MINIMO_BASE) doMedico.set(`${t.medico}|${t.modalidade}`, { c: razao(n(t.rpc), n(t.conv)), p: razao(n(t.rpp), n(t.part)) })
    const g = daModal.get(String(t.modalidade)) ?? { ex: 0, conv: 0, part: 0, rpc: 0, rpp: 0 }
    g.ex += n(t.exames); g.conv += n(t.conv); g.part += n(t.part); g.rpc += n(t.rpc); g.rpp += n(t.rpp); daModal.set(String(t.modalidade), g)
  }
  const porMed = new Map<number, { medico: number; nome: string; exames: number; calculado: number; previsao: number; semBase: boolean }>()
  for (const l of linhas) {
    const g = porMed.get(Number(l.medico)) ?? { medico: Number(l.medico), nome: l.nome ?? `Médico ${l.medico}`, exames: 0, calculado: 0, previsao: 0, semBase: false }
    g.exames += n(l.exames); g.calculado += n(l.repasse)
    if (n(l.pend) > 0) {
      const dm = doMedico.get(`${l.medico}|${l.modalidade}`), mo = daModal.get(String(l.modalidade))
      const pmo = mo && mo.ex >= MINIMO_BASE ? { c: razao(mo.rpc, mo.conv), p: razao(mo.rpp, mo.part) } : undefined
      const pc = dm?.c ?? pmo?.c ?? null, pp = dm?.p ?? pmo?.p ?? null
      if ((n(l.pc) > 0 && pc === null) || (n(l.pp) > 0 && pp === null)) g.semBase = true
      g.previsao += n(l.pc) * (pc ?? 0) + n(l.pp) * (pp ?? 0)
    }
    porMed.set(g.medico, g)
  }
  return [...porMed.values()].map(g => ({ ...g, calculado: Math.round(g.calculado * 100) / 100, previsao: Math.round(g.previsao * 100) / 100 }))
}

/**
 * POSSÍVEIS vales: pagamentos ao fornecedor ligado ao cadastro do médico, no período, cuja conta ou histórico
 * cita VALE ou ADIANT. Ainda não confirmado como a clínica registra os vales: a resposta avisa.
 */
export async function possiveisVales(p: Periodo, medicos: number[]) {
  if (!medicos.length) return new Map<number, number>()
  const rows = await prisma.$queryRaw<Array<{ medico: number; valor: number }>>`
    SELECT m.cd_medico AS medico, SUM(COALESCE(pg.nr_realizado, pg.nr_previsto, 0)) AS valor
    FROM medicos m JOIN lancamentos l ON l.cd_fornecedor = m.cd_fornecedor
    JOIN pagamentos pg ON pg.cd_lancamento = l.cd_lancamento LEFT JOIN contas c ON c.cd_conta = l.cd_conta
    WHERE m.cd_medico = ANY(${medicos}::int[]) AND m.cd_fornecedor IS NOT NULL
      AND COALESCE(pg.dt_realizacao, pg.dt_vencimento) BETWEEN ${p.inicio}::date AND ${p.fim}::date
      AND (upper(COALESCE(c.ds_conta, '')) ~ '(VALE|ADIANT)' OR upper(COALESCE(l.ds_historico, '')) ~ '(^|[^A-Z])(VALE|ADIANT)')
    GROUP BY 1`
  return new Map(rows.map(r => [Number(r.medico), n(r.valor)]))
}

/** Diagnóstico (para descobrir como os vales são lançados): pagamentos aos fornecedores dos médicos por conta. */
export async function diagnosticoVales(dias = 180) {
  return prisma.$queryRaw<Array<{ conta: string | null; grupo: string | null; lancamentos: bigint; valor: number; com_vale: bigint; exemplo: string | null }>>`
    SELECT TRIM(c.ds_conta) AS conta, TRIM(g.ds_grupo) AS grupo, COUNT(DISTINCT l.cd_lancamento) AS lancamentos,
           SUM(COALESCE(pg.nr_realizado, pg.nr_previsto, 0)) AS valor,
           COUNT(DISTINCT l.cd_lancamento) FILTER (WHERE upper(COALESCE(l.ds_historico, '')) ~ '(^|[^A-Z])(VALE|ADIANT)') AS com_vale,
           LEFT(MIN(TRIM(l.ds_historico)), 80) AS exemplo
    FROM medicos m JOIN lancamentos l ON l.cd_fornecedor = m.cd_fornecedor
    JOIN pagamentos pg ON pg.cd_lancamento = l.cd_lancamento
    LEFT JOIN contas c ON c.cd_conta = l.cd_conta LEFT JOIN contas_grupos g ON g.cd_grupo = c.cd_grupo
    WHERE m.cd_fornecedor IS NOT NULL AND COALESCE(pg.dt_realizacao, pg.dt_vencimento) >= current_date - ${dias}::int
    GROUP BY 1, 2 ORDER BY 4 DESC LIMIT 60`
}

// ---------------- 3 e 4. Dia da semana e horário ----------------
/** Por dia da semana: pacientes (distintos por dia) e exames realizados; média por dia em que a clínica funcionou. */
export async function porDiaSemana(p: Periodo, modalidade?: number | null) {
  const rows = await prisma.$queryRaw<Array<{ dow: number; dias: bigint; pacientes: bigint; exames: bigint }>>`
    SELECT EXTRACT(DOW FROM d.dia)::int AS dow, COUNT(*) AS dias, SUM(d.pacientes) AS pacientes, SUM(d.exames) AS exames FROM (
      SELECT a.dt_data AS dia, COUNT(DISTINCT a.cd_paciente) AS pacientes, COUNT(*) AS exames
      FROM ${base} WHERE a.dt_data BETWEEN ${p.inicio}::date AND ${p.fim}::date AND ${valido} ${porModal(modalidade)}
      GROUP BY 1) d
    GROUP BY 1 ORDER BY 1`
  return rows.map(r => ({ dow: Number(r.dow), dias: n(r.dias), pacientes: n(r.pacientes), exames: n(r.exames) }))
}

/** Por hora do horário agendado: pacientes e exames realizados; média por dia (só os dias com movimento). */
export async function porHora(p: Periodo, o: { modalidade?: number | null; diaSemana?: number | null }) {
  const rows = await prisma.$queryRaw<Array<{ hora: number; dias: bigint; pacientes: bigint; exames: bigint }>>`
    SELECT h.hora, COUNT(*) AS dias, SUM(h.pacientes) AS pacientes, SUM(h.exames) AS exames FROM (
      SELECT a.dt_data, EXTRACT(HOUR FROM a.dt_hora)::int AS hora, COUNT(DISTINCT a.cd_paciente) AS pacientes, COUNT(*) AS exames
      FROM ${base}
      WHERE a.dt_data BETWEEN ${p.inicio}::date AND ${p.fim}::date AND ${valido} AND a.dt_hora IS NOT NULL ${porModal(o.modalidade)}
        ${o.diaSemana !== null && o.diaSemana !== undefined ? Prisma.sql`AND EXTRACT(DOW FROM a.dt_data) = ${o.diaSemana}` : Prisma.empty}
      GROUP BY 1, 2) h
    GROUP BY 1 ORDER BY 1`
  // Média sobre os dias do período com movimento naquele dia da semana (não só os dias que tiveram aquela hora).
  const dias = await prisma.$queryRaw<Array<{ dias: bigint }>>`
    SELECT COUNT(DISTINCT a.dt_data) AS dias FROM atendimentos a
    WHERE a.dt_data BETWEEN ${p.inicio}::date AND ${p.fim}::date AND a.ds_status IS DISTINCT FROM 1 AND a.dt_hora_ficha IS NOT NULL
      ${o.diaSemana !== null && o.diaSemana !== undefined ? Prisma.sql`AND EXTRACT(DOW FROM a.dt_data) = ${o.diaSemana}` : Prisma.empty}`
  return { diasComMovimento: n(dias[0]?.dias), horas: rows.map(r => ({ hora: Number(r.hora), pacientes: n(r.pacientes), exames: n(r.exames) })) }
}

// ---------------- 5. Equipe (recepção e agendamento) ----------------
/**
 * Senhas de um dia da semana nas últimas semanas, por setor (B = atendimento/fichas, D = agendamento) e hora:
 * chegadas por hora (média por dia), guichês usados e espera real. Tempo de atendimento = mediana do intervalo
 * entre chamadas seguidas no mesmo guichê (só intervalos de 1 a 30 min, isto é, guichê ocupado).
 */
export async function senhasPorHora(diaSemana: number, semanas = 8) {
  const [horas, tempos, dias] = await Promise.all([
    prisma.$queryRaw<Array<{ setor: string; hora: number; senhas: bigint; guiches: number; espera: number | null }>>`
      SELECT x.setor, x.hora, SUM(x.senhas) AS senhas, AVG(x.guiches) AS guiches, AVG(x.espera) AS espera FROM (
        SELECT CASE WHEN s.ds_opcao = 'D' THEN 'agendamento' ELSE 'atendimento' END AS setor, s.dt_entrada::date AS dia,
               EXTRACT(HOUR FROM s.dt_entrada)::int AS hora, COUNT(*) AS senhas, COUNT(DISTINCT s.nr_guiche) AS guiches,
               AVG(EXTRACT(EPOCH FROM (s.dt_saida - s.dt_entrada)) / 60) FILTER (WHERE s.dt_saida > s.dt_entrada AND s.dt_saida < s.dt_entrada + interval '4 hours') AS espera
        FROM atendimentos_senhas s
        WHERE s.dt_entrada >= current_date - ${semanas * 7}::int AND s.dt_entrada < current_date
          AND EXTRACT(DOW FROM s.dt_entrada) = ${diaSemana} AND COALESCE(s.ds_opcao, 'B') IN ('B', 'D')
          AND NOT EXISTS (SELECT 1 FROM feriados f WHERE f.dt_data = s.dt_entrada::date AND f.sn_feriado IS DISTINCT FROM false)
        GROUP BY 1, 2, 3) x
      GROUP BY 1, 2 ORDER BY 1, 2`,
    prisma.$queryRaw<Array<{ setor: string; mediana: number | null; amostras: bigint }>>`
      SELECT setor, percentile_cont(0.5) WITHIN GROUP (ORDER BY gap) AS mediana, COUNT(*) AS amostras FROM (
        SELECT CASE WHEN s.ds_opcao = 'D' THEN 'agendamento' ELSE 'atendimento' END AS setor,
               EXTRACT(EPOCH FROM (s.dt_saida - LAG(s.dt_saida) OVER (PARTITION BY s.dt_saida::date, s.nr_guiche, s.ds_opcao = 'D' ORDER BY s.dt_saida))) / 60 AS gap
        FROM atendimentos_senhas s
        WHERE s.dt_saida >= current_date - ${semanas * 7}::int AND s.dt_saida < current_date AND s.nr_guiche IS NOT NULL
          AND EXTRACT(DOW FROM s.dt_saida) = ${diaSemana} AND COALESCE(s.ds_opcao, 'B') IN ('B', 'D')) t
      WHERE gap BETWEEN 1 AND 30
      GROUP BY 1`,
    prisma.$queryRaw<Array<{ setor: string; dias: bigint }>>`
      SELECT CASE WHEN s.ds_opcao = 'D' THEN 'agendamento' ELSE 'atendimento' END AS setor, COUNT(DISTINCT s.dt_entrada::date) AS dias
      FROM atendimentos_senhas s
      WHERE s.dt_entrada >= current_date - ${semanas * 7}::int AND s.dt_entrada < current_date AND EXTRACT(DOW FROM s.dt_entrada) = ${diaSemana}
        AND COALESCE(s.ds_opcao, 'B') IN ('B', 'D')
        AND NOT EXISTS (SELECT 1 FROM feriados f WHERE f.dt_data = s.dt_entrada::date AND f.sn_feriado IS DISTINCT FROM false)
      GROUP BY 1`,
  ])
  const diasPor = new Map(dias.map(d => [d.setor, n(d.dias)]))
  return {
    horas: horas.map(h => ({ setor: h.setor as 'atendimento' | 'agendamento', hora: Number(h.hora), chegadas: diasPor.get(h.setor) ? n(h.senhas) / diasPor.get(h.setor)! : 0, guiches: n(h.guiches), espera: h.espera === null ? null : n(h.espera) })),
    tempos: Object.fromEntries(tempos.map(t => [t.setor, { mediana: t.mediana === null ? null : n(t.mediana), amostras: n(t.amostras) }])) as Record<string, { mediana: number | null; amostras: number }>,
    dias: Object.fromEntries(diasPor) as Record<string, number>,
  }
}

// ---------------- 6. Perda ao fechar ----------------
/** Produção realizada de um dia da semana (e turno) em cada data das últimas semanas, sem feriados e sem dias parados. */
export async function producaoPorData(diaSemana: number, turno: Turno, semanas = 12) {
  const filtroTurno = turno === 'manha' ? Prisma.sql`AND EXTRACT(HOUR FROM a.dt_hora) < 12`
    : turno === 'tarde' ? Prisma.sql`AND EXTRACT(HOUR FROM a.dt_hora) >= 12` : Prisma.empty
  const rows = await prisma.$queryRaw<Array<{ dia: string; valor: number; exames: bigint; pacientes: bigint; repasse: number }>>`
    SELECT to_char(a.dt_data, 'YYYY-MM-DD') AS dia, SUM(COALESCE(e.nr_vl_convenio, 0) + COALESCE(e.nr_vl_particular, 0)) AS valor,
           COUNT(*) AS exames, COUNT(DISTINCT a.cd_paciente) AS pacientes, SUM(${repasseSql}) AS repasse
    FROM ${base}
    WHERE a.dt_data >= current_date - ${semanas * 7}::int AND a.dt_data < current_date AND EXTRACT(DOW FROM a.dt_data) = ${diaSemana}
      AND ${valido} ${filtroTurno}
      AND NOT EXISTS (SELECT 1 FROM feriados f WHERE f.dt_data = a.dt_data AND f.sn_feriado IS DISTINCT FROM false)
    GROUP BY 1 ORDER BY 1`
  return rows.map(r => ({ dia: r.dia, valor: n(r.valor), exames: n(r.exames), pacientes: n(r.pacientes), repasse: n(r.repasse) }))
}

// ---------------- 7. Laudos assinados ----------------
/** Laudos assinados no período por médico (quem assinou; sem essa informação, o executor) e modalidade. */
export async function laudosAssinados(p: Periodo, o: { medico?: number | null; modalidade?: number | null }) {
  const rows = await prisma.$queryRaw<Array<{ medico: number; nome: string | null; modalidade: number | null; nome_modalidade: string | null; laudos: bigint }>>`
    SELECT COALESCE(e.cd_assinante, a.cd_medico) AS medico, TRIM(m.ds_medico) AS nome, ${modal} AS modalidade, TRIM(mo.ds_modalidade) AS nome_modalidade, COUNT(*) AS laudos
    FROM ${base} LEFT JOIN medicos m ON m.cd_medico = COALESCE(e.cd_assinante, a.cd_medico) LEFT JOIN modalidades mo ON mo.cd_modalidade = ${modal}
    WHERE e.dt_assinado >= ${p.inicio}::date AND e.dt_assinado < ${p.fim}::date + 1 AND a.ds_status IS DISTINCT FROM 1
      AND COALESCE(e.cd_assinante, a.cd_medico) IS NOT NULL
      ${o.medico ? Prisma.sql`AND COALESCE(e.cd_assinante, a.cd_medico) = ${o.medico}` : Prisma.empty} ${porModal(o.modalidade)}
    GROUP BY 1, 2, 3, 4`
  return rows.map(r => ({ medico: Number(r.medico), nome: r.nome ?? `Médico ${r.medico}`, modalidade: r.modalidade === null ? null : Number(r.modalidade), nomeModalidade: r.nome_modalidade ?? 'Sem modalidade', laudos: n(r.laudos) }))
}
