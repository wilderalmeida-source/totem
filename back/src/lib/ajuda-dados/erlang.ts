// Modelo de filas Erlang C (o mesmo usado para dimensionar call centers): dado quantos pacientes chegam por hora,
// quanto tempo leva cada atendimento e quantas pessoas atendem, estima a chance de esperar e a espera média.
// Supõe chegadas aleatórias dentro da hora e atendentes que atendem qualquer senha da fila.

/** Probabilidade de o paciente ter de esperar (fórmula de Erlang C). trafego = chegadas/h × tempo(h). */
export function probEspera(atendentes: number, trafego: number) {
  if (trafego <= 0) return 0
  if (trafego >= atendentes) return 1
  // Soma da série de Erlang B de forma estável: B(0)=1; B(k) = a·B(k-1) / (k + a·B(k-1)).
  let b = 1
  for (let k = 1; k <= atendentes; k++) b = (trafego * b) / (k + trafego * b)
  return b / (1 - (trafego / atendentes) * (1 - b))
}

export type ResultadoHora = { hora: number; chegadas: number; ocupacao: number; probEspera: number; esperaMedia: number | null; sobrecarga: boolean }

/** Espera média (min) numa hora. null = sobrecarga: chegam mais pacientes do que a equipe consegue atender. */
export function simularHora(hora: number, chegadasHora: number, tempoMin: number, atendentes: number): ResultadoHora {
  const trafego = (chegadasHora * tempoMin) / 60
  const ocupacao = atendentes > 0 ? trafego / atendentes : Infinity
  if (ocupacao >= 1) return { hora, chegadas: chegadasHora, ocupacao, probEspera: 1, esperaMedia: null, sobrecarga: true }
  const p = probEspera(atendentes, trafego)
  return { hora, chegadas: chegadasHora, ocupacao, probEspera: p, esperaMedia: (p * tempoMin) / (atendentes - trafego), sobrecarga: false }
}

/** Menor equipe que mantém a espera média da hora até a meta (máximo 30). */
export function minimoAtendentes(chegadasHora: number, tempoMin: number, metaMin: number) {
  for (let n = 1; n <= 30; n++) { const r = simularHora(0, chegadasHora, tempoMin, n); if (!r.sobrecarga && (r.esperaMedia ?? 0) <= metaMin) return n }
  return 30
}
