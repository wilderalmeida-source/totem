"use client";

import { useAtualizacaoManual } from "@/hooks/useAtualizacaoManual";

import { Fragment, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Building2, CalendarRange, ChevronDown, ChevronRight, Download, FileCheck2, HandCoins, Hourglass, ReceiptText, RefreshCw, Search, Stethoscope, TrendingUp, Wallet, X } from "lucide-react";
import { COR, Kpi, Painel } from "@/components/dashboard/wait-charts";
import { Alternador } from "@/components/dashboard/laudos-charts";
import { AvisoCarregando } from "@/components/dashboard/carregando";
import { GraficoMensal, RankingBarras } from "@/components/dashboard/diretoria-charts";
import { formatarReais, rotuloMes } from "@/lib/diretoria";
import { agrupar, matrizConvenios, totais, type AjusteMedico, type ExameRepasse, type Grupo, type RespostaProdutividade } from "@/lib/repasse";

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
  const [convenio, setConvenio] = useState<number | null>(null);
  const [opcoes, setOpcoes] = useState<{ medicos: Opcao[]; modalidades: Opcao[]; convenios?: Opcao[] } | null>(null);
  const [dados, setDados] = useState<RespostaProdutividade | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [forcar, atualizar] = useAtualizacaoManual();
  const [por, setPor] = useState<"medico" | "modalidade">("medico");
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  const [busca, setBusca] = useState("");
  // modalidade undefined = todas; convenio: id, "sem" (sem convênio) ou undefined = todos.
  const [detalhe, setDetalhe] = useState<{ medico: number; modalidade?: number | null; convenio?: number | "sem"; titulo: string } | null>(null);
  // Vales ("Débitos do Médico") e créditos: undefined = fechado; null = todos os médicos.
  const [verAjustes, setVerAjustes] = useState<number | null | undefined>(undefined);

  useEffect(() => { fetch("/api/backend/clinux/repasse/opcoes", { cache: "no-store" }).then(r => r.json()).then(j => { if (j.medicos) setOpcoes(j); }).catch(() => undefined); }, []);
  useEffect(() => {
    let vivo = true;
    setCarregando(true);
    const qs = new URLSearchParams({ inicio, fim, ...(medico ? { medico: String(medico) } : {}), ...(modalidade ? { modalidade: String(modalidade) } : {}), ...(convenio ? { convenio: String(convenio) } : {}), ...(forcar() ? { atualizar: "1" } : {}) });
    fetch(`/api/backend/clinux/repasse/produtividade?${qs}`, { cache: "no-store" }).then(async r => {
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Não foi possível carregar os dados.");
      if (vivo) { setDados(j); setErro(""); }
    }).catch(e => { if (vivo) setErro(e instanceof Error ? e.message : "Erro"); }).finally(() => { if (vivo) setCarregando(false); });
    return () => { vivo = false; };
  }, [inicio, fim, medico, modalidade, convenio, forcar]);

  const nomeMed = (id: number | null) => (id === null ? "—" : dados?.nomes.medicos[id]?.nome ?? `Médico ${id}`);
  const nomeMod = (id: number | null) => (id === null ? "Sem modalidade" : dados?.nomes.modalidades[id] ?? `Modalidade ${id}`);
  const nomeConv = (id: number | null) => (id === null ? "Sem convênio" : dados?.nomes.convenios?.[id] ?? opcoes?.convenios?.find(o => o.id === id)?.nome ?? `Convênio ${id}`);
  const nomeGrupo = (g: Grupo, nivel: "pai" | "filho") => ((por === "medico") === (nivel === "pai") ? nomeMed(g.medico) : nomeMod(g.modalidade));

  const grupos = useMemo(() => (dados ? agrupar(dados, por) : []), [dados, por]);
  const t = useMemo(() => totais(grupos), [grupos]);
  const ajustes = useMemo(() => new Map((dados?.ajustes ?? []).map(a => [a.medico, a])), [dados]);
  const totAjustes = useMemo(() => (dados?.ajustes ?? []).reduce((s, a) => ({ debitos: s.debitos + a.debitos, creditos: s.creditos + a.creditos, lancamentos: s.lancamentos + a.lancamentos }), { debitos: 0, creditos: 0, lancamentos: 0 }), [dados]);
  const comAjustes = por === "medico" && dados?.ajustes !== undefined;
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
            <button onClick={() => atualizar()} disabled={carregando} className="flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"><RefreshCw size={16} className={carregando ? "animate-spin" : ""} />Atualizar</button>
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
          {opcoes?.convenios && <select value={convenio ?? ""} onChange={e => setConvenio(e.target.value ? Number(e.target.value) : null)} className="h-9 max-w-[220px] rounded-lg border border-slate-200 px-2 text-sm font-semibold"><option value="">Convênio: todos</option>{opcoes.convenios.map(o => <option key={o.id} value={o.id}>{o.nome}</option>)}</select>}
          {(medico || modalidade || convenio) && <button onClick={() => { setMedico(null); setModalidade(null); setConvenio(null); }} className="flex items-center gap-1 text-sm font-semibold text-slate-500 hover:text-red-600"><X size={14} />Limpar</button>}
          <span className="text-xs text-slate-400">Período pela data do exame · médico executor do atendimento.</span>
        </section>
        {erro && <div className="flex items-center gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-700"><AlertTriangle size={18} />{erro}</div>}

        {dados && (
          <div className="space-y-8">
            <div className={`grid gap-4 sm:grid-cols-2 ${dados.ajustes ? "lg:grid-cols-3 2xl:grid-cols-6" : "lg:grid-cols-4"}`}>
              <Kpi titulo="Exames realizados" valor={fmtN(t.exames)} icone={Stethoscope} variacao={null} detalhe={`${fmtN(t.finalizados)} finalizados · ${fmtN(grupos.length)} ${por === "medico" ? "médicos" : "modalidades"}`} destaque={COR.primaria} />
              <Kpi titulo="Repasse calculado" valor={RC(t.repasse)} icone={HandCoins} variacao={null} detalhe={`${fmtN(t.calculados)} exames já calculados no Clinux · ${fmtN(t.lancados)} lançados para pagamento`} destaque={COR.ok} />
              <Kpi titulo="Previsão (a calcular)" valor={RC(t.previsao)} icone={Hourglass} variacao={null} detalhe={`${fmtN(t.pendentes)} exames sem repasse (${fmtN(t.pendentesFinalizados)} já finalizados)${t.semBase ? ` · ${fmtN(t.semBase)} sem histórico para prever` : ""}`} destaque={COR.atencao} />
              <Kpi titulo="Total estimado a receber" valor={RC(t.total)} icone={FileCheck2} variacao={null} detalhe={`calculado + previsão · produção ${RC(t.producao)}`} destaque={COR.secundaria} />
              {dados.ajustes && <>
                <button type="button" onClick={() => setVerAjustes(medico ?? null)} className="text-left" title="Ver os lançamentos de Débitos e Créditos do Médico">
                  <Kpi titulo="Vales (Débitos do Médico)" valor={RC(totAjustes.debitos)} icone={Wallet} variacao={null} detalhe={`${fmtN(totAjustes.lancamentos)} lançamentos${totAjustes.creditos ? ` · créditos ${RC(totAjustes.creditos)}` : ""} · clique para ver`} destaque={COR.critico} />
                </button>
                <Kpi titulo="Líquido estimado" valor={RC(t.total + totAjustes.creditos - totAjustes.debitos)} icone={ReceiptText} variacao={null} detalhe="total estimado + créditos − vales" destaque={COR.ok} />
              </>}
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
                    <th className="bg-slate-50 px-3 py-2">Sem repasse</th><th className="bg-slate-50 px-3 py-2">Previsão</th><th className={`${comAjustes ? "" : "rounded-r-xl "}bg-slate-50 px-3 py-2`}>Total estimado</th>
                    {comAjustes && <><th className="bg-slate-50 px-3 py-2">Vales</th><th className="bg-slate-50 px-3 py-2">Créditos</th><th className="rounded-r-xl bg-slate-50 px-3 py-2">Líquido estimado</th></>}
                  </tr></thead>
                  <tbody>
                    {lista.map(g => (
                      <Fragment key={g.chave}>
                        <Linha g={g} nome={nomeGrupo(g, "pai")} pai aberto={abertos.has(g.chave)} onClick={() => alternar(g.chave)}
                          ajuste={comAjustes ? ajustes.get(g.medico!) ?? { debitos: 0, creditos: 0 } : undefined} onAjustes={() => setVerAjustes(g.medico)} />
                        {abertos.has(g.chave) && g.filhos.map(f => (
                          <Linha key={`${g.chave}|${f.chave}`} g={f} nome={nomeGrupo(f, "filho")} colunasExtras={comAjustes} onClick={() => setDetalhe({ medico: f.medico!, modalidade: f.modalidade, convenio: convenio ?? undefined, titulo: `${nomeMed(f.medico)} · ${nomeMod(f.modalidade)}${convenio ? ` · ${nomeConv(convenio)}` : ""}` })} />
                        ))}
                      </Fragment>
                    ))}
                    {!lista.length && <tr><td colSpan={comAjustes ? 13 : 10} className="px-3 py-8 text-center text-slate-400">Nenhum exame no período.</td></tr>}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 text-xs text-slate-500">
                <b>Repasse calculado</b>: valor que o Clinux já gravou no exame (após finalizar). <b>Previsão</b>: exames ainda sem repasse × percentual que o médico recebeu na modalidade nos últimos 180 dias
                (sem ao menos 5 exames, usa o percentual da modalidade). É uma estimativa: o valor oficial é o do Clinux.
                {dados.ajustes && <> <b>Vales</b> e <b>créditos</b>: lançamentos das telas “Débitos do Médico” e “Créditos do Médico” do Clinux com data dentro do período (não dependem do filtro de modalidade). <b>Líquido</b> = total estimado + créditos − vales.</>}
              </p>
            </Painel>

            {dados.convenios && <ExamesPorConvenio dados={dados} nomeMed={nomeMed} nomeConv={nomeConv} inicio={inicio} fim={fim}
              filtros={[modalidade ? nomeMod(modalidade) : "", convenio ? nomeConv(convenio) : ""].filter(Boolean).join(" · ")}
              onCelula={(med, conv) => setDetalhe({ medico: med, modalidade: modalidade ?? undefined, convenio: conv, titulo: `${nomeMed(med)} · ${conv === "sem" ? "Sem convênio" : nomeConv(conv)}${modalidade ? ` · ${nomeMod(modalidade)}` : ""}` })} />}
          </div>
        )}
      </div>
      {verAjustes !== undefined && <DetalheAjustes inicio={inicio} fim={fim} medico={verAjustes} titulo={verAjustes === null ? "Todos os médicos" : nomeMed(verAjustes)} onFechar={() => setVerAjustes(undefined)} />}
      {detalhe && <DetalheExames inicio={inicio} fim={fim} medico={detalhe.medico} modalidade={detalhe.modalidade} convenio={detalhe.convenio} titulo={detalhe.titulo} nomeMod={nomeMod} onFechar={() => setDetalhe(null)} />}
    </main>
  );
}

function Linha({ g, nome, pai = false, aberto = false, onClick, ajuste, onAjustes, colunasExtras = false }: {
  g: Grupo; nome: string; pai?: boolean; aberto?: boolean; onClick: () => void
  ajuste?: { debitos: number; creditos: number }; onAjustes?: () => void; colunasExtras?: boolean
}) {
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
      {ajuste ? <>
        <td className="px-3 py-2">{ajuste.debitos ? <button type="button" onClick={e => { e.stopPropagation(); onAjustes?.(); }} className="font-semibold text-red-600 underline decoration-dotted underline-offset-2 hover:text-red-700" title="Ver os vales">−{R(ajuste.debitos)}</button> : "—"}</td>
        <td className="px-3 py-2 text-emerald-700">{ajuste.creditos ? `+${R(ajuste.creditos)}` : "—"}</td>
        <td className="px-3 py-2 font-bold text-slate-900">{R(g.total + ajuste.creditos - ajuste.debitos)}</td>
      </> : colunasExtras ? <><td /><td /><td /></> : null}
    </tr>
  );
}

/** modalidade: undefined = todas, null = sem modalidade. convenio: undefined = todos, "sem" = exames sem convênio. */
function DetalheExames({ inicio, fim, medico, modalidade, convenio, titulo, nomeMod, onFechar }: { inicio: string; fim: string; medico: number; modalidade?: number | null; convenio?: number | "sem"; titulo: string; nomeMod: (id: number | null) => string; onFechar: () => void }) {
  const [exames, setExames] = useState<ExameRepasse[] | null>(null);
  const [erro, setErro] = useState("");
  useEffect(() => {
    const qs = new URLSearchParams({ inicio, fim, medico: String(medico), ...(modalidade ? { modalidade: String(modalidade) } : {}), ...(typeof convenio === "number" ? { convenio: String(convenio) } : {}) });
    fetch(`/api/backend/clinux/repasse/exames?${qs}`, { cache: "no-store" }).then(async r => {
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Erro");
      setExames((j.exames as ExameRepasse[]).filter(e => (modalidade !== null || e.modalidade === null) && (convenio !== "sem" || e.convenio === null)));
    }).catch(e => setErro(e instanceof Error ? e.message : "Erro"));
  }, [inicio, fim, medico, modalidade, convenio]);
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

/** Quantos exames cada médico fez de cada convênio no período (com os filtros de médico e modalidade). */
function ExamesPorConvenio({ dados, nomeMed, nomeConv, inicio, fim, filtros, onCelula }: {
  dados: RespostaProdutividade; nomeMed: (id: number | null) => string; nomeConv: (id: number | null) => string
  inicio: string; fim: string; filtros: string; onCelula: (medico: number, convenio: number | "sem") => void
}) {
  const [modo, setModo] = useState<"exames" | "pct">("exames");
  const [qtd, setQtd] = useState(8);
  const [busca, setBusca] = useState("");
  const m = useMemo(() => matrizConvenios(dados.convenios ?? [], qtd), [dados, qtd]);
  const nomeCol = (c: (typeof m.colunas)[number]) => (c.chave === "outros" ? `Outros (${c.outros?.length ?? 0})` : nomeConv(c.convenio));
  const linhas = useMemo(() => {
    const b = busca.trim().toLowerCase();
    return b ? m.linhas.filter(l => nomeMed(l.medico).toLowerCase().includes(b)) : m.linhas;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, busca]);
  const pct = (v: number, t: number) => (t > 0 ? (v / t) * 100 : 0);
  const fmtCel = (v: number, t: number) => (modo === "exames" ? fmtN(v) : fmtP(Math.round(pct(v, t) * 10) / 10));

  function exportar() {
    const cab = ["Médico", "CRM", "Convênio", "Exames", "Finalizados", "% dos exames do médico", "Produção", "Repasse calculado"];
    const totMed = new Map<number, number>();
    for (const r of dados.convenios ?? []) totMed.set(r.medico, (totMed.get(r.medico) ?? 0) + r.exames);
    const ls = [...(dados.convenios ?? [])].sort((a, b) => nomeMed(a.medico).localeCompare(nomeMed(b.medico)) || b.exames - a.exames).map(r => [
      nomeMed(r.medico), dados.nomes.medicos[r.medico]?.crm ?? "", nomeConv(r.convenio), String(r.exames), String(r.finalizados),
      (Math.round(pct(r.exames, totMed.get(r.medico) ?? 0) * 10) / 10).toFixed(1), r.producao.toFixed(2), r.repasse.toFixed(2),
    ].map(x => x.replace(/^(-?\d+)\.(\d+)$/, "$1,$2")));
    const csv = [cab, ...ls].map(l => l.map(y => `"${String(y).replace(/"/g, '""')}"`).join(";")).join("\n");
    const url = URL.createObjectURL(new Blob([`\ufeff${csv}`], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = `exames-medico-convenio-${inicio}-a-${fim}.csv`; a.click(); URL.revokeObjectURL(url);
  }

  return (
    <Painel titulo="Exames por convênio" subtitulo={`Quantos exames cada médico executor fez de cada convênio no período${filtros ? ` · ${filtros}` : ""}. Clique num número para ver os exames.`} icone={Building2}
      acao={<div className="flex flex-wrap items-center gap-2">
        <Alternador valor={modo} onChange={x => setModo(x as typeof modo)} opcoes={[["exames", "Exames"], ["pct", "% do médico"]]} />
        <select value={qtd} onChange={e => setQtd(Number(e.target.value))} aria-label="Quantidade de convênios em colunas" className="h-9 rounded-xl border border-slate-200 px-2 text-sm font-semibold">
          {[5, 8, 12, 20].map(n => <option key={n} value={n}>{n} convênios</option>)}
        </select>
        <label className="flex h-9 items-center gap-2 rounded-xl border border-slate-200 px-2 text-sm"><Search size={14} className="text-slate-400" /><input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar médico" className="w-32 bg-transparent outline-none" /></label>
        <button onClick={exportar} className="flex h-9 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"><Download size={15} />CSV</button>
      </div>}>
      {!m.linhas.length ? <p className="py-8 text-center text-sm text-slate-400">Nenhum exame no período.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-right text-xs uppercase tracking-wider text-slate-500">
              <th className="sticky left-0 rounded-l-xl bg-slate-50 px-3 py-2 text-left">Médico</th>
              {m.colunas.map(c => <th key={c.chave} title={c.chave === "outros" ? (c.outros ?? []).map(nomeConv).join(", ") : nomeConv(c.convenio)} className="max-w-[120px] truncate bg-slate-50 px-3 py-2">{nomeCol(c)}</th>)}
              <th className="rounded-r-xl bg-slate-50 px-3 py-2">Total</th>
            </tr></thead>
            <tbody>
              {linhas.map(l => (
                <tr key={l.medico} className="border-b border-slate-100 text-right tabular-nums">
                  <td className="sticky left-0 bg-white px-3 py-2 text-left font-semibold text-slate-800">{nomeMed(l.medico)}</td>
                  {m.colunas.map(c => {
                    const cel = l.celulas[c.chave];
                    if (!cel) return <td key={c.chave} className="px-3 py-2 text-slate-300">—</td>;
                    const p = pct(cel.exames, l.exames);
                    const clicavel = c.chave !== "outros";
                    const dica = `${nomeMed(l.medico)} · ${nomeCol(c)}: ${fmtN(cel.exames)} exames (${fmtP(Math.round(p * 10) / 10)} do médico) · produção ${R(cel.producao)}`;
                    return (
                      <td key={c.chave} className="p-1" style={{ background: `color-mix(in srgb, #2563eb ${Math.round(p * 0.4)}%, transparent)` }}>
                        {clicavel
                          ? <button type="button" onClick={() => onCelula(l.medico, c.chave === "sem" ? "sem" : (c.convenio as number))} title={dica} className="w-full rounded-lg px-2 py-1 text-right font-semibold text-slate-800 hover:bg-white/70 hover:underline">{fmtCel(cel.exames, l.exames)}</button>
                          : <span title={dica} className="block px-2 py-1 text-slate-700">{fmtCel(cel.exames, l.exames)}</span>}
                      </td>
                    );
                  })}
                  <td className="px-3 py-2 font-bold text-slate-900">{fmtN(l.exames)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr className="text-right font-bold tabular-nums text-slate-900">
              <td className="sticky left-0 bg-white px-3 py-2 text-left">Total</td>
              {m.colunas.map(c => <td key={c.chave} className="px-3 py-2">{modo === "exames" ? fmtN(c.exames) : fmtP(Math.round(pct(c.exames, m.total.exames) * 10) / 10)}</td>)}
              <td className="px-3 py-2">{fmtN(m.total.exames)}</td>
            </tr></tfoot>
          </table>
        </div>
      )}
      <p className="mt-3 text-xs text-slate-500">
        Convênio = convênio do plano do exame no Clinux (o mesmo da tela Comercial). Colunas: os convênios com mais exames no período; os demais somam em <b>Outros</b> (passe o mouse no título para ver quais).
        <b> Sem convênio</b>: exames sem plano informado. Quanto mais forte o azul, maior a fatia daquele convênio nos exames do médico. O CSV traz todos os convênios, um por linha.
      </p>
    </Painel>
  );
}

/** Lançamentos de "Débitos do Médico" (vales) e "Créditos do Médico" no período. */
function DetalheAjustes({ inicio, fim, medico, titulo, onFechar }: { inicio: string; fim: string; medico: number | null; titulo: string; onFechar: () => void }) {
  const [lista, setLista] = useState<AjusteMedico[] | null>(null);
  const [erro, setErro] = useState("");
  useEffect(() => {
    const qs = new URLSearchParams({ inicio, fim, ...(medico !== null ? { medico: String(medico) } : {}) });
    fetch(`/api/backend/clinux/repasse/ajustes?${qs}`, { cache: "no-store" }).then(async r => {
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Erro");
      setLista(j.ajustes);
    }).catch(e => setErro(e instanceof Error ? e.message : "Erro"));
  }, [inicio, fim, medico]);
  const soma = (tipo: AjusteMedico["tipo"]) => (lista ?? []).filter(a => a.tipo === tipo).reduce((s, a) => s + a.valor, 0);
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/30" onClick={onFechar}>
      <aside className="h-full w-full max-w-4xl overflow-y-auto bg-white p-6 shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="mb-4 flex items-start justify-between gap-4">
          <div><p className="text-xs font-bold uppercase tracking-wider text-blue-600">Vales e créditos · {data(inicio)} a {data(fim)}</p><h2 className="text-xl font-extrabold text-slate-900">{titulo}</h2>
            {lista && <p className="text-sm text-slate-500">Vales <b className="text-red-600">{R(soma("debito"))}</b> · créditos <b className="text-emerald-700">{R(soma("credito"))}</b> · {fmtN(lista.length)} lançamentos</p>}</div>
          <button onClick={onFechar} aria-label="Fechar" className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"><X size={20} /></button>
        </div>
        {erro && <p className="text-sm font-semibold text-red-600">{erro}</p>}
        {!lista && !erro && <p className="text-sm text-slate-500">Carregando…</p>}
        {lista && !lista.length && <p className="py-8 text-center text-sm text-slate-400">Nenhum vale ou crédito lançado no período.</p>}
        {lista && lista.length > 0 && (
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs uppercase tracking-wider text-slate-500"><th className="px-2 py-1.5">Data</th>{medico === null && <th className="px-2 py-1.5">Médico</th>}<th className="px-2 py-1.5">Tipo / grupo</th><th className="px-2 py-1.5">Observação</th><th className="px-2 py-1.5 text-right">Valor</th></tr></thead>
            <tbody>{lista.map(a => (
              <tr key={`${a.tipo}-${a.codigo}`} className="border-b border-slate-100 align-top">
                <td className="whitespace-nowrap px-2 py-1.5 tabular-nums">{data(a.data)}</td>
                {medico === null && <td className="px-2 py-1.5 font-semibold text-slate-800">{a.nomeMedico ?? `Médico ${a.medico}`}</td>}
                <td className="px-2 py-1.5"><span className={`rounded-full px-2 py-0.5 text-xs font-bold ${a.tipo === "debito" ? "bg-red-100 text-red-700" : "bg-emerald-100 text-emerald-800"}`}>{a.tipo === "debito" ? "Vale / débito" : "Crédito"}</span><span className="block text-xs text-slate-400">{[a.grupo, a.empresa].filter(Boolean).join(" · ")}</span></td>
                <td className="px-2 py-1.5 text-xs text-slate-600">{a.observacao ?? "—"}</td>
                <td className={`whitespace-nowrap px-2 py-1.5 text-right font-semibold tabular-nums ${a.tipo === "debito" ? "text-red-600" : "text-emerald-700"}`}>{a.tipo === "debito" ? "−" : "+"}{R(a.valor)}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </aside>
    </div>
  );
}
