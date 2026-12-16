"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CalendarCheck, CalendarClock, CheckCircle2, Download, Search, Stethoscope, X } from "lucide-react";
import { Painel } from "@/components/dashboard/wait-charts";
import { formatarReais } from "@/lib/diretoria";

// Contas a pagar título a título (/clinux/financeiro/pagar/*): lista de um item dos rankings e contas do dia.

export type Titulo = {
  lancamento: number; fornecedor: string | null; conta: string | null; grupo: string | null; centro: string | null
  historico: string | null; documento: string | null; emissao: string | null; vencimento: string | null; pagamento: string | null
  previsto: number; pago: number; acrescimos: number; desconto: number; forma: string | null; banco: string | null; vale: boolean
};
export type Dimensao = "fornecedor" | "categoria" | "conta" | "centro" | "forma";
type RespostaTitulos = { total: { titulos: number; valor: number }; limite: number; vales: { titulos: number; valor: number }; titulos: Titulo[] };
type Lista = { titulos: number; valor: number; lista: Titulo[] };
type RespostaDia = {
  dia: string; hoje: string; limiteAtingido: boolean
  pagas: Lista; vencem: Lista & { abertas: { titulos: number; valor: number } }; vencidas: Lista; vales: { titulos: number; valor: number }
};

const R = (n: number) => formatarReais(n);
const data = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "—");
const hojeIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const DIM_ROTULO: Record<Dimensao, string> = { fornecedor: "Fornecedor", categoria: "Categoria", conta: "Conta", centro: "Centro de custo", forma: "Forma de pagamento" };

function exportarCsv(nome: string, titulos: Titulo[]) {
  const cab = ["Lançamento", "Fornecedor", "Conta", "Categoria", "Centro de custo", "Histórico", "Documento", "Emissão", "Vencimento", "Pagamento", "Valor previsto", "Valor pago", "Juros/multa", "Desconto", "Forma", "Banco", "Vale de médico"];
  const v = (n: number) => n.toFixed(2).replace(".", ",");
  const linhas = titulos.map(t => [t.lancamento, t.fornecedor ?? "", t.conta ?? "", t.grupo ?? "", t.centro ?? "", t.historico ?? "", t.documento ?? "", data(t.emissao), data(t.vencimento), data(t.pagamento), v(t.previsto), v(t.pago), v(t.acrescimos), v(t.desconto), t.forma ?? "", t.banco ?? "", t.vale ? "Sim" : ""]);
  const csv = [cab, ...linhas].map(l => l.map(x => `"${String(x).replace(/"/g, '""')}"`).join(";")).join("\n");
  const url = URL.createObjectURL(new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a"); a.href = url; a.download = `${nome}.csv`; a.click(); URL.revokeObjectURL(url);
}

/** Tabela de títulos com busca; "valor" mostra o pago (pagos) ou o previsto (em aberto). */
function TabelaTitulos({ titulos, modo, vazio }: { titulos: Titulo[]; modo: "pago" | "aberto" | "dia"; vazio: string }) {
  const [busca, setBusca] = useState("");
  const [soVales, setSoVales] = useState(false);
  const temVales = titulos.some(t => t.vale);
  const lista = useMemo(() => {
    const b = busca.trim().toLowerCase();
    return titulos.filter(t => (!soVales || t.vale) && (!b || [t.fornecedor, t.conta, t.historico, t.documento, t.centro].join(" ").toLowerCase().includes(b)));
  }, [titulos, busca, soVales]);
  if (!titulos.length) return <p className="py-8 text-center text-sm text-slate-400">{vazio}</p>;
  const hoje = hojeIso();
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex h-9 flex-1 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm"><Search size={15} className="text-slate-400" />
          <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Fornecedor, conta, histórico, documento…" className="w-full bg-transparent outline-none" /></label>
        {temVales && <button type="button" onClick={() => setSoVales(v => !v)} aria-pressed={soVales}
          className={`flex h-9 items-center gap-1.5 rounded-xl border px-3 text-sm font-semibold ${soVales ? "border-violet-300 bg-violet-50 text-violet-800" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}><Stethoscope size={14} />Só vales</button>}
      </div>
      <div className="overflow-x-auto rounded-2xl border border-slate-200">
        <table className="w-full min-w-[760px] text-sm">
          <thead><tr className="bg-slate-50 text-left text-xs uppercase tracking-wider text-slate-500">
            <th className="px-3 py-2">Fornecedor / histórico</th><th className="px-3 py-2">Conta</th><th className="px-3 py-2 text-right">Vencimento</th>
            <th className="px-3 py-2 text-right">{modo === "aberto" ? "Situação" : "Pagamento"}</th><th className="px-3 py-2 text-right">Valor</th>
          </tr></thead>
          <tbody>
            {lista.map((t, i) => {
              const pago = !!t.pagamento;
              const valor = pago ? t.pago : t.previsto;
              const atrasado = !pago && t.vencimento !== null && t.vencimento < hoje;
              return (
                <tr key={`${t.lancamento}-${t.vencimento}-${i}`} className="border-t border-slate-100 align-top">
                  <td className="max-w-[320px] px-3 py-2">
                    <b className="block truncate text-slate-900" title={t.fornecedor ?? ""}>{t.fornecedor ?? "Sem fornecedor"}</b>
                    <span className="block truncate text-xs text-slate-500" title={t.historico ?? ""}>{[t.historico, t.documento && `doc. ${t.documento}`, `lanç. ${t.lancamento}`].filter(Boolean).join(" · ")}</span>
                    {t.vale && <span className="mt-0.5 inline-flex items-center gap-1 rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-bold text-violet-800"><Stethoscope size={11} />Vale de médico</span>}
                  </td>
                  <td className="max-w-[200px] px-3 py-2"><span className="block truncate text-slate-700" title={t.conta ?? ""}>{t.conta ?? "—"}</span><span className="block truncate text-xs text-slate-400">{t.centro ?? t.grupo ?? ""}</span></td>
                  <td className={`whitespace-nowrap px-3 py-2 text-right tabular-nums ${atrasado ? "font-bold text-red-600" : ""}`}>{data(t.vencimento)}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right">
                    {pago ? <><span className="tabular-nums">{data(t.pagamento)}</span><span className="block text-xs text-slate-400">{[t.forma, t.banco].filter(Boolean).join(" · ")}</span></>
                      : <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${atrasado ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800"}`}>{atrasado ? "Vencida" : "Em aberto"}</span>}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right">
                    <b className="tabular-nums text-slate-900">{R(valor)}</b>
                    {pago && (t.acrescimos > 0 || t.desconto > 0) && <span className="block text-xs text-slate-400">{t.acrescimos > 0 ? `+${R(t.acrescimos)} juros/multa` : ""}{t.desconto > 0 ? ` −${R(t.desconto)} desc.` : ""}</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {lista.length !== titulos.length && <p className="text-xs text-slate-500">{lista.length} de {titulos.length} títulos · {R(lista.reduce((s, t) => s + (t.pagamento ? t.pago : t.previsto), 0))}</p>}
    </div>
  );
}

/** Gaveta com os títulos de um item do ranking (ex.: conta HONORARIOS MEDICOS). */
export function DetalheTitulos({ base, dimensao, chave, nome, inicio, fim, onFechar }: {
  base: "pago" | "aberto"; dimensao: Dimensao; chave: string; nome: string; inicio: string; fim: string; onFechar: () => void;
}) {
  const [dados, setDados] = useState<RespostaTitulos | null>(null);
  const [erro, setErro] = useState("");
  useEffect(() => {
    let vivo = true;
    setDados(null); setErro("");
    const qs = new URLSearchParams({ base, dimensao, chave, ...(base === "pago" ? { inicio, fim } : {}) });
    fetch(`/api/backend/clinux/financeiro/pagar/titulos?${qs}`, { cache: "no-store" }).then(async r => {
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Não foi possível carregar os títulos.");
      if (vivo) setDados(j);
    }).catch(e => { if (vivo) setErro(e instanceof Error ? e.message : "Erro"); });
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onFechar(); };
    window.addEventListener("keydown", esc);
    return () => { vivo = false; window.removeEventListener("keydown", esc); };
  }, [base, dimensao, chave, inicio, fim, onFechar]);

  return (
    <div className="fixed inset-0 z-[70] flex justify-end bg-slate-900/30" onClick={onFechar}>
      <aside className="h-full w-full max-w-4xl overflow-y-auto bg-white p-6 shadow-2xl" onClick={e => e.stopPropagation()} role="dialog" aria-label={`Títulos de ${nome}`}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-blue-600">{DIM_ROTULO[dimensao]} · {base === "pago" ? `pagos de ${data(inicio)} a ${data(fim)}` : "em aberto hoje"}</p>
            <h2 className="text-xl font-extrabold text-slate-900">{nome}</h2>
            {dados && <p className="text-sm text-slate-500">{dados.total.titulos.toLocaleString("pt-BR")} {dados.total.titulos === 1 ? "título" : "títulos"} · <b className="text-slate-800">{R(dados.total.valor)}</b>
              {dados.vales.titulos > 0 && <> · <span className="font-semibold text-violet-700">{dados.vales.titulos} vales de médicos ({R(dados.vales.valor)})</span></>}</p>}
          </div>
          <div className="flex items-center gap-2">
            {dados && dados.titulos.length > 0 && <button type="button" onClick={() => exportarCsv(`titulos-${nome.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`, dados.titulos)} className="flex h-9 items-center gap-2 rounded-xl border border-slate-200 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"><Download size={15} />CSV</button>}
            <button onClick={onFechar} aria-label="Fechar" className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"><X size={18} /></button>
          </div>
        </div>
        <div className="mt-5">
          {erro ? <p className="flex items-center gap-2 rounded-2xl bg-red-50 p-4 text-sm font-semibold text-red-700"><AlertTriangle size={16} />{erro}</p>
            : !dados ? <p className="py-10 text-center text-sm text-slate-400">Carregando os títulos…</p>
            : <>
              <TabelaTitulos titulos={dados.titulos} modo={base} vazio="Nenhum título encontrado." />
              {dados.total.titulos > dados.titulos.length && <p className="mt-2 text-xs text-amber-700">A lista e o CSV incluem {dados.limite} de {dados.total.titulos.toLocaleString("pt-BR")} títulos. Os totais incluem todos.</p>}
              {dimensao === "centro" && base === "pago" && <p className="mt-2 text-xs text-slate-500">Títulos com rateio aparecem com a parte deste centro de custo.</p>}
            </>}
        </div>
      </aside>
    </div>
  );
}

type Aba = "vencem" | "pagas" | "vencidas";

/** Contas do dia: o que vence, o que foi pago e o que está vencido em aberto. */
export function ContasDoDia() {
  const [dia, setDia] = useState(hojeIso());
  const [aba, setAba] = useState<Aba>("vencem");
  const [dados, setDados] = useState<RespostaDia | null>(null);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(true);
  useEffect(() => {
    let vivo = true;
    setCarregando(true);
    fetch(`/api/backend/clinux/financeiro/pagar/dia?${new URLSearchParams({ data: dia })}`, { cache: "no-store" }).then(async r => {
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Não foi possível carregar as contas do dia.");
      if (vivo) { setDados(j); setErro(""); }
    }).catch(e => { if (vivo) setErro(e instanceof Error ? e.message : "Erro"); }).finally(() => { if (vivo) setCarregando(false); });
    return () => { vivo = false; };
  }, [dia]);

  const ehHoje = dia === hojeIso();
  const rotuloDia = ehHoje ? "hoje" : `em ${data(dia)}`;
  const cartoes: Array<{ id: Aba; titulo: string; icone: typeof CalendarClock; cor: string; valor: number; qtd: number; detalhe: string }> = dados ? [
    { id: "vencem", titulo: `Vencem ${rotuloDia}`, icone: CalendarClock, cor: "text-amber-600", valor: dados.vencem.valor, qtd: dados.vencem.titulos,
      detalhe: dados.vencem.abertas.titulos ? `${dados.vencem.abertas.titulos} ainda em aberto (${R(dados.vencem.abertas.valor)})` : dados.vencem.titulos ? "todas pagas" : "nenhuma" },
    { id: "pagas", titulo: `Pagas ${rotuloDia}`, icone: CheckCircle2, cor: "text-emerald-600", valor: dados.pagas.valor, qtd: dados.pagas.titulos,
      detalhe: dados.vales.titulos ? `inclui ${dados.vales.titulos} vales de médicos (${R(dados.vales.valor)})` : "pela data da baixa no Clinux" },
    { id: "vencidas", titulo: "Vencidas em aberto", icone: AlertTriangle, cor: "text-red-600", valor: dados.vencidas.valor, qtd: dados.vencidas.titulos,
      detalhe: ehHoje ? "venceram antes de hoje e não foram pagas" : `venceram antes de ${data(dia)} e continuam em aberto` },
  ] : [];
  const lista = dados ? dados[aba].lista : [];

  return (
    <Painel titulo={ehHoje ? "Contas do dia" : `Contas de ${data(dia)}`} subtitulo="O que vence, o que foi pago e o que está vencido em aberto. Clique num quadro para ver as contas." icone={CalendarCheck}
      acao={<div className="flex items-center gap-2">
        <input type="date" value={dia} onChange={e => e.target.value && setDia(e.target.value)} aria-label="Dia" className="h-9 rounded-xl border border-slate-200 px-2 text-sm" />
        {!ehHoje && <button type="button" onClick={() => setDia(hojeIso())} className="h-9 rounded-xl border border-slate-200 px-3 text-sm font-semibold text-slate-600 hover:bg-slate-50">Hoje</button>}
      </div>}>
      {erro ? <p className="rounded-2xl bg-red-50 p-4 text-sm font-semibold text-red-700">{erro}</p> : !dados ? <p className="py-8 text-center text-sm text-slate-400">Carregando…</p> : (
        <div className={`space-y-4 transition-opacity ${carregando ? "opacity-60" : ""}`}>
          <div className="grid gap-3 md:grid-cols-3">
            {cartoes.map(c => (
              <button key={c.id} type="button" onClick={() => setAba(c.id)} aria-pressed={aba === c.id}
                className={`rounded-2xl border p-4 text-left transition ${aba === c.id ? "border-transparent bg-blue-50 ring-2 ring-blue-300" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
                <span className="flex items-center gap-2 text-sm font-bold text-slate-700"><c.icone size={16} className={c.cor} />{c.titulo}</span>
                <span className="mt-1 block text-2xl font-extrabold tabular-nums text-slate-900">{R(c.valor)}</span>
                <span className="block text-xs text-slate-500">{c.qtd.toLocaleString("pt-BR")} {c.qtd === 1 ? "conta" : "contas"} · {c.detalhe}</span>
              </button>
            ))}
          </div>
          <div className="flex justify-end">
            {lista.length > 0 && <button type="button" onClick={() => exportarCsv(`contas-${aba}-${dia}`, lista)} className="flex h-9 items-center gap-2 rounded-xl border border-slate-200 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"><Download size={15} />CSV</button>}
          </div>
          <TabelaTitulos key={`${dia}-${aba}`} titulos={lista} modo={aba === "pagas" ? "pago" : aba === "vencidas" ? "aberto" : "dia"}
            vazio={aba === "vencem" ? `Nenhuma conta vence ${rotuloDia}.` : aba === "pagas" ? `Nenhuma conta paga ${rotuloDia}.` : "Nenhuma conta vencida em aberto."} />
          {dados[aba].titulos > lista.length && <p className="text-xs text-amber-700">A lista e o CSV incluem até 3.000 contas por aba. Os totais incluem todas.</p>}
        </div>
      )}
    </Painel>
  );
}
