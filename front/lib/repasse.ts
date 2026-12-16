// Produtividade e repasse médico: cálculos puros sobre a resposta de /clinux/repasse/produtividade.
// Repasse calculado = o que o Clinux já gravou no exame (após finalizar).
// Previsão = exames ainda sem repasse × percentual efetivo que o médico recebeu na modalidade nos 180 dias
// anteriores; sem histórico suficiente do médico, usa o percentual da modalidade (todos os médicos).

export type LinhaRepasse = {
  medico: number; modalidade: number | null; exames: number; finalizados: number; pacientes: number
  convenio: number; particular: number; repasse: number; rpConvenio: number; rpParticular: number
  calculados: number; lancados: number
  pendente: { exames: number; finalizados: number; convenio: number; particular: number }
};
export type TaxaRepasse = { medico: number; modalidade: number | null; exames: number; convenio: number; particular: number; rpConvenio: number; rpParticular: number };
export type RespostaProdutividade = {
  periodo: { inicio: string; fim: string }
  linhas: LinhaRepasse[]; taxas: TaxaRepasse[]
  mensal: Array<{ mes: string; medico: number; exames: number; producao: number; repasse: number; calculados: number }>
  diario: Array<{ dia: string; exames: number; repasse: number }>
  /** Vales ("Débitos do Médico") e créditos do período, por médico (pela data do lançamento). */
  ajustes?: Array<{ medico: number; debitos: number; creditos: number; lancamentos: number }>
  /** Exames de cada médico por convênio (convenio null = exame sem plano/convênio). */
  convenios?: ConvenioMedico[]
  nomes: { medicos: Record<string, { nome: string; crm: string | null }>; modalidades: Record<string, string>; convenios?: Record<string, string> }
  atualizadoEm: string
};
export type ConvenioMedico = { medico: number; convenio: number | null; exames: number; finalizados: number; producao: number; repasse: number };
export type ExameRepasse = {
  cdExame: number; data: string; paciente: string | null; procedimento: string | null; modalidade: number | null; convenio: string | null
  vlConvenio: number; vlParticular: number; rpConvenio: number; rpParticular: number; calculado: boolean; finalizado: boolean
  laudo: string | null; dataRepasse: string | null; regra: string | null; lancamento: number | null
};

/** Mínimo de exames calculados para usar o percentual do próprio médico na modalidade. */
export const MINIMO_BASE = 5;

type Pct = { convenio: number | null; particular: number | null };
const razao = (a: number, b: number) => (b > 0 ? a / b : null);

export function percentuais(taxas: TaxaRepasse[], minimo = MINIMO_BASE) {
  const medico = new Map<string, Pct>();
  const modal = new Map<string, { exames: number; convenio: number; particular: number; rpConvenio: number; rpParticular: number }>();
  for (const t of taxas) {
    if (t.exames >= minimo) medico.set(`${t.medico}|${t.modalidade}`, { convenio: razao(t.rpConvenio, t.convenio), particular: razao(t.rpParticular, t.particular) });
    const k = String(t.modalidade);
    const g = modal.get(k) ?? { exames: 0, convenio: 0, particular: 0, rpConvenio: 0, rpParticular: 0 };
    g.exames += t.exames; g.convenio += t.convenio; g.particular += t.particular; g.rpConvenio += t.rpConvenio; g.rpParticular += t.rpParticular;
    modal.set(k, g);
  }
  const modalidade = new Map<string, Pct>();
  for (const [k, g] of modal) if (g.exames >= minimo) modalidade.set(k, { convenio: razao(g.rpConvenio, g.convenio), particular: razao(g.rpParticular, g.particular) });
  return { medico, modalidade };
}

export type OrigemPrevisao = "medico" | "modalidade" | "sem_base" | "nada";

/** Previsão do repasse dos exames ainda não calculados de uma linha (médico × modalidade). */
export function previsao(l: LinhaRepasse, p: ReturnType<typeof percentuais>): { valor: number; origem: OrigemPrevisao } {
  if (l.pendente.exames === 0) return { valor: 0, origem: "nada" };
  const doMedico = p.medico.get(`${l.medico}|${l.modalidade}`);
  const daModal = p.modalidade.get(String(l.modalidade));
  const escolha = (campo: keyof Pct) => doMedico?.[campo] ?? daModal?.[campo] ?? null;
  const pc = escolha("convenio"), pp = escolha("particular");
  const semBase = (l.pendente.convenio > 0 && pc === null) || (l.pendente.particular > 0 && pp === null);
  const valor = l.pendente.convenio * (pc ?? 0) + l.pendente.particular * (pp ?? 0);
  const origem: OrigemPrevisao = doMedico && !semBase ? "medico" : !semBase ? "modalidade" : "sem_base";
  return { valor: Math.round(valor * 100) / 100, origem };
}

export type Grupo = {
  chave: string; medico: number | null; modalidade: number | null
  exames: number; finalizados: number; pacientes: number; producao: number
  repasse: number; previsao: number; total: number; calculados: number; pendentes: number; pendentesFinalizados: number; lancados: number
  semBase: number; pctRepasse: number | null; porExame: number | null
  filhos: Grupo[]
};

const vazio = (chave: string, medico: number | null, modalidade: number | null): Grupo => ({
  chave, medico, modalidade, exames: 0, finalizados: 0, pacientes: 0, producao: 0, repasse: 0, previsao: 0, total: 0, calculados: 0,
  pendentes: 0, pendentesFinalizados: 0, lancados: 0, semBase: 0, pctRepasse: null, porExame: null, filhos: [],
});

function somar(g: Grupo, l: LinhaRepasse, prev: { valor: number; origem: OrigemPrevisao }) {
  g.exames += l.exames; g.finalizados += l.finalizados; g.pacientes += l.pacientes; g.producao += l.convenio + l.particular;
  g.repasse += l.repasse; g.previsao += prev.valor; g.calculados += l.calculados; g.pendentes += l.pendente.exames;
  g.pendentesFinalizados += l.pendente.finalizados; g.lancados += l.lancados;
  if (prev.origem === "sem_base") g.semBase += l.pendente.exames;
}
function fechar(g: Grupo, prodCalculada: number) {
  g.total = Math.round((g.repasse + g.previsao) * 100) / 100;
  g.pctRepasse = prodCalculada > 0 ? Math.round((g.repasse / prodCalculada) * 1000) / 10 : null;
  g.porExame = g.calculados > 0 ? Math.round((g.repasse / g.calculados) * 100) / 100 : null;
}

/** Agrupa por médico (filhos = modalidades) ou por modalidade (filhos = médicos). Ordem: total estimado. */
export function agrupar(d: Pick<RespostaProdutividade, "linhas" | "taxas">, por: "medico" | "modalidade"): Grupo[] {
  const p = percentuais(d.taxas);
  const pais = new Map<string, Grupo>(), filhos = new Map<string, Grupo>();
  const prod = new Map<Grupo, number>(); // produção dos exames já calculados (base do % de repasse)
  for (const l of d.linhas) {
    const prev = previsao(l, p);
    const kp = por === "medico" ? String(l.medico) : String(l.modalidade);
    const kf = por === "medico" ? String(l.modalidade) : String(l.medico);
    const pai = pais.get(kp) ?? vazio(kp, por === "medico" ? l.medico : null, por === "modalidade" ? l.modalidade : null);
    const filho = filhos.get(`${kp}|${kf}`) ?? vazio(kf, l.medico, l.modalidade);
    if (!pais.has(kp)) pais.set(kp, pai);
    if (!filhos.has(`${kp}|${kf}`)) { filhos.set(`${kp}|${kf}`, filho); pai.filhos.push(filho); }
    const prodCalc = l.convenio + l.particular - l.pendente.convenio - l.pendente.particular;
    for (const g of [pai, filho]) { somar(g, l, prev); prod.set(g, (prod.get(g) ?? 0) + prodCalc); }
  }
  const ordem = (a: Grupo, b: Grupo) => b.total - a.total || b.exames - a.exames;
  for (const g of [...filhos.values(), ...pais.values()]) fechar(g, prod.get(g) ?? 0);
  const lista = [...pais.values()];
  for (const g of lista) g.filhos.sort(ordem);
  return lista.sort(ordem);
}

export function totais(grupos: Grupo[]) {
  const t = grupos.reduce((s, g) => ({
    exames: s.exames + g.exames, finalizados: s.finalizados + g.finalizados, producao: s.producao + g.producao, repasse: s.repasse + g.repasse,
    previsao: s.previsao + g.previsao, calculados: s.calculados + g.calculados, pendentes: s.pendentes + g.pendentes,
    pendentesFinalizados: s.pendentesFinalizados + g.pendentesFinalizados, lancados: s.lancados + g.lancados, semBase: s.semBase + g.semBase,
  }), { exames: 0, finalizados: 0, producao: 0, repasse: 0, previsao: 0, calculados: 0, pendentes: 0, pendentesFinalizados: 0, lancados: 0, semBase: 0 });
  return { ...t, total: Math.round((t.repasse + t.previsao) * 100) / 100 };
}

export type AjusteMedico = {
  tipo: "debito" | "credito"; codigo: number; medico: number; nomeMedico: string | null; data: string | null
  grupo: string | null; valor: number; observacao: string | null; empresa: string | null
};

export type CelulaConvenio = { exames: number; producao: number; repasse: number };
export type ColunaConvenio = { chave: string; convenio: number | null; exames: number; producao: number; outros?: number[] };
export type MatrizConvenios = {
  colunas: ColunaConvenio[]
  linhas: Array<{ medico: number; exames: number; producao: number; celulas: Record<string, CelulaConvenio> }>
  total: { exames: number; producao: number }
};

/**
 * Matriz médico × convênio. Colunas: os `limite` convênios com mais exames no período e, se sobrar,
 * "outros" (soma dos demais). Exames sem convênio ficam numa coluna própria ("sem"). Linhas por exames (desc).
 */
export function matrizConvenios(lista: ConvenioMedico[], limite = 8): MatrizConvenios {
  const porConv = new Map<string, ColunaConvenio>();
  for (const r of lista) {
    const k = r.convenio === null ? "sem" : String(r.convenio);
    const c = porConv.get(k) ?? { chave: k, convenio: r.convenio, exames: 0, producao: 0 };
    c.exames += r.exames; c.producao += r.producao; porConv.set(k, c);
  }
  const ordem = (a: { exames: number; producao: number }, b: { exames: number; producao: number }) => b.exames - a.exames || b.producao - a.producao;
  const comConv = [...porConv.values()].filter(c => c.convenio !== null).sort(ordem);
  const topo = comConv.slice(0, limite), resto = comConv.slice(limite);
  const destino = new Map<string, string>(topo.map(c => [c.chave, c.chave]));
  const colunas: ColunaConvenio[] = [...topo];
  if (resto.length) {
    colunas.push({ chave: "outros", convenio: null, exames: resto.reduce((s, c) => s + c.exames, 0), producao: resto.reduce((s, c) => s + c.producao, 0), outros: resto.map(c => c.convenio as number) });
    for (const c of resto) destino.set(c.chave, "outros");
  }
  const sem = porConv.get("sem");
  if (sem) { colunas.push(sem); destino.set("sem", "sem"); }
  const linhas = new Map<number, MatrizConvenios["linhas"][number]>();
  for (const r of lista) {
    const l = linhas.get(r.medico) ?? { medico: r.medico, exames: 0, producao: 0, celulas: {} };
    const k = destino.get(r.convenio === null ? "sem" : String(r.convenio))!;
    const c = l.celulas[k] ?? { exames: 0, producao: 0, repasse: 0 };
    c.exames += r.exames; c.producao += r.producao; c.repasse += r.repasse;
    l.celulas[k] = c; l.exames += r.exames; l.producao += r.producao;
    linhas.set(r.medico, l);
  }
  const ls = [...linhas.values()].sort(ordem);
  return { colunas, linhas: ls, total: { exames: ls.reduce((s, l) => s + l.exames, 0), producao: ls.reduce((s, l) => s + l.producao, 0) } };
}
