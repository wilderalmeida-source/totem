"use client";

import { useAtualizacaoManual } from "@/hooks/useAtualizacaoManual";

import { useEffect, useMemo, useState } from "react";
import { ListaContato } from "@/components/dashboard/atendimento-contato";
import {
  AlertTriangle, Ban, CalendarClock, CalendarDays, CalendarRange, CalendarSync, CheckCircle2, Clock, Gauge, Hourglass, PlusCircle, RefreshCw, Stethoscope,
  UserCheck, UserX, Users, X,
} from "lucide-react";
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { COR, CaixaTooltip, Kpi, Painel, Vazio, eixo } from "@/components/dashboard/wait-charts";
import { Alternador } from "@/components/dashboard/laudos-charts";
import { AvisoCarregando } from "@/components/dashboard/carregando";
import { RankingBarras } from "@/components/dashboard/diretoria-charts";
import { formatarReais } from "@/lib/diretoria";

// Dashboard de atendimento: vagas x agendados x compareceram x faltas. Regras no back (lib/atendimento.ts).

type Contagem = {
  vagas: number | null; agendados: number; compareceram: number; faltas: number; aguardando: number; futuros: number; cancelados: number; encaixes: number
  exames: number; examesRealizados: number; valor: number; ocupacao: number | null; comparecimento: number | null; faltasPct: number | null
};
type Grupo = Contagem & { chave: string | number | null };
type Resposta = {
  periodo: { inicio: string; fim: string }; hoje: string
  totais: Contagem & { pacientes: number; antecedenciaMedia: number | null }
  porDia: Grupo[]; porModalidade: Grupo[]; porSala: Grupo[]; porMedico: Grupo[]; porConvenio: Grupo[]; porFuncionario: Grupo[]; porHora: Grupo[]; porSemana: Grupo[]
  antecedencia: Array<{ id: string; rotulo: string; agendados: number; comparecimento: number | null }>
  motivos: Array<{ motivo: number | null; cancelados: number }>
  futuro: Array<{ dia: string; vagas: number | null; agendados: number; encaixes: number; ocupacao: number | null; livres: number | null }>
  reagendamentos: Reagendamentos | null; erroReagendamentos: string | null
  anterior: Partial<Record<"vagas" | "agendados" | "ocupacao" | "cancelados" | "compareceram" | "faltas" | "comparecimento" | "reagendamentos", number | null>> | null
  periodoAnterior: { inicio: string; fim: string; decorridosFim: string | null }
  nomes: Record<"salas" | "medicos" | "modalidades" | "convenios" | "funcionarios" | "motivos" | "motivosTransferencia", Record<string, string>>
  atualizadoEm: string
};
type Filtro = "modalidade" | "sala" | "medico" | "convenio";
type ContaReag = { chave: string | number | null; reagendamentos: number };
type Reagendamentos = {
  total: number; atendimentos: number; repetidos: number; mediaDia: number | null
  porDia: ContaReag[]; porSemana: ContaReag[]; porMes: ContaReag[]; porDiaSemana: ContaReag[]; porMotivo: ContaReag[]; porFuncionario: ContaReag[]; porModalidade: ContaReag[]
};
type VisaoReag = "dia" | "semana" | "mes" | "diaSemana";
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

const fmtN = (n: number) => Math.round(n).toLocaleString("pt-BR");
const fmtP = (n: number | null) => (n === null ? "—" : `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
// Variação % de contagens e diferença em pontos percentuais de taxas, contra o período anterior.
const varPct = (atual: number | null | undefined, antes: number | null | undefined) => (atual === null || atual === undefined || !antes ? null : Math.round(((atual - antes) / antes) * 1000) / 10);
const varPp = (atual: number | null | undefined, antes: number | null | undefined) => (atual === null || atual === undefined || antes === null || antes === undefined ? null : Math.round((atual - antes) * 10) / 10);
const SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
type Preset = "hoje" | "7d" | "mes" | "anterior" | "30d";
function periodo(p: Preset): [string, string] {
  const h = new Date();
  if (p === "hoje") return [iso(h), iso(h)];
  if (p === "7d") return [iso(new Date(h.getFullYear(), h.getMonth(), h.getDate() - 6)), iso(h)];
  if (p === "30d") return [iso(new Date(h.getFullYear(), h.getMonth(), h.getDate() - 29)), iso(h)];
  if (p === "anterior") return [iso(new Date(h.getFullYear(), h.getMonth() - 1, 1)), iso(new Date(h.getFullYear(), h.getMonth(), 0))];
  return [iso(new Date(h.getFullYear(), h.getMonth(), 1)), iso(new Date(h.getFullYear(), h.getMonth() + 1, 0))];
}

export default function DashboardAtendimento() {
  const [preset, setPreset] = useState<Preset>("mes");
  const [[inicio, fim], setPeriodo] = useState<[string, string]>(() => periodo("mes"));
  const [f, setF] = useState<Partial<Record<Filtro, number>>>({});
  const [dados, setDados] = useState<Resposta | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [forcar, atualizar] = useAtualizacaoManual();
  const [visao, setVisao] = useState<"modalidade" | "sala" | "medico" | "convenio" | "funcionario">("modalidade");
  const [visaoReag, setVisaoReag] = useState<VisaoReag>("dia");

  useEffect(() => {
    let vivo = true;
    setCarregando(true);
    const qs = new URLSearchParams({ inicio, fim, ...Object.fromEntries(Object.entries(f).map(([k, v]) => [k, String(v)])), ...(forcar() ? { atualizar: "1" } : {}) });
    fetch(`/api/backend/clinux/dashboard/atendimento?${qs}`, { cache: "no-store" }).then(async r => {
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Não foi possível carregar o atendimento.");
      if (vivo) { setDados(j); setErro(""); }
    }).catch(e => { if (vivo) setErro(e instanceof Error ? e.message : "Erro"); }).finally(() => { if (vivo) setCarregando(false); });
    return () => { vivo = false; };
  }, [inicio, fim, f, forcar]);

  const nome = (tipo: keyof Resposta["nomes"], k: string | number | null, vazio: string) => (k === null ? vazio : dados?.nomes[tipo][String(k)] ?? `Código ${k}`);
  const opcoes = (tipo: keyof Resposta["nomes"]) => Object.entries(dados?.nomes[tipo] ?? {}).sort((a, b) => a[1].localeCompare(b[1]));
  const filtrar = (k: Filtro, v: number | null) => setF(x => { const n = { ...x }; if (v === null) delete n[k]; else n[k] = v; return n; });
  const t = dados?.totais;
  const a = dados?.anterior;
  const serieDia = useMemo(() => (dados?.porDia ?? []).map(d => ({ ...d, rotulo: ddmm(String(d.chave)) })), [dados]);
  const serieHora = useMemo(() => (dados?.porHora ?? []).map(d => ({ ...d, rotulo: `${String(d.chave).padStart(2, "0")}h` })), [dados]);
  const serieSemana = useMemo(() => (dados?.porSemana ?? []).map(d => ({ ...d, rotulo: SEMANA[Number(d.chave)] })), [dados]);
  const serieReag = useMemo(() => {
    const r = dados?.reagendamentos;
    if (!r) return [];
    const { lista, rotulo, titulo } = {
      dia: { lista: r.porDia, rotulo: (k: string) => ddmm(k), titulo: (k: string) => k.split("-").reverse().join("/") },
      semana: { lista: r.porSemana, rotulo: (k: string) => ddmm(k), titulo: (k: string) => `Semana de ${k.split("-").reverse().join("/")}` },
      mes: { lista: r.porMes, rotulo: (k: string) => `${MESES[Number(k.slice(5, 7)) - 1]}/${k.slice(2, 4)}`, titulo: (k: string) => `${MESES[Number(k.slice(5, 7)) - 1]}/${k.slice(0, 4)}` },
      diaSemana: { lista: r.porDiaSemana, rotulo: (k: string) => SEMANA[Number(k)], titulo: (k: string) => SEMANA[Number(k)] },
    }[visaoReag];
    return lista.map(g => ({ ...g, rotulo: rotulo(String(g.chave)), titulo: titulo(String(g.chave)) }));
  }, [dados, visaoReag]);
  const tabela = useMemo(() => {
    if (!dados) return [];
    const cfg = {
      modalidade: { lista: dados.porModalidade, tipo: "modalidades", vazio: "Sem modalidade", filtro: "modalidade" },
      sala: { lista: dados.porSala, tipo: "salas", vazio: "Sem sala", filtro: "sala" },
      medico: { lista: dados.porMedico, tipo: "medicos", vazio: "Sem médico na agenda", filtro: "medico" },
      convenio: { lista: dados.porConvenio, tipo: "convenios", vazio: "Sem convênio", filtro: "convenio" },
      funcionario: { lista: dados.porFuncionario, tipo: "funcionarios", vazio: "Não informado", filtro: null },
    }[visao] as { lista: Grupo[]; tipo: keyof Resposta["nomes"]; vazio: string; filtro: Filtro | null };
    return cfg.lista.filter(g => g.agendados || g.cancelados || g.vagas).map(g => ({ ...g, nome: nome(cfg.tipo, g.chave, cfg.vazio), filtro: cfg.filtro }))
      .sort((a, b) => b.agendados - a.agendados || (b.vagas ?? 0) - (a.vagas ?? 0));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dados, visao]);

  const tooltipDia = ({ active, payload }: { active?: boolean; payload?: ReadonlyArray<{ payload?: unknown }> }) => {
    if (!active || !payload?.length) return null;
    const d = payload[0].payload as Grupo & { rotulo: string };
    return <CaixaTooltip titulo={d.rotulo} linhas={[
      ...(d.vagas !== null ? [{ cor: COR.texto, rotulo: "Vagas", valor: fmtN(d.vagas) }] : []),
      { cor: COR.ok, rotulo: "Compareceram", valor: fmtN(d.compareceram) }, { cor: COR.critico, rotulo: "Faltas", valor: fmtN(d.faltas) },
      ...(d.aguardando ? [{ cor: COR.atencao, rotulo: "Aguardando", valor: fmtN(d.aguardando) }] : []),
      ...(d.futuros ? [{ cor: COR.primaria, rotulo: "Agendados (futuro)", valor: fmtN(d.futuros) }] : []),
      { cor: COR.secundaria, rotulo: "Cancelados", valor: fmtN(d.cancelados) },
    ]} rodape={`Ocupação ${fmtP(d.ocupacao)} · comparecimento ${fmtP(d.comparecimento)}`} />;
  };

  return (
    <main className="p-4 md:p-8">
      <AvisoCarregando ativo={carregando && !dados} mensagem="Carregando o atendimento…" />
      <div className="mx-auto max-w-[1400px] space-y-6 pb-20">
        <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex items-center gap-4">
            <span className="system-icon flex h-14 w-14 items-center justify-center rounded-2xl"><CalendarClock size={28} /></span>
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-600">Analíticos · Recepção</p>
              <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">Atendimento e agenda</h1>
              <p className="text-sm text-slate-500">Vagas, agendados, quem compareceu, faltas, cancelamentos e encaixes.</p>
            </div>
          </div>
          <div className="flex items-center gap-3 text-sm text-slate-500">
            {dados && <span>Atualizado às {new Date(dados.atualizadoEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span>}
            <button onClick={() => atualizar()} disabled={carregando} className="flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"><RefreshCw size={16} className={carregando ? "animate-spin" : ""} />Atualizar</button>
          </div>
        </header>

        <section className="flex flex-wrap items-center gap-2 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
          <Alternador valor={preset} onChange={x => { setPreset(x as Preset); setPeriodo(periodo(x as Preset)); }} opcoes={[["hoje", "Hoje"], ["7d", "7 dias"], ["30d", "30 dias"], ["mes", "Mês atual"], ["anterior", "Mês anterior"]]} />
          <label className="flex items-center gap-2 rounded-2xl border border-slate-200 px-3 py-1.5 text-sm">
            <CalendarRange size={16} className="text-slate-400" />
            <input type="date" value={inicio} max={fim} onChange={e => { if (e.target.value) setPeriodo([e.target.value, fim]); }} className="bg-transparent outline-none" />
            <span className="text-slate-400">até</span>
            <input type="date" value={fim} min={inicio} onChange={e => { if (e.target.value) setPeriodo([inicio, e.target.value]); }} className="bg-transparent outline-none" />
          </label>
          {([["modalidade", "modalidades", "Modalidade: todas"], ["sala", "salas", "Sala: todas"], ["medico", "medicos", "Médico: todos"], ["convenio", "convenios", "Convênio: todos"]] as const).map(([k, tipo, rot]) => (
            <select key={k} value={f[k] ?? ""} onChange={e => filtrar(k, e.target.value ? Number(e.target.value) : null)} className={`h-9 max-w-[200px] rounded-lg border px-2 text-sm font-semibold ${f[k] ? "border-blue-300 bg-blue-50 text-blue-800" : "border-slate-200"}`}>
              <option value="">{rot}</option>{opcoes(tipo).map(([id, n]) => <option key={id} value={id}>{n}</option>)}
            </select>
          ))}
          {Object.keys(f).length > 0 && <button onClick={() => setF({})} className="flex h-9 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-blue-700 hover:bg-blue-50"><X size={14} />Limpar filtros</button>}
        </section>
        {erro && <div className="flex items-center gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-700"><AlertTriangle size={18} />{erro}</div>}

        {dados && t && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Kpi titulo="Vagas na agenda" valor={t.vagas === null ? "—" : fmtN(t.vagas)} icone={CalendarDays} variacao={varPct(t.vagas, a?.vagas)} menorMelhor={false} detalhe={t.vagas === null ? "vagas não têm convênio: tire o filtro de convênio" : `${fmtN(Math.max(0, t.vagas - t.agendados))} sem paciente`} destaque={COR.primaria} />
              <Kpi titulo="Agendados" valor={fmtN(t.agendados)} icone={CalendarClock} variacao={varPct(t.agendados, a?.agendados)} menorMelhor={false} detalhe={`${fmtN(t.encaixes)} encaixes · ${fmtN(t.futuros + t.aguardando)} ainda por vir`} destaque={COR.primaria} />
              <Kpi titulo="Taxa de ocupação" valor={fmtP(t.ocupacao)} icone={Gauge} variacao={varPp(t.ocupacao, a?.ocupacao)} menorMelhor={false} sufixoVariacao=" p.p." detalhe="agendados na grade ÷ vagas (encaixes não ocupam vaga)" destaque={COR.secundaria} />
              <Kpi titulo="Taxa de comparecimento" valor={fmtP(t.comparecimento)} icone={UserCheck} variacao={varPp(t.comparecimento, a?.comparecimento)} menorMelhor={false} sufixoVariacao=" p.p." detalhe="só dias encerrados (hoje e futuro fora)" destaque={COR.ok} />
              <Kpi titulo="Compareceram" valor={fmtN(t.compareceram)} icone={CheckCircle2} variacao={varPct(t.compareceram, a?.compareceram)} menorMelhor={false} detalhe={`${fmtN(t.pacientes)} pacientes · ${fmtN(t.examesRealizados)} exames`} destaque={COR.ok} />
              <Kpi titulo="Faltas" valor={fmtN(t.faltas)} icone={UserX} variacao={varPct(t.faltas, a?.faltas)} detalhe={`${fmtP(t.faltasPct)} dos agendados de dias encerrados`} destaque={COR.critico} />
              <Kpi titulo="Cancelados" valor={fmtN(t.cancelados)} icone={Ban} variacao={varPct(t.cancelados, a?.cancelados)} detalhe={t.aguardando ? `${fmtN(t.aguardando)} aguardando chegar hoje` : "desmarcados no Clinux"} destaque={COR.atencao} />
              <Kpi titulo="Reagendamentos" valor={dados.reagendamentos ? fmtN(dados.reagendamentos.total) : "—"} icone={CalendarSync} variacao={varPct(dados.reagendamentos?.total, a?.reagendamentos)}
                detalhe={dados.reagendamentos ? `${fmtN(dados.reagendamentos.atendimentos)} atendimentos transferidos · média ${dados.reagendamentos.mediaDia === null ? "—" : dados.reagendamentos.mediaDia.toLocaleString("pt-BR")}/dia` : "não foi possível calcular"} destaque={COR.secundaria} />
            </div>

            {dados.periodoAnterior && (
              <p className="-mt-3 text-xs text-slate-400">
                Comparação com {ddmm(dados.periodoAnterior.inicio)} a {ddmm(dados.periodoAnterior.fim)} (mesmo número de dias, logo antes do período)
                {dados.periodoAnterior.decorridosFim ? `; compareceram, faltas e comparecimento comparam até ${ddmm(dados.periodoAnterior.decorridosFim)}, os mesmos dias já encerrados` : ""}. Taxas em pontos percentuais (p.p.).
              </p>
            )}

            <Painel titulo="Agenda por dia" subtitulo="Barras: o que aconteceu com cada agendamento. Linha: vagas da grade de horários." icone={CalendarDays}>
              {serieDia.length ? (
                <div className="h-[320px]"><ResponsiveContainer>
                  <ComposedChart data={serieDia} margin={{ top: 10, right: 0, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={COR.grade} vertical={false} />
                    <XAxis dataKey="rotulo" tick={eixo} tickLine={false} axisLine={false} />
                    <YAxis tick={eixo} tickLine={false} axisLine={false} width={40} allowDecimals={false} />
                    <Tooltip content={tooltipDia} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="compareceram" name="Compareceram" stackId="a" fill={COR.ok} maxBarSize={28} />
                    <Bar dataKey="faltas" name="Faltas" stackId="a" fill={COR.critico} maxBarSize={28} />
                    <Bar dataKey="aguardando" name="Aguardando" stackId="a" fill={COR.atencao} maxBarSize={28} />
                    <Bar dataKey="futuros" name="Agendados (futuro)" stackId="a" fill={COR.primaria} fillOpacity={0.5} radius={[4, 4, 0, 0]} maxBarSize={28} />
                    {t.vagas !== null && <Line dataKey="vagas" name="Vagas" stroke={COR.texto} strokeDasharray="4 3" strokeWidth={2} dot={false} />}
                  </ComposedChart>
                </ResponsiveContainer></div>
              ) : <Vazio />}
            </Painel>

            <div className="grid gap-6 xl:grid-cols-2">
              <Painel titulo="Por horário agendado" subtitulo="Em que horas a agenda concentra pacientes e faltas." icone={Clock}>
                {serieHora.length ? <GraficoBarras dados={serieHora} /> : <Vazio />}
              </Painel>
              <Painel titulo="Por dia da semana" subtitulo="Compareceram e faltas em cada dia da semana do período." icone={CalendarRange}>
                {serieSemana.length ? <GraficoBarras dados={serieSemana} /> : <Vazio />}
              </Painel>
            </div>

            <Painel titulo="Detalhamento" subtitulo="Clique numa linha para filtrar a tela por ela." icone={Users}
              acao={<Alternador valor={visao} onChange={x => setVisao(x as typeof visao)} opcoes={[["modalidade", "Modalidade"], ["sala", "Sala"], ["medico", "Médico"], ["convenio", "Convênio"], ["funcionario", "Quem agendou"]]} />}>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[980px] text-sm">
                  <thead><tr className="text-right text-xs uppercase tracking-wider text-slate-500">
                    {["", "Vagas", "Agendados", "Ocupação", "Compareceram", "Faltas", "Comparec.", "Cancelados", "Encaixes", "Exames", "Produção"].map((h, i) => <th key={h || i} className={`bg-slate-50 px-3 py-2 ${i === 0 ? "rounded-l-xl text-left" : ""} ${i === 10 ? "rounded-r-xl" : ""}`}>{h}</th>)}
                  </tr></thead>
                  <tbody>
                    {tabela.map(g => (
                      <tr key={String(g.chave)} onClick={() => g.filtro && g.chave !== null && filtrar(g.filtro, Number(g.chave))} className={`border-b border-slate-100 last:border-0 ${g.filtro && g.chave !== null ? "cursor-pointer hover:bg-slate-50" : ""}`}>
                        <td className="max-w-[280px] truncate px-3 py-2 font-semibold text-slate-900" title={g.nome}>{g.nome}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-slate-500">{g.vagas === null ? "—" : fmtN(g.vagas)}</td>
                        <td className="px-3 py-2 text-right font-semibold tabular-nums">{fmtN(g.agendados)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{fmtP(g.ocupacao)}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-emerald-700">{fmtN(g.compareceram)}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-red-600">{fmtN(g.faltas)}</td>
                        <td className={`px-3 py-2 text-right font-bold tabular-nums ${g.comparecimento !== null && g.comparecimento < 80 ? "text-red-600" : "text-slate-700"}`}>{fmtP(g.comparecimento)}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-slate-500">{fmtN(g.cancelados)}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-slate-500">{fmtN(g.encaixes)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{fmtN(g.examesRealizados)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{formatarReais(g.valor, true)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!tabela.length && <Vazio altura={160} />}
              </div>
              {(visao === "convenio" || visao === "funcionario") && <p className="mt-2 text-xs text-slate-400">Vagas e ocupação não se aplicam aqui: a grade de horários não tem convênio nem funcionário.</p>}
            </Painel>

            <div className="grid gap-6 xl:grid-cols-2">
              <Painel titulo="Próximos 14 dias" subtitulo="Vagas ainda livres na agenda (com os filtros de modalidade, sala e médico)." icone={PlusCircle}>
                {dados.futuro.length ? (
                  <div className="h-[280px]"><ResponsiveContainer>
                    <ComposedChart data={dados.futuro.map(d => ({ ...d, rotulo: ddmm(d.dia) }))} margin={{ top: 10, right: 0, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={COR.grade} vertical={false} />
                      <XAxis dataKey="rotulo" tick={eixo} tickLine={false} axisLine={false} />
                      <YAxis tick={eixo} tickLine={false} axisLine={false} width={40} allowDecimals={false} />
                      <Tooltip content={({ active, payload }) => active && payload?.length ? (() => { const d = payload[0].payload as Resposta["futuro"][number] & { rotulo: string }; return <CaixaTooltip titulo={d.rotulo} linhas={[{ cor: COR.primaria, rotulo: "Agendados", valor: fmtN(d.agendados) }, { cor: COR.ok, rotulo: "Vagas livres", valor: d.livres === null ? "—" : fmtN(d.livres) }]} rodape={`Ocupação ${fmtP(d.ocupacao)}`} />; })() : null} />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Bar dataKey="agendados" name="Agendados" stackId="f" fill={COR.primaria} maxBarSize={28} />
                      <Bar dataKey="livres" name="Vagas livres" stackId="f" fill={COR.ok} fillOpacity={0.35} radius={[4, 4, 0, 0]} maxBarSize={28} />
                    </ComposedChart>
                  </ResponsiveContainer></div>
                ) : <Vazio altura={280} />}
              </Painel>
              <Painel titulo="Antecedência do agendamento" subtitulo="Quantos dias antes o exame foi marcado e o comparecimento em cada faixa." icone={Hourglass}>
                <RankingBarras itens={dados.antecedencia.map(a => ({ chave: a.id, nome: a.rotulo, valor: a.agendados, detalhe: `comparecimento ${fmtP(a.comparecimento)}` }))} formatar={fmtN} limite={6} cor={COR.secundaria} />
              </Painel>
            </div>

            <ListaContato inicio={inicio} fim={fim} filtros={f} faltas={t.faltas} cancelados={t.cancelados} />

            <Painel titulo="Reagendamentos" subtitulo="Transferências de dia ou horário feitas no Clinux, pela data em que o atendimento foi transferido." icone={CalendarSync}
              acao={<Alternador valor={visaoReag} onChange={x => setVisaoReag(x as VisaoReag)} opcoes={[["dia", "Dia"], ["semana", "Semana"], ["mes", "Mês"], ["diaSemana", "Dia da semana"]]} />}>
              {dados.erroReagendamentos ? <p className="flex items-center gap-2 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900"><AlertTriangle size={16} />{dados.erroReagendamentos}</p>
                : serieReag.length ? (
                  <div className="h-[280px]"><ResponsiveContainer>
                    <ComposedChart data={serieReag} margin={{ top: 10, right: 0, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={COR.grade} vertical={false} />
                      <XAxis dataKey="rotulo" tick={eixo} tickLine={false} axisLine={false} />
                      <YAxis tick={eixo} tickLine={false} axisLine={false} width={40} allowDecimals={false} />
                      <Tooltip cursor={{ fill: "rgba(148,163,184,0.12)" }} content={({ active, payload }) => active && payload?.length ? (() => { const d = payload[0].payload as ContaReag & { titulo: string }; return <CaixaTooltip titulo={d.titulo} linhas={[{ cor: COR.secundaria, rotulo: "Reagendamentos", valor: fmtN(d.reagendamentos) }]} />; })() : null} />
                      <Bar dataKey="reagendamentos" name="Reagendamentos" fill={COR.secundaria} radius={[4, 4, 0, 0]} maxBarSize={visaoReag === "dia" ? 28 : 48} />
                    </ComposedChart>
                  </ResponsiveContainer></div>
                ) : <Vazio altura={280} />}
              {dados.reagendamentos && dados.reagendamentos.repetidos > 0 && <p className="mt-2 text-xs text-slate-500">{fmtN(dados.reagendamentos.repetidos)} atendimentos foram transferidos mais de uma vez no período (cada transferência conta).</p>}
            </Painel>

            {dados.reagendamentos && (
              <div className="grid gap-6 xl:grid-cols-2">
                <Painel titulo="Motivos de reagendamento" subtitulo="Motivo da transferência informado no Clinux (o da última transferência do atendimento)." icone={CalendarSync}>
                  <RankingBarras itens={dados.reagendamentos.porMotivo.map(m => ({ chave: String(m.chave), nome: nome("motivosTransferencia", m.chave, "Sem motivo informado"), valor: m.reagendamentos }))} formatar={fmtN} limite={10} cor={COR.secundaria} vazio="Nenhum reagendamento no período." />
                </Painel>
                <Painel titulo="Quem reagendou" subtitulo="Funcionário que fez a transferência no Clinux." icone={Users}>
                  <RankingBarras itens={dados.reagendamentos.porFuncionario.map(m => ({ chave: String(m.chave), nome: nome("funcionarios", m.chave, "Não informado"), valor: m.reagendamentos }))} formatar={fmtN} limite={10} cor={COR.secundaria} vazio="Nenhum reagendamento no período." />
                </Painel>
              </div>
            )}

            <Painel titulo="Motivos de cancelamento" subtitulo="Motivo informado no Clinux ao cancelar o atendimento." icone={Ban}>
              <RankingBarras itens={dados.motivos.map(m => ({ chave: String(m.motivo), nome: nome("motivos", m.motivo, "Sem motivo informado"), valor: m.cancelados }))} formatar={fmtN} limite={10} cor={COR.atencao} vazio="Nenhum cancelamento no período." />
            </Painel>

            <p className="flex items-start gap-2 text-xs text-slate-400"><Stethoscope size={14} className="mt-0.5 shrink-0" />
              Compareceu = paciente fez ficha, entrada ou saída, ou algum exame já está numa fatura (mesma regra de “realizado” do faturamento). Falta = agendado para um dia que já passou sem comparecer.
              Cancelado = cancelado no Clinux. Reagendamento = transferência de dia ou horário no Clinux, contada na data em que foi feita (cada transferência do log conta uma vez). Encaixe = atendimento sem horário da grade no Clinux (sem cd_horario): entra nos agendados, mas não na ocupação nem nas vagas livres. Vagas = grade de horários do Clinux. Médicos, modalidades e convênios tirados em “Configurar analíticos &gt; Máquinas e agenda” ficam fora.
            </p>
          </div>
        )}
      </div>
    </main>
  );
}

function GraficoBarras({ dados }: { dados: Array<Grupo & { rotulo: string }> }) {
  return (
    <div className="h-[260px]"><ResponsiveContainer>
      <ComposedChart data={dados} margin={{ top: 10, right: 0, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={COR.grade} vertical={false} />
        <XAxis dataKey="rotulo" tick={eixo} tickLine={false} axisLine={false} />
        <YAxis tick={eixo} tickLine={false} axisLine={false} width={40} allowDecimals={false} />
        <Tooltip content={({ active, payload }) => active && payload?.length ? (() => { const d = payload[0].payload as Grupo & { rotulo: string }; return <CaixaTooltip titulo={d.rotulo} linhas={[{ cor: COR.ok, rotulo: "Compareceram", valor: fmtN(d.compareceram) }, { cor: COR.critico, rotulo: "Faltas", valor: fmtN(d.faltas) }, { cor: COR.primaria, rotulo: "Ainda por vir", valor: fmtN(d.aguardando + d.futuros) }]} rodape={`Comparecimento ${fmtP(d.comparecimento)}`} />; })() : null} />
        <Bar dataKey="compareceram" name="Compareceram" stackId="h" fill={COR.ok} maxBarSize={26} />
        <Bar dataKey="faltas" name="Faltas" stackId="h" fill={COR.critico} radius={[4, 4, 0, 0]} maxBarSize={26} />
      </ComposedChart>
    </ResponsiveContainer></div>
  );
}
