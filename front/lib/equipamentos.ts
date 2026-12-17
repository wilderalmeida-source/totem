// Equipamentos: tipos, rótulos e o cálculo da disponibilidade pelos chamados.
// Disponibilidade = 1 − (tempo indisponível ÷ tempo do período), por equipamento. Sem chamado = 100%.
// Tempo indisponível: chamados com "equipamento parado" (indisponivel), não cancelados, do início ao fim
// (aberto = até agora), recortados no período e sem contar duas vezes chamados sobrepostos.

export type TipoEquipamento = 'rm' | 'tc' | 'rx' | 'us' | 'mg' | 'do' | 'cr' | 'pet' | 'ecg' | 'injetora' | 'impressora' | 'estacao' | 'outro'
export type Situacao = 'ok' | 'manutencao' | 'falha' | 'inativo'
export type StatusChamado = 'aberto' | 'em_atendimento' | 'resolvido' | 'cancelado'
export type TipoChamado = 'falha' | 'manutencao'

export const TIPOS: Record<TipoEquipamento, { nome: string; modalidade: string }> = {
  rm: { nome: 'Ressonância magnética', modalidade: 'MR' },
  tc: { nome: 'Tomografia computadorizada', modalidade: 'CT' },
  rx: { nome: 'Raio-X', modalidade: 'DX' },
  us: { nome: 'Ultrassom', modalidade: 'US' },
  mg: { nome: 'Mamógrafo', modalidade: 'MG' },
  do: { nome: 'Densitômetro ósseo', modalidade: 'BMD' },
  cr: { nome: 'Digitalizador (CR)', modalidade: 'CR' },
  pet: { nome: 'PET/CT', modalidade: 'PT' },
  ecg: { nome: 'Eletrocardiógrafo', modalidade: 'ECG' },
  injetora: { nome: 'Bomba injetora', modalidade: '' },
  impressora: { nome: 'Impressora de filme', modalidade: '' },
  estacao: { nome: 'Estação / servidor', modalidade: '' },
  outro: { nome: 'Outro', modalidade: '' },
};
export const ORDEM_TIPOS = Object.keys(TIPOS) as TipoEquipamento[];

/** Tipo sugerido pela modalidade DICOM lida do arquivo (CT → tc, MR → rm...). */
export function tipoPorModalidade(m: string | null | undefined): TipoEquipamento | null {
  const x = (m ?? '').toUpperCase().split(/[\s/\\]+/)[0];
  const mapa: Record<string, TipoEquipamento> = { MR: 'rm', CT: 'tc', DX: 'rx', RF: 'rx', XA: 'rx', US: 'us', MG: 'mg', BMD: 'do', DXA: 'do', CR: 'cr', PT: 'pet', ECG: 'ecg', OT: 'outro' };
  return mapa[x] ?? null;
}

export const SITUACAO: Record<Situacao, { nome: string; cor: string; fundo: string; borda: string }> = {
  ok: { nome: 'OK', cor: '#047857', fundo: '#ecfdf5', borda: '#a7f3d0' },
  manutencao: { nome: 'Em manutenção', cor: '#b45309', fundo: '#fffbeb', borda: '#fde68a' },
  falha: { nome: 'Falha', cor: '#b91c1c', fundo: '#fef2f2', borda: '#fecaca' },
  inativo: { nome: 'Inativo', cor: '#64748b', fundo: '#f1f5f9', borda: '#e2e8f0' },
};
export const STATUS_CHAMADO: Record<StatusChamado, { nome: string; cor: string; fundo: string }> = {
  aberto: { nome: 'Aberto', cor: '#b91c1c', fundo: '#fef2f2' },
  em_atendimento: { nome: 'Em atendimento', cor: '#b45309', fundo: '#fffbeb' },
  resolvido: { nome: 'Resolvido', cor: '#047857', fundo: '#ecfdf5' },
  cancelado: { nome: 'Cancelado', cor: '#94a3b8', fundo: '#f8fafc' },
};
export const TIPO_CHAMADO: Record<TipoChamado, string> = { falha: 'Falha (corretiva)', manutencao: 'Manutenção (preventiva/calibração)' };

export type ResultadoTeste = {
  host: string; porta: number; aeTitle: string; em: string
  ping: { ok: boolean | null; ms: number | null; erro: string | null }
  tcp: { ok: boolean; ms: number | null; erro: string | null }
  echo: { ok: boolean; etapa: string; status: number | null; ms: number | null; erro: string | null }
};

export type Equipamento = {
  id: number; nome: string; tipo: TipoEquipamento; sala: string | null; modalidade: string | null
  fabricante: string | null; modelo: string | null; numeroSerie: string | null; patrimonio: string | null
  estacao: string | null; software: string | null; instalacao: string | null
  ip: string | null; aeTitle: string | null; porta: number | null; ativo: boolean; observacao: string | null
  ultimoTeste: ResultadoTeste | null; situacao: Situacao
  chamadosAbertos: Array<{ id: number; tipo: TipoChamado; status: StatusChamado; inicio: string; numeroOs: string | null; descricao: string | null }>
  criadoEm: string; criadoPor: string; atualizadoEm: string; atualizadoPor: string
};

export type Chamado = {
  id: number; equipamentoId: number; tipo: TipoChamado; status: StatusChamado
  numeroOs: string | null; empresa: string | null; tecnico: string | null
  inicio: string; fim: string | null; indisponivel: boolean
  descricao: string | null; causa: string | null; solucao: string | null; pecas: string | null; custo: number | null
  origem: 'manual' | 'ia'; criadoEm: string; criadoPor: string; atualizadoEm: string; atualizadoPor: string
};

/** Início e fim (ms) do período [inicio, fim] em datas, no horário de Brasília (fim = fim do dia ou agora, o que vier antes). */
export function limitesPeriodo(inicio: string, fim: string, agora: number) {
  const a = Date.parse(`${inicio}T00:00:00-03:00`);
  const b = Math.min(Date.parse(`${fim}T00:00:00-03:00`) + 86_400_000, agora);
  return { a, b: Math.max(a, b) };
}

/** Soma de intervalos sem contar sobreposição. */
export function uniao(intervalos: Array<[number, number]>) {
  const l = intervalos.filter(([x, y]) => y > x).sort((p, q) => p[0] - q[0]);
  let total = 0, ini = -Infinity, fim = -Infinity;
  for (const [x, y] of l) {
    if (x > fim) { if (fim > ini) total += fim - ini; ini = x; fim = y; } else fim = Math.max(fim, y);
  }
  if (fim > ini) total += fim - ini;
  return total;
}

/** Intervalo de parada do chamado recortado no período (ou null se não conta). */
export function paradaNoPeriodo(c: Pick<Chamado, 'inicio' | 'fim' | 'indisponivel' | 'status'>, a: number, b: number, agora: number): [number, number] | null {
  if (!c.indisponivel || c.status === 'cancelado') return null;
  const x = Math.max(Date.parse(c.inicio), a);
  const y = Math.min(c.fim ? Date.parse(c.fim) : agora, b);
  return y > x ? [x, y] : null;
}

export type LinhaDisponibilidade = {
  equipamento: Equipamento
  disponibilidade: number // 0 a 100
  paradoMs: number
  chamados: number // chamados no período (não cancelados)
  falhas: number
  manutencoes: number
  mttrHoras: number | null // tempo médio para reparo (chamados de falha resolvidos no período)
  mtbfHoras: number | null // tempo médio entre falhas (tempo disponível ÷ nº de falhas)
  custo: number
};

/** Disponibilidade de cada equipamento ativo (inativos ficam fora) no período. */
export function disponibilidade(equipamentos: Equipamento[], chamados: Chamado[], inicio: string, fim: string, agora = Date.now()) {
  const { a, b } = limitesPeriodo(inicio, fim, agora);
  const periodo = b - a;
  const linhas: LinhaDisponibilidade[] = equipamentos.filter(e => e.ativo).map(e => {
    const meus = chamados.filter(c => c.equipamentoId === e.id && c.status !== 'cancelado');
    // Chamado conta no período se a parada (ou a abertura, quando não parou o equipamento) cai dentro dele.
    const noPeriodo = meus.filter(c => paradaNoPeriodo({ ...c, indisponivel: true }, a, b, agora) !== null || (Date.parse(c.inicio) >= a && Date.parse(c.inicio) < b));
    const paradoMs = uniao(meus.map(c => paradaNoPeriodo(c, a, b, agora)).filter((x): x is [number, number] => x !== null));
    const falhas = noPeriodo.filter(c => c.tipo === 'falha');
    const reparos = falhas.filter(c => c.fim && c.indisponivel).map(c => Date.parse(c.fim!) - Date.parse(c.inicio)).filter(ms => ms >= 0);
    const disponivelMs = Math.max(0, periodo - paradoMs);
    return {
      equipamento: e,
      disponibilidade: periodo > 0 ? Math.round((disponivelMs / periodo) * 10000) / 100 : 100,
      paradoMs,
      chamados: noPeriodo.length,
      falhas: falhas.length,
      manutencoes: noPeriodo.length - falhas.length,
      mttrHoras: reparos.length ? Math.round((reparos.reduce((s, x) => s + x, 0) / reparos.length / 3_600_000) * 10) / 10 : null,
      mtbfHoras: falhas.length ? Math.round((disponivelMs / falhas.length / 3_600_000) * 10) / 10 : null,
      custo: noPeriodo.reduce((s, c) => s + (c.custo ?? 0), 0),
    };
  });
  const total = linhas.length;
  const geral = total ? Math.round((linhas.reduce((s, l) => s + l.disponibilidade, 0) / total) * 100) / 100 : null;
  return {
    linhas: linhas.sort((x, y) => x.disponibilidade - y.disponibilidade || y.paradoMs - x.paradoMs || x.equipamento.nome.localeCompare(y.equipamento.nome)),
    geral, periodoMs: periodo,
    paradoMs: linhas.reduce((s, l) => s + l.paradoMs, 0),
    chamados: linhas.reduce((s, l) => s + l.chamados, 0),
    falhas: linhas.reduce((s, l) => s + l.falhas, 0),
    custo: linhas.reduce((s, l) => s + l.custo, 0),
    cemPorCento: linhas.filter(l => l.paradoMs === 0).length,
  };
}

/** Disponibilidade por dia (média dos equipamentos ativos), para o gráfico de evolução. */
export function disponibilidadePorDia(equipamentos: Equipamento[], chamados: Chamado[], inicio: string, fim: string, agora = Date.now()) {
  const dias: Array<{ dia: string; disponibilidade: number | null; parados: number }> = [];
  const ativos = equipamentos.filter(e => e.ativo);
  for (let t = Date.parse(`${inicio}T12:00:00Z`); t <= Date.parse(`${fim}T12:00:00Z`); t += 86_400_000) {
    const dia = new Date(t).toISOString().slice(0, 10);
    const { a, b } = limitesPeriodo(dia, dia, agora);
    if (b <= a || !ativos.length) { dias.push({ dia, disponibilidade: null, parados: 0 }); continue; }
    let soma = 0, parados = 0;
    for (const e of ativos) {
      const p = uniao(chamados.filter(c => c.equipamentoId === e.id).map(c => paradaNoPeriodo(c, a, b, agora)).filter((x): x is [number, number] => x !== null));
      soma += 1 - p / (b - a);
      if (p > 0) parados++;
    }
    dias.push({ dia, disponibilidade: Math.round((soma / ativos.length) * 10000) / 100, parados });
  }
  return dias;
}

/** "2 d 4 h", "3 h 20 min", "45 min". */
export function duracaoTexto(ms: number) {
  const min = Math.round(ms / 60_000);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  if (h < 24) return m ? `${h} h ${m} min` : `${h} h`;
  const d = Math.floor(h / 24), hr = h % 24;
  return hr ? `${d} d ${hr} h` : `${d} d`;
}

/** Valor para <input type="datetime-local"> no horário de Brasília. */
export function paraInputLocal(iso: string | null) {
  if (!iso) return '';
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return iso.slice(0, 16);
  return new Date(t - 3 * 3_600_000).toISOString().slice(0, 16);
}
/** De <input type="datetime-local"> (Brasília) para ISO com fuso. */
export const deInputLocal = (v: string) => (v ? new Date(`${v}:00-03:00`).toISOString() : null);
