// Comercial — médicos solicitantes: produção por médico, tendência e alertas de quem está deixando de encaminhar.

export type RespostaSolicitantes = {
  periodo: { inicio: string; fim: string }
  hoje: string
  totais: { exames: number; pacientes: number; valor: number; semSolicitante: number }
  periodoMedicos: Array<{ medico: number | null; exames: number; pacientes: number; valor: number; convenio: number; particular: number }>
  mensal: Array<{ mes: string; medico: number; exames: number; pacientes: number; valor: number }>
  historico: Array<{ medico: number; primeiro: string; ultimo: string }>
  modalidades: Array<{ medico: number; modalidade: number | null; exames: number; valor: number }>
  convenios: Array<{ medico: number; convenio: number | null; exames: number; valor: number }>
  medicos: Record<number, { nome: string; crm: string | null; uf: string | null; especialidade: string | null; cidade: string | null; telefone: string | null; celular: string | null; email: string | null; ativo: boolean }>
  nomes: { modalidades: Record<number, string>; convenios: Record<number, string> }
  atualizadoEm: string
};

export type Situacao = "parou" | "queda" | "novo" | "crescendo" | "estavel" | "ocasional";
export const ROTULO_SITUACAO: Record<Situacao, string> = {
  parou: "Parou de encaminhar", queda: "Em queda", novo: "Novo", crescendo: "Crescendo", estavel: "Estável", ocasional: "Ocasional",
};

const DIA = 86_400_000;
export const deslocarMes = (mes: string, n: number) => {
  const [a, m] = mes.split("-").map(Number);
  const t = a * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
};
const NOMES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const rotuloMes = (mes: string) => `${NOMES[Number(mes.slice(5, 7)) - 1]}/${mes.slice(2, 4)}`;
export const diasEntre = (de: string, ate: string) => Math.round((Date.parse(ate) - Date.parse(de)) / DIA);

/** Último mês completo até a data (se a data cai no mês corrente, usa o mês anterior). */
export function mesReferencia(fim: string, hoje: string) {
  const m = fim.slice(0, 7);
  return m >= hoje.slice(0, 7) ? deslocarMes(hoje.slice(0, 7), -1) : m;
}

export type Medico = {
  id: number; nome: string; crm: string | null; especialidade: string | null; cidade: string | null; telefone: string | null; celular: string | null; email: string | null
  exames: number; pacientes: number; valor: number; examesPorPaciente: number | null; participacaoExames: number | null; participacaoValor: number | null
  mediaMensal: number; mediaMensalValor: number; mesAtual: number; mesAnterior: number; crescimento: number | null
  media3: number; media9: number; primeiro: string | null; ultimo: string | null; diasSem: number | null; limiteDias: number
  situacao: Situacao; perdaMensal: number
  /** Variação da média dos últimos 3 meses sobre a dos 9 anteriores (%), em exames; null sem base anterior. */
  variacaoTendencia: number | null
  /** Diferença em exames por mês: média dos 3 últimos − média dos 9 anteriores. */
  diferencaMensal: number
  /** Crescendo: quanto a mais entra por mês (média dos 3 últimos − média dos 9 anteriores, em valor). */
  ganhoMensal: number
  serie: Array<{ mes: string; exames: number; valor: number }>
};

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : null);

/**
 * Situação do solicitante (meses completos até o mês de referência):
 *  - novo: primeiro encaminhamento há até 90 dias;
 *  - parou: tinha média de 1+ exame/mês nos 12 meses e está sem encaminhar há mais que o esperado
 *    (3x o intervalo médio entre exames, entre 21 e 90 dias);
 *  - queda: média dos últimos 3 meses abaixo de 70% da média dos 9 anteriores;
 *  - crescendo: acima de 130%; ocasional: menos de 1 exame/mês em média; estável: o resto.
 * Perda mensal estimada (valor): parou = média mensal de valor; queda = média dos 9 anteriores − média dos 3 últimos.
 * Ganho mensal estimado (valor, só crescendo): média dos 3 últimos − média dos 9 anteriores.
 */
export function montarMedicos(d: RespostaSolicitantes): Medico[] {
  const ref = mesReferencia(d.periodo.fim, d.hoje);
  const meses12 = Array.from({ length: 12 }, (_, i) => deslocarMes(ref, i - 11));
  const serieMap = new Map<number, Map<string, { exames: number; valor: number }>>();
  for (const r of d.mensal) {
    const m = serieMap.get(r.medico) ?? new Map();
    m.set(r.mes, { exames: r.exames, valor: r.valor });
    serieMap.set(r.medico, m);
  }
  const hist = new Map(d.historico.map(h => [h.medico, h]));
  const periodo = new Map(d.periodoMedicos.filter(p => p.medico !== null).map(p => [p.medico as number, p]));
  const ids = new Set<number>([...periodo.keys(), ...serieMap.keys()]);
  return [...ids].map(id => {
    const s = serieMap.get(id) ?? new Map();
    const val = (mes: string) => s.get(mes) ?? { exames: 0, valor: 0 };
    const serie = Array.from({ length: 13 }, (_, i) => deslocarMes(ref, i - 12)).map(mes => ({ mes, ...val(mes) }));
    const media = (l: string[], k: "exames" | "valor") => l.reduce((a, m) => a + val(m)[k], 0) / l.length;
    const mediaMensal = media(meses12, "exames"), mediaMensalValor = media(meses12, "valor");
    const ult3 = meses12.slice(-3), ant9 = meses12.slice(0, 9);
    const media3 = media(ult3, "exames"), media9 = media(ant9, "exames");
    const h = hist.get(id), p = periodo.get(id), info = d.medicos[id];
    const diasSem = h ? diasEntre(h.ultimo, d.hoje) : null;
    const limiteDias = Math.round(Math.min(90, Math.max(21, mediaMensal > 0 ? (3 * 30) / mediaMensal : 90)));
    let situacao: Situacao = "estavel";
    if (h && diasEntre(h.primeiro, d.hoje) <= 90) situacao = "novo";
    else if (mediaMensal >= 1 && diasSem !== null && diasSem > limiteDias) situacao = "parou";
    else if (mediaMensal < 1) situacao = "ocasional";
    else if (media9 >= 1 && media3 < media9 * 0.7) situacao = "queda";
    else if (media9 > 0 && media3 > media9 * 1.3) situacao = "crescendo";
    const perdaMensal = situacao === "parou" ? mediaMensalValor
      : situacao === "queda" ? Math.max(0, media(ant9, "valor") - media(ult3, "valor")) : 0;
    const ganhoMensal = situacao === "crescendo" ? Math.max(0, media(ult3, "valor") - media(ant9, "valor")) : 0;
    const mesAtual = val(ref).exames, mesAnterior = val(deslocarMes(ref, -1)).exames;
    return {
      id, nome: info?.nome ?? `Médico ${id}`, crm: info?.crm ? `${info.crm}${info.uf ? `/${info.uf}` : ""}` : null, especialidade: info?.especialidade ?? null,
      cidade: info?.cidade ?? null, telefone: info?.telefone ?? null, celular: info?.celular ?? null, email: info?.email ?? null,
      exames: p?.exames ?? 0, pacientes: p?.pacientes ?? 0, valor: p?.valor ?? 0,
      examesPorPaciente: p?.pacientes ? Math.round((p.exames / p.pacientes) * 100) / 100 : null,
      participacaoExames: pct(p?.exames ?? 0, d.totais.exames), participacaoValor: pct(p?.valor ?? 0, d.totais.valor),
      mediaMensal: Math.round(mediaMensal * 10) / 10, mediaMensalValor, mesAtual, mesAnterior,
      crescimento: mesAnterior ? Math.round(((mesAtual - mesAnterior) / mesAnterior) * 1000) / 10 : null,
      media3: Math.round(media3 * 10) / 10, media9: Math.round(media9 * 10) / 10,
      variacaoTendencia: media9 ? Math.round(((media3 - media9) / media9) * 1000) / 10 : null,
      diferencaMensal: Math.round((media3 - media9) * 10) / 10, ganhoMensal,
      primeiro: h?.primeiro ?? null, ultimo: h?.ultimo ?? null, diasSem, limiteDias, situacao, perdaMensal, serie,
    };
  });
}

export type GrupoTendencia = "novo" | "crescendo" | "queda" | "parou";
export const GRUPOS_TENDENCIA: GrupoTendencia[] = ["novo", "crescendo", "queda", "parou"];

/**
 * Listas de acompanhamento comercial, já na ordem de prioridade:
 *  - novos: mais recentes primeiro (desempate pelo valor do período);
 *  - crescendo: maior ganho mensal; em queda e pararam: maior perda mensal.
 */
export function tendencias(medicos: Medico[]): Record<GrupoTendencia, Medico[]> {
  const de = (g: GrupoTendencia) => medicos.filter(m => m.situacao === g);
  return {
    novo: de("novo").sort((a, b) => (b.primeiro ?? "").localeCompare(a.primeiro ?? "") || b.valor - a.valor),
    crescendo: de("crescendo").sort((a, b) => b.ganhoMensal - a.ganhoMensal || b.diferencaMensal - a.diferencaMensal),
    queda: de("queda").sort((a, b) => b.perdaMensal - a.perdaMensal || a.diferencaMensal - b.diferencaMensal),
    parou: de("parou").sort((a, b) => b.perdaMensal - a.perdaMensal),
  };
}

/** Participação dos N maiores no total. */
export function concentracao(valores: number[], n: number) {
  const total = valores.reduce((s, v) => s + v, 0);
  return total ? pct([...valores].sort((a, b) => b - a).slice(0, n).reduce((s, v) => s + v, 0), total) : null;
}

/** Quantos médicos respondem por X% do valor (curva ABC). */
export function curvaAbc(valores: number[], corte = 80) {
  const total = valores.reduce((s, v) => s + v, 0);
  let acc = 0, n = 0;
  for (const v of [...valores].sort((a, b) => b - a)) { if (total && (acc / total) * 100 >= corte) break; acc += v; n++; }
  return n;
}
