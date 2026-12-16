"use client";

import { useAtualizacaoManual } from "@/hooks/useAtualizacaoManual";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CalendarRange, Cake, Download, Layers, ListOrdered, RefreshCw, Search, UserRound, Users, X } from "lucide-react";
import { COR, Kpi, Painel } from "@/components/dashboard/wait-charts";
import { Alternador } from "@/components/dashboard/laudos-charts";
import { AvisoCarregando } from "@/components/dashboard/carregando";
import { RankingBarras } from "@/components/dashboard/diretoria-charts";
import { NOME_SEXO, examesPorModalidade, rankingExames, resumoPacientes, rotuloFaixa, type FiltroPerfil, type RespostaPerfil, type Sexo } from "@/lib/perfil-pacientes";

const fmtN = (n: number) => Math.round(n).toLocaleString("pt-BR");
const fmtP = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
// Paleta categórica validada (light/dark); "não informado" em cinza neutro.
const COR_SEXO: Record<Sexo, string> = { F: "#d97706", M: "#2563eb", I: "#94a3b8" };

type Preset = "mes" | "anterior" | "3m" | "12m";
function periodo(p: Preset): [string, string] {
  const h = new Date();
  if (p === "mes") return [iso(new Date(h.getFullYear(), h.getMonth(), 1)), iso(h)];
  if (p === "anterior") return [iso(new Date(h.getFullYear(), h.getMonth() - 1, 1)), iso(new Date(h.getFullYear(), h.getMonth(), 0))];
  if (p === "3m") return [iso(new Date(h.getFullYear(), h.getMonth() - 2, 1)), iso(h)];
  return [iso(new Date(h.getFullYear(), h.getMonth() - 11, 1)), iso(h)];
}
type Opcao = { id: number; nome: string };

export default function PerfilPacientes() {
  const [preset, setPreset] = useState<Preset>("3m");
  const [[inicio, fim], setPeriodo] = useState<[string, string]>(() => periodo("3m"));
  const [modalidade, setModalidade] = useState<number | null>(null);
  const [convenio, setConvenio] = useState<number | null>(null);
  const [opcoes, setOpcoes] = useState<{ convenios: Opcao[]; modalidades: Opcao[] } | null>(null);
  const [dados, setDados] = useState<RespostaPerfil | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [forcar, atualizar] = useAtualizacaoManual();
  const [filtro, setFiltro] = useState<FiltroPerfil>({});

  useEffect(() => { fetch("/api/backend/clinux/dashboard/perfil-pacientes/opcoes", { cache: "no-store" }).then(r => r.json()).then(j => { if (j.convenios) setOpcoes(j); }).catch(() => undefined); }, []);
  useEffect(() => {
    let vivo = true;
    setCarregando(true);
    const qs = new URLSearchParams({ inicio, fim, ...(modalidade ? { modalidade: String(modalidade) } : {}), ...(convenio ? { convenio: String(convenio) } : {}), ...(forcar() ? { atualizar: "1" } : {}) });
    fetch(`/api/backend/clinux/dashboard/perfil-pacientes?${qs}`, { cache: "no-store" }).then(async r => {
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Não foi possível carregar os dados.");
      if (vivo) { setDados(j); setErro(""); }
    }).catch(e => { if (vivo) setErro(e instanceof Error ? e.message : "Erro"); }).finally(() => { if (vivo) setCarregando(false); });
    return () => { vivo = false; };
  }, [inicio, fim, modalidade, convenio, forcar]);

  const faixas = dados?.faixas ?? [];
  const resumo = useMemo(() => (dados ? resumoPacientes(dados.pacientes, dados.faixas) : null), [dados]);
  const ranking = useMemo(() => rankingExames(dados?.exames ?? [], filtro), [dados, filtro]);
  const modalidades = useMemo(() => examesPorModalidade(dados?.exames ?? [], filtro), [dados, filtro]);
  const nomeProc = (id: number | null) => (id === null ? "Sem procedimento" : dados?.nomes.procedimentos[id] ?? `Procedimento ${id}`);
  const nomeMod = (id: number | null) => (id === null ? "Sem modalidade" : dados?.nomes.modalidades[id] ?? `Modalidade ${id}`);
  const alternarSexo = (s: Sexo) => setFiltro(f => ({ ...f, sexo: f.sexo === s ? undefined : s }));
  const alternarFaixa = (i: number) => setFiltro(f => ({ ...f, faixa: f.faixa === i ? undefined : i }));
  const textoFiltro = [filtro.sexo ? NOME_SEXO[filtro.sexo] : "", filtro.faixa !== undefined ? `${rotuloFaixa(faixas, filtro.faixa)} anos` : ""].filter(Boolean).join(" · ");
  const topoSexo = resumo ? [...resumo.porSexo].filter(s => s.sexo !== "I").sort((a, b) => b.pacientes - a.pacientes)[0] : null;

  return (
    <main className="p-4 md:p-8">
      <AvisoCarregando ativo={carregando} mensagem="Carregando o perfil epidemiológico…" />
      <div className="mx-auto max-w-[1400px] space-y-6 pb-24">
        <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex items-center gap-4">
            <span className="system-icon flex h-14 w-14 items-center justify-center rounded-2xl"><Users size={28} /></span>
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-600">Analíticos · Recepção</p>
              <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">Perfil epidemiológico</h1>
              <p className="text-sm text-slate-500">Quais exames mais fazemos, qual sexo e qual idade mais nos procuram. Clique num sexo ou numa faixa de idade para ver os exames desse público.</p>
            </div>
          </div>
          <div className="flex items-center gap-3 text-sm text-slate-500">
            {dados && <span>Atualizado às {new Date(dados.atualizadoEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span>}
            <button onClick={() => atualizar()} disabled={carregando} className="flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"><RefreshCw size={16} className={carregando ? "animate-spin" : ""} />Atualizar</button>
          </div>
        </header>

        <section className="flex flex-wrap items-center gap-2 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
          <Alternador valor={preset} onChange={x => { setPreset(x as Preset); setPeriodo(periodo(x as Preset)); }} opcoes={[["mes", "Mês atual"], ["anterior", "Mês anterior"], ["3m", "3 meses"], ["12m", "12 meses"]]} />
          <label className="flex items-center gap-2 rounded-2xl border border-slate-200 px-3 py-1.5 text-sm">
            <CalendarRange size={16} className="text-slate-400" />
            <input type="date" value={inicio} max={fim} onChange={e => { if (e.target.value) setPeriodo([e.target.value, fim]); }} className="bg-transparent outline-none" />
            <span className="text-slate-400">até</span>
            <input type="date" value={fim} min={inicio} onChange={e => { if (e.target.value) setPeriodo([inicio, e.target.value]); }} className="bg-transparent outline-none" />
          </label>
          <select value={modalidade ?? ""} onChange={e => setModalidade(e.target.value ? Number(e.target.value) : null)} className="h-9 max-w-[220px] rounded-lg border border-slate-200 px-2 text-sm font-semibold"><option value="">Modalidade: todas</option>{opcoes?.modalidades.map(o => <option key={o.id} value={o.id}>{o.nome}</option>)}</select>
          <select value={convenio ?? ""} onChange={e => setConvenio(e.target.value ? Number(e.target.value) : null)} className="h-9 max-w-[220px] rounded-lg border border-slate-200 px-2 text-sm font-semibold"><option value="">Convênio: todos</option>{opcoes?.convenios.map(o => <option key={o.id} value={o.id}>{o.nome}</option>)}</select>
          {(modalidade || convenio) && <button onClick={() => { setModalidade(null); setConvenio(null); }} className="flex items-center gap-1 text-sm font-semibold text-slate-500 hover:text-red-600"><X size={14} />Limpar</button>}
          <span className="text-xs text-slate-400">Exames realizados no período, pela data do exame.</span>
        </section>
        {erro && <div className="flex items-center gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-700"><AlertTriangle size={18} />{erro}</div>}

        {dados && resumo && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Kpi titulo="Pacientes atendidos" valor={fmtN(resumo.total)} icone={Users} variacao={null} detalhe={`${fmtN(resumo.exames)} exames · ${resumo.total ? (resumo.exames / resumo.total).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) : "0"} por paciente`} destaque={COR.primaria} />
              <Kpi titulo="Sexo que mais atendemos" valor={topoSexo && topoSexo.pacientes ? NOME_SEXO[topoSexo.sexo] : "—"} icone={UserRound} variacao={null} detalhe={topoSexo ? `${fmtP(topoSexo.pct)} dos pacientes` : ""} destaque={topoSexo ? COR_SEXO[topoSexo.sexo] : COR.primaria} />
              <Kpi titulo="Faixa de idade que mais vem" valor={resumo.faixaTopo ? `${resumo.faixaTopo.rotulo} anos` : "—"} icone={Cake} variacao={null} detalhe={resumo.faixaTopo ? `${fmtP(resumo.faixaTopo.pct)} dos pacientes · idade mais comum: ${resumo.moda ?? "—"} anos` : ""} destaque={COR.secundaria} />
              <Kpi titulo="Idade típica" valor={resumo.mediana !== null ? `${resumo.mediana} anos` : "—"} icone={Cake} variacao={null} detalhe={`mediana · média ${resumo.media !== null ? resumo.media.toLocaleString("pt-BR") : "—"} anos${resumo.semIdade ? ` · ${fmtN(resumo.semIdade)} sem data de nascimento` : ""}`} destaque={COR.ok} />
            </div>

            <div className="grid gap-6 xl:grid-cols-5">
              <Painel titulo="Sexo dos pacientes" subtitulo="Cada paciente conta uma vez no período. Clique para ver os exames de cada sexo." icone={UserRound} className="xl:col-span-2">
                <BarraSexo porSexo={resumo.porSexo} selecionado={filtro.sexo} onSelecionar={alternarSexo} />
              </Painel>
              <Painel titulo="Idade dos pacientes" subtitulo="Pirâmide por faixa: feminino à esquerda, masculino à direita (idade no primeiro exame do período). Clique numa faixa para filtrar." icone={Cake} className="xl:col-span-3">
                <Piramide porFaixa={resumo.porFaixa} selecionada={filtro.faixa} onSelecionar={alternarFaixa} />
              </Painel>
            </div>

            <div className="grid gap-6 xl:grid-cols-3">
              <Painel titulo="Exames mais realizados" subtitulo={`Ranking por quantidade de exames${textoFiltro ? ` · ${textoFiltro}` : ""}.`} icone={ListOrdered} className="xl:col-span-2"
                acao={textoFiltro ? <button onClick={() => setFiltro({})} className="flex h-9 items-center gap-1 rounded-xl bg-blue-50 px-3 text-sm font-bold text-blue-700 hover:bg-blue-100"><X size={14} />{textoFiltro}</button> : undefined}>
                <TabelaExames ranking={ranking} nomeProc={nomeProc} nomeMod={nomeMod} inicio={inicio} fim={fim} filtro={textoFiltro} />
              </Painel>
              <Painel titulo="Por modalidade" subtitulo={`Exames por modalidade${textoFiltro ? ` · ${textoFiltro}` : ""}.`} icone={Layers}>
                <RankingBarras itens={modalidades.map(m => ({ chave: String(m.modalidade), nome: nomeMod(m.modalidade), valor: m.exames, detalhe: fmtP(ranking.total ? (m.exames / ranking.total) * 100 : 0) }))} formatar={fmtN} limite={10} cor={COR.primaria} />
              </Painel>
            </div>

            <p className="text-xs text-slate-500">
              <b>Paciente</b> conta uma vez no período, com a idade no primeiro exame. <b>Exames</b> contam um a um (o mesmo paciente pode fazer vários). Sexo e data de nascimento vêm do cadastro do paciente no Clinux;
              sem data de nascimento (ou com data inválida) o paciente fica em “Sem idade”. Só números agregados: nenhum dado pessoal sai desta tela.
            </p>
          </div>
        )}
      </div>
    </main>
  );
}

function BarraSexo({ porSexo, selecionado, onSelecionar }: { porSexo: Array<{ sexo: Sexo; pacientes: number; pct: number; exames: number }>; selecionado?: Sexo; onSelecionar: (s: Sexo) => void }) {
  const visiveis = porSexo.filter(s => s.pacientes > 0);
  if (!visiveis.length) return <p className="py-10 text-center text-sm text-slate-400">Nenhum paciente no período.</p>;
  return (
    <div className="space-y-5">
      <div className="flex h-10 w-full gap-[2px] overflow-hidden rounded-xl" role="img" aria-label={visiveis.map(s => `${NOME_SEXO[s.sexo]} ${fmtP(s.pct)}`).join(", ")}>
        {visiveis.map(s => (
          <button key={s.sexo} type="button" onClick={() => onSelecionar(s.sexo)} title={`${NOME_SEXO[s.sexo]}: ${fmtN(s.pacientes)} pacientes (${fmtP(s.pct)}) · ${fmtN(s.exames)} exames`}
            className="h-full transition hover:brightness-110" style={{ width: `${Math.max(s.pct, 1.5)}%`, background: COR_SEXO[s.sexo], opacity: selecionado && selecionado !== s.sexo ? 0.3 : 1 }} />
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-1 2xl:grid-cols-3">
        {visiveis.map(s => (
          <button key={s.sexo} type="button" onClick={() => onSelecionar(s.sexo)} aria-pressed={selecionado === s.sexo}
            className={`rounded-2xl border p-3 text-left transition hover:shadow-md ${selecionado === s.sexo ? "border-blue-400 bg-blue-50/60" : "border-slate-200"}`}>
            <span className="flex items-center gap-2 text-sm font-semibold text-slate-600"><span className="h-3 w-3 rounded-full" style={{ background: COR_SEXO[s.sexo] }} />{NOME_SEXO[s.sexo]}</span>
            <span className="block text-2xl font-extrabold text-slate-900">{fmtP(s.pct)}</span>
            <span className="block text-xs text-slate-500">{fmtN(s.pacientes)} pacientes · {fmtN(s.exames)} exames</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function Piramide({ porFaixa, selecionada, onSelecionar }: { porFaixa: Array<{ faixa: number; rotulo: string; pacientes: number; pct: number; F: number; M: number; I: number }>; selecionada?: number; onSelecionar: (i: number) => void }) {
  const [tabela, setTabela] = useState(false);
  const linhas = [...porFaixa].filter(f => f.faixa >= 0).reverse(); // mais velhos em cima, como numa pirâmide etária
  const sem = porFaixa.find(f => f.faixa === -1);
  const max = Math.max(1, ...linhas.flatMap(f => [f.F, f.M]));
  if (!linhas.some(f => f.pacientes)) return <p className="py-10 text-center text-sm text-slate-400">Nenhum paciente com idade no período.</p>;
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span className="flex items-center gap-4">
          <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm" style={{ background: COR_SEXO.F }} />Feminino</span>
          <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm" style={{ background: COR_SEXO.M }} />Masculino</span>
        </span>
        <button onClick={() => setTabela(t => !t)} className="font-semibold text-blue-600 hover:underline">{tabela ? "Ver gráfico" : "Ver tabela"}</button>
      </div>
      {tabela ? (
        <table className="w-full text-sm">
          <thead><tr className="text-right text-xs uppercase tracking-wider text-slate-500"><th className="px-2 py-1.5 text-left">Faixa</th><th className="px-2 py-1.5">Feminino</th><th className="px-2 py-1.5">Masculino</th><th className="px-2 py-1.5">Não inf.</th><th className="px-2 py-1.5">Total</th><th className="px-2 py-1.5">%</th></tr></thead>
          <tbody>{[...linhas].reverse().concat(sem && sem.pacientes ? [sem] : []).map(f => (
            <tr key={f.faixa} className="border-b border-slate-100 text-right tabular-nums"><td className="px-2 py-1.5 text-left font-semibold">{f.rotulo}{f.faixa >= 0 ? " anos" : ""}</td><td className="px-2 py-1.5">{fmtN(f.F)}</td><td className="px-2 py-1.5">{fmtN(f.M)}</td><td className="px-2 py-1.5">{fmtN(f.I)}</td><td className="px-2 py-1.5 font-bold">{fmtN(f.pacientes)}</td><td className="px-2 py-1.5">{fmtP(f.pct)}</td></tr>
          ))}</tbody>
        </table>
      ) : (
        <div className="space-y-1.5">
          {linhas.map(f => {
            const ativo = selecionada === undefined || selecionada === f.faixa;
            const dica = `${f.rotulo} anos: ${fmtN(f.pacientes)} pacientes (${fmtP(f.pct)}) · feminino ${fmtN(f.F)} · masculino ${fmtN(f.M)}${f.I ? ` · não informado ${fmtN(f.I)}` : ""}`;
            return (
              <button key={f.faixa} type="button" onClick={() => onSelecionar(f.faixa)} title={dica} aria-pressed={selecionada === f.faixa}
                className={`grid w-full grid-cols-[1fr_88px_1fr] items-center gap-2 rounded-lg py-0.5 transition hover:bg-slate-50 ${ativo ? "" : "opacity-35"}`}>
                <span className="flex items-center justify-end gap-2">
                  <span className="text-xs tabular-nums text-slate-600">{f.F ? fmtN(f.F) : ""}</span>
                  <span className="h-6 rounded-l-[4px]" style={{ width: `${(f.F / max) * 85}%`, background: COR_SEXO.F, minWidth: f.F ? 2 : 0 }} />
                </span>
                <span className="text-center text-xs font-bold text-slate-700">{f.rotulo}<span className="block text-[10px] font-normal text-slate-400">{fmtP(f.pct)}</span></span>
                <span className="flex items-center gap-2">
                  <span className="h-6 rounded-r-[4px]" style={{ width: `${(f.M / max) * 85}%`, background: COR_SEXO.M, minWidth: f.M ? 2 : 0 }} />
                  <span className="text-xs tabular-nums text-slate-600">{f.M ? fmtN(f.M) : ""}</span>
                </span>
              </button>
            );
          })}
          {sem && sem.pacientes > 0 && (
            <button type="button" onClick={() => onSelecionar(-1)} aria-pressed={selecionada === -1} className={`mt-2 w-full rounded-lg py-1 text-center text-xs text-slate-500 hover:bg-slate-50 ${selecionada !== undefined && selecionada !== -1 ? "opacity-35" : ""}`}>
              Sem idade (sem data de nascimento): <b>{fmtN(sem.pacientes)}</b> pacientes ({fmtP(sem.pct)})
            </button>
          )}
        </div>
      )}
    </div>
  );
}

const LIMITE = 20;

function TabelaExames({ ranking, nomeProc, nomeMod, inicio, fim, filtro }: {
  ranking: ReturnType<typeof rankingExames>; nomeProc: (id: number | null) => string; nomeMod: (id: number | null) => string
  inicio: string; fim: string; filtro: string
}) {
  const [busca, setBusca] = useState("");
  const [todos, setTodos] = useState(false);
  const lista = useMemo(() => {
    const b = busca.trim().toLowerCase();
    return b ? ranking.itens.filter(i => nomeProc(i.procedimento).toLowerCase().includes(b) || nomeMod(i.modalidade).toLowerCase().includes(b)) : ranking.itens;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ranking, busca]);
  const max = Math.max(1, ...ranking.itens.slice(0, 1).map(i => i.exames));
  const visiveis = todos || busca ? lista : lista.slice(0, LIMITE);

  function exportar() {
    const cab = ["Posição", "Procedimento", "Modalidade", "Exames", "% dos exames", "Feminino", "Masculino", "Não informado"];
    const linhas = ranking.itens.map(i => [String(i.posicao), nomeProc(i.procedimento), nomeMod(i.modalidade), String(i.exames), i.pct.toFixed(1).replace(".", ","), String(i.F), String(i.M), String(i.I)]);
    const csv = [cab, ...linhas].map(l => l.map(y => `"${String(y).replace(/"/g, '""')}"`).join(";")).join("\n");
    const url = URL.createObjectURL(new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = `exames-mais-realizados-${inicio}-a-${fim}${filtro ? `-${filtro.replace(/[^\w]+/g, "-").toLowerCase()}` : ""}.csv`; a.click(); URL.revokeObjectURL(url);
  }

  if (!ranking.itens.length) return <p className="py-10 text-center text-sm text-slate-400">Nenhum exame com esses filtros.</p>;
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm text-slate-500">
        <span>{fmtN(ranking.total)} exames · {fmtN(ranking.itens.length)} procedimentos diferentes</span>
        <div className="flex items-center gap-2">
          <label className="flex h-9 items-center gap-2 rounded-xl border border-slate-200 px-2 text-sm"><Search size={14} className="text-slate-400" /><input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar exame" className="w-36 bg-transparent outline-none" /></label>
          <button onClick={exportar} className="flex h-9 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 font-semibold text-slate-700 hover:bg-slate-50"><Download size={15} />CSV</button>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead><tr className="text-left text-xs uppercase tracking-wider text-slate-500">
            <th className="rounded-l-xl bg-slate-50 px-3 py-2 w-10">#</th><th className="bg-slate-50 px-3 py-2">Exame</th><th className="bg-slate-50 px-3 py-2 text-right">Exames</th>
            <th className="bg-slate-50 px-3 py-2 w-[30%]">Participação</th><th className="rounded-r-xl bg-slate-50 px-3 py-2">Feminino / masculino</th>
          </tr></thead>
          <tbody>{visiveis.map(i => {
            const comSexo = i.F + i.M;
            return (
              <tr key={String(i.procedimento)} className="border-b border-slate-100">
                <td className="px-3 py-2 font-bold tabular-nums text-slate-400">{i.posicao}</td>
                <td className="px-3 py-2"><span className="font-semibold text-slate-900">{nomeProc(i.procedimento)}</span><span className="block text-xs text-slate-400">{nomeMod(i.modalidade)}</span></td>
                <td className="px-3 py-2 text-right font-bold tabular-nums text-slate-900">{fmtN(i.exames)}</td>
                <td className="px-3 py-2"><span className="flex items-center gap-2"><span className="h-2.5 rounded-r-[4px]" style={{ width: `${(i.exames / max) * 75}%`, background: COR.primaria, minWidth: 2 }} /><span className="text-xs tabular-nums text-slate-600">{fmtP(i.pct)}</span></span></td>
                <td className="px-3 py-2">
                  {comSexo ? (
                    <span className="flex items-center gap-2" title={`Feminino ${fmtN(i.F)} · masculino ${fmtN(i.M)}${i.I ? ` · não informado ${fmtN(i.I)}` : ""}`}>
                      <span className="flex h-2.5 w-24 gap-[2px] overflow-hidden rounded-full">
                        {i.F > 0 && <span style={{ width: `${(i.F / comSexo) * 100}%`, background: COR_SEXO.F }} />}
                        {i.M > 0 && <span style={{ width: `${(i.M / comSexo) * 100}%`, background: COR_SEXO.M }} />}
                      </span>
                      <span className="text-xs tabular-nums text-slate-600">{Math.round((i.F / comSexo) * 100)}% F</span>
                    </span>
                  ) : <span className="text-xs text-slate-400">—</span>}
                </td>
              </tr>
            );
          })}</tbody>
        </table>
      </div>
      {!busca && lista.length > LIMITE && (
        <button onClick={() => setTodos(t => !t)} className="mt-3 w-full rounded-xl border border-slate-200 py-2 text-sm font-bold text-slate-600 transition hover:bg-slate-50">
          {todos ? "Mostrar só os 20 primeiros" : `Ver todos (${fmtN(lista.length)})`}
        </button>
      )}
    </div>
  );
}

