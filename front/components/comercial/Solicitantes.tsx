"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle, ArrowDownRight, CalendarCheck, CalendarRange, Download, Handshake, Mail, Phone, PieChart, RefreshCw, Search, Sparkles, Stethoscope, TrendingDown, TrendingUp, UserX, Users, X,
} from "lucide-react";
import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { COR, CaixaTooltip, Kpi, Painel, Vazio, eixo } from "@/components/dashboard/wait-charts";
import { Alternador } from "@/components/dashboard/laudos-charts";
import { AvisoCarregando } from "@/components/dashboard/carregando";
import { RankingBarras } from "@/components/dashboard/diretoria-charts";
import { formatarReais } from "@/lib/diretoria";
import { ROTULO_SITUACAO, concentracao, curvaAbc, montarMedicos, rotuloMes, type Medico, type RespostaSolicitantes, type Situacao } from "@/lib/comercial";
import { ROTULO_VISITA, type Visita } from "@/lib/comercial-gestao";

const R = (n: number) => formatarReais(n, true);
const fmtN = (n: number) => Math.round(n).toLocaleString("pt-BR");
const fmtP = (n: number | null) => (n === null ? "—" : `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);
const data = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "—");
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const COR_SIT: Record<Situacao, string> = { parou: "bg-red-100 text-red-700", queda: "bg-amber-100 text-amber-800", novo: "bg-sky-100 text-sky-800", crescendo: "bg-emerald-100 text-emerald-800", estavel: "bg-slate-100 text-slate-600", ocasional: "bg-slate-50 text-slate-400" };
type Preset = "mes" | "anterior" | "3m" | "6m" | "12m";
function periodo(p: Preset): [string, string] {
  const h = new Date();
  if (p === "mes") return [iso(new Date(h.getFullYear(), h.getMonth(), 1)), iso(h)];
  if (p === "anterior") return [iso(new Date(h.getFullYear(), h.getMonth() - 1, 1)), iso(new Date(h.getFullYear(), h.getMonth(), 0))];
  const meses = p === "3m" ? 3 : p === "6m" ? 6 : 12;
  return [iso(new Date(h.getFullYear(), h.getMonth() - meses, 1)), iso(new Date(h.getFullYear(), h.getMonth(), 0))];
}
type Ordem = "valor" | "exames" | "pacientes" | "crescimento" | "diasSem" | "perda";

export default function MedicosSolicitantes() {
  const [preset, setPreset] = useState<Preset>("3m");
  const [[inicio, fim], setPeriodo] = useState<[string, string]>(() => periodo("3m"));
  const [convenio, setConvenio] = useState<number | null>(null);
  const [modalidade, setModalidade] = useState<number | null>(null);
  const [opcoes, setOpcoes] = useState<{ convenios: Array<{ id: number; nome: string }>; modalidades: Array<{ id: number; nome: string }> } | null>(null);
  const [dados, setDados] = useState<RespostaSolicitantes | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [forcar, setForcar] = useState(0);
  const [rankBy, setRankBy] = useState<"valor" | "exames" | "pacientes">("valor");
  const [filtroSit, setFiltroSit] = useState<"todas" | Situacao>("todas");
  const [ordem, setOrdem] = useState<Ordem>("valor");
  const [busca, setBusca] = useState("");
  const [sel, setSel] = useState<number | null>(null);
  // Filtro por medico solicitante (tambem via ?medico=ID, vindo da agenda de visitas): a pagina passa a mostrar so ele.
  const [foco, setFoco] = useState<number | null>(null);
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("medico");
    if (id && /^\d+$/.test(id)) setFoco(Number(id));
  }, []);

  useEffect(() => { fetch("/api/backend/clinux/comercial/opcoes", { cache: "no-store" }).then(r => r.json()).then(j => { if (j.convenios) setOpcoes(j); }).catch(() => undefined); }, []);
  useEffect(() => {
    let vivo = true;
    setCarregando(true);
    const qs = new URLSearchParams({ inicio, fim, ...(convenio ? { convenio: String(convenio) } : {}), ...(modalidade ? { modalidade: String(modalidade) } : {}), ...(forcar ? { atualizar: "1" } : {}) });
    fetch(`/api/backend/clinux/comercial/solicitantes?${qs}`, { cache: "no-store" }).then(async r => {
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Não foi possível carregar os dados.");
      if (vivo) { setDados(j); setErro(""); }
    }).catch(e => { if (vivo) setErro(e instanceof Error ? e.message : "Erro"); }).finally(() => { if (vivo) setCarregando(false); });
    return () => { vivo = false; };
  }, [inicio, fim, convenio, modalidade, forcar]);

  const medicos = useMemo(() => (dados ? montarMedicos(dados) : []), [dados]);
  const ativos = medicos.filter(m => m.exames > 0);
  const parou = medicos.filter(m => m.situacao === "parou").sort((a, b) => b.perdaMensal - a.perdaMensal);
  const queda = medicos.filter(m => m.situacao === "queda").sort((a, b) => b.perdaMensal - a.perdaMensal);
  const novos = medicos.filter(m => m.situacao === "novo");
  const lista = useMemo(() => {
    const b = busca.trim().toLowerCase();
    const l = medicos.filter(m => (filtroSit === "todas" ? m.exames > 0 || m.situacao === "parou" || m.situacao === "queda" : m.situacao === filtroSit)
      && (!b || [m.nome, m.crm, m.especialidade, m.cidade].join(" ").toLowerCase().includes(b)));
    const k = (m: Medico) => ({ valor: m.valor, exames: m.exames, pacientes: m.pacientes, crescimento: m.crescimento ?? -Infinity, diasSem: m.diasSem ?? -1, perda: m.perdaMensal }[ordem]);
    return [...l].sort((a, b) => k(b) - k(a));
  }, [medicos, filtroSit, busca, ordem]);
  const medicoSel = medicos.find(m => m.id === sel) ?? null;
  const medicoFoco = foco === null ? null : medicos.find(m => m.id === foco) ?? null;

  function exportar() {
    const cab = ["Médico", "CRM", "Especialidade", "Cidade", "Telefone", "Celular", "E-mail", "Exames no período", "Pacientes", "Exames por paciente", "Participação exames %", "Participação valor %", "Valor", "Média mensal (12m)", "Último mês", "Mês anterior", "Crescimento %", "Último encaminhamento", "Dias sem encaminhar", "Situação", "Perda mensal estimada"];
    const corpo = lista.map(m => [m.nome, m.crm ?? "", m.especialidade ?? "", m.cidade ?? "", m.telefone ?? "", m.celular ?? "", m.email ?? "", m.exames, m.pacientes, m.examesPorPaciente ?? "", m.participacaoExames ?? "", m.participacaoValor ?? "", m.valor.toFixed(2).replace(".", ","), String(m.mediaMensal).replace(".", ","), m.mesAtual, m.mesAnterior, m.crescimento ?? "", m.ultimo ?? "", m.diasSem ?? "", ROTULO_SITUACAO[m.situacao], m.perdaMensal.toFixed(2).replace(".", ",")]);
    const csv = [cab, ...corpo].map(l => l.map(y => `"${String(y).replace(/"/g, '""')}"`).join(";")).join("\n");
    const url = URL.createObjectURL(new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = `medicos-solicitantes-${inicio}-a-${fim}.csv`; a.click(); URL.revokeObjectURL(url);
  }

  return (
    <main className="p-4 md:p-8">
      <AvisoCarregando ativo={carregando} mensagem="Carregando os médicos solicitantes…" />
      <div className="mx-auto max-w-[1400px] space-y-6 pb-20">
        <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex items-center gap-4">
            <span className="system-icon flex h-14 w-14 items-center justify-center rounded-2xl"><Stethoscope size={28} /></span>
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-600">Analíticos · Comercial</p>
              <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">Médicos solicitantes</h1>
              <p className="text-sm text-slate-500">Quem encaminha pacientes, quanto pesa no faturamento e quem está deixando de encaminhar.</p>
            </div>
          </div>
          <div className="flex items-center gap-3 text-sm text-slate-500">
            {dados && <span>Atualizado às {new Date(dados.atualizadoEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span>}
            <button onClick={() => setForcar(n => n + 1)} disabled={carregando} className="flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"><RefreshCw size={16} className={carregando ? "animate-spin" : ""} />Atualizar</button>
          </div>
        </header>

        <section className="flex flex-wrap items-center gap-2 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
          <Alternador valor={preset} onChange={x => { setPreset(x as Preset); setPeriodo(periodo(x as Preset)); }} opcoes={[["mes", "Mês atual"], ["anterior", "Mês anterior"], ["3m", "3 meses"], ["6m", "6 meses"], ["12m", "12 meses"]]} />
          <label className="flex items-center gap-2 rounded-2xl border border-slate-200 px-3 py-1.5 text-sm">
            <CalendarRange size={16} className="text-slate-400" />
            <input type="date" value={inicio} max={fim} onChange={e => { if (e.target.value) setPeriodo([e.target.value, fim]); }} className="bg-transparent outline-none" />
            <span className="text-slate-400">até</span>
            <input type="date" value={fim} min={inicio} onChange={e => { if (e.target.value) setPeriodo([inicio, e.target.value]); }} className="bg-transparent outline-none" />
          </label>
          <select value={convenio ?? ""} onChange={e => setConvenio(e.target.value ? Number(e.target.value) : null)} className="h-9 max-w-[220px] rounded-lg border border-slate-200 px-2 text-sm font-semibold"><option value="">Convênio: todos</option>{opcoes?.convenios.map(o => <option key={o.id} value={o.id}>{o.nome}</option>)}</select>
          <select value={modalidade ?? ""} onChange={e => setModalidade(e.target.value ? Number(e.target.value) : null)} className="h-9 max-w-[220px] rounded-lg border border-slate-200 px-2 text-sm font-semibold"><option value="">Modalidade: todas</option>{opcoes?.modalidades.map(o => <option key={o.id} value={o.id}>{o.nome}</option>)}</select>
          <FiltroMedico medicos={medicos} valor={foco} nome={medicoFoco?.nome ?? null} onChange={setFoco} />
          <span className="text-xs text-slate-400">Situação e médias usam os meses completos até o fim do período.</span>
        </section>
        {erro && <div className="flex items-center gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-700"><AlertTriangle size={18} />{erro}</div>}

        {dados && foco !== null && (
          medicoFoco ? <FocoMedico m={medicoFoco} dados={dados} />
            : !carregando && <p className="rounded-3xl border border-dashed border-slate-300 p-10 text-center text-slate-500">Este médico não tem encaminhamentos nos 24 meses até o fim do período (com os filtros escolhidos).</p>
        )}
        {dados && foco === null && (
          <div className="space-y-8">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Kpi titulo="Médicos que encaminharam" valor={fmtN(ativos.length)} icone={Users} variacao={null} detalhe={`${fmtN(dados.totais.exames)} exames · ${fmtN(dados.totais.pacientes)} pacientes`} destaque={COR.primaria} />
              <Kpi titulo="Exames por paciente" valor={dados.totais.pacientes ? (dados.totais.exames / dados.totais.pacientes).toLocaleString("pt-BR", { maximumFractionDigits: 2 }) : "—"} icone={Stethoscope} variacao={null} detalhe={`${fmtP(dados.totais.exames ? Math.round((dados.totais.semSolicitante / dados.totais.exames) * 1000) / 10 : null)} dos exames sem solicitante informado`} destaque={COR.secundaria} />
              <Kpi titulo="Concentração do faturamento" valor={fmtP(concentracao(ativos.map(m => m.valor), 10))} icone={PieChart} variacao={null} detalhe={`10 maiores · ${fmtN(curvaAbc(ativos.map(m => m.valor)))} médicos fazem 80% do valor`} destaque={COR.ok} />
              <Kpi titulo="Valor encaminhado" valor={R(dados.totais.valor)} icone={Handshake} variacao={null} detalhe="produção dos exames do período" destaque={COR.ok} />
              <Kpi titulo="Pararam de encaminhar" valor={fmtN(parou.length)} icone={UserX} variacao={null} detalhe={`${R(parou.reduce((s, m) => s + m.perdaMensal, 0))} por mês deixando de entrar`} destaque={COR.critico} />
              <Kpi titulo="Em queda" valor={fmtN(queda.length)} icone={TrendingDown} variacao={null} detalhe={`${R(queda.reduce((s, m) => s + m.perdaMensal, 0))} por mês abaixo do habitual`} destaque={COR.atencao} />
              <Kpi titulo="Novos solicitantes" valor={fmtN(novos.length)} icone={Sparkles} variacao={null} detalhe="primeiro encaminhamento nos últimos 90 dias" destaque={COR.primaria} />
              <Kpi titulo="Crescendo" valor={fmtN(medicos.filter(m => m.situacao === "crescendo").length)} icone={TrendingUp} variacao={null} detalhe="últimos 3 meses acima de 130% da média" destaque={COR.ok} />
            </div>

            <div className="grid gap-6 xl:grid-cols-2">
              <Painel titulo="Pararam de encaminhar" subtitulo="Tinham ao menos 1 exame por mês e estão sem encaminhar há mais que o esperado. Ordenados pelo valor mensal que deixou de entrar." icone={UserX}>
                <ListaAlerta medicos={parou.slice(0, 12)} onAbrir={setSel} tipo="parou" />
              </Painel>
              <Painel titulo="Em queda" subtitulo="Média dos últimos 3 meses abaixo de 70% da média dos 9 anteriores." icone={ArrowDownRight}>
                <ListaAlerta medicos={queda.slice(0, 12)} onAbrir={setSel} tipo="queda" />
              </Painel>
            </div>

            <Painel titulo="Ranking de solicitantes" subtitulo="Quem mais influencia a produção da clínica no período." icone={TrendingUp}
              acao={<Alternador valor={rankBy} onChange={x => setRankBy(x as typeof rankBy)} opcoes={[["valor", "Faturamento"], ["exames", "Exames"], ["pacientes", "Pacientes"]]} />}>
              <RankingBarras itens={[...ativos].sort((a, b) => b[rankBy] - a[rankBy]).map(m => ({ chave: String(m.id), nome: `${m.nome}${m.especialidade ? ` · ${m.especialidade}` : ""}`, valor: m[rankBy], detalhe: `${fmtP(rankBy === "valor" ? m.participacaoValor : rankBy === "exames" ? m.participacaoExames : null)} · ${fmtN(m.pacientes)} pac.` }))}
                formatar={rankBy === "valor" ? undefined : fmtN} limite={15} />
            </Painel>

            <Painel titulo="Todos os solicitantes" subtitulo="Clique num médico para ver a evolução, as modalidades, os convênios e o contato." icone={Users}
              acao={<div className="flex flex-wrap items-center gap-2">
                <label className="flex h-9 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm"><Search size={15} className="text-slate-400" /><input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Nome, CRM, especialidade…" className="w-48 bg-transparent outline-none" /></label>
                <select value={filtroSit} onChange={e => setFiltroSit(e.target.value as typeof filtroSit)} className="h-9 rounded-lg border border-slate-200 px-2 text-sm font-semibold"><option value="todas">Todas as situações</option>{(Object.keys(ROTULO_SITUACAO) as Situacao[]).map(s => <option key={s} value={s}>{ROTULO_SITUACAO[s]}</option>)}</select>
                <select value={ordem} onChange={e => setOrdem(e.target.value as Ordem)} className="h-9 rounded-lg border border-slate-200 px-2 text-sm font-semibold"><option value="valor">Ordenar: faturamento</option><option value="exames">Exames</option><option value="pacientes">Pacientes</option><option value="crescimento">Crescimento</option><option value="diasSem">Dias sem encaminhar</option><option value="perda">Perda mensal</option></select>
                <button onClick={exportar} className="flex h-9 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"><Download size={15} />CSV</button>
              </div>}>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1200px] text-sm">
                  <thead><tr className="text-right text-xs uppercase tracking-wider text-slate-500">
                    <th className="rounded-l-xl bg-slate-50 px-3 py-2 text-left">Médico</th><th className="bg-slate-50 px-3 py-2">Exames</th><th className="bg-slate-50 px-3 py-2">Pacientes</th><th className="bg-slate-50 px-3 py-2">Ex./pac.</th>
                    <th className="bg-slate-50 px-3 py-2">Part. exames</th><th className="bg-slate-50 px-3 py-2">Faturamento</th><th className="bg-slate-50 px-3 py-2">Part. valor</th><th className="bg-slate-50 px-3 py-2">Média/mês</th>
                    <th className="bg-slate-50 px-3 py-2">Cresc. mensal</th><th className="bg-slate-50 px-3 py-2">Último</th><th className="rounded-r-xl bg-slate-50 px-3 py-2 text-left">Situação</th>
                  </tr></thead>
                  <tbody>
                    {lista.slice(0, 300).map(m => (
                      <tr key={m.id} onClick={() => setSel(m.id)} className={`cursor-pointer border-b border-slate-100 last:border-0 hover:bg-slate-50 ${sel === m.id ? "bg-blue-50" : ""}`}>
                        <td className="max-w-[260px] px-3 py-2"><b className="block truncate text-slate-900" title={m.nome}>{m.nome}</b><span className="block truncate text-xs text-slate-400">{[m.crm && `CRM ${m.crm}`, m.especialidade].filter(Boolean).join(" · ") || "—"}</span></td>
                        <td className="px-3 py-2 text-right font-semibold tabular-nums">{fmtN(m.exames)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{fmtN(m.pacientes)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{m.examesPorPaciente?.toLocaleString("pt-BR") ?? "—"}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-slate-500">{fmtP(m.participacaoExames)}</td>
                        <td className="px-3 py-2 text-right font-bold tabular-nums">{R(m.valor)}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-slate-500">{fmtP(m.participacaoValor)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{m.mediaMensal.toLocaleString("pt-BR")}</td>
                        <td className={`px-3 py-2 text-right font-bold tabular-nums ${m.crescimento === null ? "text-slate-400" : m.crescimento >= 0 ? "text-emerald-600" : "text-red-600"}`}>{m.crescimento === null ? "—" : `${m.crescimento > 0 ? "+" : ""}${fmtP(m.crescimento)}`}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{data(m.ultimo)}<span className={`block text-xs ${m.diasSem !== null && m.diasSem > m.limiteDias ? "font-bold text-red-600" : "text-slate-400"}`}>{m.diasSem === null ? "" : `há ${m.diasSem} dias`}</span></td>
                        <td className="px-3 py-2"><span className={`rounded-full px-2 py-0.5 text-xs font-bold ${COR_SIT[m.situacao]}`}>{ROTULO_SITUACAO[m.situacao]}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {lista.length > 300 && <p className="mt-2 text-xs text-slate-500">Mostrando 300 de {fmtN(lista.length)} médicos (o CSV tem todos).</p>}
            </Painel>
            <p className="text-xs text-slate-400">Solicitante = médico informado no exame do Clinux (ou o primeiro de “solicitantes do exame”). Faturamento = produção do exame (convênio + particular). Participação sobre o total do período, incluindo exames sem solicitante. Contatos vêm do cadastro de médicos do Clinux: use-os apenas para a relação comercial com o médico.</p>
          </div>
        )}
      </div>
      {medicoSel && dados && <Detalhe m={medicoSel} dados={dados} onFechar={() => setSel(null)} />}
    </main>
  );
}

function ListaAlerta({ medicos, onAbrir, tipo }: { medicos: Medico[]; onAbrir: (id: number) => void; tipo: "parou" | "queda" }) {
  if (!medicos.length) return <p className="py-8 text-center text-sm text-slate-400">{tipo === "parou" ? "Nenhum solicitante parou de encaminhar." : "Nenhum solicitante em queda."}</p>;
  return (
    <ul className="divide-y divide-slate-100">
      {medicos.map(m => (
        <li key={m.id}>
          <button onClick={() => onAbrir(m.id)} className="flex w-full items-center justify-between gap-3 px-1 py-2.5 text-left hover:bg-slate-50">
            <span className="min-w-0"><b className="block truncate text-slate-900">{m.nome}</b>
              <span className="block truncate text-xs text-slate-500">{tipo === "parou" ? `último em ${data(m.ultimo)} (há ${m.diasSem} dias) · média ${m.mediaMensal.toLocaleString("pt-BR")} exames/mês` : `${m.media3.toLocaleString("pt-BR")} exames/mês nos últimos 3 meses, antes ${m.media9.toLocaleString("pt-BR")}`}</span></span>
            <span className="shrink-0 text-right"><b className="tabular-nums text-red-600">{R(m.perdaMensal)}</b><span className="block text-xs text-slate-400">por mês</span></span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function Detalhe({ m, dados, onFechar }: { m: Medico; dados: RespostaSolicitantes; onFechar: () => void }) {
  return (
    <div className="fixed inset-0 z-[70] flex justify-end bg-slate-900/30" onClick={onFechar}>
      <aside className="h-full w-full max-w-2xl overflow-y-auto bg-white p-6 shadow-2xl" onClick={e => e.stopPropagation()}>
        <ResumoMedico m={m} dados={dados} acao={<button onClick={onFechar} aria-label="Fechar" className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"><X size={18} /></button>} />
      </aside>
    </div>
  );
}

/** Indicadores de um medico: cadastro, numeros do periodo, evolucao, modalidades e convenios. */
function ResumoMedico({ m, dados, acao }: { m: Medico; dados: RespostaSolicitantes; acao?: React.ReactNode }) {
  const mods = dados.modalidades.filter(x => x.medico === m.id).map(x => ({ chave: String(x.modalidade), nome: x.modalidade === null ? "Sem modalidade" : dados.nomes.modalidades[x.modalidade] ?? `Modalidade ${x.modalidade}`, valor: x.exames, detalhe: R(x.valor) })).sort((a, b) => b.valor - a.valor);
  const convs = dados.convenios.filter(x => x.medico === m.id).map(x => ({ chave: String(x.convenio), nome: x.convenio === null ? "Sem convênio" : dados.nomes.convenios[x.convenio] ?? `Convênio ${x.convenio}`, valor: x.exames, detalhe: R(x.valor) })).sort((a, b) => b.valor - a.valor);
  const serie = m.serie.map(s => ({ ...s, rotulo: rotuloMes(s.mes) }));
  return (
    <>
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-extrabold text-slate-900">{m.nome}</h2>
            <p className="text-sm text-slate-500">{[m.crm && `CRM ${m.crm}`, m.especialidade, m.cidade].filter(Boolean).join(" · ") || "Sem dados de cadastro"}</p>
            <span className={`mt-2 inline-block rounded-full px-2 py-0.5 text-xs font-bold ${COR_SIT[m.situacao]}`}>{ROTULO_SITUACAO[m.situacao]}</span>
          </div>
          {acao}
        </div>
        <div className="mt-4 flex flex-wrap gap-3 text-sm">
          {(m.celular || m.telefone) && <span className="flex items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-1.5"><Phone size={14} />{[m.celular, m.telefone].filter(Boolean).join(" · ")}</span>}
          {m.email && <span className="flex items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-1.5"><Mail size={14} />{m.email}</span>}
        </div>
        <div className="mt-5 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          {[["Exames no período", fmtN(m.exames)], ["Pacientes", fmtN(m.pacientes)], ["Faturamento", R(m.valor)], ["Média/mês (12m)", m.mediaMensal.toLocaleString("pt-BR")],
            ["Primeiro", data(m.primeiro)], ["Último", data(m.ultimo)], ["Dias sem encaminhar", m.diasSem === null ? "—" : String(m.diasSem)], ["Perda mensal est.", m.perdaMensal ? R(m.perdaMensal) : "—"]].map(([r, v]) => (
            <div key={r} className="rounded-2xl border border-slate-200 p-3"><p className="text-xs text-slate-500">{r}</p><p className="font-extrabold tabular-nums text-slate-900">{v}</p></div>
          ))}
        </div>
        <h3 className="mt-6 text-sm font-bold text-slate-700">Evolução mensal (13 meses)</h3>
        {serie.some(s => s.exames) ? (
          <div className="h-[240px]">
            <ResponsiveContainer>
              <ComposedChart data={serie} margin={{ top: 10, right: 0, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={COR.grade} vertical={false} />
                <XAxis dataKey="rotulo" tick={eixo} tickLine={false} axisLine={false} />
                <YAxis yAxisId="q" tick={eixo} tickLine={false} axisLine={false} width={36} allowDecimals={false} />
                <YAxis yAxisId="v" orientation="right" tick={eixo} tickLine={false} axisLine={false} width={60} tickFormatter={x => formatarReais(x, true).replace("R$ ", "")} />
                <Tooltip content={({ active, payload }) => active && payload?.length ? <CaixaTooltip titulo={String((payload[0].payload as { rotulo: string }).rotulo)} linhas={[{ cor: COR.primaria, rotulo: "Exames", valor: fmtN(Number((payload[0].payload as { exames: number }).exames)) }, { cor: COR.ok, rotulo: "Faturamento", valor: formatarReais(Number((payload[0].payload as { valor: number }).valor)) }]} /> : null} />
                <Bar yAxisId="q" dataKey="exames" fill={COR.primaria} fillOpacity={0.8} radius={[4, 4, 0, 0]} maxBarSize={22} />
                <Line yAxisId="v" type="monotone" dataKey="valor" stroke={COR.ok} strokeWidth={2.5} dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        ) : <Vazio altura={200} />}
        <div className="mt-6 grid gap-6 sm:grid-cols-2">
          <div><h3 className="mb-2 text-sm font-bold text-slate-700">Modalidades (período)</h3><RankingBarras itens={mods} formatar={fmtN} limite={8} /></div>
          <div><h3 className="mb-2 text-sm font-bold text-slate-700">Convênios (período)</h3><RankingBarras itens={convs} formatar={fmtN} limite={8} cor={COR.secundaria} /></div>
        </div>
    </>
  );
}

function FiltroMedico({ medicos, valor, nome, onChange }: { medicos: Medico[]; valor: number | null; nome: string | null; onChange: (id: number | null) => void }) {
  const [texto, setTexto] = useState("");
  const [aberto, setAberto] = useState(false);
  const achados = useMemo(() => {
    const b = texto.trim().toLowerCase();
    if (b.length < 2) return [];
    return medicos.filter(m => [m.nome, m.crm, m.especialidade].join(" ").toLowerCase().includes(b)).sort((a, z) => z.valor - a.valor).slice(0, 20);
  }, [medicos, texto]);
  if (valor !== null) return (
    <span className="flex h-9 items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 text-sm font-semibold text-blue-800">
      <Stethoscope size={14} /><span className="max-w-[240px] truncate">{nome ?? `Médico ${valor}`}</span>
      <button onClick={() => { onChange(null); window.history.replaceState(null, "", window.location.pathname); }} aria-label="Limpar médico" className="rounded p-0.5 hover:bg-blue-100"><X size={14} /></button>
    </span>
  );
  return (
    <div className="relative">
      <label className="flex h-9 items-center gap-2 rounded-lg border border-slate-200 px-2 text-sm"><Search size={14} className="text-slate-400" />
        <input value={texto} onChange={e => { setTexto(e.target.value); setAberto(true); }} onFocus={() => setAberto(true)} onBlur={() => setTimeout(() => setAberto(false), 150)} placeholder="Médico solicitante: todos" className="w-52 bg-transparent font-semibold outline-none placeholder:text-slate-700" />
      </label>
      {aberto && achados.length > 0 && (
        <ul className="absolute z-20 mt-1 max-h-72 w-80 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg">
          {achados.map(m => (
            <li key={m.id}><button onMouseDown={e => e.preventDefault()} onClick={() => { onChange(m.id); setTexto(""); setAberto(false); }} className="w-full px-3 py-2 text-left text-sm hover:bg-blue-50">
              <b className="block truncate">{m.nome}</b><span className="block truncate text-xs text-slate-500">{[m.crm && `CRM ${m.crm}`, m.especialidade, `${fmtN(m.exames)} exames no período`].filter(Boolean).join(" · ")}</span>
            </button></li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Pagina filtrada por um medico: indicadores dele e as visitas do comercial a ele (12 meses). */
function FocoMedico({ m, dados }: { m: Medico; dados: RespostaSolicitantes }) {
  const [visitas, setVisitas] = useState<Visita[] | null>(null);
  useEffect(() => {
    let vivo = true;
    setVisitas(null);
    const ate = iso(new Date(Date.now() + 90 * 86_400_000)), de = iso(new Date(Date.now() - 365 * 86_400_000));
    fetch(`/api/backend/clinux/comercial/visitas?${new URLSearchParams({ de, ate, medico: String(m.id) })}`, { cache: "no-store" })
      .then(r => (r.ok ? r.json() : { visitas: [] })).then(j => { if (vivo) setVisitas([...(j.visitas ?? [])].reverse()); }).catch(() => { if (vivo) setVisitas([]); });
    return () => { vivo = false; };
  }, [m.id]);
  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm"><ResumoMedico m={m} dados={dados} /></section>
      <Painel titulo="Visitas do comercial" subtitulo="Últimos 12 meses e próximas agendadas." icone={CalendarCheck}>
        {visitas === null ? <p className="py-6 text-center text-sm text-slate-400">Carregando…</p>
          : visitas.length === 0 ? <p className="py-6 text-center text-sm text-slate-400">Nenhuma visita registrada a este médico.</p>
          : <ul className="divide-y divide-slate-100">{visitas.map(v => (
            <li key={v.id} className="py-2.5 text-sm">
              <div className="flex items-center justify-between gap-2"><b className="tabular-nums">{new Date(v.inicio).toLocaleDateString("pt-BR")}</b><span className="text-xs font-semibold text-slate-500">{ROTULO_VISITA[v.status]}</span></div>
              {v.resultado && <p className="mt-0.5 text-slate-600">{v.resultado}</p>}
              {!v.resultado && v.objetivo && <p className="mt-0.5 text-slate-500">{v.objetivo}</p>}
            </li>))}</ul>}
      </Painel>
    </div>
  );
}
