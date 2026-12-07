"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowDownUp, CalendarRange, Clock3, Cpu, Gauge, Hourglass, ListOrdered, PauseCircle, RefreshCw, Route, Timer, X } from "lucide-react";
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { COR, CaixaTooltip, Kpi, Painel, Vazio, eixo, formatarData } from "@/components/dashboard/wait-charts";
import { AvisoCarregando } from "@/components/dashboard/carregando";
import {
  ROTULO_MOTIVO, analisar, duracaoPorProcedimento, duracaoTexto, etapas, hora, porHora, pronto,
  type MotivoParada, type RespostaMaquinas,
} from "@/lib/maquinas";

const PRESETS = [{ id: "7d", label: "7 dias", dias: 7 }, { id: "30d", label: "30 dias", dias: 30 }, { id: "90d", label: "90 dias", dias: 90 }];
const COR_MOTIVO: Record<MotivoParada, string> = { esperando: COR.critico, atrasado: COR.atencao, falta: "#a855f7", vazia: "#94a3b8", outro: "#cbd5e1" };
const MOTIVOS: MotivoParada[] = ["esperando", "atrasado", "falta", "vazia", "outro"];

function hojeIso(deslocamento = 0) {
  const d = new Date(); d.setDate(d.getDate() + deslocamento);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
const fmtN = (n: number) => n.toLocaleString("pt-BR");
const fmtP = (n: number | null) => (n === null ? "—" : `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);
const corPct = (p: number | null) => (p === null ? "#94a3b8" : p >= 80 ? COR.ok : p >= 60 ? COR.atencao : COR.critico);

export default function MaquinasPage() {
  const [preset, setPreset] = useState("30d");
  const [inicio, setInicio] = useState(hojeIso(-29));
  const [fim, setFim] = useState(hojeIso());
  const [dados, setDados] = useState<RespostaMaquinas | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [sala, setSala] = useState<number | null>(null);
  const [tolerancia, setTolerancia] = useState(15);
  const [limiar, setLimiar] = useState(15);
  const [filtroInv, setFiltroInv] = useState<"sem" | "com" | "todas">("sem");
  const [limiteInv, setLimiteInv] = useState(30);
  const [limiteParadas, setLimiteParadas] = useState(20);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const res = await fetch(`/api/backend/clinux/dashboard/maquinas?${new URLSearchParams({ inicio, fim })}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Não foi possível carregar os dados.");
      setDados(json); setErro("");
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível carregar os dados."); }
    finally { setCarregando(false); }
  }, [inicio, fim]);
  useEffect(() => { void carregar(); }, [carregar]);
  useEffect(() => { setLimiteInv(30); setLimiteParadas(20); }, [sala, filtroInv, tolerancia, limiar, inicio, fim]);

  const nomes = dados?.nomes;
  const todos = useMemo(() => dados?.exames ?? [], [dados]);
  const exames = useMemo(() => (sala === null ? todos : todos.filter(e => e.cdSala === sala)), [todos, sala]);
  const gradeTodas = useMemo(() => dados?.grade ?? [], [dados]);
  const grade = useMemo(() => (sala === null ? gradeTodas : gradeTodas.filter(g => g.cdSala === sala)), [gradeTodas, sala]);
  const analise = useMemo(() => analisar(exames, { tolerancia, limiarParada: limiar }, grade), [exames, tolerancia, limiar, grade]);
  const geral = useMemo(() => (sala === null ? analise : analisar(todos, { tolerancia, limiarParada: limiar }, gradeTodas)), [analise, todos, sala, tolerancia, limiar, gradeTodas]);
  const horas = useMemo(() => porHora(exames, tolerancia), [exames, tolerancia]);
  const fases = useMemo(() => etapas(exames.filter(e => e.inicio !== null)), [exames]);
  const duracoes = useMemo(() => duracaoPorProcedimento(exames, 5).slice(0, 15), [exames]);

  const s = analise.salas;
  const realizados = s.reduce((t, x) => t + x.realizados, 0);
  const faltas = s.reduce((t, x) => t + x.faltas, 0);
  const agendados = s.reduce((t, x) => t + x.agendados, 0);
  const noHorario = s.reduce((t, x) => t + x.noHorario, 0);
  const comAtraso = s.reduce((t, x) => t + x.medidos, 0);
  const pctNoHorario = comAtraso ? (noHorario / comAtraso) * 100 : null;
  const capacidade = s.reduce((t, x) => t + x.capacidade, 0);
  const comGrade = s.some(x => x.diasComGrade > 0);
  const capGradeTotal = s.reduce((t, x) => t + (x.preenchimento === null ? 0 : x.capacidade), 0);
  const preenchimento = capGradeTotal ? s.reduce((t, x) => t + (x.preenchimento === null ? 0 : (x.preenchimento * x.capacidade) / 100), 0) / capGradeTotal * 100 : null;
  const ocioso = s.reduce((t, x) => t + x.ociosoAbertura + x.ociosoFechamento, 0);
  const ocupacao = capacidade ? Math.min(100, (s.reduce((t, x) => t + x.minutosExame, 0) / capacidade) * 100) : null;
  const parado = MOTIVOS.reduce((o, m) => ({ ...o, [m]: s.reduce((t, x) => t + x.parado[m], 0) }), {} as Record<MotivoParada, number>);
  const paradoTotal = MOTIVOS.reduce((t, m) => t + parado[m], 0);
  const invSem = analise.inversoes.filter(i => !i.justificada);
  const invCom = analise.inversoes.filter(i => i.justificada);
  const listaInv = filtroInv === "sem" ? invSem : filtroInv === "com" ? invCom : analise.inversoes;
  const atrasoMedianoGeral = (() => { const v = horas.flatMap(h => (h.atrasoMediano === null ? [] : Array(h.exames).fill(h.atrasoMediano))); v.sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : null; })();

  const nomeSala = (id: number) => nomes?.salas[id] ?? `Sala ${id}`;
  const nomePac = (id: number | null) => (id === null ? "—" : nomes?.pacientes[id] || `Paciente ${id}`);
  const salasOpcoes = useMemo(() => geral.salas.map(x => ({ id: x.cdSala, nome: nomes?.salas[x.cdSala] ?? `Sala ${x.cdSala}` })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")), [geral, nomes]);

  return (
    <main className="p-4 md:p-8">
      <div className="mx-auto max-w-[1400px] space-y-6 pb-20">
        <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex items-center gap-4">
            <span className="system-icon flex h-14 w-14 items-center justify-center rounded-2xl"><Cpu size={28} /></span>
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-600">Operação</p>
              <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">Máquinas e agenda</h1>
              <p className="text-sm text-slate-500">Atraso da agenda, pacientes atendidos fora de ordem e máquina parada, por modalidade e sala.</p>
            </div>
          </div>
          <div className="flex items-center gap-3 text-sm text-slate-500">
            {dados && <span>Atualizado às {new Date(dados.atualizadoEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span>}
            <button onClick={() => void carregar()} disabled={carregando} className="flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60">
              <RefreshCw size={16} className={carregando ? "animate-spin" : ""} />Atualizar
            </button>
          </div>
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
            <input type="date" value={inicio} max={fim} onChange={e => { if (e.target.value) { setPreset("custom"); setInicio(e.target.value); } }} className="bg-transparent outline-none" />
            <span className="text-slate-400">até</span>
            <input type="date" value={fim} min={inicio} onChange={e => { if (e.target.value) { setPreset("custom"); setFim(e.target.value); } }} className="bg-transparent outline-none" />
          </label>
          <label className={`flex items-center gap-2 rounded-2xl border px-3 py-1.5 text-sm ${sala !== null ? "border-blue-300 bg-blue-50" : "border-slate-200"}`}>
            <Cpu size={16} className={sala !== null ? "text-blue-600" : "text-slate-400"} />
            <select value={sala ?? ""} onChange={e => setSala(e.target.value ? Number(e.target.value) : null)} aria-label="Filtrar por sala" className="bg-transparent font-semibold text-slate-700 outline-none">
              <option value="">Todas as salas</option>
              {salasOpcoes.map(o => <option key={o.id} value={o.id}>{o.nome}</option>)}
            </select>
            {sala !== null && <button onClick={() => setSala(null)} aria-label="Limpar sala" className="rounded-full p-0.5 text-blue-700 hover:bg-blue-100"><X size={14} /></button>}
          </label>
          <label className="flex items-center gap-2 rounded-2xl border border-slate-200 px-3 py-1.5 text-sm text-slate-600">
            Tolerância
            <select value={tolerancia} onChange={e => setTolerancia(Number(e.target.value))} className="bg-transparent font-semibold text-slate-700 outline-none">
              {[5, 10, 15, 20, 30].map(v => <option key={v} value={v}>{v} min</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2 rounded-2xl border border-slate-200 px-3 py-1.5 text-sm text-slate-600">
            Parada a partir de
            <select value={limiar} onChange={e => setLimiar(Number(e.target.value))} className="bg-transparent font-semibold text-slate-700 outline-none">
              {[5, 10, 15, 20, 30, 60].map(v => <option key={v} value={v}>{v} min</option>)}
            </select>
          </label>
        </section>

        {erro && <div className="flex items-center gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-700"><AlertTriangle size={18} />{erro}</div>}
        {dados?.erroGrade && <div className="flex items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm font-semibold text-amber-800"><AlertTriangle size={18} />{dados.erroGrade} A ocupação foi calculada do primeiro ao último exame de cada dia.</div>}
        <AvisoCarregando ativo={carregando} />

        {!dados && carregando ? <div className="h-[600px] animate-pulse rounded-3xl bg-slate-200/70" /> : dados && (
          <div className={`space-y-6 transition-opacity ${carregando ? "opacity-60" : ""}`}>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
              <Kpi titulo="Exames realizados" valor={fmtN(realizados)} icone={Cpu} variacao={null} detalhe={`${fmtN(faltas)} faltas de ${fmtN(agendados)} agendados (${fmtP(agendados ? (faltas / agendados) * 100 : null)})`} destaque={COR.primaria} />
              <Kpi titulo={`Iniciados no horário (até ${tolerancia} min)`} valor={fmtP(pctNoHorario)} icone={Clock3} variacao={null} detalhe="descontando paciente atrasado" destaque={corPct(pctNoHorario)} />
              <Kpi titulo="Atraso típico da agenda" valor={duracaoTexto(atrasoMedianoGeral)} icone={Hourglass} variacao={null} detalhe="entrada na sala − horário agendado (mediana)" destaque={COR.atencao} />
              <Kpi titulo="Fora de ordem sem justificativa" valor={fmtN(invSem.length)} icone={ArrowDownUp} variacao={null} detalhe={`${fmtN(invCom.length)} justificadas (paciente atrasado)`} destaque={invSem.length ? COR.critico : COR.ok} />
              <Kpi titulo="Ocupação das máquinas" valor={fmtP(ocupacao)} icone={Gauge} variacao={null}
                detalhe={comGrade ? `tempo de exame ÷ grade de horários · agenda preenchida ${fmtP(preenchimento)} · ${duracaoTexto(ocioso)} ociosa no começo/fim do dia` : "tempo de exame ÷ do primeiro ao último exame"} destaque={COR.secundaria} />
              <Kpi titulo="Parada com paciente esperando" valor={duracaoTexto(parado.esperando)} icone={PauseCircle} variacao={null} detalhe={`de ${duracaoTexto(paradoTotal)} parada (intervalos ≥ ${limiar} min)`} destaque={parado.esperando ? COR.critico : COR.ok} />
            </div>

            <Painel titulo="Por sala (máquina)" subtitulo="Clique numa sala para filtrar a tela. Aparelhos = exames que costumam acontecer ao mesmo tempo na sala (detectado pelos horários)." icone={Cpu}>
              {s.length ? (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[1280px] text-sm">
                    <thead><tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                      <th className="py-2 pr-3">Sala</th><th className="py-2 pr-3 text-center">Aparelhos</th><th className="py-2 pr-3 text-right">Realizados</th><th className="py-2 pr-3 text-right">Faltas</th>
                      <th className="py-2 pr-3 text-center">No horário</th><th className="py-2 pr-3 text-right">Atraso típico</th><th className="py-2 pr-3 text-right">Abertura</th>
                      <th className="py-2 pr-3 text-right" title="Tempo de exame ÷ capacidade da grade de horários">Ocupação</th><th className="py-2 pr-3 text-right" title="Vagas agendadas ÷ grade de horários">Agenda</th><th className="py-2 pr-3 text-right" title="Máquina sem exame entre a abertura da grade e o primeiro exame, e entre o último exame e o fim da grade">Ociosa início · fim</th><th className="w-[16%] py-2 pr-3">Parada</th><th className="py-2 pr-3 text-center">Fora de ordem</th><th className="py-2 text-right">Exame × vaga</th>
                    </tr></thead>
                    <tbody>
                      {s.map(x => (
                        <tr key={x.cdSala} onClick={() => setSala(v => (v === x.cdSala ? null : x.cdSala))} className={`cursor-pointer border-b border-slate-100 transition hover:bg-slate-50 ${sala === x.cdSala ? "bg-blue-50" : ""}`}>
                          <td className="py-2.5 pr-3 font-semibold text-slate-800">{nomeSala(x.cdSala)}<span className="block text-xs font-normal text-slate-400">{x.dias} dias</span></td>
                          <td className="py-2.5 pr-3 text-center tabular-nums">{x.aparelhos}</td>
                          <td className="py-2.5 pr-3 text-right tabular-nums">{fmtN(x.realizados)}</td>
                          <td className="py-2.5 pr-3 text-right tabular-nums text-slate-500">{fmtN(x.faltas)}</td>
                          <td className="py-2.5 pr-3 text-center"><span className="inline-flex min-w-14 justify-center rounded-full px-2 py-0.5 text-xs font-bold text-white" style={{ background: corPct(x.pctNoHorario) }}>{fmtP(x.pctNoHorario)}</span></td>
                          <td className="py-2.5 pr-3 text-right tabular-nums">{duracaoTexto(x.atrasoMediano)}</td>
                          <td className="py-2.5 pr-3 text-right tabular-nums" title="Atraso médio do primeiro exame do dia (descontando o paciente atrasado)">{duracaoTexto(x.aberturaMedia)}</td>
                          <td className="py-2.5 pr-3 text-right tabular-nums">{fmtP(x.ocupacao)}</td>
                          <td className="py-2.5 pr-3 text-right tabular-nums">{fmtP(x.preenchimento)}{x.diasGradeSemExame > 0 && <span className="block text-xs text-slate-400">{x.diasGradeSemExame} dia(s) sem exame</span>}</td>
                          <td className="py-2.5 pr-3 text-right tabular-nums text-slate-600">{x.diasComGrade ? <>{duracaoTexto(x.ociosoAbertura / Math.max(1, x.diasComGrade - x.diasGradeSemExame))} · {duracaoTexto(x.ociosoFechamento / Math.max(1, x.diasComGrade - x.diasGradeSemExame))}<span className="block text-xs text-slate-400">por dia</span></> : "—"}</td>
                          <td className="py-2.5 pr-3">
                            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100" title={MOTIVOS.map(m => `${ROTULO_MOTIVO[m]}: ${duracaoTexto(x.parado[m])}`).join(" · ")}>
                              {MOTIVOS.map(m => <span key={m} style={{ width: `${x.paradoTotal ? (x.parado[m] / x.paradoTotal) * 100 : 0}%`, background: COR_MOTIVO[m] }} />)}
                            </div>
                            <span className="text-xs text-slate-500">{duracaoTexto(x.paradoTotal)}{x.parado.esperando ? <> · <b className="text-red-600">{duracaoTexto(x.parado.esperando)} c/ paciente esperando</b></> : ""}</span>
                          </td>
                          <td className="py-2.5 pr-3 text-center tabular-nums"><b className={x.inversoes ? "text-red-600" : "text-slate-400"}>{fmtN(x.inversoes)}</b><span className="text-xs text-slate-400"> / {fmtN(x.inversoesJustificadas)} just.</span></td>
                          <td className={`py-2.5 text-right tabular-nums ${x.duracaoMedia !== null && x.vagaMedia !== null && x.duracaoMedia > x.vagaMedia + 2 ? "font-semibold text-red-600" : ""}`}>{duracaoTexto(x.duracaoMedia)} <span className="text-slate-400">/ {duracaoTexto(x.vagaMedia)}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="mt-2 text-xs text-slate-400">Atraso típico = mediana de (entrada na sala − horário agendado). Abertura = quanto o primeiro exame do dia começou depois do horário. Exame × vaga = duração média na sala / tamanho médio da vaga da agenda. Ocupação e agenda usam a grade de horários do Clinux (feriados fora); sem grade no dia, do primeiro ao último exame.</p>
                </div>
              ) : <Vazio altura={160} />}
            </Painel>

            <div className="grid gap-6 lg:grid-cols-3">
              <Painel titulo="Atraso ao longo do dia" subtitulo="Pela hora agendada. Mostra se o atraso acumula durante o dia." icone={Timer} className="lg:col-span-2">
                {horas.length ? (
                  <div className="h-[300px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={horas} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                        <CartesianGrid stroke={COR.grade} vertical={false} />
                        <XAxis dataKey="rotulo" tick={eixo} tickLine={false} axisLine={false} />
                        <YAxis yAxisId="q" tick={eixo} tickLine={false} axisLine={false} allowDecimals={false} />
                        <YAxis yAxisId="m" orientation="right" tick={eixo} tickLine={false} axisLine={false} unit=" min" />
                        <Tooltip content={({ active, payload, label }) => active && payload?.length ? (() => {
                          const p = payload[0].payload as (typeof horas)[number];
                          return <CaixaTooltip titulo={String(label)} linhas={[
                            { cor: "#cbd5e1", rotulo: "Exames", valor: fmtN(p.exames) },
                            { cor: COR.atencao, rotulo: "Atraso típico da agenda", valor: duracaoTexto(p.atrasoMediano) },
                            { cor: COR.critico, rotulo: "Atraso da clínica (média)", valor: duracaoTexto(p.atrasoClinica) },
                            { cor: COR.secundaria, rotulo: "Atraso do paciente (média)", valor: duracaoTexto(p.atrasoPaciente) },
                            { cor: COR.ok, rotulo: "No horário", valor: fmtP(p.pctNoHorario) },
                          ]} />;
                        })() : null} />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Bar yAxisId="q" dataKey="exames" name="Exames" fill="#e2e8f0" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
                        <Line yAxisId="m" dataKey="atrasoMediano" name="Atraso típico da agenda" stroke={COR.atencao} strokeWidth={3} dot={{ r: 3 }} connectNulls isAnimationActive={false} />
                        <Line yAxisId="m" dataKey="atrasoClinica" name="Atraso da clínica" stroke={COR.critico} strokeWidth={2} dot={{ r: 2 }} connectNulls isAnimationActive={false} />
                        <Line yAxisId="m" dataKey="atrasoPaciente" name="Atraso do paciente" stroke={COR.secundaria} strokeWidth={2} strokeDasharray="5 4" dot={{ r: 2 }} connectNulls isAnimationActive={false} />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                ) : <Vazio altura={300} />}
              </Painel>

              <Painel titulo="Onde o paciente passa o tempo" subtitulo="Tempo típico (mediana) de cada etapa." icone={Route}>
                {fases.some(f => f.n) ? (
                  <div className="space-y-3 py-1">
                    {(() => { const max = Math.max(1, ...fases.map(f => f.mediana ?? 0)); return fases.map(f => (
                      <div key={f.id}>
                        <div className="mb-1 flex justify-between text-sm"><span className="font-semibold text-slate-700">{f.rotulo}</span><span className="tabular-nums text-slate-600">{duracaoTexto(f.mediana)}</span></div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full" style={{ width: `${((f.mediana ?? 0) / max) * 100}%`, background: f.id === "exame" ? COR.primaria : COR.atencao }} /></div>
                      </div>
                    )); })()}
                    <p className="text-xs text-slate-400">Preparo = Ent. Preparo (sala00); Sala = Ent. Sala (sala01) a Saída Sala (sala02).</p>
                  </div>
                ) : <Vazio altura={200} />}
              </Painel>
            </div>

            <Painel titulo="Pacientes atendidos fora de ordem" subtitulo="Paciente agendado depois entrou na sala antes. Sem justificativa = quem foi passado para trás já estava pronto (com ficha). Em sala com vários aparelhos, compara dentro do mesmo médico." icone={ListOrdered}
              acao={<div className="flex rounded-xl bg-slate-100 p-1 text-sm">{([["sem", `Sem justificativa (${invSem.length})`], ["com", `Justificadas (${invCom.length})`], ["todas", "Todas"]] as const).map(([v, r]) => (
                <button key={v} onClick={() => setFiltroInv(v)} className={`rounded-lg px-3 py-1.5 font-semibold ${filtroInv === v ? "bg-white text-slate-900 shadow" : "text-slate-500"}`}>{r}</button>))}</div>}>
              {listaInv.length ? (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[900px] text-sm">
                    <thead><tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                      <th className="py-2 pr-3">Dia</th><th className="py-2 pr-3">Sala</th><th className="py-2 pr-3">Passado para trás</th><th className="py-2 pr-3">Agendado · pronto · entrou</th><th className="py-2 pr-3">Quem passou na frente</th><th className="py-2 text-right">Esperou a mais</th>
                    </tr></thead>
                    <tbody>
                      {listaInv.slice(0, limiteInv).map(i => (
                        <tr key={`${i.furado.id}`} className="border-b border-slate-100 align-top">
                          <td className="py-2.5 pr-3 whitespace-nowrap">{formatarData(i.data, true)}</td>
                          <td className="py-2.5 pr-3">{nomeSala(i.cdSala)}{i.furado.cdMedico !== null && nomes?.medicos[i.furado.cdMedico] && <span className="block text-xs text-slate-400">{nomes.medicos[i.furado.cdMedico]}</span>}</td>
                          <td className="py-2.5 pr-3 font-semibold text-slate-800">{nomePac(i.furado.cdPaciente)}{i.justificada && <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-700">chegou atrasado</span>}</td>
                          <td className="py-2.5 pr-3 tabular-nums whitespace-nowrap">{hora(i.furado.agendado)} · {hora(pronto(i.furado))} · <b>{hora(i.furado.inicio)}</b></td>
                          <td className="py-2.5 pr-3">{i.passaram.slice(0, 3).map(b => <span key={b.id} className="block">{nomePac(b.cdPaciente)} <span className="tabular-nums text-slate-500">(agend. {hora(b.agendado)}, entrou {hora(b.inicio)})</span></span>)}{i.passaram.length > 3 && <span className="text-xs text-slate-400">+{i.passaram.length - 3}</span>}</td>
                          <td className="py-2.5 text-right font-semibold tabular-nums text-red-600">{duracaoTexto(i.minutos)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {listaInv.length > limiteInv && <button onClick={() => setLimiteInv(l => l + 30)} className="mt-3 w-full rounded-xl border border-slate-200 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Mostrar mais ({fmtN(listaInv.length - limiteInv)})</button>}
                </div>
              ) : <Vazio altura={140} />}
            </Painel>

            <div className="grid gap-6 lg:grid-cols-3">
              <Painel titulo="Máquina parada" subtitulo={`Intervalos de ${limiar} min ou mais sem nenhum exame na sala, pelo motivo provável.`} icone={PauseCircle}>
                {paradoTotal ? (
                  <div className="space-y-3 py-1">
                    {MOTIVOS.map(m => (
                      <div key={m}>
                        <div className="mb-1 flex justify-between text-sm"><span className="flex items-center gap-2 font-semibold text-slate-700"><span className="h-2.5 w-2.5 rounded-full" style={{ background: COR_MOTIVO[m] }} />{ROTULO_MOTIVO[m]}</span><span className="tabular-nums text-slate-600">{duracaoTexto(parado[m])}</span></div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full" style={{ width: `${(parado[m] / paradoTotal) * 100}%`, background: COR_MOTIVO[m] }} /></div>
                      </div>
                    ))}
                    <p className="text-xs text-slate-400"><b>Paciente esperando</b> = alguém já estava pronto e no horário, e a máquina ficou parada. É o tempo que dá para recuperar.</p>
                  </div>
                ) : <Vazio altura={200} />}
              </Painel>
              <Painel titulo="Maiores paradas" subtitulo="As mais longas do período." icone={PauseCircle} className="lg:col-span-2">
                {analise.paradas.length ? (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[640px] text-sm">
                      <thead><tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500"><th className="py-2 pr-3">Dia</th><th className="py-2 pr-3">Sala</th><th className="py-2 pr-3">Das · às</th><th className="py-2 pr-3 text-right">Tempo</th><th className="py-2 pr-3">Motivo</th><th className="py-2">Paciente</th></tr></thead>
                      <tbody>
                        {analise.paradas.slice(0, limiteParadas).map(p => (
                          <tr key={`${p.data}-${p.cdSala}-${p.inicio}`} className="border-b border-slate-100">
                            <td className="py-2 pr-3 whitespace-nowrap">{formatarData(p.data, true)}</td>
                            <td className="py-2 pr-3">{nomeSala(p.cdSala)}</td>
                            <td className="py-2 pr-3 tabular-nums">{hora(p.inicio)} · {hora(p.fim)}</td>
                            <td className="py-2 pr-3 text-right font-semibold tabular-nums">{duracaoTexto(p.minutos)}</td>
                            <td className="py-2 pr-3"><span className="rounded-full px-2 py-0.5 text-xs font-bold text-white" style={{ background: COR_MOTIVO[p.motivo] }}>{ROTULO_MOTIVO[p.motivo]}</span></td>
                            <td className="py-2 text-slate-600">{p.cdPaciente !== null ? nomePac(p.cdPaciente) : "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {analise.paradas.length > limiteParadas && <button onClick={() => setLimiteParadas(l => l + 20)} className="mt-3 w-full rounded-xl border border-slate-200 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Mostrar mais ({fmtN(analise.paradas.length - limiteParadas)})</button>}
                  </div>
                ) : <Vazio altura={160} />}
              </Painel>
            </div>

            <Painel titulo="Duração do exame × vaga da agenda" subtitulo="Por procedimento (os 15 mais feitos). Se o exame costuma durar mais que a vaga, a agenda atrasa sozinha." icone={Timer}>
              {duracoes.length ? (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-sm">
                    <thead><tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500"><th className="py-2 pr-3">Procedimento</th><th className="py-2 pr-3 text-right">Exames</th><th className="py-2 pr-3 text-right">Duração típica</th><th className="py-2 pr-3 text-right">Vaga típica</th><th className="py-2 text-right">Passam da vaga (+5 min)</th></tr></thead>
                    <tbody>
                      {duracoes.map(d => (
                        <tr key={d.cdProcedimento} className="border-b border-slate-100">
                          <td className="py-2 pr-3 font-semibold text-slate-800">{nomes?.procedimentos[d.cdProcedimento] ?? d.cdProcedimento}</td>
                          <td className="py-2 pr-3 text-right tabular-nums">{fmtN(d.exames)}</td>
                          <td className={`py-2 pr-3 text-right tabular-nums ${d.duracaoMediana !== null && d.vagaMediana !== null && d.duracaoMediana > d.vagaMediana ? "font-semibold text-red-600" : ""}`}>{duracaoTexto(d.duracaoMediana)}</td>
                          <td className="py-2 pr-3 text-right tabular-nums">{duracaoTexto(d.vagaMediana)}</td>
                          <td className="py-2 text-right tabular-nums">{fmtP(d.pctAcimaVaga)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <Vazio altura={160} />}
            </Painel>
          </div>
        )}
      </div>
    </main>
  );
}
