// Comercial: metas de exames por modalidade (tempo real) e efeito das visitas aos médicos solicitantes.

export type RespostaMetas = {
  mes: string; hoje: string; gestor: boolean
  metas: Array<{ modalidade: number; meta: number; atualizadoEm: string; atualizadoPor: string }>
  metasAnteriores: { mes: string; metas: Array<{ modalidade: number; meta: number }> } | null
  modalidades: Array<{ modalidade: number | null; realizados: number; agendados: number; hoje: number }>
  porDia: Array<{ dia: string; modalidade: number | null; realizados: number }>
  mesAnterior: Array<{ modalidade: number | null; total: number; ateDia: number }>
  dias: Array<{ dia: string; util: boolean }>
  /** Vagas da agenda do Clinux por modalidade (cada horário cadastrado = 1 vaga): no mês e até hoje. */
  vagas?: Array<{ modalidade: number | null; mes: number; ateHoje: number }>
  nomes: Record<string, string>
  atualizadoEm: string
};

/** Horário de funcionamento usado para a fração do dia de hoje no ritmo (7h às 19h). */
const ABRE = 7, FECHA = 19;

/** Dias úteis do mês: total, já decorridos (com a fração de hoje) e restantes (hoje inteiro conta como restante). */
export function diasUteis(dias: RespostaMetas["dias"], hoje: string, hora: number) {
  const uteis = dias.filter(d => d.util);
  const antes = uteis.filter(d => d.dia < hoje).length;
  const hojeUtil = uteis.some(d => d.dia === hoje);
  const fracao = hojeUtil ? Math.min(1, Math.max(0, (hora - ABRE) / (FECHA - ABRE))) : 0;
  const depoisDeHoje = uteis.filter(d => d.dia > hoje).length;
  const mesPassado = dias.length > 0 && dias[dias.length - 1].dia < hoje;
  return {
    total: uteis.length,
    decorridos: mesPassado ? uteis.length : antes + fracao,
    restantes: mesPassado ? 0 : depoisDeHoje + (hojeUtil ? 1 - fracao : 0),
  };
}

export type SituacaoMeta = "atingida" | "no_ritmo" | "atencao" | "abaixo" | "sem_meta";
export const ROTULO_META: Record<SituacaoMeta, string> = { atingida: "Meta atingida", no_ritmo: "No ritmo", atencao: "Atenção", abaixo: "Abaixo do ritmo", sem_meta: "Sem meta" };

export type LinhaMeta = {
  modalidade: number | null; nome: string; meta: number | null; realizados: number; agendados: number; hoje: number
  pct: number | null; esperado: number | null; projecaoRitmo: number; projecaoAgenda: number; faltam: number | null; porDiaNecessario: number | null
  mesAnteriorAteDia: number; mesAnteriorTotal: number; variacaoMesAnterior: number | null; situacao: SituacaoMeta
  /** Vagas da agenda e ocupação: exames realizados ÷ vagas até hoje; agenda do mês = (realizados + agendados) ÷ vagas do mês. */
  vagasMes: number; vagasAteHoje: number; ocupacao: number | null; ocupacaoMes: number | null
};

const r1 = (n: number) => Math.round(n * 10) / 10;

export function montarMetas(d: RespostaMetas, hora: number): { linhas: LinhaMeta[]; dias: ReturnType<typeof diasUteis> } {
  const du = diasUteis(d.dias, d.hoje, hora);
  const metas = new Map(d.metas.map(m => [String(m.modalidade), m.meta]));
  const ant = new Map(d.mesAnterior.map(m => [String(m.modalidade), m]));
  const vagas = new Map((d.vagas ?? []).map(v => [String(v.modalidade), v]));
  const chaves = new Set([...d.modalidades.map(m => String(m.modalidade)), ...metas.keys(), ...[...vagas.values()].filter(v => v.mes > 0).map(v => String(v.modalidade))]);
  const linhas = [...chaves].map(k => {
    const x = d.modalidades.find(m => String(m.modalidade) === k) ?? { modalidade: k === "null" ? null : Number(k), realizados: 0, agendados: 0, hoje: 0 };
    const meta = metas.get(k) ?? null;
    const a = ant.get(k);
    const vg = vagas.get(k);
    const projecaoRitmo = du.decorridos > 0 ? Math.round((x.realizados / du.decorridos) * du.total) : x.realizados;
    const esperado = meta !== null && du.total > 0 ? Math.round((meta * du.decorridos) / du.total) : null;
    const faltam = meta !== null ? Math.max(0, meta - x.realizados) : null;
    let situacao: SituacaoMeta = "sem_meta";
    if (meta !== null) {
      if (x.realizados >= meta) situacao = "atingida";
      else if (esperado === null || esperado === 0 || x.realizados >= esperado) situacao = "no_ritmo";
      else situacao = x.realizados >= esperado * 0.9 ? "atencao" : "abaixo";
    }
    return {
      modalidade: x.modalidade, nome: x.modalidade === null ? "Sem modalidade" : d.nomes[x.modalidade] ?? `Modalidade ${x.modalidade}`,
      meta, realizados: x.realizados, agendados: x.agendados, hoje: x.hoje,
      pct: meta ? r1((x.realizados / meta) * 100) : null, esperado, projecaoRitmo, projecaoAgenda: x.realizados + x.agendados,
      faltam, porDiaNecessario: faltam !== null ? (du.restantes > 0 ? Math.ceil(faltam / du.restantes) : faltam > 0 ? faltam : 0) : null,
      mesAnteriorAteDia: a?.ateDia ?? 0, mesAnteriorTotal: a?.total ?? 0,
      variacaoMesAnterior: a?.ateDia ? r1(((x.realizados - a.ateDia) / a.ateDia) * 100) : null, situacao,
      vagasMes: vg?.mes ?? 0, vagasAteHoje: vg?.ateHoje ?? 0,
      ocupacao: vg?.ateHoje ? r1((x.realizados / vg.ateHoje) * 100) : null, ocupacaoMes: vg?.mes ? r1(((x.realizados + x.agendados) / vg.mes) * 100) : null,
    };
  });
  linhas.sort((a, b) => Number(b.meta !== null) - Number(a.meta !== null) || b.realizados - a.realizados);
  return { linhas, dias: du };
}

/** Realizado acumulado por dia (todas as modalidades filtradas) para o gráfico contra a linha da meta. */
export function acumulado(d: RespostaMetas, modalidades: Set<string> | null, meta: number | null) {
  const util = d.dias.filter(x => x.util).length;
  let soma = 0, uteis = 0;
  return d.dias.map(({ dia, util: u }) => {
    if (u) uteis++;
    if (dia <= d.hoje) soma += d.porDia.filter(p => p.dia === dia && (!modalidades || modalidades.has(String(p.modalidade)))).reduce((s, p) => s + p.realizados, 0);
    return { dia, realizado: dia <= d.hoje ? soma : null, meta: meta !== null && util ? Math.round((meta * uteis) / util) : null };
  });
}

// ---------------- Visitas ----------------

export type StatusVisita = "agendada" | "realizada" | "cancelada" | "nao_realizada";
export const ROTULO_VISITA: Record<StatusVisita, string> = { agendada: "Agendada", realizada: "Realizada", cancelada: "Cancelada", nao_realizada: "Não realizada" };
export type TipoVisita = "medico" | "instituicao";
/** medicoNome = nome de quem foi visitado: o médico ou a instituição (cdMedico nulo). */
export type Visita = {
  id: number; tipo: TipoVisita; cdMedico: number | null; medicoNome: string; responsavel: string; inicio: string; duracaoMin: number
  local: string | null; objetivo: string | null; status: StatusVisita; resultado: string | null; realizadaEm: string | null
  criadoEm: string; criadoPor: string; atualizadoEm: string; atualizadoPor: string
};
export type RespostaEfeito = { hoje: string; visitas: Visita[]; serie: Array<{ dia: string; medico: number; exames: number; valor: number }>; atualizadoEm: string };

export const JANELA = 90;
/** Mínimo de dias após a visita para dar um veredito (antes disso: "aguardando"). */
export const MINIMO_DEPOIS = 30;

export type Efeito = "aumentou" | "manteve" | "caiu" | "aguardando";
export const ROTULO_EFEITO: Record<Efeito, string> = { aumentou: "Surtiu efeito", manteve: "Sem mudança", caiu: "Caiu", aguardando: "Aguardando" };

const somaDias = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const diaLocal = (isoDateTime: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(isoDateTime));

/**
 * Antes = 90 dias anteriores ao dia da visita; depois = do dia seguinte até 90 dias (ou até hoje, parcial).
 * Médias mensais (30 dias). Efeito: +20% e ao menos +1 exame/mês = aumentou; -20% = caiu; senão manteve.
 */
export function efeitoVisita(v: Visita, serie: RespostaEfeito["serie"], hoje: string, janela = JANELA) {
  const dia = diaLocal(v.inicio);
  const iniAntes = somaDias(dia, -janela), fimDepois = somaDias(dia, janela);
  const doMedico = serie.filter(s => s.medico === v.cdMedico);
  const soma = (de: string, ate: string, campo: "exames" | "valor") => doMedico.filter(s => s.dia >= de && s.dia <= ate).reduce((t, s) => t + s[campo], 0);
  const antes = soma(iniAntes, somaDias(dia, -1), "exames"), valorAntes = soma(iniAntes, somaDias(dia, -1), "valor");
  const ateDepois = fimDepois < hoje ? fimDepois : hoje;
  const diasDepois = Math.max(0, Math.round((Date.parse(`${ateDepois}T12:00:00Z`) - Date.parse(`${dia}T12:00:00Z`)) / 86_400_000));
  const depois = diasDepois > 0 ? soma(somaDias(dia, 1), ateDepois, "exames") : 0;
  const valorDepois = diasDepois > 0 ? soma(somaDias(dia, 1), ateDepois, "valor") : 0;
  const mediaAntes = (antes / janela) * 30, mediaDepois = diasDepois > 0 ? (depois / diasDepois) * 30 : 0;
  const valorMesAntes = (valorAntes / janela) * 30, valorMesDepois = diasDepois > 0 ? (valorDepois / diasDepois) * 30 : 0;
  const variacao = mediaAntes > 0 ? r1(((mediaDepois - mediaAntes) / mediaAntes) * 100) : null;
  const ganho = mediaDepois - mediaAntes;
  let efeito: Efeito = "aguardando";
  if (diasDepois >= MINIMO_DEPOIS) {
    if (ganho >= 1 && (mediaAntes === 0 || ganho >= mediaAntes * 0.2)) efeito = "aumentou";
    else if (mediaAntes > 0 && ganho <= -mediaAntes * 0.2) efeito = "caiu";
    else efeito = "manteve";
  }
  return {
    visita: v, dia, antes, depois, diasDepois: Math.min(diasDepois, janela), parcial: diasDepois < janela,
    mediaAntes: r1(mediaAntes), mediaDepois: r1(mediaDepois), ganhoMensal: r1(ganho), variacao,
    valorMesAntes: Math.round(valorMesAntes * 100) / 100, valorMesDepois: Math.round(valorMesDepois * 100) / 100, efeito,
  };
}

export type ResultadoVisita = ReturnType<typeof efeitoVisita>;

/** Resumo por responsável (desempenho do comercial). */
export function porResponsavel(res: ResultadoVisita[]) {
  const m = new Map<string, { responsavel: string; visitas: number; avaliadas: number; aumentou: number; caiu: number; ganhoMensal: number; ganhoValorMensal: number; medicos: Set<number> }>();
  for (const r of res) {
    const k = r.visita.responsavel;
    const g = m.get(k) ?? { responsavel: k, visitas: 0, avaliadas: 0, aumentou: 0, caiu: 0, ganhoMensal: 0, ganhoValorMensal: 0, medicos: new Set<number>() };
    g.visitas++; if (r.visita.cdMedico !== null) g.medicos.add(r.visita.cdMedico);
    if (r.efeito !== "aguardando") {
      g.avaliadas++; g.ganhoMensal += r.ganhoMensal; g.ganhoValorMensal += r.valorMesDepois - r.valorMesAntes;
      if (r.efeito === "aumentou") g.aumentou++;
      if (r.efeito === "caiu") g.caiu++;
    }
    m.set(k, g);
  }
  return [...m.values()].map(g => ({
    responsavel: g.responsavel, visitas: g.visitas, medicos: g.medicos.size, avaliadas: g.avaliadas, aumentou: g.aumentou, caiu: g.caiu,
    taxaEfeito: g.avaliadas ? r1((g.aumentou / g.avaliadas) * 100) : null, ganhoMensal: r1(g.ganhoMensal), ganhoValorMensal: Math.round(g.ganhoValorMensal * 100) / 100,
  })).sort((a, b) => b.ganhoMensal - a.ganhoMensal);
}
