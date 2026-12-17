// Dashboard de atendimento: agregações puras sobre as linhas de atendimentos (uma por vaga ocupada da agenda).
// Regras (as mesmas do resto do sistema):
//   Agendado    = atendimento com paciente, não bloqueado e não cancelado (cancelado = ds_status 1 ou dt_cancelado).
//   Compareceu  = paciente chegou (ficha, entrada ou saída) ou algum exame já está numa fatura (regra de "realizado").
//   Falta       = agendado para um dia que já passou e o paciente não compareceu.
//   Aguardando  = agendado para hoje e o paciente ainda não chegou (não conta como falta nem como comparecimento).
//   Futuro      = agendado para depois de hoje.
//   Encaixe     = atendimento sem horário da grade (atendimentos.cd_horario nulo) ou marcado como extra (sn_extra).
//                 O Clinux não tem tabela própria de agendamento: o encaixe é o atendimento que não ocupa uma vaga.
//   Vagas       = linhas da grade de horários (cada uma é uma vaga), como na tela de metas do comercial.
//   Ocupação    = agendados na grade (sem os encaixes) ÷ vagas. Livres = vagas − agendados na grade.
//   Comparecimento = compareceram ÷ (compareceram + faltas): só dias encerrados, para não punir a agenda futura.

export type LinhaAtendimento = {
  data: string; hora: number | null; sala: number; modalidade: number | null; medico: number | null; convenio: number | null
  paciente: number | null; cancelado: boolean; compareceu: boolean; encaixe: boolean; antecedencia: number | null
  motivo: number | null; marcou: number | null; exames: number; examesRealizados: number; valor: number
}
export type LinhaVaga = { data: string; sala: number; modalidade: number | null; medico: number | null; vagas: number }
export type FiltroAtendimento = { modalidade?: number; sala?: number; medico?: number; convenio?: number }

export type Contagem = {
  vagas: number | null; agendados: number; compareceram: number; faltas: number; aguardando: number; futuros: number
  cancelados: number; encaixes: number; exames: number; examesRealizados: number; valor: number
  ocupacao: number | null; comparecimento: number | null; faltasPct: number | null
}

const zero = (): Omit<Contagem, 'ocupacao' | 'comparecimento' | 'faltasPct'> => ({
  vagas: 0, agendados: 0, compareceram: 0, faltas: 0, aguardando: 0, futuros: 0, cancelados: 0, encaixes: 0, exames: 0, examesRealizados: 0, valor: 0,
})
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null)

export function situacao(l: LinhaAtendimento, hoje: string): 'cancelado' | 'compareceu' | 'falta' | 'aguardando' | 'futuro' {
  if (l.cancelado) return 'cancelado'
  if (l.compareceu) return 'compareceu'
  if (l.data < hoje) return 'falta'
  return l.data === hoje ? 'aguardando' : 'futuro'
}

function somar(c: ReturnType<typeof zero>, l: LinhaAtendimento, hoje: string) {
  const s = situacao(l, hoje)
  if (s === 'cancelado') { c.cancelados++; return }
  c.agendados++
  if (l.encaixe) c.encaixes++
  if (s === 'compareceu') c.compareceram++
  else if (s === 'falta') c.faltas++
  else if (s === 'aguardando') c.aguardando++
  else c.futuros++
  c.exames += l.exames; c.examesRealizados += l.examesRealizados; c.valor += l.valor
}

function fechar(c: ReturnType<typeof zero>, semVagas: boolean): Contagem {
  const vagas = semVagas ? null : c.vagas
  return {
    ...c, vagas, valor: Math.round(c.valor * 100) / 100,
    ocupacao: vagas ? pct(c.agendados - c.encaixes, vagas) : null,
    comparecimento: pct(c.compareceram, c.compareceram + c.faltas),
    faltasPct: pct(c.faltas, c.compareceram + c.faltas),
  }
}

export const filtrarLinhas = (l: LinhaAtendimento[], f: FiltroAtendimento) => l.filter(x =>
  (!f.modalidade || x.modalidade === f.modalidade) && (!f.sala || x.sala === f.sala) && (!f.medico || x.medico === f.medico) && (!f.convenio || x.convenio === f.convenio))
// Vagas não têm convênio: com filtro de convênio a ocupação não é calculada.
export const filtrarVagas = (v: LinhaVaga[], f: FiltroAtendimento) => v.filter(x =>
  (!f.modalidade || x.modalidade === f.modalidade) && (!f.sala || x.sala === f.sala) && (!f.medico || x.medico === f.medico))

/** Agrupa linhas e vagas por uma chave; chave null de vaga (ex.: médico não informado na grade) fica no grupo null. */
function agrupar<K extends string | number | null>(
  linhas: LinhaAtendimento[], vagas: LinhaVaga[] | null, hoje: string,
  chaveLinha: (l: LinhaAtendimento) => K, chaveVaga?: (v: LinhaVaga) => K,
) {
  const m = new Map<K, ReturnType<typeof zero>>()
  const pegar = (k: K) => { let g = m.get(k); if (!g) { g = zero(); m.set(k, g) } return g }
  for (const l of linhas) somar(pegar(chaveLinha(l)), l, hoje)
  if (vagas && chaveVaga) for (const v of vagas) pegar(chaveVaga(v)).vagas! += v.vagas
  return [...m.entries()].map(([chave, c]) => ({ chave, ...fechar(c, !vagas || !chaveVaga) }))
}

export const FAIXAS_ANTECEDENCIA = [
  { id: 'mesmo_dia', rotulo: 'No mesmo dia', ate: 0 }, { id: '1_2', rotulo: '1 a 2 dias', ate: 2 }, { id: '3_7', rotulo: '3 a 7 dias', ate: 7 },
  { id: '8_15', rotulo: '8 a 15 dias', ate: 15 }, { id: '16_30', rotulo: '16 a 30 dias', ate: 30 }, { id: 'mais_30', rotulo: 'Mais de 30 dias', ate: Infinity },
] as const

export function painelAtendimento(linhasTodas: LinhaAtendimento[], vagasTodas: LinhaVaga[], hoje: string, f: FiltroAtendimento) {
  const linhas = filtrarLinhas(linhasTodas, f)
  const vagas = f.convenio ? null : filtrarVagas(vagasTodas, f)
  const tot = zero()
  for (const l of linhas) somar(tot, l, hoje)
  tot.vagas = vagas ? vagas.reduce((s, v) => s + v.vagas, 0) : 0
  const validos = linhas.filter(l => !l.cancelado)
  const ant = validos.map(l => l.antecedencia).filter((x): x is number => x !== null && x >= 0)
  const motivos = new Map<number | null, number>()
  for (const l of linhas) if (l.cancelado) motivos.set(l.motivo, (motivos.get(l.motivo) ?? 0) + 1)
  return {
    totais: {
      ...fechar(tot, !vagas),
      pacientes: new Set(linhas.filter(l => !l.cancelado && l.compareceu && l.paciente !== null).map(l => l.paciente)).size,
      antecedenciaMedia: ant.length ? Math.round((ant.reduce((s, x) => s + x, 0) / ant.length) * 10) / 10 : null,
    },
    porDia: agrupar(linhas, vagas, hoje, l => l.data, v => v.data).sort((a, b) => String(a.chave).localeCompare(String(b.chave))),
    porModalidade: agrupar(linhas, vagas, hoje, l => l.modalidade, v => v.modalidade),
    porSala: agrupar(linhas, vagas, hoje, l => l.sala, v => v.sala),
    porMedico: agrupar(linhas, vagas, hoje, l => l.medico, v => v.medico),
    porConvenio: agrupar(linhas, null, hoje, l => l.convenio),
    porFuncionario: agrupar(linhas, null, hoje, l => l.marcou),
    // Hora (0-23) e dia da semana (0 = domingo) do horário agendado.
    porHora: agrupar(linhas.filter(l => l.hora !== null), null, hoje, l => Math.floor(l.hora! / 60)).sort((a, b) => Number(a.chave) - Number(b.chave)),
    porSemana: agrupar(linhas, null, hoje, l => new Date(`${l.data}T12:00:00Z`).getUTCDay()).sort((a, b) => Number(a.chave) - Number(b.chave)),
    antecedencia: FAIXAS_ANTECEDENCIA.map((fx, i) => {
      const de = i === 0 ? -Infinity : FAIXAS_ANTECEDENCIA[i - 1].ate
      const g = validos.filter(l => l.antecedencia !== null && l.antecedencia > de && l.antecedencia <= fx.ate)
      const fin = g.filter(l => l.compareceu || l.data < hoje)
      return { id: fx.id, rotulo: fx.rotulo, agendados: g.length, comparecimento: pct(fin.filter(l => l.compareceu).length, fin.length) }
    }),
    motivos: [...motivos.entries()].map(([motivo, n]) => ({ motivo, cancelados: n })).sort((a, b) => b.cancelados - a.cancelados),
  }
}

/** Próximos dias: vagas x agendados por dia (onde ainda há espaço na agenda). */
export function agendaFutura(linhas: LinhaAtendimento[], vagas: LinhaVaga[], hoje: string, f: FiltroAtendimento) {
  return agrupar(filtrarLinhas(linhas, f).filter(l => l.data >= hoje), f.convenio ? null : filtrarVagas(vagas, f).filter(v => v.data >= hoje), hoje, l => l.data, v => v.data)
    .sort((a, b) => String(a.chave).localeCompare(String(b.chave)))
    .map(g => ({ dia: String(g.chave), vagas: g.vagas, agendados: g.agendados, encaixes: g.encaixes, ocupacao: g.ocupacao, livres: g.vagas === null ? null : Math.max(0, g.vagas - (g.agendados - g.encaixes)) }))
}

// ---------------- Reagendamentos (transferências) ----------------
// No Clinux, reagendar = "Transferir" o atendimento para outro dia/horário. A tabela atendimentos guarda só a
// ÚLTIMA transferência (dt_transferido, cd_funcionario_transferencia, cd_motivo_transferencia); cada transferência
// fica no log do Clinux (campo "D. Transferência"). Conta uma linha por transferência, pela data em que foi feita.
// Sala, médico, modalidade, convênio e motivo são os atuais do atendimento (depois da última transferência).

export type LinhaReagendamento = {
  atendimento: number; dia: string; sala: number; modalidade: number | null; medico: number | null; convenio: number | null
  motivo: number | null; funcionario: number | null
}

/** Segunda-feira da semana de uma data ISO. */
export const inicioSemana = (iso: string) => {
  const d = new Date(`${iso}T12:00:00Z`)
  return new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 86_400_000).toISOString().slice(0, 10)
}

const contar = <K extends string | number | null>(linhas: LinhaReagendamento[], chave: (l: LinhaReagendamento) => K) => {
  const m = new Map<K, number>()
  for (const l of linhas) m.set(chave(l), (m.get(chave(l)) ?? 0) + 1)
  return [...m.entries()].map(([k, n]) => ({ chave: k, reagendamentos: n }))
}
const porChave = (a: { chave: string | number | null }, b: { chave: string | number | null }) => String(a.chave).localeCompare(String(b.chave))
const porTotal = (a: { reagendamentos: number }, b: { reagendamentos: number }) => b.reagendamentos - a.reagendamentos

export function painelReagendamentos(todas: LinhaReagendamento[], f: FiltroAtendimento) {
  const linhas = todas.filter(x =>
    (!f.modalidade || x.modalidade === f.modalidade) && (!f.sala || x.sala === f.sala) && (!f.medico || x.medico === f.medico) && (!f.convenio || x.convenio === f.convenio))
  const atendimentos = new Set(linhas.map(l => l.atendimento)).size
  const dias = new Set(linhas.map(l => l.dia)).size
  return {
    total: linhas.length,
    atendimentos,
    // Atendimentos transferidos mais de uma vez dentro do período.
    repetidos: contar(linhas, l => l.atendimento).filter(g => g.reagendamentos > 1).length,
    mediaDia: dias ? Math.round((linhas.length / dias) * 10) / 10 : null,
    porDia: contar(linhas, l => l.dia).sort(porChave),
    porSemana: contar(linhas, l => inicioSemana(l.dia)).sort(porChave),
    porMes: contar(linhas, l => l.dia.slice(0, 7)).sort(porChave),
    porDiaSemana: contar(linhas, l => new Date(`${l.dia}T12:00:00Z`).getUTCDay()).sort((a, b) => Number(a.chave) - Number(b.chave)),
    porMotivo: contar(linhas, l => l.motivo).sort(porTotal),
    porFuncionario: contar(linhas, l => l.funcionario).sort(porTotal),
    porModalidade: contar(linhas, l => l.modalidade).sort(porTotal),
  }
}
