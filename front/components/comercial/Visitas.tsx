"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, BarChart3, Building2, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Clock, MapPin, Pencil, Plus, RefreshCw, Save, Search, Stethoscope, Trash2, UserRound, X, XCircle } from "lucide-react";
import { Alternador } from "@/components/dashboard/laudos-charts";
import { AvisoCarregando } from "@/components/dashboard/carregando";
import { ROTULO_VISITA, type StatusVisita, type TipoVisita, type Visita } from "@/lib/comercial-gestao";

const COR_STATUS: Record<StatusVisita, string> = { agendada: "bg-blue-100 text-blue-800", realizada: "bg-emerald-100 text-emerald-800", cancelada: "bg-slate-200 text-slate-600", nao_realizada: "bg-red-100 text-red-700" };
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const diaLocal = (dt: string) => iso(new Date(dt));
const hora = (dt: string) => new Date(dt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const rotuloDia = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });
type Visao = "semana" | "mes";
function intervalo(base: Date, v: Visao): [string, string] {
  if (v === "mes") return [iso(new Date(base.getFullYear(), base.getMonth(), 1)), iso(new Date(base.getFullYear(), base.getMonth() + 1, 0))];
  const seg = new Date(base); seg.setDate(base.getDate() - ((base.getDay() + 6) % 7));
  const dom = new Date(seg); dom.setDate(seg.getDate() + 6);
  return [iso(seg), iso(dom)];
}
type Membro = { username: string; nome: string };

export default function AgendaVisitas() {
  const [base, setBase] = useState(() => new Date());
  const [visao, setVisao] = useState<Visao>("semana");
  const [de, ate] = intervalo(base, visao);
  const [quem, setQuem] = useState<string>("minhas");
  const [tipo, setTipo] = useState<"todos" | TipoVisita>("todos");
  const [dados, setDados] = useState<{ visitas: Visita[]; eu: string; gestor: boolean } | null>(null);
  const [equipe, setEquipe] = useState<Membro[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [forcar, setForcar] = useState(0);
  const [form, setForm] = useState<Partial<Visita> | null>(null);

  useEffect(() => { fetch("/api/backend/clinux/comercial/equipe", { cache: "no-store" }).then(r => r.json()).then(j => setEquipe(j.equipe ?? [])).catch(() => undefined); }, []);
  // Aberto por uma notificacao do app (?visita=ID): vai para a semana da visita e abre o registro dela.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("visita");
    if (!id || !/^\d+$/.test(id)) return;
    window.history.replaceState(null, "", window.location.pathname);
    fetch(`/api/backend/clinux/comercial/visitas/${id}`, { cache: "no-store" }).then(r => (r.ok ? r.json() : null)).then((v: Visita | null) => {
      if (!v) return;
      setBase(new Date(v.inicio));
      setForm(v.status === "agendada" && Date.parse(v.inicio) + v.duracaoMin * 60_000 < Date.now() ? { ...v, status: "realizada" } : v);
    }).catch(() => undefined);
  }, []);
  useEffect(() => {
    let vivo = true;
    setCarregando(true);
    fetch(`/api/backend/clinux/comercial/visitas?${new URLSearchParams({ de, ate })}`, { cache: "no-store" }).then(async r => {
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Não foi possível carregar as visitas.");
      if (vivo) { setDados(j); setErro(""); }
    }).catch(e => { if (vivo) setErro(e instanceof Error ? e.message : "Erro"); }).finally(() => { if (vivo) setCarregando(false); });
    return () => { vivo = false; };
  }, [de, ate, forcar]);

  const nome = (u: string) => equipe.find(m => m.username === u)?.nome ?? u;
  // A API so devolve as visitas dos outros para a gestao; o seletor de pessoa so aparece para ela.
  const visitas = useMemo(() => (dados?.visitas ?? []).filter(v =>
    (!dados?.gestor || quem === "todas" || (quem === "minhas" ? v.responsavel === dados.eu : v.responsavel === quem))
    && (tipo === "todos" || v.tipo === tipo)), [dados, quem, tipo]);
  const porDia = useMemo(() => {
    const m = new Map<string, Visita[]>();
    for (const v of visitas) { const d = diaLocal(v.inicio); m.set(d, [...(m.get(d) ?? []), v]); }
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [visitas]);
  const agora = Date.now();
  const atrasadas = visitas.filter(v => v.status === "agendada" && Date.parse(v.inicio) + v.duracaoMin * 60_000 < agora);
  const mover = (n: number) => setBase(b => (visao === "mes" ? new Date(b.getFullYear(), b.getMonth() + n, 1) : new Date(b.getFullYear(), b.getMonth(), b.getDate() + 7 * n)));
  const podeEditar = (v: Visita) => Boolean(dados?.gestor || v.responsavel === dados?.eu);

  async function mudarStatus(v: Visita, status: StatusVisita) {
    if (status === "realizada") { setForm({ ...v, status }); return; }
    const r = await fetch(`/api/backend/clinux/comercial/visitas/${v.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...corpo(v), status }) });
    if (r.ok) setForcar(n => n + 1); else setErro((await r.json().catch(() => ({}))).error ?? "Não foi possível alterar.");
  }

  return (
    <main className="p-4 md:p-8">
      <AvisoCarregando ativo={carregando && !dados} mensagem="Carregando a agenda…" />
      <div className="mx-auto max-w-[1100px] space-y-6 pb-20">
        <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex items-center gap-4">
            <span className="system-icon flex h-14 w-14 items-center justify-center rounded-2xl"><CalendarDays size={28} /></span>
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-600">Analíticos · Comercial</p>
              <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">Agenda de visitas</h1>
              <p className="text-sm text-slate-500">Visitas do comercial aos médicos solicitantes e às instituições.</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => setForcar(n => n + 1)} className="flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"><RefreshCw size={16} className={carregando ? "animate-spin" : ""} />Atualizar</button>
            <button onClick={() => setForm({ tipo: "medico", status: "agendada", duracaoMin: 30 })} className="flex h-10 items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700"><Plus size={16} />Nova visita</button>
          </div>
        </header>

        <section className="flex flex-wrap items-center gap-2 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
          <Alternador valor={visao} onChange={x => setVisao(x as Visao)} opcoes={[["semana", "Semana"], ["mes", "Mês"]]} />
          <div className="flex items-center rounded-xl border border-slate-200">
            <button onClick={() => mover(-1)} className="p-2 hover:bg-slate-50"><ChevronLeft size={16} /></button>
            <span className="min-w-[190px] text-center text-sm font-bold text-slate-800">{de.split("-").reverse().join("/")} a {ate.split("-").reverse().join("/")}</span>
            <button onClick={() => mover(1)} className="p-2 hover:bg-slate-50"><ChevronRight size={16} /></button>
          </div>
          <button onClick={() => setBase(new Date())} className="h-9 rounded-xl px-3 text-sm font-semibold text-blue-700 hover:bg-blue-50">Hoje</button>
          {dados?.gestor && <select value={quem} onChange={e => setQuem(e.target.value)} className="h-9 rounded-lg border border-slate-200 px-2 text-sm font-semibold">
            <option value="minhas">Minhas visitas</option><option value="todas">Toda a equipe</option>
            {equipe.filter(m => m.username !== dados.eu).map(m => <option key={m.username} value={m.username}>{m.nome}</option>)}
          </select>}
          <select value={tipo} onChange={e => setTipo(e.target.value as typeof tipo)} className="h-9 rounded-lg border border-slate-200 px-2 text-sm font-semibold">
            <option value="todos">Médicos e instituições</option><option value="medico">Só médicos</option><option value="instituicao">Só instituições</option>
          </select>
          <span className="ml-auto text-xs text-slate-500">{visitas.length} visitas · {visitas.filter(v => v.status === "realizada").length} realizadas</span>
        </section>
        {erro && <div className="flex items-center gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-700"><AlertTriangle size={18} />{erro}</div>}
        {atrasadas.length > 0 && <div className="flex items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><AlertTriangle size={18} />{atrasadas.length} visita(s) já passaram e continuam como “agendada”. Registre se foram realizadas.</div>}

        {porDia.length === 0 && dados && <p className="rounded-3xl border border-dashed border-slate-300 p-10 text-center text-slate-400">Nenhuma visita neste período.</p>}
        {porDia.map(([dia, lista]) => (
          <section key={dia} className="space-y-2">
            <h2 className={`px-1 text-sm font-extrabold capitalize ${dia === iso(new Date()) ? "text-blue-700" : "text-slate-500"}`}>{rotuloDia(dia)}{dia === iso(new Date()) ? " · hoje" : ""}</h2>
            {lista.map(v => (
              <article key={v.id} className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm md:flex-row md:items-start">
                <div className="flex w-20 shrink-0 items-center gap-1 text-sm font-bold text-slate-700"><Clock size={14} />{hora(v.inicio)}</div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {v.tipo === "instituicao" ? <Building2 size={15} className="text-violet-600" /> : <Stethoscope size={15} className="text-blue-600" />}
                    <b className="text-slate-900">{v.medicoNome}</b>
                    {v.tipo === "instituicao" && <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-bold text-violet-800">Instituição</span>}
                    <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${COR_STATUS[v.status]}`}>{ROTULO_VISITA[v.status]}</span>
                    {v.cdMedico !== null && <Link href={`/comercial/solicitantes?medico=${v.cdMedico}`} className="flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"><BarChart3 size={12} />encaminhamentos</Link>}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                    <span className="flex items-center gap-1"><UserRound size={12} />{nome(v.responsavel)}</span>
                    {v.local && <span className="flex items-center gap-1"><MapPin size={12} />{v.local}</span>}
                    <span>{v.duracaoMin} min</span>
                  </div>
                  {v.objetivo && <p className="mt-1 text-sm text-slate-600"><b>Objetivo:</b> {v.objetivo}</p>}
                  {v.resultado && <p className="mt-1 text-sm text-slate-600"><b>Resultado:</b> {v.resultado}</p>}
                </div>
                {podeEditar(v) && (
                  <div className="flex shrink-0 flex-wrap gap-1">
                    {v.status === "agendada" && <>
                      <button onClick={() => mudarStatus(v, "realizada")} className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-50"><CheckCircle2 size={14} />Realizada</button>
                      <button onClick={() => mudarStatus(v, "nao_realizada")} className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-50"><XCircle size={14} />Não realizada</button>
                    </>}
                    <button onClick={() => setForm(v)} className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100"><Pencil size={14} />Editar</button>
                  </div>
                )}
              </article>
            ))}
          </section>
        ))}
      </div>
      {form && dados && <FormVisita inicial={form} gestor={dados.gestor} eu={dados.eu} equipe={equipe} onFechar={() => setForm(null)} onSalvo={() => { setForm(null); setForcar(n => n + 1); }} />}
    </main>
  );
}

const corpo = (v: Partial<Visita>) => ({
  tipo: v.tipo ?? "medico", cdMedico: v.tipo === "instituicao" ? null : v.cdMedico, instituicao: v.tipo === "instituicao" ? v.medicoNome?.trim() || null : null, responsavel: v.responsavel, inicio: v.inicio, duracaoMin: v.duracaoMin ?? 30,
  local: v.local || null, objetivo: v.objetivo || null, status: v.status ?? "agendada", resultado: v.resultado || null,
});
const paraInput = (dt?: string) => { if (!dt) return ""; const d = new Date(dt); return `${iso(d)}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };

function FormVisita({ inicial, gestor, eu, equipe, onFechar, onSalvo }: { inicial: Partial<Visita>; gestor: boolean; eu: string; equipe: Membro[]; onFechar: () => void; onSalvo: () => void }) {
  const [v, setV] = useState<Partial<Visita>>({ responsavel: eu, tipo: "medico", ...inicial });
  const [sugestoes, setSugestoes] = useState<Array<{ nome: string; visitas: number }>>([]);
  const [quando, setQuando] = useState(paraInput(inicial.inicio));
  const [busca, setBusca] = useState("");
  const [achados, setAchados] = useState<Array<{ id: number; nome: string; crm: string | null; especialidade: string | null; cidade: string | null }>>([]);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  useEffect(() => {
    if (busca.trim().length < 2) { setAchados([]); return; }
    const t = setTimeout(() => {
      fetch(`/api/backend/clinux/comercial/medicos?${new URLSearchParams({ q: busca.trim() })}`, { cache: "no-store" }).then(r => r.json()).then(j => setAchados(j.medicos ?? [])).catch(() => undefined);
    }, 300);
    return () => clearTimeout(t);
  }, [busca]);

  // Instituicoes ja visitadas: sugere o nome para nao gravar a mesma com grafias diferentes.
  const nomeInst = v.tipo === "instituicao" ? v.medicoNome ?? "" : null;
  useEffect(() => {
    if (nomeInst === null) return;
    const t = setTimeout(() => {
      fetch(`/api/backend/clinux/comercial/instituicoes?${new URLSearchParams({ q: nomeInst.trim() })}`, { cache: "no-store" }).then(r => r.json()).then(j => setSugestoes(j.instituicoes ?? [])).catch(() => undefined);
    }, 250);
    return () => clearTimeout(t);
  }, [nomeInst]);
  const mudarTipo = (t: TipoVisita) => { if (t !== v.tipo) setV({ ...v, tipo: t, cdMedico: undefined, medicoNome: undefined }); };

  async function salvar() {
    if (v.tipo === "instituicao" ? !v.medicoNome?.trim() : !v.cdMedico) { setErro(v.tipo === "instituicao" ? "Informe a instituição." : "Escolha o médico."); return; }
    if (!quando) { setErro("Informe a data e a hora."); return; }
    if (v.status === "realizada" && !v.resultado?.trim()) { setErro("Descreva o resultado da visita."); return; }
    setSalvando(true); setErro("");
    const dados = corpo({ ...v, inicio: new Date(quando).toISOString() });
    const r = await fetch(`/api/backend/clinux/comercial/visitas${v.id ? `/${v.id}` : ""}`, { method: v.id ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(dados) });
    setSalvando(false);
    if (r.ok) onSalvo(); else setErro((await r.json().catch(() => ({}))).error ?? "Não foi possível salvar.");
  }
  async function excluir() {
    if (!v.id || !confirm("Excluir esta visita?")) return;
    const r = await fetch(`/api/backend/clinux/comercial/visitas/${v.id}`, { method: "DELETE" });
    if (r.ok) onSalvo(); else setErro((await r.json().catch(() => ({}))).error ?? "Não foi possível excluir.");
  }
  const campo = "h-10 w-full rounded-xl border border-slate-200 px-3 text-sm";
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" onClick={onFechar}>
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="mb-4 flex items-start justify-between"><h2 className="text-xl font-extrabold text-slate-900">{v.id ? "Visita" : "Nova visita"}</h2><button onClick={onFechar} className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"><X size={20} /></button></div>
        <div className="space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
            {([["medico", "Médico", Stethoscope], ["instituicao", "Instituição", Building2]] as const).map(([t, r, I]) => (
              <button key={t} type="button" onClick={() => mudarTipo(t)} className={`flex h-9 items-center justify-center gap-2 rounded-lg font-semibold ${v.tipo === t ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}><I size={15} />{r}</button>
            ))}
          </div>
          {v.tipo === "instituicao" ? (
            <label className="block"><span className="font-semibold text-slate-700">Instituição</span>
              <input autoFocus={!v.id} list="instituicoes-visitadas" value={v.medicoNome ?? ""} maxLength={200} onChange={e => setV({ ...v, medicoNome: e.target.value })} placeholder="Hospital, clínica, empresa, operadora…" className={`${campo} mt-1`} />
              <datalist id="instituicoes-visitadas">{sugestoes.map(s => <option key={s.nome} value={s.nome}>{`${s.visitas} visita(s)`}</option>)}</datalist>
              <span className="mt-1 block text-xs text-slate-400">Visitas a instituições ficam na agenda para controle e não entram no efeito das visitas.</span>
            </label>
          ) : <label className="block"><span className="font-semibold text-slate-700">Médico</span>
            {v.cdMedico ? (
              <div className="mt-1 flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2"><b>{v.medicoNome ?? `Médico ${v.cdMedico}`}</b><button onClick={() => setV({ ...v, cdMedico: undefined, medicoNome: undefined })} className="text-xs font-semibold text-blue-700">trocar</button></div>
            ) : (
              <div className="relative mt-1">
                <Search size={14} className="absolute left-3 top-3 text-slate-400" />
                <input autoFocus value={busca} onChange={e => setBusca(e.target.value)} placeholder="Nome ou CRM" className={`${campo} pl-8`} />
                {achados.length > 0 && <ul className="absolute z-10 mt-1 max-h-60 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg">{achados.map(m => (
                  <li key={m.id}><button onClick={() => { setV({ ...v, cdMedico: m.id, medicoNome: m.nome }); setBusca(""); setAchados([]); }} className="w-full px-3 py-2 text-left hover:bg-blue-50"><b>{m.nome}</b><span className="block text-xs text-slate-500">{[m.crm && `CRM ${m.crm}`, m.especialidade, m.cidade].filter(Boolean).join(" · ")}</span></button></li>
                ))}</ul>}
              </div>
            )}
          </label>}
          <div className="grid grid-cols-2 gap-3">
            <label className="block"><span className="font-semibold text-slate-700">Data e hora</span><input type="datetime-local" value={quando} onChange={e => setQuando(e.target.value)} className={`${campo} mt-1`} /></label>
            <label className="block"><span className="font-semibold text-slate-700">Duração (min)</span><input type="number" min={5} max={600} value={v.duracaoMin ?? 30} onChange={e => setV({ ...v, duracaoMin: Number(e.target.value) || 30 })} className={`${campo} mt-1`} /></label>
          </div>
          <label className="block"><span className="font-semibold text-slate-700">Local</span><input value={v.local ?? ""} onChange={e => setV({ ...v, local: e.target.value })} placeholder="Consultório, hospital, endereço…" className={`${campo} mt-1`} /></label>
          <label className="block"><span className="font-semibold text-slate-700">Objetivo</span><textarea value={v.objetivo ?? ""} onChange={e => setV({ ...v, objetivo: e.target.value })} rows={2} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2" /></label>
          {gestor && <label className="block"><span className="font-semibold text-slate-700">Responsável</span>
            <select value={v.responsavel ?? eu} onChange={e => setV({ ...v, responsavel: e.target.value })} className={`${campo} mt-1`}>{[...new Map([[eu, eu], ...equipe.map(m => [m.username, m.nome] as [string, string])]).entries()].map(([u, n]) => <option key={u} value={u}>{n}</option>)}</select></label>}
          <label className="block"><span className="font-semibold text-slate-700">Situação</span>
            <select value={v.status ?? "agendada"} onChange={e => setV({ ...v, status: e.target.value as StatusVisita })} className={`${campo} mt-1`}>{(Object.keys(ROTULO_VISITA) as StatusVisita[]).map(s => <option key={s} value={s}>{ROTULO_VISITA[s]}</option>)}</select></label>
          {(v.status === "realizada" || v.status === "nao_realizada" || v.resultado) && <label className="block"><span className="font-semibold text-slate-700">Resultado / observações</span><textarea value={v.resultado ?? ""} onChange={e => setV({ ...v, resultado: e.target.value })} rows={3} placeholder="Como foi a visita, o que foi combinado…" className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2" /></label>}
        </div>
        {erro && <p className="mt-3 text-sm font-semibold text-red-600">{erro}</p>}
        <div className="mt-5 flex items-center gap-2">
          {v.id && <button onClick={excluir} className="flex h-10 items-center gap-1 rounded-xl px-3 font-semibold text-red-600 hover:bg-red-50"><Trash2 size={15} />Excluir</button>}
          <div className="ml-auto flex gap-2">
            <button onClick={onFechar} className="h-10 rounded-xl px-4 font-semibold text-slate-600 hover:bg-slate-100">Cancelar</button>
            <button onClick={salvar} disabled={salvando} className="flex h-10 items-center gap-2 rounded-xl bg-blue-600 px-4 font-semibold text-white hover:bg-blue-700 disabled:opacity-60"><Save size={16} />{salvando ? "Salvando…" : "Salvar"}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
