"use client";

import { useAtualizacaoManual } from "@/hooks/useAtualizacaoManual";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Award, Banknote, CalendarCheck, Download, RefreshCw, TrendingUp, UserRound } from "lucide-react";
import { COR, Kpi, Painel } from "@/components/dashboard/wait-charts";
import { Alternador } from "@/components/dashboard/laudos-charts";
import { AvisoCarregando } from "@/components/dashboard/carregando";
import { formatarReais } from "@/lib/diretoria";
import { JANELA, MINIMO_DEPOIS, ROTULO_EFEITO, efeitoVisita, porResponsavel, type Efeito, type RespostaEfeito } from "@/lib/comercial-gestao";

const fmt1 = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
const fmtP = (n: number | null) => (n === null ? "—" : `${n > 0 ? "+" : ""}${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);
const data = (iso: string) => iso.split("-").reverse().join("/");
const COR_EFEITO: Record<Efeito, string> = { aumentou: "bg-emerald-100 text-emerald-800", manteve: "bg-slate-100 text-slate-600", caiu: "bg-red-100 text-red-700", aguardando: "bg-amber-100 text-amber-800" };

export default function EfeitoVisitas() {
  const [periodo, setPeriodo] = useState<"6m" | "12m">("12m");
  const [dados, setDados] = useState<RespostaEfeito | null>(null);
  const [equipe, setEquipe] = useState<Array<{ username: string; nome: string }>>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [forcar, atualizar] = useAtualizacaoManual();
  const [filtro, setFiltro] = useState<"todos" | Efeito>("todos");
  const desde = useMemo(() => { const d = new Date(); d.setMonth(d.getMonth() - (periodo === "6m" ? 6 : 12)); return d.toISOString().slice(0, 10); }, [periodo]);

  useEffect(() => { fetch("/api/backend/clinux/comercial/equipe", { cache: "no-store" }).then(r => r.json()).then(j => setEquipe(j.equipe ?? [])).catch(() => undefined); }, []);
  useEffect(() => {
    let vivo = true;
    setCarregando(true);
    fetch(`/api/backend/clinux/comercial/visitas/efeito?${new URLSearchParams({ desde, ...(forcar() ? { atualizar: "1" } : {}) })}`, { cache: "no-store" }).then(async r => {
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Não foi possível carregar.");
      if (vivo) { setDados(j); setErro(""); }
    }).catch(e => { if (vivo) setErro(e instanceof Error ? e.message : "Erro"); }).finally(() => { if (vivo) setCarregando(false); });
    return () => { vivo = false; };
  }, [desde, forcar]);

  const nome = (u: string) => equipe.find(m => m.username === u)?.nome ?? u;
  const res = useMemo(() => (dados ? dados.visitas.map(v => efeitoVisita(v, dados.serie, dados.hoje)).sort((a, b) => b.dia.localeCompare(a.dia)) : []), [dados]);
  const avaliadas = res.filter(r => r.efeito !== "aguardando");
  const equipeRes = useMemo(() => porResponsavel(res), [res]);
  const lista = res.filter(r => filtro === "todos" || r.efeito === filtro);
  const ganho = avaliadas.reduce((s, r) => s + r.ganhoMensal, 0);
  const ganhoValor = avaliadas.reduce((s, r) => s + r.valorMesDepois - r.valorMesAntes, 0);

  function exportar() {
    const cab = ["Data", "Médico", "Responsável", "Exames/mês antes", "Exames/mês depois", "Variação %", "Ganho exames/mês", "Valor/mês antes", "Valor/mês depois", "Dias após", "Efeito", "Resultado registrado"];
    const corpo = lista.map(r => [r.dia, r.visita.medicoNome, nome(r.visita.responsavel), r.mediaAntes, r.mediaDepois, r.variacao ?? "", r.ganhoMensal, r.valorMesAntes.toFixed(2), r.valorMesDepois.toFixed(2), r.diasDepois, ROTULO_EFEITO[r.efeito], r.visita.resultado ?? ""].map(x => String(x).replace(/^(-?\d+)\.(\d+)$/, "$1,$2")));
    const csv = [cab, ...corpo].map(l => l.map(y => `"${String(y).replace(/"/g, '""')}"`).join(";")).join("\n");
    const url = URL.createObjectURL(new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = `efeito-visitas-${desde}.csv`; a.click(); URL.revokeObjectURL(url);
  }

  return (
    <main className="p-4 md:p-8">
      <AvisoCarregando ativo={carregando} mensagem="Calculando o efeito das visitas…" />
      <div className="mx-auto max-w-[1400px] space-y-6 pb-20">
        <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex items-center gap-4">
            <span className="system-icon flex h-14 w-14 items-center justify-center rounded-2xl"><CalendarCheck size={28} /></span>
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-600">Analíticos · Comercial</p>
              <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">Efeito das visitas</h1>
              <p className="text-sm text-slate-500">Exames encaminhados pelo médico {JANELA} dias antes × {JANELA} dias depois de cada visita realizada.</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Alternador valor={periodo} onChange={x => setPeriodo(x as typeof periodo)} opcoes={[["6m", "Visitas de 6 meses"], ["12m", "12 meses"]]} />
            <button onClick={() => atualizar()} disabled={carregando} className="flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"><RefreshCw size={16} className={carregando ? "animate-spin" : ""} />Atualizar</button>
          </div>
        </header>
        {erro && <div className="flex items-center gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-700"><AlertTriangle size={18} />{erro}</div>}

        {dados && (
          <div className="space-y-8">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Kpi titulo="Visitas realizadas" valor={String(res.length)} icone={CalendarCheck} variacao={null} detalhe={`${new Set(res.map(r => r.visita.cdMedico)).size} médicos · ${res.length - avaliadas.length} aguardando ${MINIMO_DEPOIS} dias`} destaque={COR.primaria} />
              <Kpi titulo="Surtiram efeito" valor={avaliadas.length ? `${fmt1((avaliadas.filter(r => r.efeito === "aumentou").length / avaliadas.length) * 100)}%` : "—"} icone={TrendingUp} variacao={null} detalhe={`${avaliadas.filter(r => r.efeito === "aumentou").length} de ${avaliadas.length} avaliadas · ${avaliadas.filter(r => r.efeito === "caiu").length} caíram`} destaque={COR.ok} />
              <Kpi titulo="Exames a mais por mês" valor={`${ganho >= 0 ? "+" : ""}${fmt1(ganho)}`} icone={Award} variacao={null} detalhe="soma da diferença mensal (depois − antes) das visitas avaliadas" destaque={ganho >= 0 ? COR.ok : COR.critico} />
              <Kpi titulo="Faturamento a mais por mês" valor={formatarReais(ganhoValor, true)} icone={Banknote} variacao={null} detalhe="produção dos exames encaminhados, depois − antes" destaque={ganhoValor >= 0 ? COR.ok : COR.critico} />
            </div>

            <Painel titulo="Desempenho do comercial" subtitulo="Por responsável pelas visitas." icone={UserRound}>
              <table className="w-full text-sm">
                <thead><tr className="text-right text-xs uppercase tracking-wider text-slate-500"><th className="px-2 py-1.5 text-left">Responsável</th><th className="px-2 py-1.5">Visitas</th><th className="px-2 py-1.5">Médicos</th><th className="px-2 py-1.5">Avaliadas</th><th className="px-2 py-1.5">Surtiram efeito</th><th className="px-2 py-1.5">Caíram</th><th className="px-2 py-1.5">Exames/mês a mais</th><th className="px-2 py-1.5">Faturamento/mês a mais</th></tr></thead>
                <tbody>{equipeRes.map(e => (
                  <tr key={e.responsavel} className="border-b border-slate-100 text-right tabular-nums last:border-0">
                    <td className="px-2 py-1.5 text-left font-semibold">{nome(e.responsavel)}</td><td className="px-2 py-1.5">{e.visitas}</td><td className="px-2 py-1.5">{e.medicos}</td><td className="px-2 py-1.5">{e.avaliadas}</td>
                    <td className="px-2 py-1.5 font-bold text-emerald-700">{e.taxaEfeito === null ? "—" : `${fmt1(e.taxaEfeito)}%`} <span className="font-normal text-slate-400">({e.aumentou})</span></td>
                    <td className="px-2 py-1.5 text-red-600">{e.caiu}</td>
                    <td className={`px-2 py-1.5 font-bold ${e.ganhoMensal >= 0 ? "text-emerald-700" : "text-red-600"}`}>{e.ganhoMensal >= 0 ? "+" : ""}{fmt1(e.ganhoMensal)}</td>
                    <td className="px-2 py-1.5">{formatarReais(e.ganhoValorMensal)}</td>
                  </tr>
                ))}{!equipeRes.length && <tr><td colSpan={8} className="px-2 py-6 text-center text-slate-400">Nenhuma visita realizada no período.</td></tr>}</tbody>
              </table>
            </Painel>

            <Painel titulo="Visitas: antes × depois" subtitulo={`Média mensal de exames encaminhados. Efeito: +20% e ao menos 1 exame/mês a mais. Antes de ${MINIMO_DEPOIS} dias a visita fica “aguardando”; até ${JANELA} dias o resultado é parcial.`} icone={TrendingUp}
              acao={<div className="flex flex-wrap items-center gap-2"><Alternador valor={filtro} onChange={x => setFiltro(x as typeof filtro)} opcoes={[["todos", "Todas"], ["aumentou", "Surtiu efeito"], ["manteve", "Sem mudança"], ["caiu", "Caiu"], ["aguardando", "Aguardando"]]} />
                <button onClick={exportar} className="flex h-9 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"><Download size={15} />CSV</button></div>}>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] text-sm">
                  <thead><tr className="text-right text-xs uppercase tracking-wider text-slate-500"><th className="px-2 py-1.5 text-left">Visita</th><th className="px-2 py-1.5 text-left">Responsável</th><th className="px-2 py-1.5">Antes (/mês)</th><th className="px-2 py-1.5">Depois (/mês)</th><th className="px-2 py-1.5">Variação</th><th className="px-2 py-1.5">Faturamento/mês</th><th className="px-2 py-1.5 text-left">Efeito</th></tr></thead>
                  <tbody>{lista.map(r => (
                    <tr key={r.visita.id} className="border-b border-slate-100 text-right tabular-nums align-top last:border-0">
                      <td className="px-2 py-1.5 text-left"><b>{r.visita.medicoNome}</b><span className="block text-xs text-slate-500">{data(r.dia)}{r.visita.resultado ? ` · ${r.visita.resultado.slice(0, 80)}` : ""}</span></td>
                      <td className="px-2 py-1.5 text-left">{nome(r.visita.responsavel)}</td>
                      <td className="px-2 py-1.5">{fmt1(r.mediaAntes)}</td>
                      <td className="px-2 py-1.5 font-semibold">{fmt1(r.mediaDepois)}{r.parcial && <span className="block text-xs font-normal text-slate-400">{r.diasDepois} dias</span>}</td>
                      <td className={`px-2 py-1.5 font-bold ${r.ganhoMensal > 0 ? "text-emerald-700" : r.ganhoMensal < 0 ? "text-red-600" : "text-slate-500"}`}>{fmtP(r.variacao)}<span className="block text-xs font-normal">{r.ganhoMensal > 0 ? "+" : ""}{fmt1(r.ganhoMensal)} exames</span></td>
                      <td className="px-2 py-1.5 text-xs">{formatarReais(r.valorMesAntes, true)} → <b>{formatarReais(r.valorMesDepois, true)}</b></td>
                      <td className="px-2 py-1.5 text-left"><span className={`rounded-full px-2 py-0.5 text-xs font-bold ${COR_EFEITO[r.efeito]}`}>{ROTULO_EFEITO[r.efeito]}</span></td>
                    </tr>
                  ))}{!lista.length && <tr><td colSpan={7} className="px-2 py-6 text-center text-slate-400">Nenhuma visita.</td></tr>}</tbody>
                </table>
              </div>
            </Painel>
          </div>
        )}
      </div>
    </main>
  );
}
