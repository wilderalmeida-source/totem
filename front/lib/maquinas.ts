// Tela "Máquinas e agenda": regras puras (sem DOM). Horários em MINUTOS desde a meia-noite.
//
// Por exame (vaga da agenda numa sala):
//   pronto         = hora em que o paciente ficou pronto para o exame: Ficha (sem ficha, a Entrada).
//   atraso agenda  = Entrada Sala − horário agendado (positivo = começou depois do horário).
//   atraso clínica = Entrada Sala − o mais tarde entre o agendado e o "pronto": o atraso que NÃO é culpa do paciente.
//   atraso paciente= chegada (Entrada; sem ela, Ficha) − agendado, quando positivo.
//   duração        = Saída Sala − Entrada Sala; vaga = fim − início do horário agendado.
// Por sala e dia:
//   sessão         = exames do mesmo paciente na mesma sala com horários sobrepostos contam como um só uso da máquina.
//   aparelhos      = quantos exames costumam acontecer ao mesmo tempo na sala (ultrassom com 5 aparelhos = 5).
//   máquina parada = intervalos sem NENHUM exame em andamento, entre o primeiro início e o último fim do dia.
//                    Motivo provável: paciente esperando (alguém já estava pronto), paciente atrasado, falta ou agenda vazia.
//   ocupação       = tempo de exame ÷ (tempo de funcionamento × aparelhos).
//   fora de ordem  = paciente agendado DEPOIS entrou na sala ANTES. Só conta como "sem justificativa" se o paciente
//                    agendado antes já estava pronto (com ficha) quando o outro entrou. Em sala com vários aparelhos, a
//                    ordem é comparada dentro do mesmo médico (cada um com a sua fila).

export type ExameMaq = {
  id: number; data: string; cdSala: number; cdModalidade: number | null; cdMedico: number | null; cdTecnico: number | null
  cdPaciente: number | null; cdProcedimento: number | null
  agendado: number | null; fimAgendado: number | null; entrada: number | null; ficha: number | null
  preparo: number | null; inicio: number | null; fim: number | null; saida: number | null
}
export type NomesMaq = { salas: Record<number, string>; modalidades: Record<number, string>; medicos: Record<number, string>; tecnicos: Record<number, string>; procedimentos: Record<number, string>; pacientes: Record<number, string> }
export type RespostaMaquinas = { periodo: { inicio: string; fim: string }; nomes: NomesMaq; exames: ExameMaq[]; grade?: FaixaGrade[]; erroGrade?: string | null; atualizadoEm: string }

const LIMITE = 12 * 60       // diferença maior que isso é dado inconsistente
const DURACAO_MAX = 5 * 60   // exame de mais de 5 h na sala = Saída Sala esquecida

export const pronto = (e: ExameMaq) => e.ficha ?? e.entrada
export const compareceu = (e: ExameMaq) => e.ficha !== null || e.inicio !== null || e.entrada !== null
export const realizado = (e: ExameMaq) => e.inicio !== null && e.fim !== null && e.fim >= e.inicio && e.fim - e.inicio <= DURACAO_MAX
const ok = (v: number | null) => (v !== null && Math.abs(v) <= LIMITE ? v : null)
export const atrasoAgenda = (e: ExameMaq) => (e.inicio !== null && e.agendado !== null ? ok(e.inicio - e.agendado) : null)
export function atrasoClinica(e: ExameMaq) {
  if (e.inicio === null || e.agendado === null) return null
  const p = pronto(e)
  return ok(Math.max(0, e.inicio - Math.max(e.agendado, p ?? e.agendado)))
}
export function atrasoPaciente(e: ExameMaq) {
  const chegada = e.entrada ?? e.ficha
  return chegada === null || e.agendado === null ? null : ok(Math.max(0, chegada - e.agendado))
}
export const duracao = (e: ExameMaq) => (realizado(e) ? e.fim! - e.inicio! : null)
export const vaga = (e: ExameMaq) => (e.agendado !== null && e.fimAgendado !== null && e.fimAgendado > e.agendado ? e.fimAgendado - e.agendado : null)

export function mediana(v: number[]) {
  if (!v.length) return null
  const s = [...v].sort((a, b) => a - b), m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
export const media = (v: number[]) => (v.length ? v.reduce((s, x) => s + x, 0) / v.length : null)
const nums = (l: Array<number | null>) => l.filter((x): x is number => x !== null)

// ---------- Sessões e aparelhos ----------

export type Sessao = { inicio: number; fim: number; exames: ExameMaq[] }

/** Junta os exames realizados do mesmo paciente com horários sobrepostos (um uso só da máquina). */
export function sessoes(exames: ExameMaq[]): Sessao[] {
  const out: Sessao[] = []
  const porPaciente = new Map<string, ExameMaq[]>()
  for (const e of exames.filter(realizado)) {
    const k = e.cdPaciente === null ? `x${e.id}` : String(e.cdPaciente)
    agrupar(porPaciente, k, e)
  }
  for (const lista of porPaciente.values()) {
    for (const e of [...lista].sort((a, b) => a.inicio! - b.inicio!)) {
      const ult = out.length && out[out.length - 1].exames[0].cdPaciente === e.cdPaciente && e.cdPaciente !== null ? out[out.length - 1] : null
      if (ult && e.inicio! < ult.fim) { ult.fim = Math.max(ult.fim, e.fim!); ult.exames.push(e) }
      else out.push({ inicio: e.inicio!, fim: e.fim!, exames: [e] })
    }
  }
  return out.sort((a, b) => a.inicio - b.inicio)
}

/** Maior número de sessões acontecendo ao mesmo tempo (sobreposição de mais de 1 minuto). */
export function maxSimultaneos(s: Sessao[]) {
  const ev: Array<[number, number]> = []
  for (const x of s) if (x.fim - x.inicio > 1) { ev.push([x.inicio + 0.5, 1]); ev.push([x.fim - 0.5, -1]) }
  ev.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  let atual = 0, max = 0
  for (const [, d] of ev) { atual += d; max = Math.max(max, atual) }
  return max
}

/**
 * Aparelhos da sala: o maior número de exames simultâneos que aparece em pelo menos 20% dos dias.
 * (Um dia com Saída Sala esquecida não inventa um aparelho a mais.)
 */
export function aparelhosDaSala(maxPorDia: number[]) {
  if (!maxPorDia.length) return 1
  const ordenado = [...maxPorDia].sort((a, b) => b - a)
  const minimoDias = Math.max(1, Math.ceil(maxPorDia.length * 0.2))
  return Math.max(1, ordenado[minimoDias - 1])
}

// ---------- Máquina parada ----------

export type MotivoParada = 'esperando' | 'atrasado' | 'falta' | 'vazia' | 'outro'
export const ROTULO_MOTIVO: Record<MotivoParada, string> = {
  esperando: 'Paciente esperando', atrasado: 'Paciente atrasado', falta: 'Falta (não compareceu)', vazia: 'Agenda vazia', outro: 'Sem motivo aparente',
}
export type Parada = { data: string; cdSala: number; inicio: number; fim: number; minutos: number; motivo: MotivoParada; cdPaciente: number | null }

/** Intervalos de pelo menos `limiar` minutos sem nenhum exame na sala, no dia, com o motivo provável. */
export function paradasDoDia(exames: ExameMaq[], limiar: number): Parada[] {
  const s = sessoes(exames)
  if (!s.length) return []
  const out: Parada[] = []
  let ocupadoAte = s[0].fim
  for (const x of s.slice(1)) {
    if (x.inicio - ocupadoAte >= limiar) {
      const g0 = ocupadoAte, g1 = x.inicio
      const agendadosNoBuraco = exames.filter(e => e.agendado !== null && e.agendado >= g0 && e.agendado < g1)
      // Esperando = já estava pronto E o horário dele já tinha chegado, pelo menos 5 min antes de a máquina voltar.
      const liberado = (e: ExameMaq) => Math.max(pronto(e)!, e.agendado ?? pronto(e)!)
      const esperando = exames.filter(e => realizado(e) && e.inicio! >= g1 - 0.5 && pronto(e) !== null && liberado(e) <= g1 - 5)
        .sort((a, b) => liberado(a) - liberado(b))[0]
      const atrasado = agendadosNoBuraco.find(e => compareceu(e) && (atrasoPaciente(e) ?? 0) > 0)
      const falta = agendadosNoBuraco.find(e => !compareceu(e))
      const motivo: MotivoParada = esperando ? 'esperando' : atrasado ? 'atrasado' : falta ? 'falta' : agendadosNoBuraco.length ? 'outro' : 'vazia'
      const quem = esperando ?? atrasado ?? falta ?? null
      out.push({ data: exames[0].data, cdSala: exames[0].cdSala, inicio: g0, fim: g1, minutos: g1 - g0, motivo, cdPaciente: quem?.cdPaciente ?? null })
    }
    ocupadoAte = Math.max(ocupadoAte, x.fim)
  }
  return out
}

// ---------- Fora de ordem ----------

export type Inversao = {
  data: string; cdSala: number; furado: ExameMaq; passaram: ExameMaq[]
  justificada: boolean  // true = o paciente agendado antes ainda não estava pronto quando os outros entraram
  minutos: number       // quanto antes o primeiro que passou na frente entrou na sala
}

/** Pacientes que foram passados para trás no dia (agendados antes, entraram depois). */
export function inversoesDoDia(exames: ExameMaq[], porMedico: boolean): Inversao[] {
  const feitos = exames.filter(e => realizado(e) && e.agendado !== null)
  const grupos = new Map<string, ExameMaq[]>()
  for (const e of feitos) { const k = porMedico ? String(e.cdMedico ?? '-') : '*'; agrupar(grupos, k, e) }
  const out: Inversao[] = []
  for (const g of grupos.values()) {
    for (const a of g) {
      const passaram = g.filter(b => b !== a && b.cdPaciente !== a.cdPaciente && b.agendado! >= a.agendado! + 1 && b.inicio! < a.inicio! - 0.5)
      if (!passaram.length) continue
      const p = pronto(a)
      // Sem justificativa: alguém entrou depois que este paciente já estava pronto.
      const injustos = passaram.filter(b => p !== null && p <= b.inicio!)
      const lista = injustos.length ? injustos : passaram
      out.push({ data: a.data, cdSala: a.cdSala, furado: a, passaram: lista.sort((x, y) => x.inicio! - y.inicio!), justificada: !injustos.length, minutos: a.inicio! - Math.min(...lista.map(b => b.inicio!)) })
    }
  }
  return out
}

// ---------- Grade de horários ----------

/** Faixa contínua da grade (tabela horarios do Clinux) num dia, sala e médico. */
export type FaixaGrade = { data: string; cdSala: number; cdMedico: number; inicio: number; fim: number }

/** Junta intervalos sobrepostos e devolve a soma dos minutos. */
export function minutosUniao(intervalos: Array<{ inicio: number; fim: number }>) {
  let total = 0, ini = -Infinity, fim = -Infinity
  for (const x of [...intervalos].sort((a, b) => a.inicio - b.inicio)) {
    if (x.inicio > fim) { if (fim > ini) total += fim - ini; ini = x.inicio; fim = x.fim }
    else fim = Math.max(fim, x.fim)
  }
  if (fim > ini) total += fim - ini
  return total
}

/**
 * Capacidade da sala no dia pela grade: soma das grades de cada médico (ultrassom com 5 médicos = 5 aparelhos),
 * limitada a aparelhos × horário coberto (ressonância com 3 médicos no sábado continua sendo uma máquina só).
 */
export function capacidadeGrade(faixas: FaixaGrade[], aparelhos: number) {
  if (!faixas.length) return null
  const porMedico = new Map<number, FaixaGrade[]>()
  for (const f of faixas) agrupar(porMedico, f.cdMedico, f)
  const soma = [...porMedico.values()].reduce((t, l) => t + minutosUniao(l), 0)
  const coberto = minutosUniao(faixas)
  return { minutos: Math.min(soma, aparelhos * coberto), abre: Math.min(...faixas.map(f => f.inicio)), fecha: Math.max(...faixas.map(f => f.fim)) }
}

// ---------- Análise completa ----------

export type Params = { tolerancia: number; limiarParada: number }
export type ResumoSala = {
  cdSala: number; cdModalidade: number | null; aparelhos: number; dias: number
  agendados: number; faltas: number; realizados: number; medidos: number; noHorario: number; pctNoHorario: number | null
  atrasoMediano: number | null; atrasoClinicaMedio: number | null; aberturaMedia: number | null
  /** Ocupação = exame ÷ capacidade (grade; sem grade, do primeiro ao último exame × aparelhos). */
  ocupacao: number | null; capacidade: number; minutosFuncionamento: number; minutosExame: number
  /** Dias com grade; agenda preenchida = minutos de vagas agendadas ÷ capacidade da grade. */
  diasComGrade: number; diasGradeSemExame: number; preenchimento: number | null
  /** Máquina ociosa antes do primeiro exame (desde a abertura da grade) e depois do último (até o fim da grade). */
  ociosoAbertura: number; ociosoFechamento: number
  parado: Record<MotivoParada, number>; paradoTotal: number
  inversoes: number; inversoesJustificadas: number
  duracaoMedia: number | null; vagaMedia: number | null
}
export type Analise = { salas: ResumoSala[]; paradas: Parada[]; inversoes: Inversao[] }

const vazioParado = (): Record<MotivoParada, number> => ({ esperando: 0, atrasado: 0, falta: 0, vazia: 0, outro: 0 })

export function atrasoMedianoGeral(exames: ExameMaq[]) {
  return mediana(nums(exames.filter(realizado).map(atrasoAgenda)))
}

function agrupar<K, T>(mapa: Map<K, T[]>, chave: K, item: T) {
  const grupo = mapa.get(chave)
  if (grupo) grupo.push(item)
  else mapa.set(chave, [item])
}

export function analisar(exames: ExameMaq[], p: Params, grade: FaixaGrade[] = []): Analise {
  const porSala = new Map<number, ExameMaq[]>()
  for (const e of exames) agrupar(porSala, e.cdSala, e)
  const gradeSala = new Map<number, Map<string, FaixaGrade[]>>()
  for (const f of grade) {
    if (!porSala.has(f.cdSala)) porSala.set(f.cdSala, [])
    if (!gradeSala.has(f.cdSala)) gradeSala.set(f.cdSala, new Map())
    const m = gradeSala.get(f.cdSala)!
    agrupar(m, f.data, f)
  }
  const salas: ResumoSala[] = [], paradas: Parada[] = [], inversoes: Inversao[] = []
  for (const [cdSala, lista] of porSala) {
    const dias = new Map<string, ExameMaq[]>()
    for (const e of lista) agrupar(dias, e.data, e)
    const gd = gradeSala.get(cdSala) ?? new Map<string, FaixaGrade[]>()
    // Dias com grade e sem nenhum exame também contam (máquina disponível e não usada).
    for (const d of gd.keys()) if (!dias.has(d)) dias.set(d, [])
    const sessoesPorDia = new Map([...dias.entries()].map(([d, l]) => [d, sessoes(l)] as const))
    const aparelhos = aparelhosDaSala([...sessoesPorDia.values()].filter(s => s.length).map(maxSimultaneos))
    let funcionamento = 0, exame = 0, capacidade = 0, capGrade = 0, agendadoGrade = 0, diasComGrade = 0, diasGradeSemExame = 0, ociosoAbertura = 0, ociosoFechamento = 0
    const aberturas: number[] = []
    const parado = vazioParado()
    for (const [data, d] of dias) {
      const s = sessoesPorDia.get(data)!
      const cap = capacidadeGrade(gd.get(data) ?? [], aparelhos)
      const ultimoFim = s.length ? Math.max(...s.map(x => x.fim)) : 0
      exame += s.reduce((t, x) => t + (x.fim - x.inicio), 0)
      if (s.length) funcionamento += ultimoFim - s[0].inicio
      if (cap) {
        diasComGrade++; capacidade += cap.minutos; capGrade += cap.minutos
        agendadoGrade += d.reduce((t, e) => t + (vaga(e) ?? 0), 0)
        if (!s.length) diasGradeSemExame++
        else {
          ociosoAbertura += Math.max(0, Math.min(s[0].inicio, cap.fecha) - cap.abre)
          ociosoFechamento += Math.max(0, cap.fecha - Math.max(ultimoFim, cap.abre))
        }
      } else if (s.length) capacidade += (ultimoFim - s[0].inicio) * aparelhos
      if (s.length) {
        // Abertura: o primeiro exame do dia × o primeiro paciente agendado que veio (descontando se ele chegou atrasado).
        const primeiro = d.filter(e => compareceu(e) && e.agendado !== null).sort((a, b) => a.agendado! - b.agendado!)[0]
        if (primeiro) {
          const ab = s[0].inicio - Math.max(primeiro.agendado!, pronto(primeiro) ?? primeiro.agendado!)
          if (Math.abs(ab) <= LIMITE) aberturas.push(Math.max(0, ab))
        }
      }
      if (!d.length) continue
      const pd = paradasDoDia(d, p.limiarParada)
      for (const x of pd) parado[x.motivo] += x.minutos
      paradas.push(...pd)
      inversoes.push(...inversoesDoDia(d, aparelhos > 1))
    }
    const feitos = lista.filter(realizado)
    const clin = nums(feitos.map(atrasoClinica))
    const noHorario = clin.filter(v => v <= p.tolerancia).length
    const inv = inversoes.filter(x => x.cdSala === cdSala)
    salas.push({
      cdSala, cdModalidade: lista[0]?.cdModalidade ?? null, aparelhos, dias: dias.size,
      agendados: lista.length, faltas: lista.filter(e => !compareceu(e)).length, realizados: feitos.length,
      medidos: clin.length, noHorario, pctNoHorario: clin.length ? (noHorario / clin.length) * 100 : null,
      atrasoMediano: mediana(nums(feitos.map(atrasoAgenda))), atrasoClinicaMedio: media(clin), aberturaMedia: media(aberturas),
      ocupacao: capacidade ? Math.min(100, (exame / capacidade) * 100) : null, capacidade,
      minutosFuncionamento: funcionamento, minutosExame: exame,
      diasComGrade, diasGradeSemExame, preenchimento: capGrade ? Math.min(100, (agendadoGrade / capGrade) * 100) : null,
      ociosoAbertura, ociosoFechamento,
      parado, paradoTotal: Object.values(parado).reduce((a, b) => a + b, 0),
      inversoes: inv.filter(x => !x.justificada).length, inversoesJustificadas: inv.filter(x => x.justificada).length,
      duracaoMedia: media(nums(feitos.map(duracao))), vagaMedia: media(nums(feitos.map(vaga))),
    })
  }
  return { salas: salas.sort((a, b) => b.realizados - a.realizados), paradas: paradas.sort((a, b) => b.minutos - a.minutos), inversoes: inversoes.sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : b.minutos - a.minutos)) }
}

/** Atraso ao longo do dia: por hora do agendamento. */
export function porHora(exames: ExameMaq[], tolerancia: number) {
  const m = new Map<number, ExameMaq[]>()
  for (const e of exames.filter(realizado)) if (e.agendado !== null) { const h = Math.floor(e.agendado / 60); agrupar(m, h, e) }
  return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([hora, l]) => {
    const clin = nums(l.map(atrasoClinica))
    return {
      hora, rotulo: `${String(hora).padStart(2, '0')}h`, exames: l.length,
      atrasoMediano: mediana(nums(l.map(atrasoAgenda))), atrasoClinica: media(clin), atrasoPaciente: media(nums(l.map(atrasoPaciente))),
      pctNoHorario: clin.length ? (clin.filter(v => v <= tolerancia).length / clin.length) * 100 : null,
    }
  })
}

/** Tempo típico (mediana) de cada etapa do paciente. */
export const ETAPAS = [
  { id: 'recepcao', rotulo: 'Entrada → Ficha', de: (e: ExameMaq) => e.entrada, ate: (e: ExameMaq) => e.ficha },
  { id: 'esperaPreparo', rotulo: 'Ficha → Preparo', de: (e: ExameMaq) => e.ficha, ate: (e: ExameMaq) => e.preparo },
  { id: 'preparo', rotulo: 'Preparo → Sala', de: (e: ExameMaq) => e.preparo, ate: (e: ExameMaq) => e.inicio },
  { id: 'exame', rotulo: 'Na sala (exame)', de: (e: ExameMaq) => e.inicio, ate: (e: ExameMaq) => e.fim },
  { id: 'saida', rotulo: 'Sala → Saída', de: (e: ExameMaq) => e.fim, ate: (e: ExameMaq) => e.saida },
] as const
export function etapas(exames: ExameMaq[]) {
  return ETAPAS.map(et => {
    const v = nums(exames.map(e => { const a = et.de(e), b = et.ate(e); return a !== null && b !== null && b >= a && b - a <= DURACAO_MAX ? b - a : null }))
    return { id: et.id, rotulo: et.rotulo, mediana: mediana(v), n: v.length }
  })
}

/** Duração real na sala × tamanho da vaga, por procedimento. */
export function duracaoPorProcedimento(exames: ExameMaq[], tolerancia: number) {
  const m = new Map<number, ExameMaq[]>()
  for (const e of exames.filter(realizado)) if (e.cdProcedimento !== null) agrupar(m, e.cdProcedimento, e)
  return [...m.entries()].map(([cdProcedimento, l]) => {
    const d = nums(l.map(duracao)), v = nums(l.map(vaga))
    const pares = l.filter(e => duracao(e) !== null && vaga(e) !== null)
    return {
      cdProcedimento, exames: l.length, duracaoMediana: mediana(d), vagaMediana: mediana(v),
      pctAcimaVaga: pares.length ? (pares.filter(e => duracao(e)! > vaga(e)! + tolerancia).length / pares.length) * 100 : null,
    }
  }).sort((a, b) => b.exames - a.exames)
}

/** "08:05" a partir de minutos do dia. */
export const hora = (m: number | null) => (m === null ? '—' : `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(Math.floor(m % 60)).padStart(2, '0')}`)
/** "1h 05min" / "12 min". */
export function duracaoTexto(m: number | null) {
  if (m === null) return '—'
  const t = Math.round(m)
  return Math.abs(t) >= 60 ? `${t < 0 ? '−' : ''}${Math.floor(Math.abs(t) / 60)}h ${String(Math.abs(t) % 60).padStart(2, '0')}min` : `${t} min`
}
