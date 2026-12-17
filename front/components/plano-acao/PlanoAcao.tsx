"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, CalendarClock, CheckCircle2, ClipboardList, Hourglass, Info, Loader2, MessageSquarePlus, Pencil, Plus, RefreshCw, Search, Target, Trash2, TrendingDown, TrendingUp, X } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CaixaTooltip, Kpi, Painel, eixo } from "@/components/dashboard/wait-charts";
import {
  CATEGORIAS_PLANO, EFEITO, STATUS_ACAO, atrasada, formatarValor, formatarVariacao, resumoPlano, textoEfeito,
  type Acao, type Andamento, type CategoriaPlano, type IndicadorPlano, type Resultado, type StatusAcao,
} from "@/lib/plano-acao";

type Opcao = { id: number; nome: string };
type Opcoes = { indicadores: IndicadorPlano[]; modalidades: Opcao[]; convenios: Opcao[] };

// Cores das barras semanais: antes (cinza), carência (cinza claro), depois (azul). Identidade também no rótulo/legenda.
const COR_LADO = { antes: "#94a3b8", carencia: "#cbd5e1", depois: "#2563eb" } as const;
const NOME_LADO = { antes: "Antes", carencia: "Carência", depois: "Depois" } as const;

const hojeIso = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const dataBr = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}` : "—");
const dataHora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
function semChave<T>(m: Record<number, T>, id: number) { const r = { ...m }; delete r[id]; return r; }
const api = (c: CategoriaPlano, resto = "") => `/api/backend/clinux/plano-acao/${c}${resto}`;

async function pedir<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { cache: "no-store", ...init });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? "Não foi possível concluir.");
  return j as T;
}

function Chip({ cor, fundo, children }: { cor: string; fundo: string; children: React.ReactNode }) {
  return <span className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold" style={{ color: cor, background: fundo }}>{children}</span>;
}

function ChipEfeito({ r }: { r: Resultado }) {
  const e = EFEITO[r.efeito];
  const Icone = r.efeito === "melhorou" ? TrendingUp : r.efeito === "piorou" ? TrendingDown : r.efeito === "aguardando" ? Hourglass : Info;
  return <Chip cor={e.cor} fundo={e.fundo}><Icone size={13} />{textoEfeito(r)}</Chip>;
}

export default function PlanoAcao({ categoria }: { categoria: CategoriaPlano }) {
  const info = CATEGORIAS_PLANO[categoria];
  const [acoes, setAcoes] = useState<Acao[] | null>(null);
  const [opcoes, setOpcoes] = useState<Opcoes | null>(null);
  const [resultados, setResultados] = useState<Record<number, Resultado | undefined>>({});
  const [errosRes, setErrosRes] = useState<Record<number, string>>({});
  const [erro, setErro] = useState("");
  const [filtroStatus, setFiltroStatus] = useState<"abertas" | "todas" | StatusAcao>("todas");
  const [busca, setBusca] = useState("");
  const [editando, setEditando] = useState<Acao | "nova" | null>(null);
  const [detalhe, setDetalhe] = useState<Acao | null>(null);
  const hoje = hojeIso();

  const carregar = useCallback(async () => {
    try {
      const [a, o] = await Promise.all([pedir<{ acoes: Acao[] }>(api(categoria)), pedir<Opcoes>(api(categoria, "/opcoes"))]);
      setAcoes(a.acoes); setOpcoes(o); setErro("");
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível carregar o plano de ação."); }
  }, [categoria]);
  useEffect(() => { void carregar(); }, [carregar]);

  const calcular = useCallback(async (ids: number[], atualizar = false) => {
    // Duas de cada vez: as consultas são pesadas e dividem o pool dos analíticos.
    const fila = [...ids];
    const trabalhar = async () => {
      for (let id = fila.shift(); id !== undefined; id = fila.shift()) {
        try {
          const r = await pedir<Resultado>(api(categoria, `/${id}/resultado${atualizar ? "?atualizar=1" : ""}`));
          setResultados(m => ({ ...m, [id]: r })); setErrosRes(m => semChave(m, id));
        } catch (e) { setErrosRes(m => ({ ...m, [id]: e instanceof Error ? e.message : "Erro ao calcular." })); }
      }
    };
    await Promise.all([trabalhar(), trabalhar()]);
  }, [categoria]);

  useEffect(() => {
    if (!acoes) return;
    const faltam = acoes.filter(a => !resultados[a.id] && !errosRes[a.id]).map(a => a.id);
    if (faltam.length) void calcular(faltam);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [acoes, calcular]);

  const indicadores = useMemo(() => Object.fromEntries((opcoes?.indicadores ?? []).map(i => [i.id, i])), [opcoes]);
  const resumo = useMemo(() => resumoPlano(acoes ?? [], resultados, hoje), [acoes, resultados, hoje]);
  const visiveis = useMemo(() => (acoes ?? []).filter(a =>
    (filtroStatus === "todas" || (filtroStatus === "abertas" ? a.status === "planejada" || a.status === "em_andamento" : a.status === filtroStatus))
    && (!busca.trim() || `${a.titulo} ${a.responsavel ?? ""} ${indicadores[a.indicador]?.nome ?? ""}`.toLowerCase().includes(busca.trim().toLowerCase()))), [acoes, filtroStatus, busca, indicadores]);

  function aoSalvar(a: Acao) {
    setAcoes(l => { const lista = l ?? []; return lista.some(x => x.id === a.id) ? lista.map(x => (x.id === a.id ? a : x)) : [a, ...lista]; });
    setResultados(m => semChave(m, a.id));
    setErrosRes(m => semChave(m, a.id));
    setEditando(null);
    if (detalhe?.id === a.id) setDetalhe(a);
  }

  async function excluir(a: Acao) {
    await pedir(api(categoria, `/${a.id}`), { method: "DELETE" });
    setAcoes(l => (l ?? []).filter(x => x.id !== a.id)); setDetalhe(null);
  }

  return (
    <main className="p-4 md:p-8">
      <div className="mx-auto max-w-[1400px] space-y-6 pb-20">
        <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex items-center gap-4">
            <span className="system-icon flex h-14 w-14 items-center justify-center rounded-2xl"><ClipboardList size={28} /></span>
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-600">Analíticos · {info.nome}</p>
              <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">Plano de ação</h1>
              <p className="text-sm text-slate-500">Registre as ações tomadas e veja se o indicador mudou: os dias antes da ação comparados com os dias depois.</p>
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={() => { setResultados({}); setErrosRes({}); if (acoes) void calcular(acoes.map(a => a.id), true); }} className="flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"><RefreshCw size={16} />Recalcular</button>
            <button onClick={() => setEditando("nova")} disabled={!opcoes} className="flex h-10 items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-60"><Plus size={16} />Nova ação</button>
          </div>
        </header>

        {erro && <p className="flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-700"><AlertTriangle size={18} />{erro}</p>}

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Kpi titulo="Ações" valor={String(resumo.total)} icone={ClipboardList} variacao={null} detalhe={`${resumo.abertas} em aberto${resumo.atrasadas ? ` · ${resumo.atrasadas} com prazo vencido` : ""}`} />
          <Kpi titulo="Melhoraram o indicador" valor={String(resumo.melhoraram)} icone={TrendingUp} variacao={null} destaque="#10b981" detalhe="antes × depois da ação" />
          <Kpi titulo="Pioraram" valor={String(resumo.pioraram)} icone={TrendingDown} variacao={null} destaque="#ef4444" detalhe={`${resumo.semEfeito} sem mudança relevante`} />
          <Kpi titulo="Aguardando resultado" valor={String(resumo.aguardando)} icone={Hourglass} variacao={null} destaque="#f59e0b" detalhe="ainda sem dias depois do início" />
        </div>

        <section className="flex flex-wrap items-center gap-2 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap rounded-2xl bg-slate-100 p-1">
            {([["todas", "Todas"], ["abertas", "Em aberto"], ["planejada", "Planejadas"], ["em_andamento", "Em andamento"], ["concluida", "Concluídas"], ["cancelada", "Canceladas"]] as const).map(([id, nome]) => (
              <button key={id} onClick={() => setFiltroStatus(id)} className={`rounded-xl px-3 py-1.5 text-sm font-bold transition ${filtroStatus === id ? "bg-blue-600 text-white shadow" : "text-slate-600 hover:text-slate-900"}`}>{nome}</button>
            ))}
          </div>
          <label className="flex h-10 items-center gap-2 rounded-2xl border border-slate-200 px-3 text-sm"><Search size={16} className="text-slate-400" />
            <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar ação, responsável ou indicador" className="w-64 bg-transparent outline-none" />
          </label>
        </section>

        {!acoes ? <div className="h-64 animate-pulse rounded-3xl bg-slate-200/70" /> : !acoes.length ? (
          <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <ClipboardList size={36} className="mx-auto text-slate-300" />
            <p className="mt-3 font-bold text-slate-700">Nenhuma ação registrada em {info.nome}.</p>
            <p className="mt-1 text-sm text-slate-500">{info.exemplo}</p>
            <button onClick={() => setEditando("nova")} disabled={!opcoes} className="mt-4 inline-flex h-10 items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-60"><Plus size={16} />Registrar a primeira ação</button>
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {visiveis.map(a => <CartaoAcao key={a.id} a={a} ind={indicadores[a.indicador]} r={resultados[a.id]} erro={errosRes[a.id]} hoje={hoje} onAbrir={() => setDetalhe(a)} />)}
            {!visiveis.length && <p className="text-sm text-slate-500">Nenhuma ação neste filtro.</p>}
          </div>
        )}

        <p className="text-xs text-slate-400">Como ler: o indicador é medido com as mesmas regras da tela de origem. “Diferença consistente” = a mudança é grande em relação à variação normal do dia a dia (teste estatístico, ≈95%). Outras coisas acontecendo no mesmo período (feriados, sazonalidade, outras ações) também mexem no indicador.</p>
      </div>

      {editando && opcoes && <FormAcao categoria={categoria} opcoes={opcoes} acao={editando === "nova" ? null : editando} onFechar={() => setEditando(null)} onSalvo={aoSalvar} />}
      {detalhe && !editando && (
        <GavetaAcao categoria={categoria} a={detalhe} ind={indicadores[detalhe.indicador]} r={resultados[detalhe.id]} erro={errosRes[detalhe.id]} opcoes={opcoes} hoje={hoje}
          onFechar={() => setDetalhe(null)} onEditar={() => setEditando(detalhe)} onExcluir={() => excluir(detalhe)} />
      )}
    </main>
  );
}

function descricaoFiltros(a: Pick<Acao, "filtros">, ind: IndicadorPlano | undefined, opcoes: Opcoes | null) {
  const partes: string[] = [];
  if (a.filtros.modalidade) partes.push(opcoes?.modalidades.find(m => m.id === a.filtros.modalidade)?.nome ?? `Modalidade ${a.filtros.modalidade}`);
  if (a.filtros.convenio) partes.push(opcoes?.convenios.find(m => m.id === a.filtros.convenio)?.nome ?? `Convênio ${a.filtros.convenio}`);
  if (ind?.parametro && a.filtros.parametro !== undefined) partes.push(`${ind.parametro.nome}: ${a.filtros.parametro}`);
  return partes.join(" · ");
}

function CartaoAcao({ a, ind, r, erro, hoje, onAbrir }: { a: Acao; ind: IndicadorPlano | undefined; r: Resultado | undefined; erro?: string; hoje: string; onAbrir: () => void }) {
  const st = STATUS_ACAO[a.status];
  return (
    <button type="button" onClick={onAbrir} className={`rounded-3xl border border-slate-200 bg-white p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg ${a.status === "cancelada" ? "opacity-60" : ""}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-extrabold text-slate-900">{a.titulo}</p>
          <p className="text-xs text-slate-500">{ind?.nome ?? a.indicador}{a.responsavel ? ` · ${a.responsavel}` : ""}</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Chip cor={st.cor} fundo={st.fundo}>{st.nome}</Chip>
          {atrasada(a, hoje) && <Chip cor="#b91c1c" fundo="#fef2f2"><CalendarClock size={13} />Prazo vencido</Chip>}
        </div>
      </div>
      <p className="mt-1 text-xs text-slate-400">Início {dataBr(a.inicio)}{a.prazo ? ` · prazo ${dataBr(a.prazo)}` : ""} · janela de {a.janela} dias{a.carencia ? ` + ${a.carencia} de carência` : ""}</p>
      <div className="mt-4">
        {erro ? <p className="text-sm font-semibold text-red-600">{erro}</p> : !r || !ind ? (
          <p className="flex items-center gap-2 text-sm text-slate-400"><Loader2 size={15} className="animate-spin" />Calculando o resultado…</p>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-end gap-x-5 gap-y-2">
              <div><p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Antes</p><p className="text-xl font-extrabold tabular-nums text-slate-500">{formatarValor(r.antes.valor, ind.unidade)}</p></div>
              <div><p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Depois</p><p className="text-xl font-extrabold tabular-nums text-slate-900">{formatarValor(r.depois.valor, ind.unidade)}</p></div>
              <div><p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Variação</p><p className="text-xl font-extrabold tabular-nums text-slate-900">{formatarVariacao(r.variacao, ind.unidade)}{r.variacaoPct !== null && ind.unidade !== "%" && <span className="ml-1 text-sm font-semibold text-slate-500">({r.variacaoPct > 0 ? "+" : ""}{r.variacaoPct.toLocaleString("pt-BR")}%)</span>}</p></div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <ChipEfeito r={r} />
              {r.meta && r.meta.depois !== null && <Chip cor={r.meta.depois ? "#047857" : "#b45309"} fundo={r.meta.depois ? "#ecfdf5" : "#fffbeb"}><Target size={13} />{r.meta.depois ? "Meta atingida" : "Meta não atingida"} ({formatarValor(r.meta.valor, ind.unidade)})</Chip>}
            </div>
            <GraficoSemanas r={r} ind={ind} altura={110} compacto />
          </div>
        )}
      </div>
    </button>
  );
}

function GraficoSemanas({ r, ind, altura, compacto = false }: { r: Resultado; ind: IndicadorPlano; altura: number; compacto?: boolean }) {
  if (!r.semanas.some(s => s.valor !== null)) return <p className="text-xs text-slate-400">Sem dados semanais no período.</p>;
  return (
    <div style={{ height: altura }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={r.semanas} margin={{ top: 6, right: 4, left: compacto ? -30 : -8, bottom: 0 }} barCategoryGap={2}>
          {!compacto && <CartesianGrid vertical={false} stroke="var(--system-border, #e2e8f0)" />}
          <XAxis dataKey="semana" tickFormatter={dataBr} tick={compacto ? false : eixo} tickLine={false} axisLine={false} height={compacto ? 4 : 30} minTickGap={16} />
          <YAxis tick={compacto ? false : eixo} tickLine={false} axisLine={false} width={compacto ? 30 : 60} tickFormatter={v => formatarValor(Number(v), ind.unidade)} />
          <Tooltip cursor={{ fill: "rgba(148,163,184,.12)" }} content={({ active, payload }) => active && payload?.length ? (() => {
            const p = payload[0].payload as Resultado["semanas"][number];
            return <CaixaTooltip titulo={`Semana de ${dataBr(p.semana)}`} linhas={[{ cor: COR_LADO[p.lado], rotulo: NOME_LADO[p.lado], valor: formatarValor(p.valor, ind.unidade) }]} />;
          })() : null} />
          {r.meta && <ReferenceLine y={r.meta.valor} stroke="#0f172a" strokeDasharray="4 4" label={compacto ? undefined : { value: "Meta", position: "insideTopRight", fontSize: 11, fill: "#0f172a" }} />}
          <Bar dataKey="valor" radius={[4, 4, 0, 0]} isAnimationActive={false}>
            {r.semanas.map(s => <Cell key={s.semana} fill={COR_LADO[s.lado]} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function Legenda() {
  return (
    <div className="flex flex-wrap gap-3 text-xs text-slate-500">
      {(["antes", "carencia", "depois"] as const).map(l => <span key={l} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: COR_LADO[l] }} />{NOME_LADO[l]}</span>)}
      <span className="flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed border-slate-900" />Meta</span>
    </div>
  );
}

function GavetaAcao({ categoria, a, ind, r, erro, opcoes, hoje, onFechar, onEditar, onExcluir }: {
  categoria: CategoriaPlano; a: Acao; ind: IndicadorPlano | undefined; r: Resultado | undefined; erro?: string; opcoes: Opcoes | null; hoje: string
  onFechar: () => void; onEditar: () => void; onExcluir: () => Promise<void>
}) {
  const [andamento, setAndamento] = useState<Andamento[] | null>(null);
  const [nota, setNota] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [confirmarExcluir, setConfirmarExcluir] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") onFechar(); };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [onFechar]);
  useEffect(() => { pedir<{ andamento: Andamento[] }>(api(categoria, `/${a.id}/andamento`)).then(j => setAndamento(j.andamento)).catch(() => setAndamento([])); }, [categoria, a.id, a.atualizadoEm]);

  async function anotar() {
    setEnviando(true); setMsg("");
    try {
      const j = await pedir<{ andamento: Andamento[] }>(api(categoria, `/${a.id}/andamento`), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ texto: nota }) });
      setAndamento(j.andamento); setNota("");
    } catch (e) { setMsg(e instanceof Error ? e.message : "Não foi possível anotar."); } finally { setEnviando(false); }
  }

  const filtros = descricaoFiltros(a, ind, opcoes);
  const st = STATUS_ACAO[a.status];
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[2px]" onClick={onFechar}>
      <aside role="dialog" aria-modal="true" aria-label={a.titulo} onClick={e => e.stopPropagation()} className="flex h-full w-full max-w-2xl flex-col bg-slate-50 shadow-2xl">
        <header className="border-b border-slate-200 bg-white p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-[0.15em] text-blue-600">Plano de ação · {CATEGORIAS_PLANO[categoria].nome}</p>
              <h2 className="text-xl font-extrabold text-slate-900">{a.titulo}</h2>
              <div className="mt-1 flex flex-wrap gap-1.5"><Chip cor={st.cor} fundo={st.fundo}>{st.nome}</Chip>{atrasada(a, hoje) && <Chip cor="#b91c1c" fundo="#fef2f2"><CalendarClock size={13} />Prazo vencido</Chip>}</div>
            </div>
            <button onClick={onFechar} aria-label="Fechar" className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"><X size={20} /></button>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button onClick={onEditar} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-bold text-slate-700 hover:bg-slate-50"><Pencil size={14} />Editar</button>
            {confirmarExcluir ? (
              <span className="inline-flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-1 text-sm text-red-800">Excluir a ação e o histórico?
                <button onClick={() => void onExcluir()} className="rounded-md bg-red-600 px-2 py-0.5 font-bold text-white">Excluir</button>
                <button onClick={() => setConfirmarExcluir(false)} className="font-bold">Cancelar</button>
              </span>
            ) : <button onClick={() => setConfirmarExcluir(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-1.5 text-sm font-bold text-red-700 hover:bg-red-50"><Trash2 size={14} />Excluir</button>}
          </div>
        </header>
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          <Painel titulo="Resultado" subtitulo={ind ? `${ind.nome}${filtros ? ` · ${filtros}` : ""}. ${ind.descricao} (tela ${ind.tela})` : a.indicador} icone={Target}>
            {erro ? <p className="text-sm font-semibold text-red-600">{erro}</p> : !r || !ind ? <p className="flex items-center gap-2 text-sm text-slate-400"><Loader2 size={15} className="animate-spin" />Calculando…</p> : (
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-2xl bg-slate-50 p-3"><p className="text-xs font-bold text-slate-500">Antes · {dataBr(r.antes.inicio)} a {dataBr(r.antes.fim)}</p><p className="text-2xl font-extrabold tabular-nums text-slate-600">{formatarValor(r.antes.valor, ind.unidade)}</p><p className="text-[11px] text-slate-400">{r.antes.dias} dias com movimento</p></div>
                  <div className="rounded-2xl bg-blue-50 p-3"><p className="text-xs font-bold text-blue-700">Depois · {dataBr(r.depois.inicio)} a {dataBr(r.depois.fim)}</p><p className="text-2xl font-extrabold tabular-nums text-slate-900">{formatarValor(r.depois.valor, ind.unidade)}</p><p className="text-[11px] text-slate-400">{r.depois.dias} dias com movimento</p></div>
                  <div className="rounded-2xl bg-slate-50 p-3"><p className="text-xs font-bold text-slate-500">Variação ({ind.melhor === "menor" ? "menor é melhor" : "maior é melhor"})</p><p className="text-2xl font-extrabold tabular-nums text-slate-900">{formatarVariacao(r.variacao, ind.unidade)}</p><p className="text-[11px] text-slate-400">{r.variacaoPct !== null ? `${r.variacaoPct > 0 ? "+" : ""}${r.variacaoPct.toLocaleString("pt-BR")}% sobre o antes` : ""}</p></div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <ChipEfeito r={r} />
                  {r.meta && <Chip cor="#0f172a" fundo="#f1f5f9"><Target size={13} />Meta {formatarValor(r.meta.valor, ind.unidade)}: antes {r.meta.antes === null ? "—" : r.meta.antes ? "atingia" : "não atingia"} · depois {r.meta.depois === null ? "—" : r.meta.depois ? "atinge" : "não atinge"}</Chip>}
                </div>
                {r.depois.dias > 0 && r.depois.dias < Math.min(7, a.janela) && <p className="flex items-start gap-2 text-xs text-amber-700"><AlertTriangle size={14} className="mt-0.5 shrink-0" />Poucos dias depois da ação: o resultado ainda pode mudar bastante.</p>}
                {ind.aviso && <p className="flex items-start gap-2 text-xs text-amber-700"><AlertTriangle size={14} className="mt-0.5 shrink-0" />{ind.aviso}</p>}
                <GraficoSemanas r={r} ind={ind} altura={240} />
                <Legenda />
              </div>
            )}
          </Painel>

          <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 text-sm">
            <p><b className="text-slate-700">Responsável:</b> {a.responsavel ?? "—"} · <b className="text-slate-700">Início:</b> {dataBr(a.inicio)} · <b className="text-slate-700">Prazo:</b> {dataBr(a.prazo)}</p>
            {a.descricao && <p className="whitespace-pre-wrap text-slate-700">{a.descricao}</p>}
            {a.conclusao && <p className="whitespace-pre-wrap rounded-xl bg-emerald-50 p-3 text-emerald-900"><b>Conclusão:</b> {a.conclusao}</p>}
            <p className="text-xs text-slate-400">Criada por {a.criadoPor} em {dataHora(a.criadoEm)} · atualizada por {a.atualizadoPor} em {dataHora(a.atualizadoEm)}</p>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <h3 className="mb-3 flex items-center gap-2 font-bold text-slate-800"><MessageSquarePlus size={17} className="text-blue-600" />Acompanhamento</h3>
            <div className="mb-3 flex gap-2">
              <textarea value={nota} onChange={e => setNota(e.target.value)} rows={2} maxLength={4000} placeholder="O que foi feito, dificuldades, próximos passos…" className="flex-1 rounded-lg border border-slate-200 p-2 text-sm" />
              <button onClick={() => void anotar()} disabled={!nota.trim() || enviando} className="self-end rounded-xl bg-blue-600 px-3 py-2 text-sm font-bold text-white disabled:opacity-60">{enviando ? "…" : "Anotar"}</button>
            </div>
            {msg && <p className="mb-2 text-sm text-red-600">{msg}</p>}
            {andamento === null ? <p className="text-sm text-slate-400">Carregando…</p> : (
              <ol className="space-y-3 border-l-2 border-slate-100 pl-4">
                {andamento.map(h => (
                  <li key={h.id} className="text-sm">
                    <p className="text-xs text-slate-500"><b className="text-slate-700">{h.por}</b> · {dataHora(h.em)}</p>
                    {h.tipo === "criada" && <p className="text-slate-700">Ação registrada{h.status ? ` como ${STATUS_ACAO[h.status].nome.toLowerCase()}` : ""}.</p>}
                    {h.tipo === "status" && h.status && <p className="text-slate-700">Situação: <b>{STATUS_ACAO[h.status].nome}</b></p>}
                    {(h.tipo === "anotacao" || h.tipo === "alteracao") && h.texto && <p className="whitespace-pre-wrap text-slate-700">{h.texto}</p>}
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </aside>
    </div>
  );
}

const JANELAS = [7, 14, 30, 60, 90];

function FormAcao({ categoria, opcoes, acao, onFechar, onSalvo }: { categoria: CategoriaPlano; opcoes: Opcoes; acao: Acao | null; onFechar: () => void; onSalvo: (a: Acao) => void }) {
  const [f, setF] = useState(() => ({
    titulo: acao?.titulo ?? "", descricao: acao?.descricao ?? "", responsavel: acao?.responsavel ?? "",
    indicador: acao?.indicador ?? opcoes.indicadores[0]?.id ?? "", inicio: acao?.inicio ?? hojeIso(), prazo: acao?.prazo ?? "",
    janela: acao?.janela ?? 30, carencia: acao?.carencia ?? 0, meta: acao?.meta === null || acao?.meta === undefined ? "" : String(acao.meta),
    modalidade: acao?.filtros.modalidade ? String(acao.filtros.modalidade) : "", convenio: acao?.filtros.convenio ? String(acao.filtros.convenio) : "",
    parametro: acao?.filtros.parametro !== undefined ? String(acao.filtros.parametro) : "",
    status: acao?.status ?? ("planejada" as StatusAcao), conclusao: acao?.conclusao ?? "",
  }));
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [previa, setPrevia] = useState<Resultado | null>(null);
  const [calculando, setCalculando] = useState(false);
  const ind = opcoes.indicadores.find(i => i.id === f.indicador);
  const campo = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => { setF(x => ({ ...x, [k]: v })); setPrevia(null); };

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") onFechar(); };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [onFechar]);

  const corpo = () => ({
    titulo: f.titulo, descricao: f.descricao || null, responsavel: f.responsavel || null, indicador: f.indicador, inicio: f.inicio, prazo: f.prazo || null,
    janela: f.janela, carencia: f.carencia, meta: f.meta.trim() === "" ? null : Number(f.meta.replace(",", ".")),
    modalidade: f.modalidade ? Number(f.modalidade) : null, convenio: f.convenio ? Number(f.convenio) : null,
    parametro: f.parametro.trim() === "" ? null : Number(f.parametro.replace(",", ".")), status: f.status, conclusao: f.conclusao || null,
  });

  async function salvar() {
    setSalvando(true); setErro("");
    try {
      const j = await pedir<{ acao: Acao }>(api(categoria, acao ? `/${acao.id}` : ""), { method: acao ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo()) });
      onSalvo(j.acao);
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível salvar."); } finally { setSalvando(false); }
  }

  async function simular() {
    setCalculando(true); setErro("");
    try {
      const c = corpo();
      const qs = new URLSearchParams({ indicador: c.indicador, inicio: c.inicio, janela: String(c.janela), carencia: String(c.carencia) });
      if (c.meta !== null) qs.set("meta", String(c.meta));
      if (c.modalidade) qs.set("modalidade", String(c.modalidade));
      if (c.convenio) qs.set("convenio", String(c.convenio));
      if (c.parametro !== null) qs.set("parametro", String(c.parametro));
      setPrevia(await pedir<Resultado>(api(categoria, `/simular?${qs}`)));
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível calcular."); } finally { setCalculando(false); }
  }

  const rotulo = "block text-sm font-semibold text-slate-600";
  const entrada = "mt-1 h-9 w-full rounded-lg border border-slate-200 px-2 text-sm font-normal";
  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 backdrop-blur-[2px]" onClick={onFechar}>
      <div role="dialog" aria-modal="true" aria-label={acao ? "Editar ação" : "Nova ação"} onClick={e => e.stopPropagation()} className="my-8 w-full max-w-3xl rounded-3xl bg-white shadow-2xl">
        <header className="flex items-start justify-between border-b border-slate-200 p-5">
          <div><p className="text-xs font-bold uppercase tracking-[0.15em] text-blue-600">Plano de ação · {CATEGORIAS_PLANO[categoria].nome}</p><h2 className="text-xl font-extrabold text-slate-900">{acao ? "Editar ação" : "Nova ação"}</h2></div>
          <button onClick={onFechar} aria-label="Fechar" className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"><X size={20} /></button>
        </header>
        <div className="grid gap-4 p-5 md:grid-cols-2">
          <label className={`${rotulo} md:col-span-2`}>O que foi feito (título)
            <input value={f.titulo} onChange={e => campo("titulo", e.target.value)} maxLength={150} placeholder={CATEGORIAS_PLANO[categoria].exemplo.replace(/^Ex\.: /, "")} className={entrada} />
          </label>
          <label className={`${rotulo} md:col-span-2`}>Detalhes
            <textarea value={f.descricao} onChange={e => campo("descricao", e.target.value)} rows={3} maxLength={4000} placeholder="Por que, como e quem participa" className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-sm font-normal" />
          </label>
          <label className={rotulo}>Responsável<input value={f.responsavel} onChange={e => campo("responsavel", e.target.value)} maxLength={100} className={entrada} /></label>
          <label className={rotulo}>Situação
            <select value={f.status} onChange={e => campo("status", e.target.value as StatusAcao)} className={entrada}>{(Object.keys(STATUS_ACAO) as StatusAcao[]).map(s => <option key={s} value={s}>{STATUS_ACAO[s].nome}</option>)}</select>
          </label>

          <div className="space-y-3 rounded-2xl border border-blue-100 bg-blue-50/40 p-4 md:col-span-2">
            <p className="flex items-center gap-2 font-bold text-slate-800"><Target size={16} className="text-blue-600" />Como medir o resultado</p>
            <label className={rotulo}>Indicador que a ação deve mexer
              <select value={f.indicador} onChange={e => { const n = opcoes.indicadores.find(i => i.id === e.target.value); setF(x => ({ ...x, indicador: e.target.value, parametro: n?.parametro ? String(n.parametro.padrao) : "", meta: "" })); setPrevia(null); }} className={entrada}>
                {opcoes.indicadores.map(i => <option key={i.id} value={i.id}>{i.nome}</option>)}
              </select>
            </label>
            {ind && <p className="text-xs text-slate-500">{ind.descricao} Mesma regra da tela “{ind.tela}”. {ind.melhor === "menor" ? "Quanto menor, melhor." : "Quanto maior, melhor."}</p>}
            {ind?.aviso && <p className="flex items-start gap-2 text-xs text-amber-700"><AlertTriangle size={14} className="mt-0.5 shrink-0" />{ind.aviso}</p>}
            <div className="grid gap-3 md:grid-cols-3">
              {ind?.filtros.includes("modalidade") && <label className={rotulo}>Modalidade<select value={f.modalidade} onChange={e => campo("modalidade", e.target.value)} className={entrada}><option value="">Todas</option>{opcoes.modalidades.map(o => <option key={o.id} value={o.id}>{o.nome}</option>)}</select></label>}
              {ind?.filtros.includes("convenio") && <label className={rotulo}>Convênio<select value={f.convenio} onChange={e => campo("convenio", e.target.value)} className={entrada}><option value="">Todos</option>{opcoes.convenios.map(o => <option key={o.id} value={o.id}>{o.nome}</option>)}</select></label>}
              {ind?.parametro && <label className={rotulo}>{ind.parametro.nome}<input type="number" min={ind.parametro.min} max={ind.parametro.max} value={f.parametro} onChange={e => campo("parametro", e.target.value)} className={entrada} /></label>}
            </div>
            <div className="grid gap-3 md:grid-cols-4">
              <label className={rotulo}>Início da ação<input type="date" value={f.inicio} onChange={e => e.target.value && campo("inicio", e.target.value)} className={entrada} /></label>
              <label className={rotulo}>Prazo (opcional)<input type="date" value={f.prazo} min={f.inicio} onChange={e => campo("prazo", e.target.value)} className={entrada} /></label>
              <label className={rotulo}>Comparar (dias)<select value={f.janela} onChange={e => campo("janela", Number(e.target.value))} className={entrada}>{JANELAS.map(j => <option key={j} value={j}>{j} antes × {j} depois</option>)}</select></label>
              <label className={rotulo}>Carência (dias)<input type="number" min={0} max={90} value={f.carencia} onChange={e => campo("carencia", Math.max(0, Math.min(90, Number(e.target.value) || 0)))} className={entrada} /></label>
            </div>
            <p className="text-xs text-slate-500">Carência: dias para a ação começar a fazer efeito (ficam fora da comparação). Ex.: treinamento da equipe — 7 dias.</p>
            <div className="flex flex-wrap items-end gap-3">
              <label className={rotulo}>Meta (opcional){ind && <span className="font-normal text-slate-400"> em {ind.unidade === "por100" ? "por 100" : ind.unidade}</span>}
                <input inputMode="decimal" value={f.meta} onChange={e => campo("meta", e.target.value)} placeholder={ind?.melhor === "menor" ? "até quanto" : "pelo menos"} className={`${entrada} w-40`} />
              </label>
              <button type="button" onClick={() => void simular()} disabled={calculando || !f.indicador} className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60">
                {calculando ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}Ver prévia do resultado
              </button>
            </div>
            {previa && ind && (
              <div className="space-y-2 rounded-xl bg-white p-3">
                <p className="text-sm text-slate-700">Antes: <b>{formatarValor(previa.antes.valor, ind.unidade)}</b> · Depois: <b>{formatarValor(previa.depois.valor, ind.unidade)}</b> · {formatarVariacao(previa.variacao, ind.unidade)}</p>
                <ChipEfeito r={previa} />
                <GraficoSemanas r={previa} ind={ind} altura={120} compacto />
              </div>
            )}
          </div>

          {(f.status === "concluida" || f.conclusao) && (
            <label className={`${rotulo} md:col-span-2`}>Conclusão / lição aprendida
              <textarea value={f.conclusao} onChange={e => campo("conclusao", e.target.value)} rows={3} maxLength={4000} className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-sm font-normal" />
            </label>
          )}
        </div>
        <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 p-5">
          {erro && <p className="mr-auto flex items-center gap-2 text-sm font-semibold text-red-600"><AlertTriangle size={16} />{erro}</p>}
          <button onClick={onFechar} className="h-10 rounded-xl border border-slate-200 px-4 text-sm font-bold text-slate-700 hover:bg-slate-50">Cancelar</button>
          <button onClick={() => void salvar()} disabled={salvando || f.titulo.trim().length < 3} className="inline-flex h-10 items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-60">
            {salvando ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}Salvar ação
          </button>
        </footer>
      </div>
    </div>
  );
}
