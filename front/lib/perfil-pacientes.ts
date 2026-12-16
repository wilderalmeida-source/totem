// Perfil dos pacientes: cálculos puros sobre a resposta de /clinux/dashboard/perfil-pacientes.
// Paciente conta uma vez no período (idade no primeiro exame); exames contam um a um.

export type Sexo = "M" | "F" | "I";
export type LinhaExamePerfil = { procedimento: number | null; modalidade: number | null; sexo: Sexo; faixa: number; exames: number; valor: number };
export type LinhaPacientePerfil = { idade: number | null; sexo: Sexo; pacientes: number; exames: number };
export type RespostaPerfil = {
  periodo: { inicio: string; fim: string }
  faixas: number[]
  exames: LinhaExamePerfil[]
  pacientes: LinhaPacientePerfil[]
  nomes: { procedimentos: Record<string, string>; modalidades: Record<string, string> }
  atualizadoEm: string
};

export const NOME_SEXO: Record<Sexo, string> = { F: "Feminino", M: "Masculino", I: "Não informado" };

/** "0 a 11", "12 a 17", …, "80 ou mais". */
export function rotuloFaixa(faixas: number[], i: number): string {
  if (i < 0) return "Sem idade";
  const ini = faixas[i], prox = faixas[i + 1];
  return prox === undefined ? `${ini} ou mais` : `${ini} a ${prox - 1}`;
}

export function faixaDaIdade(faixas: number[], idade: number): number {
  let r = -1;
  faixas.forEach((ini, i) => { if (idade >= ini) r = i; });
  return r;
}

const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : 0);

/** Pacientes por sexo, por faixa (com divisão F/M/I) e estatísticas de idade. */
export function resumoPacientes(linhas: LinhaPacientePerfil[], faixas: number[]) {
  const total = linhas.reduce((s, l) => s + l.pacientes, 0);
  const exames = linhas.reduce((s, l) => s + l.exames, 0);
  const porSexo = (["F", "M", "I"] as Sexo[]).map(sexo => {
    const ls = linhas.filter(l => l.sexo === sexo);
    const p = ls.reduce((s, l) => s + l.pacientes, 0);
    return { sexo, pacientes: p, pct: pct(p, total), exames: ls.reduce((s, l) => s + l.exames, 0) };
  });
  const porFaixa = [...faixas.map((_, i) => i), -1].map(i => {
    const ls = linhas.filter(l => (l.idade === null ? -1 : faixaDaIdade(faixas, l.idade)) === i);
    const soma = (sx?: Sexo) => ls.filter(l => !sx || l.sexo === sx).reduce((s, l) => s + l.pacientes, 0);
    const p = soma();
    return { faixa: i, rotulo: rotuloFaixa(faixas, i), pacientes: p, pct: pct(p, total), F: soma("F"), M: soma("M"), I: soma("I"), exames: ls.reduce((s, l) => s + l.exames, 0) };
  });
  // Idade média e mediana só de quem tem idade.
  const comIdade = linhas.filter(l => l.idade !== null).sort((a, b) => a.idade! - b.idade!);
  const n = comIdade.reduce((s, l) => s + l.pacientes, 0);
  const media = n ? Math.round((comIdade.reduce((s, l) => s + l.idade! * l.pacientes, 0) / n) * 10) / 10 : null;
  let mediana: number | null = null;
  if (n) {
    const alvo = n / 2; let acc = 0;
    for (const l of comIdade) { acc += l.pacientes; if (acc >= alvo) { mediana = l.idade; break; } }
  }
  // Idade (ano a ano) com mais pacientes.
  const porIdade = new Map<number, number>();
  for (const l of comIdade) porIdade.set(l.idade!, (porIdade.get(l.idade!) ?? 0) + l.pacientes);
  const moda = [...porIdade.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? null;
  const faixasValidas = porFaixa.filter(f => f.faixa >= 0);
  const faixaTopo = [...faixasValidas].sort((a, b) => b.pacientes - a.pacientes)[0];
  return { total, exames, porSexo, porFaixa, media, mediana, moda, semIdade: total - n, faixaTopo: faixaTopo && faixaTopo.pacientes ? faixaTopo : null };
}

export type FiltroPerfil = { sexo?: Sexo; faixa?: number };

/** Exames mais realizados (por procedimento), com os filtros de sexo e faixa clicados. */
export function rankingExames(linhas: LinhaExamePerfil[], f: FiltroPerfil = {}) {
  const m = new Map<string, { procedimento: number | null; modalidade: number | null; exames: number; valor: number; F: number; M: number; I: number }>();
  let total = 0;
  for (const l of linhas) {
    if (f.sexo && l.sexo !== f.sexo) continue;
    if (f.faixa !== undefined && l.faixa !== f.faixa) continue;
    const k = String(l.procedimento);
    const g = m.get(k) ?? { procedimento: l.procedimento, modalidade: l.modalidade, exames: 0, valor: 0, F: 0, M: 0, I: 0 };
    g.exames += l.exames; g.valor += l.valor; g[l.sexo] += l.exames;
    m.set(k, g); total += l.exames;
  }
  const itens = [...m.values()].sort((a, b) => b.exames - a.exames || b.valor - a.valor)
    .map((g, i) => ({ ...g, posicao: i + 1, pct: pct(g.exames, total) }));
  return { total, itens };
}

/** Exames por modalidade com os mesmos filtros. */
export function examesPorModalidade(linhas: LinhaExamePerfil[], f: FiltroPerfil = {}) {
  const m = new Map<string, { modalidade: number | null; exames: number }>();
  for (const l of linhas) {
    if (f.sexo && l.sexo !== f.sexo) continue;
    if (f.faixa !== undefined && l.faixa !== f.faixa) continue;
    const k = String(l.modalidade);
    const g = m.get(k) ?? { modalidade: l.modalidade, exames: 0 };
    g.exames += l.exames; m.set(k, g);
  }
  return [...m.values()].sort((a, b) => b.exames - a.exames);
}
