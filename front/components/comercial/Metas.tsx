"use client";

import { useAtualizacaoManual } from "@/hooks/useAtualizacaoManual";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CalendarClock, ChevronLeft, ChevronRight, Copy, Gauge, Pencil, RefreshCw, Save, Target, X } from "lucide-react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { COR, CaixaTooltip, Kpi, Painel, eixo } from "@/components/dashboard/wait-charts";
import { AvisoCarregando } from "@/components/dashboard/carregando";
import { rotuloMes } from "@/lib/diretoria";
import { ROTULO_META, acumulado, montarMetas, type LinhaMeta, type RespostaMetas, type SituacaoMeta } from "@/lib/comercial-gestao";

const fmtN = (n: number) => Math.round(n).toLocaleString("pt-BR");
const fmtP = (n: number | null) => (n === null ? "—" : `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);
const COR_SIT: Record<SituacaoMeta, { barra: string; tag: string }> = {
  atingida: { barra: "bg-emerald-500", tag: "bg-emerald-100 text-emerald-800" },
  no_ritmo: { barra: "bg-blue-500", tag: "bg-blue-100 text-blue-800" },
  atencao: { barra: "bg-amber-500", tag: "bg-amber-100 text-amber-800" },
  abaixo: { barra: "bg-red-500", tag: "bg-red-100 text-red-700" },
  sem_meta: { barra: "bg-slate-400", tag: "bg-slate-100 text-slate-600" },
};
const mesAtual = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date()).slice(0, 7);
const somaMes = (mes: string, n: number) => { const [a, m] = mes.split("-").map(Number); const d = new Date(a, m - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
const horaBr = () => { const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date()).split(":").map(Number); return h + m / 60; };

export default function MetasComercial() {
  const [mes, setMes] = useState(mesAtual);
  const [dados, setDados] = useState<RespostaMetas | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [forcar, atualizar] = useAtualizacaoManual();
  const [editando, setEditando] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const [relogio, setRelogio] = useState(0);
  const emAndamento = mes === mesAtual();

  useEffect(() => {
    let vivo = true;
    setCarregando(c => c || !dados);
    const qs = new URLSearchParams({ mes, ...(forcar() ? { atualizar: "1" } : {}) });
    fetch(`/api/backend/clinux/comercial/metas?${qs}`, { cache: "no-store" }).then(async r => {
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Não foi possível carregar as metas.");
      if (vivo) { setDados(j); setErro(""); }
    }).catch(e => { if (vivo) setErro(e instanceof Error ? e.message : "Erro"); }).finally(() => { if (vivo) setCarregando(false); });
    return () => { vivo = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mes, forcar, relogio]);
  // Tempo real: recarrega a cada 2 minutos enquanto o mês está em andamento.
  useEffect(() => { if (!emAndamento) return; const t = setInterval(() => setRelogio(n => n + 1), 120_000); return () => clearInterval(t); }, [emAndamento]);

  const r = useMemo(() => (dados ? montarMetas(dados, horaBr()) : null), [dados]);
  const comMeta = r?.linhas.filter(l => l.meta !== null) ?? [];
  const total = comMeta.reduce((s, l) => ({ meta: s.meta + (l.meta ?? 0), realizados: s.realizados + l.realizados, esperado: s.esperado + (l.esperado ?? 0), agenda: s.agenda + l.projecaoAgenda, hoje: s.hoje + l.hoje }), { meta: 0, realizados: 0, esperado: 0, agenda: 0, hoje: 0 });
  const ocup = (r?.linhas ?? []).filter(l => l.vagasMes > 0).reduce((s, l) => ({ realizados: s.realizados + l.realizados, agenda: s.agenda + l.projecaoAgenda, ateHoje: s.ateHoje + l.vagasAteHoje, mes: s.mes + l.vagasMes }), { realizados: 0, agenda: 0, ateHoje: 0, mes: 0 });
  const linhaSel = r?.linhas.find(l => String(l.modalidade) === sel) ?? null;
  const grafico = useMemo(() => {
    if (!dados || !r) return [];
    const mods = linhaSel ? new Set([String(linhaSel.modalidade)]) : new Set(comMeta.map(l => String(l.modalidade)));
    return acumulado(dados, mods, linhaSel ? linhaSel.meta : total.meta || null).map(p => ({ ...p, rotulo: p.dia.slice(8) }));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dados, r, sel]);

  return (
    <main className="p-4 md:p-8">
      <AvisoCarregando ativo={carregando} mensagem="Carregando as metas…" />
      <div className="mx-auto max-w-[1400px] space-y-6 pb-20">
        <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex items-center gap-4">
            <span className="system-icon flex h-14 w-14 items-center justify-center rounded-2xl"><Target size={28} /></span>
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-600">Analíticos · Comercial</p>
              <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">Metas de exames</h1>
              <p className="text-sm text-slate-500">Exames realizados por modalidade no mês, em tempo real, contra a meta do comercial.</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-sm text-slate-500">
            <div className="flex items-center rounded-xl border border-slate-200 bg-white">
              <button onClick={() => setMes(m => somaMes(m, -1))} className="p-2 hover:bg-slate-50"><ChevronLeft size={16} /></button>
              <span className="min-w-[110px] text-center font-bold capitalize text-slate-800">{rotuloMes(mes)}</span>
              <button onClick={() => setMes(m => somaMes(m, 1))} disabled={mes >= mesAtual()} className="p-2 hover:bg-slate-50 disabled:opacity-30"><ChevronRight size={16} /></button>
            </div>
            {dados && <span>Atualizado às {new Date(dados.atualizadoEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}{emAndamento ? " · atualiza sozinho" : ""}</span>}
            {dados?.gestor && <button onClick={() => setEditando(true)} className="flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 font-semibold text-slate-700 hover:bg-slate-50"><Pencil size={15} />Definir metas</button>}
            <button onClick={() => atualizar()} disabled={carregando} className="flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"><RefreshCw size={16} className={carregando ? "animate-spin" : ""} />Atualizar</button>
          </div>
        </header>
        {erro && <div className="flex items-center gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-700"><AlertTriangle size={18} />{erro}</div>}

        {dados && r && (
          <div className="space-y-8">
            {!dados.metas.length && (
              <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                <AlertTriangle size={18} />Nenhuma meta definida para {rotuloMes(mes)}.{dados.gestor ? " Clique em “Definir metas”." : " Peça à gestão comercial para definir."}
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Kpi titulo="Realizado / meta" valor={total.meta ? `${fmtN(total.realizados)} / ${fmtN(total.meta)}` : fmtN(r.linhas.reduce((s, l) => s + l.realizados, 0))} icone={Target} variacao={null} detalhe={total.meta ? `${fmtP(Math.round((total.realizados / total.meta) * 1000) / 10)} da meta (modalidades com meta)` : "exames realizados no mês"} destaque={COR.primaria} />
              <Kpi titulo="Esperado até agora" valor={fmtN(total.esperado)} icone={Gauge} variacao={null} detalhe={total.esperado ? `${total.realizados >= total.esperado ? "acima" : "abaixo"} do ritmo em ${fmtN(Math.abs(total.realizados - total.esperado))} exames` : "proporcional aos dias úteis"} destaque={total.realizados >= total.esperado ? COR.ok : COR.critico} />
              <Kpi titulo="Hoje" valor={fmtN(total.hoje || r.linhas.reduce((s, l) => s + l.hoje, 0))} icone={CalendarClock} variacao={null} detalhe={`dias úteis: ${r.dias.decorridos.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} de ${r.dias.total} · faltam ${r.dias.restantes.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}`} destaque={COR.secundaria} />
              <Kpi titulo="Ocupação da agenda" valor={fmtP(ocup.ateHoje ? Math.round((ocup.realizados / ocup.ateHoje) * 1000) / 10 : null)} icone={CalendarClock} variacao={null} detalhe={`exames ÷ vagas até hoje · agenda do mês: ${fmtP(ocup.mes ? Math.round((ocup.agenda / ocup.mes) * 1000) / 10 : null)} (realizados + agendados ÷ ${fmtN(ocup.mes)} vagas)`} destaque={COR.atencao} />
            </div>

            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {r.linhas.map(l => <CartaoMeta key={String(l.modalidade)} l={l} ativo={sel === String(l.modalidade)} onClick={() => setSel(s => (s === String(l.modalidade) ? null : String(l.modalidade)))} />)}
            </div>

            <Painel titulo={`Realizado acumulado × meta${linhaSel ? ` · ${linhaSel.nome}` : " · modalidades com meta"}`} subtitulo="A linha da meta cresce a cada dia útil. Clique num cartão para ver uma modalidade." icone={Target}>
              <div className="h-[280px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={grafico} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="rotulo" tick={eixo} tickLine={false} axisLine={false} />
                    <YAxis tick={eixo} tickLine={false} axisLine={false} width={48} allowDecimals={false} />
                    <Tooltip content={({ active, payload }) => active && payload?.length ? <CaixaTooltip titulo={`Dia ${(payload[0].payload as { rotulo: string }).rotulo}`} linhas={[{ cor: COR.primaria, rotulo: "Realizado", valor: (payload[0].payload as { realizado: number | null }).realizado === null ? "—" : fmtN((payload[0].payload as { realizado: number }).realizado) }, { cor: "#94a3b8", rotulo: "Meta até o dia", valor: (payload[0].payload as { meta: number | null }).meta === null ? "—" : fmtN((payload[0].payload as { meta: number }).meta) }]} /> : null} />
                    <Line type="monotone" dataKey="meta" name="Meta" stroke="#94a3b8" strokeDasharray="5 4" dot={false} strokeWidth={2} connectNulls />
                    <Line type="monotone" dataKey="realizado" name="Realizado" stroke={COR.primaria} dot={false} strokeWidth={3} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Painel>
            <p className="text-xs text-slate-500">
              <b>Realizado</b>: exames de atendimentos não cancelados em que o paciente já passou pela recepção. <b>Esperado</b>: meta × dias úteis decorridos ÷ dias úteis do mês
              (segunda a sexta, sem feriados; exames de sábado contam no realizado). <b>Agendado</b>: exames marcados de hoje até o fim do mês que ainda não foram realizados.
              <b>Ocupação</b>: exames ÷ vagas da agenda do Clinux (cada horário cadastrado na sala é uma vaga, conforme a validade do horário; feriados usam a agenda do feriado).
            </p>
          </div>
        )}
      </div>
      {editando && dados && <EditorMetas dados={dados} onFechar={() => setEditando(false)} onSalvo={() => { setEditando(false); atualizar(); }} />}
    </main>
  );
}

function CartaoMeta({ l, ativo, onClick }: { l: LinhaMeta; ativo: boolean; onClick: () => void }) {
  const c = COR_SIT[l.situacao];
  const pct = l.meta ? Math.min(100, (l.realizados / l.meta) * 100) : 0;
  const esp = l.meta && l.esperado !== null ? Math.min(100, (l.esperado / l.meta) * 100) : null;
  return (
    <button onClick={onClick} className={`rounded-3xl border bg-white p-5 text-left shadow-sm transition hover:shadow-md ${ativo ? "border-blue-400 ring-2 ring-blue-200" : "border-slate-200"}`}>
      <div className="flex items-start justify-between gap-2">
        <div><p className="text-sm font-bold text-slate-500">{l.nome}</p>
          <p className="text-3xl font-extrabold tabular-nums text-slate-900">{fmtN(l.realizados)}{l.meta !== null && <span className="text-lg font-bold text-slate-400"> / {fmtN(l.meta)}</span>}</p></div>
        <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${c.tag}`}>{ROTULO_META[l.situacao]}</span>
      </div>
      {l.meta !== null && (
        <div className="relative mt-3 h-3 overflow-hidden rounded-full bg-slate-100">
          <div className={`h-full rounded-full ${c.barra}`} style={{ width: `${pct}%` }} />
          {esp !== null && <div className="absolute top-0 h-full w-0.5 bg-slate-700" style={{ left: `${esp}%` }} title="Onde deveria estar hoje" />}
        </div>
      )}
      <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-slate-600">
        {l.meta !== null ? <>
          <span><b>{fmtP(l.pct)}</b> da meta</span><span>esperado hoje: <b>{fmtN(l.esperado ?? 0)}</b></span>
          <span>faltam <b>{fmtN(l.faltam ?? 0)}</b></span><span>precisa <b>{fmtN(l.porDiaNecessario ?? 0)}</b>/dia útil</span>
        </> : <span className="col-span-2">sem meta definida</span>}
        <span>hoje: <b>{fmtN(l.hoje)}</b></span><span>agendados: <b>{fmtN(l.agendados)}</b></span>
        <span>projeção ritmo: <b>{fmtN(l.projecaoRitmo)}</b></span>
        <span>ocupação da agenda: <b>{fmtP(l.ocupacao)}</b>{l.vagasAteHoje ? <span className="text-slate-400"> ({fmtN(l.realizados)}/{fmtN(l.vagasAteHoje)} vagas)</span> : null}</span>
        <span>agenda do mês: <b>{fmtP(l.ocupacaoMes)}</b>{l.vagasMes ? <span className="text-slate-400"> de {fmtN(l.vagasMes)} vagas</span> : null}</span>
        <span>mês ant. mesmo dia: <b>{fmtN(l.mesAnteriorAteDia)}</b>{l.variacaoMesAnterior !== null && <b className={l.variacaoMesAnterior >= 0 ? "text-emerald-700" : "text-red-600"}> ({l.variacaoMesAnterior > 0 ? "+" : ""}{fmtP(l.variacaoMesAnterior)})</b>}</span>
      </div>
    </button>
  );
}

function EditorMetas({ dados, onFechar, onSalvo }: { dados: RespostaMetas; onFechar: () => void; onSalvo: () => void }) {
  const [mods, setMods] = useState<Array<{ id: number; nome: string }>>([]);
  const [valores, setValores] = useState<Record<number, string>>(() => Object.fromEntries(dados.metas.map(m => [m.modalidade, String(m.meta)])));
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  useEffect(() => { fetch("/api/backend/clinux/comercial/opcoes", { cache: "no-store" }).then(r => r.json()).then(j => setMods(j.modalidades ?? [])).catch(() => undefined); }, []);
  const ant = new Map(dados.mesAnterior.map(m => [m.modalidade, m.total]));
  async function salvar() {
    setSalvando(true); setErro("");
    const metas = Object.entries(valores).map(([k, v]) => ({ modalidade: Number(k), meta: Math.max(0, Math.round(Number(v.replace(/\D/g, "")) || 0)) })).filter(m => m.meta > 0);
    const r = await fetch(`/api/backend/clinux/comercial/metas/${dados.mes}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ metas }) });
    setSalvando(false);
    if (r.ok) onSalvo(); else setErro((await r.json().catch(() => ({}))).error ?? "Não foi possível salvar.");
  }
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" onClick={onFechar}>
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="mb-4 flex items-start justify-between">
          <div><h2 className="text-xl font-extrabold text-slate-900">Metas de {rotuloMes(dados.mes)}</h2><p className="text-sm text-slate-500">Quantidade de exames no mês por modalidade. Deixe em branco para não ter meta.</p></div>
          <button onClick={onFechar} className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"><X size={20} /></button>
        </div>
        {dados.metasAnteriores && (
          <button onClick={() => setValores(Object.fromEntries(dados.metasAnteriores!.metas.map(m => [m.modalidade, String(m.meta)])))} className="mb-3 flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            <Copy size={14} />Copiar metas de {rotuloMes(dados.metasAnteriores.mes)}
          </button>
        )}
        <table className="w-full text-sm">
          <thead><tr className="text-left text-xs uppercase tracking-wider text-slate-500"><th className="py-1.5">Modalidade</th><th className="py-1.5 text-right">Mês anterior</th><th className="py-1.5 text-right">Meta</th></tr></thead>
          <tbody>{mods.map(m => (
            <tr key={m.id} className="border-b border-slate-100">
              <td className="py-1.5 font-semibold">{m.nome}</td>
              <td className="py-1.5 text-right tabular-nums text-slate-500">{ant.get(m.id) ? fmtN(ant.get(m.id)!) : "—"}</td>
              <td className="py-1.5 text-right"><input inputMode="numeric" value={valores[m.id] ?? ""} onChange={e => setValores(v => ({ ...v, [m.id]: e.target.value.replace(/\D/g, "") }))} className="h-9 w-28 rounded-lg border border-slate-200 px-2 text-right tabular-nums" /></td>
            </tr>
          ))}</tbody>
        </table>
        {erro && <p className="mt-3 text-sm font-semibold text-red-600">{erro}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={onFechar} className="h-10 rounded-xl px-4 font-semibold text-slate-600 hover:bg-slate-100">Cancelar</button>
          <button onClick={salvar} disabled={salvando} className="flex h-10 items-center gap-2 rounded-xl bg-blue-600 px-4 font-semibold text-white hover:bg-blue-700 disabled:opacity-60"><Save size={16} />{salvando ? "Salvando…" : "Salvar metas"}</button>
        </div>
      </div>
    </div>
  );
}
