"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, ExternalLink, Hourglass, ListTodo, PauseCircle, RefreshCw, Search, X } from "lucide-react";
import { COR, Kpi, Painel } from "@/components/dashboard/wait-charts";
import { AvisoCarregando } from "@/components/dashboard/carregando";
import { CATEGORIAS_PLANO, STATUS_ACAO, atrasada, type Acao, type Andamento, type CategoriaPlano, type StatusAcao } from "@/lib/plano-acao";

// Central de ações (Direção): todos os planos de ação de todos os setores, só leitura.
// Editar e ver o efeito no indicador continua na tela de cada setor.

type AcaoCentral = Acao & { indicadorNome: string; ultimaMovimentacao: string; anotacoes: number };
const DIAS_PARADA = 30;

const hojeBr = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const dataBr = (d: string | null) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "—");
const diasDesde = (iso: string) => Math.floor((Date.now() - Date.parse(iso)) / 86_400_000);
const aberta = (a: Pick<Acao, "status">) => a.status === "planejada" || a.status === "em_andamento";

/** Ordem da lista: atrasadas, depois abertas pelo prazo mais próximo, depois concluídas e canceladas. */
function ordem(a: AcaoCentral, b: AcaoCentral, hoje: string) {
  const peso = (x: AcaoCentral) => (atrasada(x, hoje) ? 0 : aberta(x) ? 1 : x.status === "concluida" ? 2 : 3);
  return peso(a) - peso(b) || (a.prazo ?? "9999").localeCompare(b.prazo ?? "9999") || b.inicio.localeCompare(a.inicio);
}

export default function CentralAcoesPage() {
  const [acoes, setAcoes] = useState<AcaoCentral[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [setor, setSetor] = useState<CategoriaPlano | "">("");
  const [status, setStatus] = useState<StatusAcao | "abertas" | "">("abertas");
  const [responsavel, setResponsavel] = useState("");
  const [busca, setBusca] = useState("");
  const [soAtrasadas, setSoAtrasadas] = useState(false);
  const [aberto, setAberto] = useState<AcaoCentral | null>(null);
  const hoje = hojeBr();

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const res = await fetch("/api/backend/clinux/central-acoes", { cache: "no-store" });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? "Não foi possível carregar as ações.");
      setAcoes(j.acoes ?? []); setErro("");
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível carregar as ações."); }
    finally { setCarregando(false); }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  const validas = useMemo(() => acoes.filter(a => a.status !== "cancelada"), [acoes]);
  const kpi = useMemo(() => ({
    total: validas.length,
    abertas: validas.filter(aberta).length,
    atrasadas: validas.filter(a => atrasada(a, hoje)).length,
    concluidas: validas.filter(a => a.status === "concluida").length,
    paradas: validas.filter(a => aberta(a) && diasDesde(a.ultimaMovimentacao) >= DIAS_PARADA).length,
  }), [validas, hoje]);

  const porSetor = useMemo(() => (Object.keys(CATEGORIAS_PLANO) as CategoriaPlano[]).map(c => {
    const l = validas.filter(a => a.categoria === c);
    return { c, total: l.length, abertas: l.filter(aberta).length, atrasadas: l.filter(a => atrasada(a, hoje)).length, concluidas: l.filter(a => a.status === "concluida").length };
  }), [validas, hoje]);

  const responsaveis = useMemo(() => [...new Set(acoes.map(a => a.responsavel?.trim()).filter((x): x is string => Boolean(x)))].sort((a, b) => a.localeCompare(b, "pt-BR")), [acoes]);

  const lista = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return acoes.filter(a =>
      (!setor || a.categoria === setor) &&
      (!status || (status === "abertas" ? aberta(a) : a.status === status)) &&
      (!responsavel || a.responsavel?.trim() === responsavel) &&
      (!soAtrasadas || atrasada(a, hoje)) &&
      (!q || [a.titulo, a.descricao, a.responsavel, a.indicadorNome].some(t => t?.toLowerCase().includes(q))),
    ).sort((a, b) => ordem(a, b, hoje));
  }, [acoes, setor, status, responsavel, soAtrasadas, busca, hoje]);

  const filtrando = setor || status !== "abertas" || responsavel || busca || soAtrasadas;

  return (
    <main className="p-4 md:p-8">
      <AvisoCarregando ativo={carregando} mensagem="Carregando as ações…" />
      <div className="mx-auto max-w-[1400px] space-y-6 pb-20">
        <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex items-center gap-4">
            <span className="system-icon flex h-14 w-14 items-center justify-center rounded-2xl"><ListTodo size={28} /></span>
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-600">Direção</p>
              <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">Central de ações</h1>
              <p className="text-sm text-slate-500">Todos os planos de ação do sistema, de todos os setores. Para editar ou ver o efeito no indicador, abra a ação no plano do setor.</p>
            </div>
          </div>
          <button onClick={() => void carregar()} disabled={carregando} className="flex h-10 items-center gap-2 self-start rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 lg:self-auto">
            <RefreshCw size={16} className={carregando ? "animate-spin" : ""} />Atualizar
          </button>
        </header>

        {erro && <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{erro}</p>}

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <Kpi titulo="Ações" valor={kpi.total.toLocaleString("pt-BR")} icone={ListTodo} variacao={null} detalhe="todas, menos as canceladas" destaque={COR.primaria} />
          <Kpi titulo="Em aberto" valor={kpi.abertas.toLocaleString("pt-BR")} icone={Hourglass} variacao={null} detalhe="planejadas e em andamento" destaque={COR.atencao} />
          <Kpi titulo="Prazo vencido" valor={kpi.atrasadas.toLocaleString("pt-BR")} icone={AlertTriangle} variacao={null} detalhe="abertas com o prazo já passado" destaque={COR.critico} />
          <Kpi titulo="Concluídas" valor={kpi.concluidas.toLocaleString("pt-BR")} icone={CheckCircle2} variacao={null} detalhe={kpi.total ? `${Math.round((kpi.concluidas / kpi.total) * 100)}% das ações` : "—"} destaque={COR.ok} />
          <Kpi titulo="Sem movimentação" valor={kpi.paradas.toLocaleString("pt-BR")} icone={PauseCircle} variacao={null} detalhe={`abertas sem anotação nem mudança há ${DIAS_PARADA}+ dias`} destaque={COR.secundaria} />
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {porSetor.map(s => (
            <button key={s.c} onClick={() => setSetor(setor === s.c ? "" : s.c)}
              className={`rounded-3xl border bg-white p-5 text-left shadow-sm transition hover:shadow-md ${setor === s.c ? "border-blue-400 ring-2 ring-blue-100" : "border-slate-200"}`}>
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">{CATEGORIAS_PLANO[s.c].nome}</p>
              <p className="mt-1 text-3xl font-extrabold tabular-nums text-slate-900">{s.abertas}<span className="ml-1 text-sm font-semibold text-slate-400">abertas</span></p>
              <p className="mt-2 text-xs text-slate-500">
                <b className={s.atrasadas ? "text-red-600" : "text-slate-700"}>{s.atrasadas}</b> com prazo vencido · <b className="text-emerald-700">{s.concluidas}</b> concluídas · {s.total} no total
              </p>
            </button>
          ))}
        </div>

        <Painel titulo="Ações" subtitulo="Prazo vencido primeiro, depois as abertas pelo prazo mais próximo. Clique numa ação para ver os detalhes e o andamento." icone={ListTodo}>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <label className="flex flex-1 items-center gap-2 rounded-2xl border border-slate-200 px-3 py-2 text-sm sm:max-w-xs">
              <Search size={16} className="text-slate-400" />
              <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar título, responsável…" className="w-full bg-transparent outline-none" />
            </label>
            <select value={setor} onChange={e => setSetor(e.target.value as CategoriaPlano | "")} aria-label="Setor" className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700">
              <option value="">Todos os setores</option>
              {(Object.keys(CATEGORIAS_PLANO) as CategoriaPlano[]).map(c => <option key={c} value={c}>{CATEGORIAS_PLANO[c].nome}</option>)}
            </select>
            <select value={status} onChange={e => setStatus(e.target.value as StatusAcao | "abertas" | "")} aria-label="Situação" className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700">
              <option value="abertas">Em aberto</option>
              <option value="">Todas as situações</option>
              {(Object.keys(STATUS_ACAO) as StatusAcao[]).map(s => <option key={s} value={s}>{STATUS_ACAO[s].nome}</option>)}
            </select>
            <select value={responsavel} onChange={e => setResponsavel(e.target.value)} aria-label="Responsável" className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700">
              <option value="">Todos os responsáveis</option>
              {responsaveis.map(r => <option key={r} value={r}>{r}</option>)}
            </select>
            <label className="flex items-center gap-2 rounded-2xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700">
              <input type="checkbox" checked={soAtrasadas} onChange={e => setSoAtrasadas(e.target.checked)} />Só prazo vencido
            </label>
            {filtrando && <button onClick={() => { setSetor(""); setStatus("abertas"); setResponsavel(""); setBusca(""); setSoAtrasadas(false); }} className="text-sm font-semibold text-blue-700 hover:underline">Limpar filtros</button>}
            <span className="ml-auto text-xs text-slate-400">{lista.length} {lista.length === 1 ? "ação" : "ações"}</span>
          </div>

          {!lista.length ? (
            <p className="py-10 text-center text-sm text-slate-400">{acoes.length ? "Nenhuma ação com esses filtros." : "Nenhum plano de ação cadastrado ainda. As ações são criadas no Plano de ação de cada setor."}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs font-bold uppercase tracking-wider text-slate-500">
                    <th className="py-2 pr-3">Ação</th><th className="px-3">Setor</th><th className="px-3">Responsável</th><th className="px-3">Início</th><th className="px-3">Prazo</th><th className="px-3">Situação</th><th className="pl-3">Última movimentação</th>
                  </tr>
                </thead>
                <tbody>
                  {lista.map(a => {
                    const venc = atrasada(a, hoje);
                    const parada = aberta(a) && diasDesde(a.ultimaMovimentacao) >= DIAS_PARADA;
                    return (
                      <tr key={a.id} onClick={() => setAberto(a)} className="cursor-pointer border-b border-slate-100 transition hover:bg-slate-50">
                        <td className="py-3 pr-3">
                          <p className="font-bold text-slate-900">{a.titulo}</p>
                          <p className="text-xs text-slate-500">{a.indicadorNome}</p>
                        </td>
                        <td className="px-3"><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700">{CATEGORIAS_PLANO[a.categoria]?.nome ?? a.categoria}</span></td>
                        <td className="px-3 text-slate-700">{a.responsavel ?? <span className="text-slate-400">—</span>}</td>
                        <td className="px-3 tabular-nums text-slate-600">{dataBr(a.inicio)}</td>
                        <td className={`px-3 tabular-nums ${venc ? "font-bold text-red-600" : "text-slate-600"}`}>{dataBr(a.prazo)}{venc && <span className="ml-1 text-xs">(vencido)</span>}</td>
                        <td className="px-3"><span className="rounded-full px-2.5 py-1 text-xs font-bold" style={{ color: STATUS_ACAO[a.status].cor, background: STATUS_ACAO[a.status].fundo }}>{STATUS_ACAO[a.status].nome}</span></td>
                        <td className={`pl-3 text-xs ${parada ? "font-bold text-violet-700" : "text-slate-500"}`}>{new Date(a.ultimaMovimentacao).toLocaleDateString("pt-BR")} · há {diasDesde(a.ultimaMovimentacao)} dias</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Painel>
      </div>
      {aberto && <Detalhe acao={aberto} hoje={hoje} onFechar={() => setAberto(null)} />}
    </main>
  );
}

function Detalhe({ acao: a, hoje, onFechar }: { acao: AcaoCentral; hoje: string; onFechar: () => void }) {
  const [andamento, setAndamento] = useState<Andamento[] | null>(null);
  useEffect(() => {
    let vivo = true;
    fetch(`/api/backend/clinux/central-acoes/${a.id}/andamento`, { cache: "no-store" }).then(r => r.json()).then(j => { if (vivo) setAndamento(j.andamento ?? []); }).catch(() => { if (vivo) setAndamento([]); });
    return () => { vivo = false; };
  }, [a.id]);
  useEffect(() => { const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onFechar(); }; window.addEventListener("keydown", esc); return () => window.removeEventListener("keydown", esc); }, [onFechar]);
  const venc = atrasada(a, hoje);
  const texto = (n: Andamento) => n.tipo === "criada" ? "Ação criada" : n.tipo === "status" ? `Situação: ${n.status ? STATUS_ACAO[n.status].nome : "—"}` : n.texto ?? "";
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/30" onClick={onFechar}>
      <aside role="dialog" aria-label={a.titulo} onClick={e => e.stopPropagation()} className="flex h-full w-full max-w-xl flex-col overflow-y-auto bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-blue-600">{CATEGORIAS_PLANO[a.categoria]?.nome ?? a.categoria}</p>
            <h2 className="mt-1 text-2xl font-extrabold text-slate-900">{a.titulo}</h2>
          </div>
          <button onClick={onFechar} aria-label="Fechar" className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"><X size={20} /></button>
        </div>
        <div className="mt-4 flex flex-wrap gap-2 text-xs">
          <span className="rounded-full px-2.5 py-1 font-bold" style={{ color: STATUS_ACAO[a.status].cor, background: STATUS_ACAO[a.status].fundo }}>{STATUS_ACAO[a.status].nome}</span>
          {venc && <span className="rounded-full bg-red-50 px-2.5 py-1 font-bold text-red-700">Prazo vencido</span>}
        </div>
        <dl className="mt-5 grid grid-cols-2 gap-4 text-sm">
          <div><dt className="text-xs font-bold uppercase text-slate-400">Responsável</dt><dd className="font-semibold text-slate-800">{a.responsavel ?? "—"}</dd></div>
          <div><dt className="text-xs font-bold uppercase text-slate-400">Indicador</dt><dd className="font-semibold text-slate-800">{a.indicadorNome}</dd></div>
          <div><dt className="text-xs font-bold uppercase text-slate-400">Início</dt><dd className="font-semibold text-slate-800">{dataBr(a.inicio)}</dd></div>
          <div><dt className="text-xs font-bold uppercase text-slate-400">Prazo</dt><dd className={`font-semibold ${venc ? "text-red-600" : "text-slate-800"}`}>{dataBr(a.prazo)}</dd></div>
          <div><dt className="text-xs font-bold uppercase text-slate-400">Criada por</dt><dd className="text-slate-700">{a.criadoPor} em {new Date(a.criadoEm).toLocaleDateString("pt-BR")}</dd></div>
          <div><dt className="text-xs font-bold uppercase text-slate-400">Alterada por</dt><dd className="text-slate-700">{a.atualizadoPor} em {new Date(a.atualizadoEm).toLocaleDateString("pt-BR")}</dd></div>
        </dl>
        {a.descricao && <section className="mt-5"><h3 className="text-xs font-bold uppercase text-slate-400">Descrição</h3><p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{a.descricao}</p></section>}
        {a.conclusao && <section className="mt-4"><h3 className="text-xs font-bold uppercase text-slate-400">Conclusão</h3><p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{a.conclusao}</p></section>}
        <section className="mt-6">
          <h3 className="text-xs font-bold uppercase text-slate-400">Andamento</h3>
          {andamento === null ? <p className="mt-2 text-sm text-slate-400">Carregando…</p> : !andamento.length ? <p className="mt-2 text-sm text-slate-400">Sem registros.</p> : (
            <ol className="mt-2 space-y-3 border-l-2 border-slate-100 pl-4">
              {andamento.map(n => (
                <li key={n.id} className="text-sm">
                  <p className="text-xs text-slate-400">{new Date(n.em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })} · {n.por}</p>
                  <p className="whitespace-pre-wrap text-slate-700">{texto(n)}</p>
                </li>
              ))}
            </ol>
          )}
        </section>
        <Link href={`/plano-acao/${a.categoria}`} className="mt-8 inline-flex items-center gap-2 self-start rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-700">
          <ExternalLink size={16} />Abrir no plano de ação do setor
        </Link>
        <p className="mt-2 text-xs text-slate-400">Abre só se você tiver acesso ao plano desse setor.</p>
      </aside>
    </div>
  );
}
