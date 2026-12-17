"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarRange, CheckCircle2, Clock3, Gauge, RefreshCw, ShieldCheck, Siren, Timer, Wallet } from "lucide-react";
import { Area, Bar, CartesianGrid, ComposedChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import Pictograma from "@/components/equipamentos/Pictograma";
import { SeloSituacao } from "@/components/equipamentos/comum";
import { COR, Kpi, Painel, eixo } from "@/components/dashboard/wait-charts";
import { AvisoCarregando } from "@/components/dashboard/carregando";
import { TIPOS, disponibilidade, disponibilidadePorDia, duracaoTexto, type Chamado, type Equipamento } from "@/lib/equipamentos";

const PRESETS = [{ id: "30", label: "30 dias", dias: 30 }, { id: "90", label: "90 dias", dias: 90 }, { id: "365", label: "12 meses", dias: 365 }];
const METAS = [95, 97, 98, 99];
const hojeIso = (desloc = 0) => { const d = new Date(); d.setDate(d.getDate() + desloc); return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d); };
const pct = (n: number | null) => (n === null ? "—" : `${n.toLocaleString("pt-BR", { minimumFractionDigits: n === 100 ? 0 : 1, maximumFractionDigits: 2 })}%`);
const R$ = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: n >= 1000 ? 0 : 2 });
const horas = (h: number | null) => (h === null ? "—" : h >= 48 ? `${(h / 24).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} dias` : `${h.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} h`);

export default function DisponibilidadePage() {
  const [preset, setPreset] = useState("30");
  const [inicio, setInicio] = useState(hojeIso(-29));
  const [fim, setFim] = useState(hojeIso());
  const [meta, setMeta] = useState(98);
  const [dados, setDados] = useState<{ equipamentos: Equipamento[]; chamados: Chamado[]; agora: string } | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const res = await fetch(`/api/backend/clinux/equipamentos/disponibilidade?${new URLSearchParams({ inicio, fim })}`, { cache: "no-store" });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? "Não foi possível carregar a disponibilidade.");
      setDados(j); setErro("");
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível carregar a disponibilidade."); }
    finally { setCarregando(false); }
  }, [inicio, fim]);
  useEffect(() => { void carregar(); }, [carregar]);

  const agora = dados ? Date.parse(dados.agora) : Date.now();
  const r = useMemo(() => (dados ? disponibilidade(dados.equipamentos, dados.chamados, inicio, fim, agora) : null), [dados, inicio, fim, agora]);
  const dias = useMemo(() => (dados ? disponibilidadePorDia(dados.equipamentos, dados.chamados, inicio, fim, agora) : []), [dados, inicio, fim, agora]);
  const cor = (p: number) => (p >= meta ? COR.ok : p >= meta - 3 ? COR.atencao : COR.critico);
  const mttr = useMemo(() => {
    const l = r?.linhas.filter(x => x.mttrHoras !== null) ?? [];
    return l.length ? Math.round((l.reduce((s, x) => s + x.mttrHoras! * x.falhas, 0) / l.reduce((s, x) => s + x.falhas, 0)) * 10) / 10 : null;
  }, [r]);
  const ativos = r?.linhas.length ?? 0;
  const minimo = Math.max(0, Math.min(meta - 5, ...dias.map(d => d.disponibilidade ?? 100)) - 1);

  return (
    <main className="p-4 md:p-8">
      <AvisoCarregando ativo={carregando} mensagem="Calculando a disponibilidade…" />
      <div className="mx-auto max-w-[1400px] space-y-6 pb-20">
        <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex items-center gap-4">
            <span className="system-icon flex h-14 w-14 items-center justify-center rounded-2xl"><ShieldCheck size={28} /></span>
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-600">Equipamentos</p>
              <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">Disponibilidade dos equipamentos</h1>
              <p className="text-sm text-slate-500">Medida pelos chamados: tempo do período sem chamado com o equipamento parado. Sem chamado, 100%. Conta as 24 horas do dia.</p>
            </div>
          </div>
          <button onClick={() => void carregar()} disabled={carregando} className="flex h-10 items-center gap-2 self-start rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 lg:self-auto">
            <RefreshCw size={16} className={carregando ? "animate-spin" : ""} />Atualizar
          </button>
        </header>

        <section className="flex flex-wrap items-center gap-2 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex rounded-2xl bg-slate-100 p-1">
            {PRESETS.map(p => (
              <button key={p.id} onClick={() => { setPreset(p.id); setInicio(hojeIso(-(p.dias - 1))); setFim(hojeIso()); }}
                className={`rounded-xl px-4 py-2 text-sm font-bold transition ${preset === p.id ? "bg-blue-600 text-white shadow" : "text-slate-600 hover:text-slate-900"}`}>{p.label}</button>
            ))}
          </div>
          <label className="flex items-center gap-2 rounded-2xl border border-slate-200 px-3 py-1.5 text-sm">
            <CalendarRange size={16} className="text-slate-400" />
            <input type="date" value={inicio} max={fim} onChange={e => { if (e.target.value) { setPreset(""); setInicio(e.target.value); } }} className="bg-transparent outline-none" />
            <span className="text-slate-400">até</span>
            <input type="date" value={fim} min={inicio} onChange={e => { if (e.target.value) { setPreset(""); setFim(e.target.value); } }} className="bg-transparent outline-none" />
          </label>
          <label className="flex items-center gap-2 rounded-2xl border border-slate-200 px-3 py-2 text-sm text-slate-600">
            Meta
            <select value={meta} onChange={e => setMeta(Number(e.target.value))} className="bg-transparent font-semibold text-slate-700 outline-none">
              {METAS.map(m => <option key={m} value={m}>{m}%</option>)}
            </select>
          </label>
        </section>

        {erro && <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{erro}</p>}
        {r && !ativos && <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-800">Nenhum equipamento ativo cadastrado. Cadastre-os na tela Equipamentos.</p>}

        {r && ativos > 0 && (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
              <Kpi titulo="Disponibilidade geral" valor={pct(r.geral)} icone={Gauge} variacao={null} detalhe={`média dos ${ativos} equipamentos ativos · meta ${meta}%`} destaque={r.geral !== null ? cor(r.geral) : COR.primaria} />
              <Kpi titulo="Equipamentos a 100%" valor={`${r.cemPorCento} de ${ativos}`} icone={CheckCircle2} variacao={null} detalhe="sem nenhuma parada no período" destaque={COR.ok} />
              <Kpi titulo="Tempo parado" valor={duracaoTexto(r.paradoMs)} icone={Clock3} variacao={null} detalhe="soma de todos os equipamentos" destaque={COR.atencao} />
              <Kpi titulo="Chamados" valor={r.chamados.toLocaleString("pt-BR")} icone={Siren} variacao={null} detalhe={`${r.falhas} falhas · ${r.chamados - r.falhas} manutenções`} destaque={COR.primaria} />
              <Kpi titulo="MTTR" valor={horas(mttr)} icone={Timer} variacao={null} detalhe="tempo médio para reparar uma falha" destaque={COR.secundaria} />
              <Kpi titulo="Custo" valor={R$(r.custo)} icone={Wallet} variacao={null} detalhe="soma dos custos das OS" destaque={COR.secundaria} />
            </div>

            <Painel titulo="Evolução diária" subtitulo="Disponibilidade média por dia (área) e quantos equipamentos tiveram parada no dia (barras)." icone={Gauge}>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={dias} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke={COR.grade} />
                    <XAxis dataKey="dia" tick={eixo} tickLine={false} axisLine={false} minTickGap={24} tickFormatter={(d: string) => d.slice(8, 10) + "/" + d.slice(5, 7)} />
                    <YAxis yAxisId="p" domain={[Math.floor(minimo), 100]} tick={eixo} tickLine={false} axisLine={false} width={44} tickFormatter={(n: number) => `${n}%`} />
                    <YAxis yAxisId="q" orientation="right" allowDecimals={false} tick={eixo} tickLine={false} axisLine={false} width={28} />
                    <Tooltip formatter={(v: number, nome: string) => (nome === "disponibilidade" ? [pct(v), "Disponibilidade"] : [v, "Equipamentos com parada"])} labelFormatter={(d: string) => d.split("-").reverse().join("/")} />
                    <ReferenceLine yAxisId="p" y={meta} stroke={COR.ok} strokeDasharray="4 4" label={{ value: `meta ${meta}%`, position: "insideTopLeft", fontSize: 11, fill: COR.ok }} />
                    <Bar yAxisId="q" dataKey="parados" fill="#fecaca" radius={[4, 4, 0, 0]} maxBarSize={18} />
                    <Area yAxisId="p" dataKey="disponibilidade" type="monotone" stroke={COR.primaria} fill={COR.primaria} fillOpacity={0.12} strokeWidth={2} connectNulls />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </Painel>

            <Painel titulo="Por equipamento" subtitulo="Do menos ao mais disponível. MTBF = tempo médio entre falhas; MTTR = tempo médio de reparo." icone={ShieldCheck}>
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {r.linhas.map(l => (
                  <article key={l.equipamento.id} className="rounded-2xl border border-slate-200 p-4">
                    <div className="flex items-start gap-3">
                      <Pictograma tipo={l.equipamento.tipo} situacao={l.equipamento.situacao} tamanho={56} className="shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="truncate font-extrabold text-slate-900" title={l.equipamento.nome}>{l.equipamento.nome}</p>
                          <SeloSituacao situacao={l.equipamento.situacao} />
                        </div>
                        <p className="text-xs text-slate-500">{TIPOS[l.equipamento.tipo].nome}{l.equipamento.sala ? ` · ${l.equipamento.sala}` : ""}</p>
                      </div>
                    </div>
                    <div className="mt-3 flex items-end justify-between">
                      <p className="text-3xl font-extrabold tabular-nums" style={{ color: cor(l.disponibilidade) }}>{pct(l.disponibilidade)}</p>
                      <p className="text-right text-xs text-slate-500">{l.paradoMs ? <>parado <b className="text-slate-700">{duracaoTexto(l.paradoMs)}</b></> : "sem paradas"}</p>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full" style={{ width: `${l.disponibilidade}%`, background: cor(l.disponibilidade) }} />
                    </div>
                    <dl className="mt-3 grid grid-cols-4 gap-2 text-center text-xs">
                      <div><dt className="text-slate-400">Chamados</dt><dd className="font-bold text-slate-800">{l.chamados}</dd></div>
                      <div><dt className="text-slate-400">MTTR</dt><dd className="font-bold text-slate-800">{horas(l.mttrHoras)}</dd></div>
                      <div><dt className="text-slate-400">MTBF</dt><dd className="font-bold text-slate-800">{horas(l.mtbfHoras)}</dd></div>
                      <div><dt className="text-slate-400">Custo</dt><dd className="font-bold text-slate-800">{l.custo ? R$(l.custo) : "—"}</dd></div>
                    </dl>
                  </article>
                ))}
              </div>
            </Painel>
            <p className="text-xs text-slate-400">Entram só os equipamentos ativos. Contam os chamados marcados como “equipamento parado”, do início ao fim da parada (aberto conta até agora), sem contar duas vezes chamados sobrepostos. Chamados cancelados ficam fora. Disponibilidade geral = média simples dos equipamentos.</p>
          </>
        )}
      </div>
    </main>
  );
}
