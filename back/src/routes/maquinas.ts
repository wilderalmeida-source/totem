import { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { prisma } from '../../config/prismaAnalitico'
import { lerConfigAnalise, type ConfigAnalise } from '../lib/config-analises'

// Tela "Máquinas e agenda" (Analíticos → Direção): atraso da agenda, pacientes fora de ordem e máquina parada.
// Uma linha por atendimento (vaga da agenda numa sala) do período; a tela calcula tudo no navegador.
// Campos do Clinux (tela de tempos do atendimento):
//   Agendado      = dt_hora          (início da vaga)   e dt_hora_fim (fim da vaga)
//   Entrada       = dt_hora_entrada  Ficha = dt_hora_ficha
//   Ent. Preparo  = dt_hora_sala00   Ent. Sala = dt_hora_sala01 (início na máquina)   Saída Sala = dt_hora_sala02
//   Saída         = dt_hora_saida
// Horários vêm em MINUTOS desde a meia-noite (com segundos em fração). Vaga bloqueada (sem paciente) e
// atendimento cancelado ficam de fora; quem tinha vaga e não fez ficha nem entrou na sala é "não compareceu".
// A grade de horários (horarios) vem junto, em faixas por dia × sala × médico: base da ocupação e da agenda ociosa.

const dataIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const filtros = z.object({ inicio: dataIso, fim: dataIso }).superRefine((f, ctx) => {
  if (f.inicio > f.fim) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'A data inicial deve ser anterior à final.' })
  else if ((Date.parse(f.fim) - Date.parse(f.inicio)) / 86_400_000 > 92) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Nesta tela o período máximo é de 3 meses.' })
})

type Linha = {
  cd_atendimento: number; data: string; cd_sala: number; cd_modalidade: number | null; cd_medico: number | null; cd_tecnico: number | null
  cd_paciente: number | null; cd_procedimento: number | null; cd_convenio: number | null
  agendado: number | null; fim_agendado: number | null; entrada: number | null; ficha: number | null
  preparo: number | null; inicio: number | null; fim: number | null; saida: number | null
}

const minutos = (col: string) => `EXTRACT(EPOCH FROM ${col}) / 60.0`

async function linhas(inicio: string, fim: string, cfg: ConfigAnalise) {
  return prisma.$queryRawUnsafe<Linha[]>(`
    SELECT
      a.cd_atendimento, to_char(a.dt_data, 'YYYY-MM-DD') AS data, a.cd_sala, sl.cd_modalidade,
      a.cd_medico, a.cd_funcionario_tecnico AS cd_tecnico, a.cd_paciente,
      ex.cd_procedimento, ex.cd_convenio,
      ${minutos('a.dt_hora')} AS agendado, ${minutos('a.dt_hora_fim')} AS fim_agendado,
      ${minutos('a.dt_hora_entrada')} AS entrada, ${minutos('a.dt_hora_ficha')} AS ficha,
      ${minutos('a.dt_hora_sala00')} AS preparo, ${minutos('a.dt_hora_sala01')} AS inicio,
      ${minutos('a.dt_hora_sala02')} AS fim, ${minutos('a.dt_hora_saida')} AS saida
    FROM atendimentos a
    JOIN salas sl ON sl.cd_sala = a.cd_sala
    LEFT JOIN LATERAL (
      SELECT e.cd_procedimento, pl.cd_fornecedor AS cd_convenio
      FROM exames e LEFT JOIN planos pl ON pl.cd_plano = e.cd_plano
      WHERE e.cd_atendimento = a.cd_atendimento
      ORDER BY e.cd_exame LIMIT 1
    ) ex ON true
    WHERE a.dt_data >= $1::date AND a.dt_data <= $2::date
      AND a.cd_paciente IS NOT NULL
      AND a.cd_bloqueio IS NULL
      AND a.dt_cancelado IS NULL
      AND a.dt_hora IS NOT NULL
      AND COALESCE(sl.cd_modalidade, 0) <> ALL($3::int[])
      AND COALESCE(a.cd_medico, 0) <> ALL($4::int[])
      AND COALESCE(ex.cd_convenio, 0) <> ALL($5::int[])
      AND COALESCE(ex.cd_procedimento, 0) <> ALL($6::int[])
    ORDER BY a.dt_data, a.cd_sala, a.dt_hora`,
  inicio, fim, cfg.modalidadesExcluidas, cfg.medicosExcluidos, cfg.conveniosExcluidos, cfg.procedimentosExcluidos)
}

type LinhaGrade = { data: string; cd_sala: number; cd_medico: number; inicio: number; fim: number }

// Grade de horários (tabela horarios): uma linha por vaga, por dia da semana (nr_semana 1 = domingo … 7 = sábado),
// sala e médico, válida de dt_entrada a dt_saida. Vira faixas contínuas por dia × sala × médico. Feriados ficam de fora
// (sem grade naquele dia), e linhas de grade específica de feriado (cd_feriado) também.
async function grade(inicio: string, fim: string, cfg: ConfigAnalise) {
  return prisma.$queryRawUnsafe<LinhaGrade[]>(`
    WITH dias AS (
      SELECT g::date AS d FROM generate_series($1::date, $2::date, interval '1 day') g
      WHERE NOT EXISTS (SELECT 1 FROM feriados f WHERE f.dt_data = g::date AND f.sn_feriado IS DISTINCT FROM false)
    ),
    vagas AS (
      SELECT DISTINCT dias.d, h.cd_sala, COALESCE(h.cd_medico, 0) AS cd_medico,
        EXTRACT(EPOCH FROM h.dt_inicio) / 60.0 AS ini,
        EXTRACT(EPOCH FROM COALESCE(h.dt_fim, h.dt_inicio + make_interval(mins => COALESCE(NULLIF(h.nr_intervalo, 0), 15)))) / 60.0 AS fim
      FROM dias
      JOIN horarios h ON h.nr_semana = EXTRACT(DOW FROM dias.d) + 1
        AND (h.dt_entrada IS NULL OR h.dt_entrada <= dias.d) AND (h.dt_saida IS NULL OR h.dt_saida >= dias.d)
      JOIN salas sl ON sl.cd_sala = h.cd_sala
      WHERE h.cd_feriado IS NULL
        AND COALESCE(sl.cd_modalidade, 0) <> ALL($3::int[])
    ),
    marcadas AS (
      SELECT v.*, CASE WHEN v.ini <= MAX(v.fim) OVER (PARTITION BY v.d, v.cd_sala, v.cd_medico ORDER BY v.ini, v.fim ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) THEN 0 ELSE 1 END AS nova
      FROM vagas v WHERE v.fim > v.ini
    ),
    ilhas AS (SELECT m.*, SUM(m.nova) OVER (PARTITION BY m.d, m.cd_sala, m.cd_medico ORDER BY m.ini, m.fim) AS grupo FROM marcadas m)
    SELECT to_char(d, 'YYYY-MM-DD') AS data, cd_sala, cd_medico, MIN(ini) AS inicio, MAX(fim) AS fim
    FROM ilhas GROUP BY d, cd_sala, cd_medico, grupo
    ORDER BY 1, 2, 3, 4`,
  inicio, fim, cfg.modalidadesExcluidas)
}

async function nomes(tabela: 'salas' | 'modalidades' | 'medicos' | 'funcionarios' | 'procedimentos' | 'pacientes', ids: number[]) {
  if (!ids.length) return {}
  const col = { salas: ['cd_sala', 'ds_sala'], modalidades: ['cd_modalidade', 'ds_modalidade'], medicos: ['cd_medico', 'ds_medico'], funcionarios: ['cd_funcionario', 'ds_funcionario'], procedimentos: ['cd_procedimento', 'ds_procedimento'], pacientes: ['cd_paciente', 'ds_paciente'] }[tabela]
  const rows = await prisma.$queryRawUnsafe<Array<{ id: number; nome: string | null }>>(`SELECT ${col[0]} AS id, TRIM(${col[1]}) AS nome FROM ${tabela} WHERE ${col[0]} = ANY($1::int[])`, ids)
  return Object.fromEntries(rows.map(r => [Number(r.id), r.nome ?? '']))
}

const num = (v: unknown) => (v === null || v === undefined ? null : Math.round(Number(v) * 100) / 100)
const unicos = (l: Array<number | null>) => [...new Set(l.filter((x): x is number => x !== null))]

export async function maquinasRoutes(fastify: FastifyInstance) {
  fastify.get('/clinux/dashboard/maquinas', async (request, reply) => {
    const parsed = filtros.safeParse(request.query)
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.issues[0]?.message ?? 'Filtros inválidos.' })
    const { inicio, fim } = parsed.data
    const cfg = await lerConfigAnalise('maquinas')
    let rows: Linha[], faixas: LinhaGrade[] = [], erroGrade: string | null = null
    try {
      [rows, faixas] = await Promise.all([
        linhas(inicio, fim, cfg),
        // Sem a grade a tela continua funcionando (ocupação pelo primeiro e último exame do dia).
        grade(inicio, fim, cfg).catch(err => { request.log.error({ err }, 'grade de horários'); erroGrade = 'Não foi possível ler a grade de horários.'; return [] }),
      ])
    }
    catch (err) {
      request.log.error({ err }, 'dashboard de máquinas')
      const msg = err instanceof Error ? err.message.split(/\r?\n/).map(l => l.trim()).filter(Boolean).slice(-2).join(' ') : String(err)
      return reply.code(500).send({ error: `Erro ao consultar a agenda: ${msg}` })
    }
    const exames = rows.map(r => ({
      id: Number(r.cd_atendimento), data: r.data, cdSala: Number(r.cd_sala),
      cdModalidade: r.cd_modalidade === null ? null : Number(r.cd_modalidade),
      cdMedico: r.cd_medico === null ? null : Number(r.cd_medico), cdTecnico: r.cd_tecnico === null ? null : Number(r.cd_tecnico),
      cdPaciente: r.cd_paciente === null ? null : Number(r.cd_paciente),
      cdProcedimento: r.cd_procedimento === null ? null : Number(r.cd_procedimento),
      agendado: num(r.agendado), fimAgendado: num(r.fim_agendado), entrada: num(r.entrada), ficha: num(r.ficha),
      preparo: num(r.preparo), inicio: num(r.inicio), fim: num(r.fim), saida: num(r.saida),
    }))
    const [salas, modalidades, medicos, tecnicos, procedimentos, pacientes] = await Promise.all([
      nomes('salas', unicos([...exames.map(e => e.cdSala), ...faixas.map(g => Number(g.cd_sala))])),
      nomes('modalidades', unicos(exames.map(e => e.cdModalidade))),
      nomes('medicos', unicos(exames.map(e => e.cdMedico))),
      nomes('funcionarios', unicos(exames.map(e => e.cdTecnico))),
      nomes('procedimentos', unicos(exames.map(e => e.cdProcedimento))),
      // Nome só para a lista de pacientes fora de ordem e das esperas (a tela mostra quem foi "furado").
      nomes('pacientes', unicos(exames.map(e => e.cdPaciente))),
    ])
    return reply.header('Cache-Control', 'no-store').send({
      periodo: { inicio, fim }, nomes: { salas, modalidades, medicos, tecnicos, procedimentos, pacientes }, exames,
      grade: faixas.map(g => ({ data: g.data, cdSala: Number(g.cd_sala), cdMedico: Number(g.cd_medico), inicio: num(g.inicio)!, fim: num(g.fim)! })),
      erroGrade, atualizadoEm: new Date().toISOString(),
    })
  })
}
