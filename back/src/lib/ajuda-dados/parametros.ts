// Ajudante com dados: tira da pergunta os parâmetros (período, dia da semana, turno, quantidade, modalidade, médico).
// Funções puras, sem banco: as listas de médicos e modalidades vêm de fora (consultas.ts).

export const normalizar = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()

export type Periodo = { id: string; rotulo: string; inicio: string; fim: string }

const iso = (d: Date) => d.toISOString().slice(0, 10)
const dia = (s: string) => new Date(`${s}T12:00:00Z`)
const somar = (s: string, n: number) => iso(new Date(dia(s).getTime() + n * 86_400_000))
const MESES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

export function periodos(hoje: string) {
  const d = dia(hoje)
  const seg = somar(hoje, -((d.getUTCDay() + 6) % 7))
  const ano = d.getUTCFullYear(), mes = d.getUTCMonth()
  const ultimoDia = (a: number, m: number) => iso(new Date(Date.UTC(a, m + 1, 0, 12)))
  return {
    hoje: { id: 'hoje', rotulo: 'hoje', inicio: hoje, fim: hoje },
    ontem: { id: 'ontem', rotulo: 'ontem', inicio: somar(hoje, -1), fim: somar(hoje, -1) },
    semana: { id: 'semana', rotulo: 'esta semana', inicio: seg, fim: hoje },
    semanaPassada: { id: 'semanaPassada', rotulo: 'semana passada', inicio: somar(seg, -7), fim: somar(seg, -1) },
    mes: { id: 'mes', rotulo: 'este mês', inicio: iso(new Date(Date.UTC(ano, mes, 1, 12))), fim: hoje },
    mesPassado: { id: 'mesPassado', rotulo: 'mês passado', inicio: iso(new Date(Date.UTC(ano, mes - 1, 1, 12))), fim: ultimoDia(ano, mes - 1) },
    ano: { id: 'ano', rotulo: 'este ano', inicio: `${ano}-01-01`, fim: hoje },
  } satisfies Record<string, Periodo>
}

/** Período citado na pergunta; null se nenhum. */
export function extrairPeriodo(pergunta: string, hoje: string): Periodo | null {
  const q = ` ${normalizar(pergunta)} `
  const p = periodos(hoje)
  const n = q.match(/ ultimos? (\d{1,3}) dias /)
  if (n) { const k = Math.min(400, Math.max(1, Number(n[1]))); return { id: `ultimos${k}`, rotulo: `últimos ${k} dias`, inicio: somar(hoje, -(k - 1)), fim: hoje } }
  if (/ ontem /.test(q)) return p.ontem
  if (/ hoje /.test(q)) return p.hoje
  if (/ semana passada /.test(q)) return p.semanaPassada
  if (/ (essa|esta|nesta|nessa|da) semana /.test(q)) return p.semana
  if (/ mes passado /.test(q)) return p.mesPassado
  if (/ (esse|este|neste|nesse|do) mes /.test(q)) return p.mes
  if (/ (esse|este|neste|nesse|do) ano /.test(q)) return p.ano
  const ano = Number(hoje.slice(0, 4)), mesHoje = Number(hoje.slice(5, 7))
  for (const [i, m] of MESES.entries()) if (q.includes(` ${m} `)) {
    const a = i + 1 > mesHoje ? ano - 1 : ano
    const ini = `${a}-${String(i + 1).padStart(2, '0')}-01`
    const fim = iso(new Date(Date.UTC(a, i + 1, 0, 12)))
    return { id: `mes${a}${i + 1}`, rotulo: `${m === 'marco' ? 'março' : m} de ${a}`, inicio: ini, fim: fim > hoje ? hoje : fim }
  }
  return null
}

export const DIAS_SEMANA = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado']
/** Dia da semana citado (0 = domingo); null se nenhum. */
export function extrairDiaSemana(pergunta: string): number | null {
  const q = ` ${normalizar(pergunta)} `
  const padroes: Array<[RegExp, number]> = [[/ domingos? /, 0], [/ segundas? /, 1], [/ tercas? /, 2], [/ quartas? /, 3], [/ quintas? /, 4], [/ sextas? /, 5], [/ sabados? /, 6]]
  for (const [re, d] of padroes) if (re.test(q)) return d
  return null
}

export type Turno = 'manha' | 'tarde' | 'dia'
export function extrairTurno(pergunta: string): Turno | null {
  const q = ` ${normalizar(pergunta)} `
  if (/ (dia todo|dia inteiro|o dia|todo o dia|integral) /.test(q)) return 'dia'
  if (/ (tarde|vespertino) /.test(q)) return 'tarde'
  if (/ (manha|matutino) /.test(q)) return 'manha'
  return null
}

const NUMEROS: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10 }
/** Quantidade de pessoas (ex.: "3 atendentes", "com tres colaboradores"); null se nenhuma. */
export function extrairQuantidade(pergunta: string): number | null {
  const q = normalizar(pergunta)
  const m = q.match(/\b(\d{1,2}|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez)\s+(atendentes?|colaborador(es)?|recepcionistas?|pessoas?|funcionari[oa]s?|guiches?)\b/)
    ?? q.match(/\bcom\s+(\d{1,2}|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez)\b/)
  if (!m) return null
  const v = /^\d+$/.test(m[1]) ? Number(m[1]) : NUMEROS[m[1]]
  return v >= 1 && v <= 30 ? v : null
}

// Apelidos comuns das modalidades (comparados com o nome cadastrado, sem acento).
const APELIDOS: Array<[RegExp, RegExp]> = [
  [/\b(us|usg|ultrassom|ultrassons|ultrasom|ultrassonografias?|ecografias?)\b/, /ULTRA/],
  [/\b(rm|ressonancias?|ressonancia magnetica)\b/, /RESSON/],
  [/\b(tc|tomo|tomografias?)\b/, /TOMOGRAF/],
  [/\b(rx|raio x|raios x|raiox|radiografias?)\b/, /RAIO|RX|RADIOGRAF/],
  [/\b(mamo|mamografias?)\b/, /MAMOGRAF/],
  [/\b(densito|densitometrias?)\b/, /DENSITOMETR/],
]
export type Opcao = { id: number; nome: string }
/** Modalidade citada: primeiro pelos apelidos, depois pelo nome cadastrado (ou o começo dele). */
export function extrairModalidade(pergunta: string, modalidades: Opcao[]): Opcao | null {
  const q = normalizar(pergunta)
  for (const [re, nome] of APELIDOS) if (re.test(q)) { const m = modalidades.find(x => nome.test(normalizar(x.nome).toUpperCase())); if (m) return m }
  const palavras = q.split(' ')
  return modalidades.find(m => { const n = normalizar(m.nome); const primeira = n.split(' ')[0]; return n.length > 3 && (q.includes(n) || (primeira.length >= 5 && palavras.includes(primeira))) }) ?? null
}

// Palavras que não identificam um médico (aparecem em muitos nomes ou na própria pergunta).
const COMUNS = new Set(['dr', 'dra', 'doutor', 'doutora', 'medico', 'medica', 'de', 'da', 'do', 'dos', 'das', 'e', 'filho', 'junior', 'neto', 'jose', 'maria', 'joao', 'ana', 'silva', 'souza', 'santos', 'oliveira', 'pereira', 'costa', 'lima'])
/**
 * Médicos citados pelo nome. Cada palavra (4+ letras, não comum) da pergunta que bate com uma palavra do nome conta 1.
 * Devolve os de maior contagem: 1 = achou; vários = ambíguo (a resposta pede para escolher).
 */
export function extrairMedicos(pergunta: string, medicos: Opcao[]): Opcao[] {
  const palavras = new Set(normalizar(pergunta).split(' ').filter(w => w.length >= 4 && !COMUNS.has(w)))
  if (!palavras.size) return []
  let melhor = 0, achados: Opcao[] = []
  for (const m of medicos) {
    const n = normalizar(m.nome).split(' ').filter(w => !COMUNS.has(w))
    const pontos = n.filter(w => palavras.has(w)).length
    if (pontos > melhor) { melhor = pontos; achados = [m] } else if (pontos === melhor && pontos > 0) achados.push(m)
  }
  return achados.slice(0, 6)
}
