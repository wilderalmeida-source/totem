"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CalendarCheck, CalendarX, Phone, PhoneCall, RefreshCw, Search } from "lucide-react";
import { Painel } from "@/components/dashboard/wait-charts";
import { Alternador } from "@/components/dashboard/laudos-charts";

// Lista de faltas e cancelamentos do período, para a recepção entrar em contato e remarcar.
// Tem nome e telefone do paciente: só carrega quando a pessoa clica em "Ver lista" (nada fica salvo no navegador).

type Linha = {
  atendimento: number; data: string; hora: string | null; paciente: string | null; celular: string | null; telefone: string | null
  sala: string | null; modalidade: string | null; medico: string | null; convenio: string | null; exames: string | null
  motivo: string | null; observacao: string | null; canceladoEm: string | null; canceladoPor: string | null; agendadoPor: string | null
  novoAgendamento: string | null
};
type Tipo = "falta" | "cancelado";
type Filtros = Partial<Record<"modalidade" | "sala" | "medico" | "convenio", number>>;

const dataBr = (d: string) => d.split("-").reverse().join("/");
const dataHoraBr = (d: string) => `${dataBr(d.slice(0, 10))} ${d.slice(11, 16)}`;
const soDigitos = (t: string) => t.replace(/\D/g, "");
const sem = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

export function ListaContato({ inicio, fim, filtros, faltas, cancelados }: { inicio: string; fim: string; filtros: Filtros; faltas: number; cancelados: number }) {
  const [aberta, setAberta] = useState(false);
  const [tipo, setTipo] = useState<Tipo>("falta");
  const [soPendentes, setSoPendentes] = useState(true);
  const [busca, setBusca] = useState("");
  const [dados, setDados] = useState<{ linhas: Linha[]; limitado: boolean } | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [versao, setVersao] = useState(0);

  useEffect(() => {
    if (!aberta) return;
    let vivo = true;
    setCarregando(true);
    const qs = new URLSearchParams({ inicio, fim, tipo, ...Object.fromEntries(Object.entries(filtros).map(([k, v]) => [k, String(v)])) });
    fetch(`/api/backend/clinux/dashboard/atendimento/pendencias?${qs}`, { cache: "no-store" }).then(async r => {
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Não foi possível carregar a lista.");
      if (vivo) { setDados(j); setErro(""); }
    }).catch(e => { if (vivo) { setErro(e instanceof Error ? e.message : "Erro"); setDados(null); } }).finally(() => { if (vivo) setCarregando(false); });
    return () => { vivo = false; };
  }, [aberta, inicio, fim, tipo, filtros, versao]);

  const linhas = useMemo(() => {
    const q = sem(busca.trim());
    return (dados?.linhas ?? []).filter(l => (!soPendentes || !l.novoAgendamento)
      && (!q || [l.paciente, l.exames, l.modalidade, l.medico, l.convenio, l.motivo].some(x => x && sem(x).includes(q))));
  }, [dados, soPendentes, busca]);
  const remarcados = (dados?.linhas ?? []).filter(l => l.novoAgendamento).length;

  return (
    <Painel titulo="Faltas e cancelamentos para contato" subtitulo="Quem faltou ou cancelou no período, com telefone e se já tem novo agendamento. Usa os mesmos filtros da tela." icone={PhoneCall}
      acao={aberta ? <Alternador valor={tipo} onChange={x => setTipo(x as Tipo)} opcoes={[["falta", `Faltas (${faltas.toLocaleString("pt-BR")})`], ["cancelado", `Cancelados (${cancelados.toLocaleString("pt-BR")})`]]} /> : undefined}>
      {!aberta ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-50 p-4">
          <p className="text-sm text-slate-600">{faltas.toLocaleString("pt-BR")} faltas e {cancelados.toLocaleString("pt-BR")} cancelamentos no período. A lista mostra nome e telefone dos pacientes.</p>
          <button type="button" onClick={() => setAberta(true)} className="flex h-10 items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700"><Phone size={16} />Ver lista</button>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex h-9 min-w-[240px] flex-1 items-center gap-2 rounded-lg border border-slate-200 px-2 text-sm">
              <Search size={15} className="text-slate-400" />
              <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar paciente, exame, médico, convênio ou motivo" className="w-full bg-transparent outline-none" />
            </label>
            <label className="flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-700">
              <input type="checkbox" checked={soPendentes} onChange={e => setSoPendentes(e.target.checked)} />Só quem ainda não remarcou
            </label>
            <button type="button" onClick={() => setVersao(v => v + 1)} disabled={carregando} className="flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"><RefreshCw size={14} className={carregando ? "animate-spin" : ""} />Atualizar</button>
          </div>

          {erro && <p className="flex items-center gap-2 rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700"><AlertTriangle size={16} />{erro}</p>}
          {dados && (
            <p className="text-xs text-slate-500">
              {linhas.length.toLocaleString("pt-BR")} na lista · {remarcados.toLocaleString("pt-BR")} já têm novo agendamento{soPendentes && remarcados ? " (escondidos)" : ""}
              {dados.limitado && " · mostrando os 1.000 mais recentes: diminua o período ou use os filtros"}
            </p>
          )}

          <div className="max-h-[560px] overflow-auto rounded-2xl border border-slate-100">
            <table className="w-full min-w-[1080px] text-sm">
              <thead className="sticky top-0 z-10 bg-slate-50 text-left text-xs uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-3 py-2">Data</th><th className="px-3 py-2">Paciente</th><th className="px-3 py-2">Contato</th><th className="px-3 py-2">Exame</th>
                  <th className="px-3 py-2">Médico · convênio</th>
                  {tipo === "cancelado" && <th className="px-3 py-2">Motivo</th>}
                  <th className="px-3 py-2">Situação</th>
                </tr>
              </thead>
              <tbody>
                {linhas.map(l => (
                  <tr key={l.atendimento} className="border-t border-slate-100 align-top">
                    <td className="whitespace-nowrap px-3 py-2 tabular-nums">{dataBr(l.data)}{l.hora && <span className="block text-xs text-slate-500">{l.hora}</span>}</td>
                    <td className="max-w-[220px] px-3 py-2 font-semibold text-slate-900">{l.paciente ?? "—"}<span className="block text-xs font-normal text-slate-400">Atend. {l.atendimento}{l.agendadoPor ? ` · agendou: ${l.agendadoPor}` : ""}</span></td>
                    <td className="whitespace-nowrap px-3 py-2">
                      {[l.celular, l.telefone].filter((x, i, a): x is string => !!x && a.indexOf(x) === i).map(t => <a key={t} href={`tel:${soDigitos(t)}`} className="block font-semibold text-blue-700 hover:underline">{t}</a>)}
                      {!l.celular && !l.telefone && <span className="text-slate-400">sem telefone</span>}
                    </td>
                    <td className="max-w-[260px] px-3 py-2">{l.modalidade && <span className="block text-xs font-semibold text-slate-500">{l.modalidade}{l.sala ? ` · ${l.sala}` : ""}</span>}{l.exames ?? "—"}</td>
                    <td className="max-w-[220px] px-3 py-2">{l.medico ?? "—"}<span className="block text-xs text-slate-500">{l.convenio ?? "Sem convênio"}</span></td>
                    {tipo === "cancelado" && (
                      <td className="max-w-[240px] px-3 py-2">{l.motivo ?? "Sem motivo informado"}
                        {l.observacao && <span className="block text-xs text-slate-500">{l.observacao}</span>}
                        {(l.canceladoPor || l.canceladoEm) && <span className="block text-xs text-slate-400">{l.canceladoPor ?? ""}{l.canceladoEm ? ` · ${dataHoraBr(l.canceladoEm)}` : ""}</span>}
                      </td>
                    )}
                    <td className="whitespace-nowrap px-3 py-2">
                      {l.novoAgendamento
                        ? <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-700"><CalendarCheck size={12} />Remarcado p/ {dataBr(l.novoAgendamento)}</span>
                        : <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-800"><CalendarX size={12} />Sem novo agendamento</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {carregando && !dados && <p className="p-6 text-center text-sm text-slate-400">Carregando…</p>}
            {dados && !linhas.length && <p className="p-6 text-center text-sm text-slate-400">{soPendentes && remarcados ? "Todos já têm novo agendamento." : tipo === "falta" ? "Nenhuma falta no período." : "Nenhum cancelamento no período."}</p>}
          </div>
          <p className="text-xs text-slate-400">Falta = agendado para um dia que já passou, sem ficha, entrada, saída nem exame faturado. “Remarcado” = o paciente tem outro atendimento não cancelado numa data posterior ou marcado depois da falta/cancelamento.</p>
        </div>
      )}
    </Painel>
  );
}
