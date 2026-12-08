"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import { AlertTriangle, CalendarRange, ChevronDown, ChevronRight, Download, FileCheck2, HandCoins, Hourglass, RefreshCw, Search, Stethoscope, TrendingUp, X } from "lucide-react";
import { COR, Kpi, Painel } from "@/components/dashboard/wait-charts";
import { Alternador } from "@/components/dashboard/laudos-charts";
import { AvisoCarregando } from "@/components/dashboard/carregando";
import { GraficoMensal, RankingBarras } from "@/components/dashboard/diretoria-charts";
import { formatarReais, rotuloMes } from "@/lib/diretoria";
import { agrupar, totais, type ExameRepasse, type Grupo, type RespostaProdutividade } from "@/lib/repasse";

const R = (n: number) => formatarReais(n);
const RC = (n: number) => formatarReais(n, true);
const fmtN = (n: number) => Math.round(n).toLocaleString("pt-BR");
const fmtP = (n: number | null) => (n === null ? "—" : `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);
const data = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "—");
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
type Preset = "mes" | "anterior" | "3m" | "ano";
function periodo(p: Preset): [string, string] {
  const h = new Date();
  if (p === "mes") return [iso(new Date(h.getFullYear(), h.getMonth(), 1)), iso(h)];
  if (p === "anterior") return [iso(new Date(h.getFullYear(), h.getMonth() - 1, 1)), iso(new Date(h.getFullYear(), h.getMonth(), 0))];
  if (p === "3m") return [iso(new Date(h.getFullYear(), h.getMonth() - 2, 1)), iso(h)];
  return [`${h.getFullYear()}-01-01`, iso(h)];
}
type Opcao = { id: number; nome: string };

export default function ProdutividadeRepasse() {
  const [preset, setPreset] = useState<Preset>("mes");
  const [[inicio, fim], setPeriodo] = useState<[string, string]>(() => periodo("mes"));
  const [medico, setMedico] = useState<number | null>(null);
  const [modalidade, setModalidade] = useState<number | null>(null);
  const [opcoes, setOpcoes] = useState<{ medicos: Opcao[]; modalidades: Opcao[] } | null>(null);
  const [dados, setDados] = useState<RespostaProdutividade | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [forcar, setForcar] = useState(0);
  const [por, setPor] = useState<"medico" | "modalidade">("medico");
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  const [busca, setBusca] = useState("");
  const [detalhe, setDetalhe] = useState<{ medico: number; modalidade: number | null } | null>(null);

  useEffect(() => { fetch("/api/backend/clinux/repasse/opcoes", { cache: "no-store" }).then(r => r.json()).then(j => { if (j.medicos) setOpcoes(j); }).catch(() => undefined); }, []);
  useEffect(() => {
    let vivo = true;
    setCarregando(true);
    const qs = new URLSearchParams({ inicio, fim, ...(medico ? { medico: String(medico) } : {}), ...(modalidade ? { modalidade: String(modalidade) } : {}), ...(forcar ? { atualizar: "1" } : {}) });
    fetch(`/api/backend/clinux/repasse/produtividade?${qs}`, { cache: "no-store" }).then(async r => {
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Não foi possível carregar os dados.");
      if (vivo) { setDados(j); setErro(""); }
    }).catch(e => { if (vivo) setErro(e instanceof Error ? e.message : "Erro"); }).finally(() => { if (vivo) setCarregando(false); });
    return () => { vivo = false; };
  }, [inicio, fim, medico, modalidade, forcar]);

  const nomeMed = (id: number | null) => (id === null ? "—" : dados?.nomes.medicos[id]?.nome ?? `Médico ${id}`);
  const nomeMod = (id: number | null) => (id === null ? "Sem modalidade" : dados?.nomes.modalidades[id] ?? `Modalidade ${id}`);
  const nomeGrupo = (g: Grupo, nivel: "pai" | "filho") => ((por === "medico") === (nivel === "pai") ? nomeMed(g.medico) : nomeMod(g.modalidade));

  const grupos = useMemo(() => (dados ? agrupar(dados, por) : []), [dados, por]);
  const t = useMemo(() => totais(grupos), [grupos]);
  const lista = useMemo(() => {
    const b = busca.trim().toLowerCase();
    return b ? grupos.filter(g => nomeGrupo(g, "pai").toLowerCase().includes(b) || g.filhos.some(f => nomeGrupo(f, "filho").toLowerCase().includes(b))) : grupos;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grupos, busca]);
  const mensal = useMemo(() => {
    const m = new Map<string, { exames: number; repasse: number }>();
    for (const x of dados?.mensal ?? []) { const g = m.get(x.mes) ?? { exames: 0, repasse: 0 }; g.exames += x.exames; g.repasse += x.repasse; m.set(x.mes, g); }
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [dados]);

  const alternar = (k: string) => setAbertos(s => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  function exportar() {
    const cab = ["Médico", "CRM", "Modalidade", "Exames", "Finalizados", "Produção", "Repasse calculado", "% repasse", "Repasse por exame", "Exames sem repasse", "Previsão", "Total estimado", "Lançados para pagamento"];
    const linhas: string[][] = [];
    for (const g of grupos) for (const f of g.filhos) {
      const med = por === "medico" ? g.medico : f.medico, mod = por === "medico" ? f.modalidade : g.modalidade;
      linhas.push([nomeMed(med), med !== null ? dados?.nomes.medicos[med]?.crm ?? "" : "", nomeMod(mod), String(f.exames), String(f.finalizados), f.producao.toFixed(2), f.repasse.toFixed(2), f.pctRepasse === null ? "" : String(f.pctRepasse), f.porExame === null ? "" : f.porExame.toFixed(2), String(f.pendentes), f.previsao.toFixed(2), f.total.toFixed(2), String(f.lancados)].map(x => x.replace(/^(-?\d+)\.(\d+)$/, "$1,$2")));
    }
    const csv = [cab, ...linhas].map(l => l.map(y => `"${String(y).replace(/"/g, '""')}"`).join(";")).join("\n");
    const url = URL.createObjectURL(new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = `produtividade-repasse-${inicio}-a-${fim}.csv`; a.click(); URL.revokeObjectURL(url);
  }

  return (
    <main className="p-4 md:p-8">
      <AvisoCarregando ativo={carregando} mensagem="Carregando a produtividade…" />
      <div className="mx-auto max-w-[1400px] space-y-6 pb-20">
        <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex items-center gap-4">
            <span className="system-icon flex h-14 w-14 items-center justify-center rounded-2xl"><HandCoins size={28} /></span>
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-600">Analíticos · Financeiro</p>
              <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">Produtividade e repasse médico</h1>
              <p className="text-sm text-slate-500">Exames de cada médico executor e quanto ele recebe por produtividade.</p>
            </div>
          </div>
          <div className="flex items-center gap-3 text-sm text-slate-500">
            {dados && <span>Atualizado às {new Date(dados.atualizadoEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span>}
            <button onClick={() => setForcar(n => n + 1)} disabled={carregando} className="flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"><RefreshCw size={16} className={carregando ? "animate-spin" : ""} />Atualizar</button>
          </div>
        </header>

        <section className="flex flex-wrap items-center gap-2 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
          <Alternador valor={preset} onChange={x => { setPreset(x as Preset); setPeriodo(periodo(x as Preset)); }} opcoes={[["mes", "Mês atual"], ["anterior", "Mês anterior"], ["3m", "3 meses"], ["ano", "Ano"]]} />
          <label className="flex items-center gap-2 rounded-2xl border border-slate-200 px-3 py-1.5 text-sm">
            <CalendarRange size={16} className="text-slate-400" />
            <input type="date" value={inicio} max={fim} onChange={e => { if (e.target.value) setPeriodo([e.target.value, fim]); }} className="bg-transparent outline-none" />
            <span className="text-slate-400">até</span>
            <input type="date" value={fim} min={inicio} onChange={e => { if (e.target.value) setPeriodo([inicio, e.target.value]); }} className="bg-transparent outline-none" />
          </label>
          <select value={medico ?? ""} onChange={e => setMedico(e.target.value ? Number(e.target.value) : null)} className="h-9 max-w-[260px] rounded-lg border border-slate-200 px-2 text-sm font-semibold"><option value="">Médico: todos</option>{opcoes?.medicos.map(o => <option key={o.id} value={o.id}>{o.nome}</option>)}</select>
          <select value={modalidade ?? ""} onChange={e => setModalidade(e.target.value ? Number(e.target.value) : null)} className="h-9 max-w-[220px] rounded-lg border border-slate-200 px-2 text-sm font-semibold"><option value="">Modalidade: todas</option>{opcoes?.modalidades.map(o => <option key={o.id} value={o.id}>{o.nome}</option>)}</select>
          {(medico || modalidade) && <button onClick={() => { setMedico(null); setModalidade(null); }} className="flex items-center gap-1 text-sm font-semibold text-slate-500 hover:text-red-600"><X size={14} />Limpar</button>}
          <span className="text-xs text-slate-400">Período pela data do exame · médico executor do atendimento.</span>
        </section>
        {erro && <div className="flex items-center gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-700"><AlertTriangle size={18} />{erro}</div>}

        {dados && (
          <div className="space-y-8">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Kpi titulo="Exames realizados" valor={fmtN(t.exames)} icone={Stethoscope} variacao={null} detalhe={`${fmtN(t.finalizados)} finalizados · ${fmtN(grupos.length)} ${por === "medico" ? "médicos" : "modalidades"}`} destaque={COR.primaria} />
              <Kpi titulo="Repasse calculado" valor={RC(t.repasse)} icone={HandCoins} variacao={null} detalhe={`${fmtN(t.calculados)} exames já calculados no Clinux · ${fmtN(t.lancados)} lançados para pagamento`} destaque={COR.ok} />
              <Kpi titulo="Previsão (a calcular)" valor={RC(t.previsao)} icone={Hourglass} variacao={null} detalhe={`${fmtN(t.pendentes)} exames sem repasse (${fmtN(t.pendentesFinalizados)} já finalizados)${t.semBase ? ` · ${fmtN(t.semBase)} sem histórico para prever` : ""}`} destaque={COR.atencao} />
              <Kpi titulo="Total estimado a receber" valor={RC(t.total)} icone={FileCheck2} variacao={null} detalhe={`calculado + previsão · produção ${RC(t.producao)}`} destaque={COR.secundaria} />
            </div>

            <div className="grid gap-6 xl:grid-cols-2">
              <Painel titulo={por === "medico" ? "Ranking de médicos" : "Ranking de modalidades"} subtitulo="Total estimado a receber (calculado + previsão)." icone={TrendingUp}>
                <RankingBarras itens={grupos.map(g => ({ chave: g.chave, nome: nomeGrupo(g, "pai"), valor: g.total, detalhe: `${fmtN(g.exames)} exames` }))} cor={COR.ok} limite={12} />
              </Painel>
              <Painel titulo="Repasse calculado por mês" subtitulo="12 meses até o fim do período, com os filtros aplicados. O mês corrente ainda não está todo calculado." icone={CalendarRange}>
                <GraficoMensal dados={mensal.map(([mes, x]) => ({ mes, rotulo: rotuloMes(mes), valor: x.repasse }))} cor={COR.ok} rotulo="Repasse" />
              </Painel>
            </div>

            <Painel titulo={`Produtividade por ${por === "medico" ? "médico" : "modalidade"}`} subtitulo="Clique na linha para ver as modalidades (ou médicos); clique no detalhe para ver os exames." icone={Stethoscope}
              acao={<div className="flex flex-wrap items-center gap-2">
                <Alternador valor={por} onChange={x => { setPor(x as typeof por); setAbertos(new Set()); }} opcoes={[["medico", "Por médico"], ["modalidade", "Por modalidade"]]} />
                <label className="flex h-9 items-center gap-2 rounded-xl border border-slate-200 px-2 text-sm"><Search size={14} className="text-slate-400" /><input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar" className="w-32 bg-transparent outline-none" /></label>
                <button onClick={exportar} className="flex h-9 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"><Download size={15} />CSV</button>
              </div>}>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1100px] text-sm">
                  <thead><tr className="text-right text-xs uppercase tracking-wider text-slate-500">
                    <th className="rounded-l-xl bg-slate-50 px-3 py-2 text-left">{por === "medico" ? "Médico / modalidade" : "Modalidade / médico"}</th>
                    <th className="bg-slate-50 px-3 py-2">Exames</th><th className="bg-slate-50 px-3 py-2">Finalizados</th><th className="bg-slate-50 px-3 py-2">Produção</th>
                    <th className="bg-slate-50 px-3 py-2">Repasse calculado</th><th className="bg-slate-50 px-3 py-2">% repasse</th><th className="bg-slate-50 px-3 py-2">Por exame</th>
                    <th className="bg-slate-50 px-3 py-2">Sem repasse</th><th className="bg-slate-50 px-3 py-2">Previsão</th><th className="rounded-r-xl bg-slate-50 px-3 py-2">Total estimado</th>
                  </tr></thead>
                  <tbody>
                    {lista.map(g => (
                      <Fragment key={g.chave}>
                        <Linha g={g} nome={nomeGrupo(g, "pai")} pai aberto={abertos.has(g.chave)} onClick={() => alternar(g.chave)} />
                        {abertos.has(g.chave) && g.filhos.map(f => (
                          <Linha key={`${g.chave}|${f.chave}`} g={f} nome={nomeGrupo(f, "filho")} onClick={() => setDetalhe({ medico: f.medico!, modalidade: f.modalidade })} />
                        ))}
                      </Fragment>
                    ))}
                    {!lista.length && <tr><td colSpan={10} className="px-3 py-8 text-center text-slate-400">Nenhum exame no período.</td></tr>}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 text-xs text-slate-500">
                <b>Repasse calculado</b>: valor que o Clinux já gravou no exame (após finalizar). <b>Previsão</b>: exames ainda sem repasse × percentual que o médico recebeu na modalidade nos últimos 180 dias
                (sem ao menos 5 exames, usa o percentual da modalidade). É uma estimativa: o valor oficial é o do Clinux.
              </p>
            </Painel>
          </div>
        )}
      </div>
      {detalhe && <DetalheExames inicio={inicio} fim={fim} medico={detalhe.medico} modalidade={detalhe.modalidade} titulo={`${nomeMed(detalhe.medico)} · ${nomeMod(detalhe.modalidade)}`} nomeMod={nomeMod} onFechar={() => setDetalhe(null)} />}
    </main>
  );
}

function Linha({ g, nome, pai = false, aberto = false, onClick }: { g: Grupo; nome: string; pai?: boolean; aberto?: boolean; onClick: () => void }) {
  return (
    <tr onClick={onClick} className={`cursor-pointer border-b border-slate-100 text-right tabular-nums hover:bg-blue-50/40 ${pai ? "font-semibold" : "bg-slate-50/50 text-slate-600"}`}>
      <td className="px-3 py-2 text-left">
        <span className="flex items-center gap-1.5">{pai ? (aberto ? <ChevronDown size={15} /> : <ChevronRight size={15} />) : <span className="w-5" />}{nome}{!pai && <Search size={12} className="text-slate-400" />}</span>
      </td>
      <td className="px-3 py-2">{fmtN(g.exames)}</td>
      <td className="px-3 py-2">{fmtN(g.finalizados)}</td>
      <td className="px-3 py-2">{R(g.producao)}</td>
      <td className="px-3 py-2 text-emerald-700">{R(g.repasse)}</td>
      <td className="px-3 py-2">{fmtP(g.pctRepasse)}</td>
      <td className="px-3 py-2">{g.porExame === null ? "—" : R(g.porExame)}</td>
      <td className="px-3 py-2">{g.pendentes ? fmtN(g.pendentes) : "—"}</td>
      <td className="px-3 py-2 text-amber-700">{g.previsao ? R(g.previsao) : g.semBase ? <span title="Sem histórico para prever">s/ base</span> : "—"}</td>
      <td className="px-3 py-2 font-bold text-slate-900">{R(g.total)}</td>
    </tr>
  );
}

function DetalheExames({ inicio, fim, medico, modalidade, titulo, nomeMod, onFechar }: { inicio: string; fim: string; medico: number; modalidade: number | null; titulo: string; nomeMod: (id: number | null) => string; onFechar: () => void }) {
  const [exames, setExames] = useState<ExameRepasse[] | null>(null);
  const [erro, setErro] = useState("");
  useEffect(() => {
    const qs = new URLSearchParams({ inicio, fim, medico: String(medico), ...(modalidade ? { modalidade: String(modalidade) } : {}) });
    fetch(`/api/backend/clinux/repasse/exames?${qs}`, { cache: "no-store" }).then(async r => {
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Erro");
      setExames(modalidade === null ? j.exames.filter((e: ExameRepasse) => e.modalidade === null) : j.exames);
    }).catch(e => setErro(e instanceof Error ? e.message : "Erro"));
  }, [inicio, fim, medico, modalidade]);
  const soma = (f: (e: ExameRepasse) => number) => (exames ?? []).reduce((s, e) => s + f(e), 0);
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/30" onClick={onFechar}>
      <aside className="h-full w-full max-w-5xl overflow-y-auto bg-white p-6 shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="mb-4 flex items-start justify-between gap-4">
          <div><p className="text-xs font-bold uppercase tracking-wider text-blue-600">Exames do período</p><h2 className="text-xl font-extrabold text-slate-900">{titulo}</h2>
            {exames && <p className="text-sm text-slate-500">{fmtN(exames.length)} exames · produção {R(soma(e => e.vlConvenio + e.vlParticular))} · repasse calculado {R(soma(e => e.rpConvenio + e.rpParticular))} · {fmtN(exames.filter(e => !e.calculado).length)} sem repasse</p>}</div>
          <button onClick={onFechar} className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"><X size={20} /></button>
        </div>
        {erro && <p className="text-sm font-semibold text-red-600">{erro}</p>}
        {!exames && !erro && <p className="text-sm text-slate-500">Carregando…</p>}
        {exames && (
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs uppercase tracking-wider text-slate-500"><th className="px-2 py-1.5">Data</th><th className="px-2 py-1.5">Exame / paciente</th><th className="px-2 py-1.5">Procedimento</th><th className="px-2 py-1.5">Convênio</th><th className="px-2 py-1.5 text-right">Valor</th><th className="px-2 py-1.5 text-right">Repasse</th><th className="px-2 py-1.5">Situação</th></tr></thead>
            <tbody>{exames.map(e => (
              <tr key={e.cdExame} className="border-b border-slate-100 align-top">
                <td className="whitespace-nowrap px-2 py-1.5">{data(e.data)}</td>
                <td className="px-2 py-1.5"><b>{e.cdExame}</b><span className="block text-xs text-slate-500">{e.paciente ?? "—"}</span></td>
                <td className="px-2 py-1.5 text-xs">{e.procedimento ?? "—"}<span className="block text-slate-400">{nomeMod(e.modalidade)}</span></td>
                <td className="px-2 py-1.5 text-xs">{e.convenio ?? (e.vlParticular ? "Particular" : "—")}</td>
                <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">{R(e.vlConvenio + e.vlParticular)}</td>
                <td className="whitespace-nowrap px-2 py-1.5 text-right font-semibold tabular-nums text-emerald-700">{e.calculado ? R(e.rpConvenio + e.rpParticular) : "—"}{e.regra && <span className="block text-xs font-normal text-slate-400">{e.regra}</span>}</td>
                <td className="px-2 py-1.5 text-xs">
                  {e.calculado ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-bold text-emerald-800">{e.lancamento ? "Lançado p/ pagamento" : "Calculado"}</span>
                    : e.finalizado ? <span className="rounded-full bg-amber-100 px-2 py-0.5 font-bold text-amber-800">Finalizado, sem repasse</span>
                    : <span className="rounded-full bg-slate-100 px-2 py-0.5 font-bold text-slate-600">Aguardando laudo</span>}
                  {e.laudo && <span className="block text-slate-400">laudo {data(e.laudo)}</span>}
                </td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </aside>
    </div>
  );
}
