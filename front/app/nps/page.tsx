"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle, CalendarRange, CheckCircle2, Download, Frown, Info, Meh, MessageCircleReply, MessageSquareHeart, MessagesSquare, Phone,
  ClipboardCheck, ClipboardList, ExternalLink, Layers, MessageSquareText, RefreshCw, Smile, Star, ThumbsDown, ThumbsUp, Trophy, X,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { COR, CaixaTooltip, Kpi, Painel, Vazio, eixo, formatarData } from "@/components/dashboard/wait-charts";
import { Alternador } from "@/components/dashboard/laudos-charts";
import { AvisoCarregando } from "@/components/dashboard/carregando";
import {
  MINIMO_RANKING, chaveSetor, classeEstrelas, classeNota, contar, csvRespostas, distribuicaoEstrelas, distribuicaoNotas, filtrarFoco, granularidade, media, misturar,
  porSetor, rankingSetores, serie, textoNps, variacaoPontos, zonaNps,
  type AvaliacaoGoogle, type Classe, type Contagem, type Foco, type Fonte, type ItemMisto, type RespostaDashboardNps, type RespostaForms, type RespostaNps,
} from "@/lib/nps";
import { GavetaTratativa, RodapeTratativa, TratativasContexto } from "@/components/nps/Tratativas";
import { filaPendentes, type RespostaTratativas } from "@/lib/nps-tratativas";

const COR_CLASSE: Record<Classe, string> = { promotor: COR.ok, neutro: COR.atencao, detrator: COR.critico };
const ROTULO_CLASSE: Record<Classe, string> = { promotor: "Promotores", neutro: "Neutros", detrator: "Detratores" };
const COR_GOOGLE = "#4285f4";
const COR_FORMS = "#7c3aed";

const PRESETS = [
  { id: "7d", label: "7 dias", dias: 7 },
  { id: "30d", label: "30 dias", dias: 30 },
  { id: "90d", label: "90 dias", dias: 90 },
  { id: "365d", label: "12 meses", dias: 365 },
];

function hojeIso(deslocamento = 0) {
  const d = new Date();
  d.setDate(d.getDate() + deslocamento);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
const fmtN = (n: number) => n.toLocaleString("pt-BR");
const fmtP = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
const dataHora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });

function Estrelas({ n, tamanho = 14 }: { n: number; tamanho?: number }) {
  return <span className="inline-flex" aria-label={`${n} de 5 estrelas`}>{[1, 2, 3, 4, 5].map(i => <Star key={i} size={tamanho} className={i <= n ? "fill-amber-400 text-amber-400" : "text-slate-300"} />)}</span>;
}

function BarraComposicao({ c, altura = "h-3", onClasse }: { c: Contagem; altura?: string; onClasse?: (classe: Classe) => void }) {
  if (!c.total) return <div className={`${altura} w-full rounded-full bg-slate-100`} />;
  const partes: Array<[Classe, number]> = [["promotor", c.pctPromotores], ["neutro", c.pctNeutros], ["detrator", c.pctDetratores]];
  return (
    <div className={`flex ${altura} w-full overflow-hidden rounded-full bg-slate-100`} title={`${fmtP(c.pctPromotores)} promotores · ${fmtP(c.pctNeutros)} neutros · ${fmtP(c.pctDetratores)} detratores`}>
      {partes.map(([classe, pct]) => onClasse && pct > 0
        ? <button key={classe} type="button" aria-label={`Ver comentários: ${ROTULO_CLASSE[classe]}`} onClick={e => { e.stopPropagation(); onClasse(classe); }} className="h-full transition hover:brightness-110" style={{ width: `${pct}%`, background: COR_CLASSE[classe] }} />
        : <span key={classe} style={{ width: `${pct}%`, background: COR_CLASSE[classe] }} />)}
    </div>
  );
}

/** Promotores / neutros / detratores em miniatura (rodapé dos indicadores). Cada número abre os comentários daquela classe. */
function MiniClasses({ c, onClasse }: { c: Contagem; onClasse: (classe: Classe) => void }) {
  if (!c.total) return null;
  const itens: Array<[Classe, number, string]> = [["promotor", c.promotores, "prom."], ["neutro", c.neutros, "neutros"], ["detrator", c.detratores, "detr."]];
  return (
    <div className="space-y-1.5">
      <BarraComposicao c={c} altura="h-2" />
      <div className="flex flex-wrap gap-1.5 text-[11px]">
        {itens.map(([classe, n, rotulo]) => (
          <button key={classe} type="button" disabled={!n} title={`Ver comentários: ${ROTULO_CLASSE[classe]}`}
            onClick={e => { e.stopPropagation(); onClasse(classe); }}
            className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 font-bold transition hover:brightness-95 disabled:opacity-50"
            style={{ background: `color-mix(in srgb, ${COR_CLASSE[classe]} 14%, transparent)`, color: COR_CLASSE[classe] }}>
            {fmtN(n)} {rotulo}
          </button>
        ))}
      </div>
    </div>
  );
}

function ChipNps({ nps }: { nps: number | null }) {
  const z = zonaNps(nps);
  return <span className="inline-flex min-w-12 justify-center rounded-full px-2 py-0.5 text-sm font-extrabold tabular-nums text-white" style={{ background: z.cor }}>{textoNps(nps)}</span>;
}

function Aviso({ tipo, children }: { tipo: "erro" | "info"; children: React.ReactNode }) {
  return tipo === "erro"
    ? <div className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-700"><AlertTriangle size={18} className="mt-0.5 shrink-0" /><div>{children}</div></div>
    : <div className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-600"><Info size={18} className="mt-0.5 shrink-0 text-blue-600" /><div>{children}</div></div>;
}

type Lista = "pendentes" | "todas" | "detrator" | "neutro" | "promotor" | "google" | "forms";

const NOME_FONTE: Record<Fonte, string> = { pesquisa: "Pesquisa", google: "Google", forms: "Forms" };
const COR_FONTE: Record<Fonte, string> = { pesquisa: COR.primaria, google: COR_GOOGLE, forms: COR_FORMS };

/** Área clicável que abre os comentários de um recorte (teclado: Enter/Espaço). */
function Clicavel({ onAbrir, titulo, children, className = "" }: { onAbrir: () => void; titulo: string; children: React.ReactNode; className?: string }) {
  return (
    <div role="button" tabIndex={0} title={titulo} aria-label={titulo} onClick={onAbrir}
      onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onAbrir(); } }}
      className={`cursor-pointer rounded-3xl outline-none focus-visible:ring-2 focus-visible:ring-blue-500 [&>*]:h-full ${className}`}>{children}</div>
  );
}

export default function NpsPage() {
  const [preset, setPreset] = useState("30d");
  const [inicio, setInicio] = useState(hojeIso(-29));
  const [fim, setFim] = useState(hojeIso());
  const [dados, setDados] = useState<RespostaDashboardNps | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [setor, setSetor] = useState<string | null>(null);
  const [lista, setLista] = useState<Lista>("pendentes");
  const [soComentario, setSoComentario] = useState(true);
  const [googleFiltro, setGoogleFiltro] = useState<"todas" | Classe | "sem-resposta">("todas");
  const [formsFiltro, setFormsFiltro] = useState<"todas" | Classe>("todas");
  const [limite, setLimite] = useState(50);
  const [foco, setFoco] = useState<Foco | null>(null);
  const [todasFiltro, setTodasFiltro] = useState<"todas" | Classe>("todas");
  const [trat, setTrat] = useState<RespostaTratativas | null>(null);
  const [tratErro, setTratErro] = useState("");
  const [itemTratar, setItemTratar] = useState<ItemMisto | null>(null);
  // Resposta publicada/apagada agora: vale até a próxima leitura do Google.
  const [respostasLocais, setRespostasLocais] = useState<Record<string, { resposta: string | null; respondidaEm: string | null }>>({});

  const carregar = useCallback(async (forcar = false) => {
    setCarregando(true);
    try {
      const [res, resT] = await Promise.all([
        fetch(`/api/backend/clinux/nps/resumo?${new URLSearchParams({ inicio, fim, ...(forcar ? { atualizar: "1" } : {}) })}`, { cache: "no-store" }),
        fetch(`/api/backend/clinux/nps/tratativas?${new URLSearchParams({ inicio, fim })}`, { cache: "no-store" }).catch(() => null),
      ]);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Não foi possível carregar os dados.");
      // As tratativas são à parte: se falharem, o dashboard continua.
      const jT = resT ? await resT.json().catch(() => ({})) : {};
      if (resT?.ok && jT.tratativas) { setTrat(jT); setTratErro(""); } else { setTrat(null); setTratErro(jT.error ?? "Não foi possível carregar as tratativas."); }
      setDados(json); setErro(""); setRespostasLocais({});
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível carregar os dados.");
    } finally { setCarregando(false); }
  }, [inicio, fim]);
  useEffect(() => { void carregar(); }, [carregar]);
  useEffect(() => { setSetor(null); setLimite(50); }, [inicio, fim]);
  useEffect(() => { setLimite(50); }, [lista, setor, soComentario, googleFiltro, formsFiltro, todasFiltro]);

  const respostas = useMemo(() => dados?.nps.respostas ?? [], [dados]);
  const avaliacoes = useMemo(() => (dados?.google.avaliacoes ?? []).map(a => (respostasLocais[a.id] ? { ...a, ...respostasLocais[a.id] } : a)), [dados, respostasLocais]);
  // Modo "places" (chave de API): são só as 5 avaliações mais relevantes, de qualquer data. Ficam fora das contas do período.
  const googlePlaces = dados?.google.modo === "places";
  const avaliacoesPeriodo = useMemo(() => (googlePlaces ? [] : avaliacoes), [avaliacoes, googlePlaces]);
  const doForms = useMemo(() => dados?.forms?.respostas ?? [], [dados]);
  const doSetor = useMemo(() => (setor ? respostas.filter(r => r.setor === setor) : respostas), [respostas, setor]);

  const interno = useMemo(() => contar(doSetor.map(r => classeNota(r.nota))), [doSetor]);
  const internoAnterior = useMemo(() => contar((dados?.nps.anterior ?? []).filter(r => !setor || r.setor === setor).map(r => classeNota(r.nota))), [dados, setor]);
  const google = useMemo(() => contar(avaliacoesPeriodo.map(a => classeEstrelas(a.estrelas))), [avaliacoesPeriodo]);
  const forms = useMemo(() => contar(doForms.map(r => r.classe)), [doForms]);
  const formsAnterior = useMemo(() => contar((dados?.forms?.anterior ?? []).map(r => r.classe)), [dados]);
  const googleAnterior = useMemo(() => contar((dados?.google.anterior ?? []).map(a => classeEstrelas(a.estrelas))), [dados]);
  const consolidado = useMemo(() => contar([...respostas.map(r => classeNota(r.nota)), ...avaliacoesPeriodo.map(a => classeEstrelas(a.estrelas)), ...doForms.map(r => r.classe)]), [respostas, avaliacoesPeriodo, doForms]);
  const setores = useMemo(() => porSetor(respostas, dados?.nps.anterior ?? []), [respostas, dados]);
  // Todas as fontes numa lista (Google em modo "places" fica fora: são 5 avaliações de qualquer data).
  const todos = useMemo(() => misturar(respostas, avaliacoesPeriodo, doForms), [respostas, avaliacoesPeriodo, doForms]);
  const ranking = useMemo(() => rankingSetores(respostas, doForms, dados?.nps.anterior ?? [], dados?.forms?.anterior ?? []), [respostas, doForms, dados]);
  const consolidadoAnterior = useMemo(() => contar([...(dados?.nps.anterior ?? []).map(r => classeNota(r.nota)), ...(googlePlaces ? [] : (dados?.google.anterior ?? []).map(a => classeEstrelas(a.estrelas))), ...(dados?.forms?.anterior ?? []).map(r => r.classe)]), [dados, googlePlaces]);
  const g = granularidade(inicio, fim);
  const evolucao = useMemo(() => {
    const doFormsSerie = serie(doForms.map(r => ({ dia: r.dia, classe: r.classe })), [], inicio, fim);
    return serie(doSetor.map(r => ({ dia: r.dia, classe: classeNota(r.nota) })), avaliacoesPeriodo.map(a => ({ dia: a.dia, classe: classeEstrelas(a.estrelas) })), inicio, fim)
      .map((p, i) => ({ chave: p.chave, rotulo: p.rotulo,respostas: p.interno.total, avaliacoes: p.google.total, formsTotal: doFormsSerie[i]?.interno.total ?? 0, npsInterno: p.interno.nps, npsGoogle: p.google.nps, npsForms: doFormsSerie[i]?.interno.nps ?? null }));
  }, [doSetor, avaliacoesPeriodo, doForms, inicio, fim]);
  const notas = useMemo(() => distribuicaoNotas(doSetor), [doSetor]);
  const estrelas = useMemo(() => distribuicaoEstrelas(avaliacoesPeriodo), [avaliacoesPeriodo]);
  const mediaNota = media(doSetor.map(r => r.nota));
  const mediaEstrelasPeriodo = media(avaliacoesPeriodo.map(a => a.estrelas));
  const semResposta = avaliacoesPeriodo.filter(a => !a.resposta).length;
  const detratoresPendentes = doSetor.filter(r => classeNota(r.nota) === "detrator" && !r.resolvido).length;

  const pendentes = useMemo(() => (trat ? filaPendentes(todos.filter(i => !setor || (i.setor !== null && chaveSetor(i.setor) === chaveSetor(setor))), trat.tratativas) : []), [todos, trat, setor]);
  const itensForms = useMemo(() => doForms.filter(r => (formsFiltro === "todas" || r.classe === formsFiltro) && (!soComentario || r.comentario)), [doForms, formsFiltro, soComentario]);
  const itensTodas = useMemo(() => todos.filter(i => (!setor || (i.setor !== null && chaveSetor(i.setor) === chaveSetor(setor))) && (todasFiltro === "todas" || i.classe === todasFiltro) && (!soComentario || i.comentario)), [todos, setor, todasFiltro, soComentario]);
  const itensPesquisa = useMemo(() => (lista === "google" || lista === "forms" || lista === "todas" ? [] : doSetor.filter(r => classeNota(r.nota) === lista && (!soComentario || r.comentario))), [doSetor, lista, soComentario]);
  const itensGoogle = useMemo(() => avaliacoes.filter(a => googleFiltro === "todas" ? true : googleFiltro === "sem-resposta" ? (!googlePlaces && !a.resposta) : classeEstrelas(a.estrelas) === googleFiltro)
    .filter(a => !soComentario || a.comentario), [avaliacoes, googleFiltro, soComentario, googlePlaces]);

  function exportarCsv() {
    const url = URL.createObjectURL(new Blob([csvRespostas(doSetor)], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = `nps-${inicio}-a-${fim}${setor ? `-${setor.normalize("NFD").replace(/[^\w]+/g, "-").toLowerCase()}` : ""}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const zona = zonaNps(interno.nps);
  const temPesquisa = Boolean(dados?.nps.configurado && !dados.nps.erro);
  const temGoogle = Boolean(dados?.google.configurado && !dados.google.erro);
  const temGoogleCompleto = temGoogle && !googlePlaces;
  const temForms = Boolean(dados?.forms?.configurado && !dados.forms.erro);
  const nomeForms = dados?.forms?.titulo ? `Forms · ${dados.forms.titulo}` : "Google Forms";
  const totalLista = lista === "pendentes" ? pendentes.length : lista === "google" ? itensGoogle.length : lista === "forms" ? itensForms.length : lista === "todas" ? itensTodas.length : itensPesquisa.length;
  const fontesPesquisa: Fonte[] = ["pesquisa"];
  const comSetor = (f: Foco): Foco => (setor ? { ...f, setor, titulo: `${f.titulo} · ${setor}` } : f);

  const contexto = { dados: trat, abrir: setItemTratar };

  return (
    <TratativasContexto.Provider value={contexto}>
    <main className="p-4 md:p-8">
      <div className="mx-auto max-w-[1400px] space-y-6 pb-20">
        <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex items-center gap-4">
            <span className="system-icon flex h-14 w-14 items-center justify-center rounded-2xl"><MessageSquareHeart size={28} /></span>
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-600">Experiência do paciente</p>
              <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">NPS e avaliações</h1>
              <p className="text-sm text-slate-500">Como os pacientes avaliam a clínica: pesquisa de NPS, avaliações do Google e Google Forms, com promotores, neutros e detratores.</p>
            </div>
          </div>
          <div className="flex items-center gap-3 text-sm text-slate-500">
            {dados && <span>Atualizado às {new Date(dados.atualizadoEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span>}
            <button onClick={() => void carregar(true)} disabled={carregando} className="flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60">
              <RefreshCw size={16} className={carregando ? "animate-spin" : ""} />Atualizar
            </button>
          </div>
        </header>

        <section className="flex flex-wrap items-center gap-2 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex rounded-2xl bg-slate-100 p-1">
            {PRESETS.map(p => (
              <button key={p.id} onClick={() => { setPreset(p.id); setInicio(hojeIso(-(p.dias - 1))); setFim(hojeIso()); }}
                className={`rounded-xl px-4 py-2 text-sm font-bold transition ${preset === p.id ? "bg-blue-600 text-white shadow" : "text-slate-600 hover:text-slate-900"}`}>{p.label}</button>
            ))}
          </div>
          <label className="flex items-center gap-2 rounded-2xl border border-slate-200 px-3 py-1.5 text-sm">
            <CalendarRange size={16} className="text-slate-400" />
            <input type="date" value={inicio} max={fim} onChange={e => { if (e.target.value) { setPreset("custom"); setInicio(e.target.value); } }} className="bg-transparent outline-none" />
            <span className="text-slate-400">até</span>
            <input type="date" value={fim} min={inicio} onChange={e => { if (e.target.value) { setPreset("custom"); setFim(e.target.value); } }} className="bg-transparent outline-none" />
          </label>
          {setor && (
            <button onClick={() => setSetor(null)} className="flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1.5 text-sm font-semibold text-blue-700 hover:bg-blue-100">
              Setor: {setor}<X size={14} />
            </button>
          )}
          {trat && pendentes.length > 0 && (
            <button onClick={() => { setLista("pendentes"); document.getElementById("comentarios")?.scrollIntoView({ behavior: "smooth" }); }}
              className="flex items-center gap-1.5 rounded-full bg-red-50 px-3 py-1.5 text-sm font-bold text-red-700 hover:bg-red-100">
              <ClipboardCheck size={15} />{fmtN(pendentes.length)} a tratar
            </button>
          )}
          {dados && <span className="text-xs text-slate-400">Comparação com {formatarData(dados.anterior.inicio)} a {formatarData(dados.anterior.fim)}.</span>}
        </section>

        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        {dados && !dados.nps.configurado && <Aviso tipo="info"><b>Pesquisa da clínica não conectada.</b> Configure <code>NPS_URL</code> e <code>NPS_API_TOKEN</code> no backend do Totem e o mesmo <code>NPS_API_TOKEN</code> no sistema de NPS.</Aviso>}
        {dados?.nps.erro && <Aviso tipo="erro">Pesquisa da clínica: {dados.nps.erro}</Aviso>}
        {dados && !dados.google.configurado && <Aviso tipo="info"><b>Google não conectado.</b> Configure no backend a chave de API (<code>GOOGLE_PLACES_API_KEY</code> e <code>GOOGLE_PLACE_ID</code>) ou o acesso completo do Business Profile (<code>GOOGLE_CLIENT_ID</code>, <code>GOOGLE_CLIENT_SECRET</code>, <code>GOOGLE_REFRESH_TOKEN</code>, <code>GOOGLE_ACCOUNT_ID</code> e <code>GOOGLE_LOCATION_ID</code>).</Aviso>}
        {dados?.google.erro && <Aviso tipo="erro">{dados.google.erro}</Aviso>}
        {temGoogle && googlePlaces && <Aviso tipo="info"><b>Google pela chave de API:</b> o Google entrega a nota geral, o total e só as 5 avaliações que ele considera mais relevantes (de qualquer data, sem a resposta da clínica). Por isso o Google fica fora do NPS estimado e dos gráficos do período. Para ter todas as avaliações, use o acesso completo do Business Profile (OAuth).</Aviso>}
        {dados?.forms?.erro && <Aviso tipo="erro">{dados.forms.erro}</Aviso>}
        {dados && tratErro && <Aviso tipo="erro">Tratativas: {tratErro}</Aviso>}

        <AvisoCarregando ativo={carregando} />
        {!dados && carregando ? <div className="h-[600px] animate-pulse rounded-3xl bg-slate-200/70" /> : dados && (
          <div className={`space-y-6 transition-opacity ${carregando ? "opacity-60" : ""}`}>
            <div className={`grid gap-4 sm:grid-cols-2 ${temForms ? "xl:grid-cols-5" : "xl:grid-cols-4"}`}>
              <Clicavel titulo="Ver os comentários da pesquisa" onAbrir={() => setFoco(comSetor({ titulo: "Pesquisa da clínica", fontes: fontesPesquisa }))}>
                <Kpi titulo={setor ? `NPS — ${setor}` : "NPS da pesquisa"} valor={textoNps(interno.nps)} icone={Smile} menorMelhor={false} sufixoVariacao=" pts"
                  variacao={variacaoPontos(interno.nps, internoAnterior.nps)} detalhe={interno.total ? `${zona.nome} · ${fmtN(interno.total)} respostas` : "sem respostas no período"} destaque={zona.cor} />
              </Clicavel>
              <Clicavel titulo="Ver os comentários dos promotores" onAbrir={() => setFoco(comSetor({ titulo: "Promotores da pesquisa", fontes: fontesPesquisa, classe: "promotor" }))}>
                <Kpi titulo="Promotores (nota 9–10)" valor={interno.total ? fmtP(interno.pctPromotores) : "—"} icone={ThumbsUp} menorMelhor={false} sufixoVariacao=" pts"
                  variacao={interno.total && internoAnterior.total ? Math.round((interno.pctPromotores - internoAnterior.pctPromotores) * 10) / 10 : null} detalhe={`${fmtN(interno.promotores)} pacientes`} destaque={COR_CLASSE.promotor} />
              </Clicavel>
              <Clicavel titulo="Ver os comentários dos detratores" onAbrir={() => setFoco(comSetor({ titulo: "Detratores da pesquisa", fontes: fontesPesquisa, classe: "detrator" }))}>
                <Kpi titulo="Detratores (nota 0–6)" valor={interno.total ? fmtP(interno.pctDetratores) : "—"} icone={ThumbsDown} sufixoVariacao=" pts"
                  variacao={interno.total && internoAnterior.total ? Math.round((interno.pctDetratores - internoAnterior.pctDetratores) * 10) / 10 : null}
                  detalhe={`${fmtN(interno.detratores)} pacientes${detratoresPendentes ? ` · ${fmtN(detratoresPendentes)} sem resolver` : ""}`} destaque={COR_CLASSE.detrator} />
              </Clicavel>
              <Clicavel titulo="Ver as avaliações do Google" onAbrir={() => (googlePlaces ? setLista("google") : setFoco({ titulo: "Avaliações do Google no período", fontes: ["google"] }))}>
                <Kpi titulo="Nota no Google" valor={dados.google.media !== null ? dados.google.media.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : "—"} icone={Star} variacao={null}
                  detalhe={dados.google.total !== null ? `${fmtN(dados.google.total)} avaliações no total${temGoogleCompleto ? ` · ${fmtN(google.total)} no período` : ""}` : temGoogle ? "" : "Google não conectado"} destaque={COR_GOOGLE}
                  rodape={temGoogleCompleto && google.total ? (
                    <>
                      <p className="mb-1 text-[11px] font-semibold text-slate-500">No período · NPS estimado <ChipNps nps={google.nps} /></p>
                      <MiniClasses c={google} onClasse={classe => setFoco({ titulo: `${ROTULO_CLASSE[classe]} · Google`, fontes: ["google"], classe })} />
                    </>
                  ) : undefined} />
              </Clicavel>
              {temForms && <Clicavel titulo="Ver os comentários do Forms" onAbrir={() => setFoco({ titulo: nomeForms, fontes: ["forms"] })}>
                <Kpi titulo="NPS do Google Forms" valor={textoNps(forms.nps)} icone={ClipboardList} menorMelhor={false} sufixoVariacao=" pts"
                  variacao={variacaoPontos(forms.nps, formsAnterior.nps)} detalhe={forms.total ? `${fmtN(forms.total)} respostas · ${zonaNps(forms.nps).nome}` : "sem respostas no período"} destaque={COR_FORMS}
                  rodape={<MiniClasses c={forms} onClasse={classe => setFoco({ titulo: `${ROTULO_CLASSE[classe]} · ${nomeForms}`, fontes: ["forms"], classe })} />} />
              </Clicavel>}
            </div>
            <p className="-mt-3 text-xs text-slate-400">Clique nos indicadores, nas barras, nos setores ou num período do gráfico para ler os comentários daquele recorte.</p>

            <div className="grid gap-6 lg:grid-cols-3">
              <Painel titulo="Composição" subtitulo="Promotores, neutros e detratores de cada fonte no período." icone={MessagesSquare} className="lg:col-span-1">
                <div className="space-y-5">
                  {([
                    ["Pesquisa da clínica", interno, temPesquisa, setor ? `só ${setor}` : "nota 0 a 10", { titulo: "Pesquisa da clínica", fontes: fontesPesquisa, ...(setor ? { setor } : {}) }],
                    ...(googlePlaces ? [] : [["Google (estimado)", google, temGoogle, "5★ promotor · 4★ neutro · 1–3★ detrator", { titulo: "Google", fontes: ["google"] }]]),
                    ...(temForms ? [[nomeForms, forms, true, dados.forms?.escala?.max === 10 ? "nota 9–10 / 7–8 / 0–6" : dados.forms?.escala?.max === 5 ? "nota 5 / 4 / 1–3" : "escala proporcional", { titulo: nomeForms, fontes: ["forms"] }]] : []),
                    ["Consolidado", consolidado, temPesquisa || temGoogleCompleto || temForms, `pesquisa${temGoogleCompleto ? " + Google" : ""}${temForms ? " + Forms" : ""}, todos os setores`, { titulo: "Todas as fontes" }],
                  ] as Array<[string, Contagem, boolean, string, Foco]>).map(([nome, c, ativo, nota, f]) => (
                    <div key={nome} className={ativo ? "" : "opacity-50"}>
                      <div className="mb-1.5 flex items-baseline justify-between gap-2">
                        <button onClick={() => setFoco(f)} disabled={!c.total} className="flex items-center gap-1 text-left font-bold text-slate-800 hover:text-blue-700 disabled:hover:text-slate-800">
                          {nome}{c.total > 0 && <MessageSquareText size={14} className="text-slate-400" />}
                        </button>
                        <span className="flex items-center gap-2 text-xs text-slate-500">{fmtN(c.total)} <ChipNps nps={c.nps} /></span>
                      </div>
                      <BarraComposicao c={c} onClasse={classe => setFoco({ ...f, classe, titulo: `${ROTULO_CLASSE[classe]} · ${f.titulo}` })} />
                      <div className="mt-1.5 flex justify-between text-xs text-slate-500">
                        {(["promotor", "neutro", "detrator"] as Classe[]).map(classe => (
                          <button key={classe} disabled={!c.total} onClick={() => setFoco({ ...f, classe, titulo: `${ROTULO_CLASSE[classe]} · ${f.titulo}` })} className="font-semibold hover:underline disabled:no-underline" style={{ color: COR_CLASSE[classe] }}>
                            {fmtP(classe === "promotor" ? c.pctPromotores : classe === "neutro" ? c.pctNeutros : c.pctDetratores)} {classe === "promotor" ? "prom." : classe === "neutro" ? "neutros" : "detr."}
                          </button>
                        ))}
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-400">{nota}</p>
                    </div>
                  ))}
                  {googlePlaces ? (
                  <div className="rounded-2xl bg-slate-50 p-3 text-xs text-slate-500">
                    <b className="text-slate-700">Google:</b> nota {dados.google.media?.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) ?? "—"}★ em {dados.google.total !== null ? fmtN(dados.google.total) : "—"} avaliações (dado geral do perfil, não só do período).
                  </div>
                  ) : (
                  <div className="rounded-2xl bg-slate-50 p-3 text-xs text-slate-500">
                    <b className="text-slate-700">Google no período:</b> {fmtN(google.total)} avaliações{mediaEstrelasPeriodo !== null ? `, média ${mediaEstrelasPeriodo.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}★` : ""}
                    {googleAnterior.total ? ` · NPS estimado antes: ${textoNps(googleAnterior.nps)}` : ""}.
                    {semResposta > 0 && <> <b className="text-red-600">{fmtN(semResposta)} sem resposta da clínica.</b></>}
                  </div>
                  )}
                </div>
              </Painel>

              <Painel titulo="Evolução do NPS" subtitulo="Linhas: NPS (−100 a +100). Barras: quantidade de respostas e avaliações. Clique num período para ver os comentários." icone={Smile} className="lg:col-span-2">
                {evolucao.some(p => p.respostas || p.avaliacoes || p.formsTotal) ? (
                  <div className="h-[320px] cursor-pointer">
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={evolucao} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}
                        onClick={e => {
                          const p = evolucao[Number(e?.activeTooltipIndex)];
                          if (p && (p.respostas || p.avaliacoes || p.formsTotal)) setFoco(comSetor({ titulo: `Período ${p.rotulo}`, periodo: { chave: p.chave, g } }));
                        }}>
                        <CartesianGrid stroke={COR.grade} vertical={false} />
                        <XAxis dataKey="rotulo" tick={eixo} tickLine={false} axisLine={false} minTickGap={12} />
                        <YAxis yAxisId="q" tick={eixo} tickLine={false} axisLine={false} allowDecimals={false} />
                        <YAxis yAxisId="n" orientation="right" domain={[-100, 100]} ticks={[-100, -50, 0, 50, 100]} tick={eixo} tickLine={false} axisLine={false} />
                        <Tooltip content={({ active, payload, label }) => active && payload?.length ? (
                          <CaixaTooltip titulo={String(label)} linhas={[
                            { cor: COR.primaria, rotulo: "NPS da pesquisa", valor: textoNps((payload[0].payload as { npsInterno: number | null }).npsInterno) },
                            ...(temGoogleCompleto ? [{ cor: COR_GOOGLE, rotulo: "NPS Google (est.)", valor: textoNps((payload[0].payload as { npsGoogle: number | null }).npsGoogle) }] : []),
                            { cor: "#cbd5e1", rotulo: "Respostas", valor: fmtN((payload[0].payload as { respostas: number }).respostas) },
                            ...(temGoogleCompleto ? [{ cor: "#bfdbfe", rotulo: "Avaliações Google", valor: fmtN((payload[0].payload as { avaliacoes: number }).avaliacoes) }] : []),
                            ...(temForms ? [{ cor: COR_FORMS, rotulo: "NPS do Forms", valor: textoNps((payload[0].payload as { npsForms: number | null }).npsForms) },
                              { cor: "#ddd6fe", rotulo: "Respostas do Forms", valor: fmtN((payload[0].payload as { formsTotal: number }).formsTotal) }] : []),
                          ]} />) : null} />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Bar yAxisId="q" dataKey="respostas" name="Respostas" fill="#cbd5e1" radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />
                        {temGoogleCompleto && <Bar yAxisId="q" dataKey="avaliacoes" name="Avaliações Google" fill="#bfdbfe" radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />}
                        {temForms && <Bar yAxisId="q" dataKey="formsTotal" name="Respostas do Forms" fill="#ddd6fe" radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />}
                        <Line yAxisId="n" dataKey="npsInterno" name="NPS da pesquisa" stroke={COR.primaria} strokeWidth={3} dot={{ r: 3 }} connectNulls isAnimationActive={false} />
                        {temGoogleCompleto && <Line yAxisId="n" dataKey="npsGoogle" name="NPS Google (est.)" stroke={COR_GOOGLE} strokeWidth={2} strokeDasharray="5 4" dot={{ r: 2 }} connectNulls isAnimationActive={false} />}
                        {temForms && <Line yAxisId="n" dataKey="npsForms" name="NPS do Forms" stroke={COR_FORMS} strokeWidth={2} dot={{ r: 2 }} connectNulls isAnimationActive={false} />}
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                ) : <Vazio altura={320} />}
              </Painel>
            </div>

            {(temPesquisa || temForms || temGoogleCompleto) && (
              <Painel titulo="Ranking geral" subtitulo={`Todas as pesquisas juntas: pesquisa da clínica${temForms ? " + Google Forms" : ""} por setor${temGoogleCompleto ? "; o Google entra no NPS geral da clínica (não tem setor)" : ""}. Cada resposta pesa igual.`} icone={Trophy}>
                <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
                  <Clicavel titulo="Ver os comentários de todas as fontes" onAbrir={() => setFoco({ titulo: "Todas as fontes" })} className="flex flex-col items-center justify-center gap-2 border border-slate-200 bg-slate-50 p-5 text-center transition hover:bg-slate-100">
                    <span className="text-xs font-bold uppercase tracking-[0.15em] text-slate-500">NPS geral da clínica</span>
                    <span className="text-5xl font-extrabold tabular-nums" style={{ color: zonaNps(consolidado.nps).cor }}>{textoNps(consolidado.nps)}</span>
                    <span className="text-sm font-semibold text-slate-600">{zonaNps(consolidado.nps).nome}</span>
                    <span className="text-xs text-slate-500">{fmtN(consolidado.total)} respostas e avaliações
                      {variacaoPontos(consolidado.nps, consolidadoAnterior.nps) !== null && <> · <b className={(consolidado.nps ?? 0) >= (consolidadoAnterior.nps ?? 0) ? "text-emerald-600" : "text-red-600"}>{(variacaoPontos(consolidado.nps, consolidadoAnterior.nps) ?? 0) > 0 ? "+" : ""}{variacaoPontos(consolidado.nps, consolidadoAnterior.nps)} pts</b> vs. anterior</>}
                    </span>
                    <div className="mt-2 flex w-full flex-col gap-1.5 text-xs">
                      {([["pesquisa", contar(respostas.map(r => classeNota(r.nota))), temPesquisa], ["google", google, temGoogleCompleto], ["forms", forms, temForms]] as Array<[Fonte, Contagem, boolean]>).filter(([, , ativo]) => ativo).map(([fonte, c]) => (
                        <div key={fonte} className="flex items-center justify-between gap-2 rounded-lg bg-white px-2 py-1">
                          <span className="flex items-center gap-1.5 font-semibold text-slate-600"><span className="h-2 w-2 rounded-full" style={{ background: COR_FONTE[fonte] }} />{NOME_FONTE[fonte]}</span>
                          <span className="flex items-center gap-2 text-slate-500">{fmtN(c.total)} <ChipNps nps={c.nps} /></span>
                        </div>
                      ))}
                    </div>
                  </Clicavel>
                  {ranking.length ? (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[720px] text-sm">
                        <thead><tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                          <th className="py-2 pr-3 text-center">#</th><th className="py-2 pr-3">Setor</th><th className="py-2 pr-3 text-right">Respostas</th><th className="py-2 pr-3 text-center">NPS geral</th>
                          <th className="py-2 pr-3 text-center">Pesquisa</th>{temForms && <th className="py-2 pr-3 text-center">Forms</th>}
                          <th className="w-[24%] py-2 pr-3">Composição</th><th className="py-2 text-right">vs. anterior</th>
                        </tr></thead>
                        <tbody>
                          {ranking.map(l => (
                            <tr key={l.setor} onClick={() => setFoco({ titulo: `Setor ${l.setor}`, setor: l.setor })} title="Ver os comentários deste setor"
                              className={`cursor-pointer border-b border-slate-100 transition hover:bg-slate-50 ${l.posicao === null ? "text-slate-400" : ""}`}>
                              <td className="py-2.5 pr-3 text-center font-extrabold tabular-nums">
                                {l.posicao === null ? "—" : l.posicao <= 3 ? <span className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-white ${l.posicao === 1 ? "bg-amber-400" : l.posicao === 2 ? "bg-slate-400" : "bg-orange-400"}`}>{l.posicao}</span> : l.posicao}
                              </td>
                              <td className="py-2.5 pr-3 font-semibold text-slate-800"><span className="flex items-center gap-1.5">{l.setor}<MessageSquareText size={14} className="text-slate-300" /></span></td>
                              <td className="py-2.5 pr-3 text-right tabular-nums">{fmtN(l.geral.total)}</td>
                              <td className="py-2.5 pr-3 text-center"><ChipNps nps={l.geral.nps} /></td>
                              <td className="py-2.5 pr-3 text-center text-xs tabular-nums">{l.pesquisa.total ? <>{textoNps(l.pesquisa.nps)} <span className="text-slate-400">({fmtN(l.pesquisa.total)})</span></> : "—"}</td>
                              {temForms && <td className="py-2.5 pr-3 text-center text-xs tabular-nums">{l.forms.total ? <>{textoNps(l.forms.nps)} <span className="text-slate-400">({fmtN(l.forms.total)})</span></> : "—"}</td>}
                              <td className="py-2.5 pr-3"><BarraComposicao c={l.geral} altura="h-2.5" onClasse={classe => setFoco({ titulo: `${ROTULO_CLASSE[classe]} · ${l.setor}`, setor: l.setor, classe })} /></td>
                              <td className={`py-2.5 text-right font-semibold tabular-nums ${l.variacao === null ? "text-slate-400" : l.variacao >= 0 ? "text-emerald-600" : "text-red-600"}`}>
                                {l.variacao === null ? "—" : `${l.variacao > 0 ? "+" : l.variacao < 0 ? "−" : ""}${Math.abs(l.variacao)} pts`}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <p className="mt-2 text-xs text-slate-400">Setores com menos de {MINIMO_RANKING} respostas e “Sem setor” ficam no fim, sem posição. Setores com o mesmo nome nas duas pesquisas (sem diferenciar maiúsculas e acentos) são somados.</p>
                    </div>
                  ) : <Vazio altura={200} />}
                </div>
              </Painel>
            )}

            <Painel titulo="NPS por setor" subtitulo="Pesquisa da clínica. Clique num setor para filtrar a tela; no ícone, para ler os comentários." icone={MessagesSquare}
              acao={doSetor.length ? <button onClick={exportarCsv} className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"><Download size={16} />CSV</button> : undefined}>
              {setores.length ? (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] text-sm">
                    <thead><tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                      <th className="py-2 pr-3">Setor</th><th className="py-2 pr-3 text-right">Respostas</th><th className="py-2 pr-3 text-center">NPS</th>
                      <th className="w-[30%] py-2 pr-3">Composição</th><th className="py-2 pr-3 text-right">Nota média</th><th className="py-2 text-right">vs. anterior</th>
                    </tr></thead>
                    <tbody>
                      {setores.map(g => (
                        <tr key={g.setor} onClick={() => setSetor(s => (s === g.setor ? null : g.setor))}
                          className={`cursor-pointer border-b border-slate-100 transition hover:bg-slate-50 ${setor === g.setor ? "bg-blue-50" : ""}`}>
                          <td className="py-2.5 pr-3 font-semibold text-slate-800">
                            <span className="flex items-center gap-1.5">{g.setor}
                              <button type="button" title="Ver os comentários deste setor" aria-label={`Ver os comentários de ${g.setor}`} onClick={e => { e.stopPropagation(); setFoco({ titulo: `Pesquisa · ${g.setor}`, fontes: fontesPesquisa, setor: g.setor }); }}
                                className="rounded-md p-1 text-slate-400 hover:bg-blue-50 hover:text-blue-700"><MessageSquareText size={15} /></button>
                            </span>
                          </td>
                          <td className="py-2.5 pr-3 text-right tabular-nums">{fmtN(g.total)}</td>
                          <td className="py-2.5 pr-3 text-center"><ChipNps nps={g.nps} /></td>
                          <td className="py-2.5 pr-3"><BarraComposicao c={g} altura="h-2.5" onClasse={classe => setFoco({ titulo: `${ROTULO_CLASSE[classe]} · ${g.setor}`, fontes: fontesPesquisa, setor: g.setor, classe })} /></td>
                          <td className="py-2.5 pr-3 text-right tabular-nums">{g.media.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}</td>
                          <td className={`py-2.5 text-right font-semibold tabular-nums ${g.variacao === null ? "text-slate-400" : g.variacao >= 0 ? "text-emerald-600" : "text-red-600"}`}>
                            {g.variacao === null ? "—" : `${g.variacao > 0 ? "+" : g.variacao < 0 ? "−" : ""}${Math.abs(g.variacao)} pts`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {setores.some(g => g.total < 10) && <p className="mt-2 text-xs text-slate-400">Setores com menos de 10 respostas: o NPS ainda oscila muito, use com cautela.</p>}
                </div>
              ) : <Vazio altura={160} />}
            </Painel>

            <div className="grid gap-6 lg:grid-cols-2">
              <Painel titulo="Distribuição das notas" subtitulo={`Pesquisa da clínica${setor ? ` · ${setor}` : ""}${mediaNota !== null ? ` · nota média ${mediaNota.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}` : ""}.`} icone={Meh}>
                {doSetor.length ? (
                  <div className="h-[260px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={notas} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                        <CartesianGrid stroke={COR.grade} vertical={false} />
                        <XAxis dataKey="nota" tick={eixo} tickLine={false} axisLine={false} />
                        <YAxis tick={eixo} tickLine={false} axisLine={false} allowDecimals={false} />
                        <Tooltip cursor={{ fill: "rgba(148,163,184,.12)" }} content={({ active, payload }) => active && payload?.length ? (() => {
                          const p = payload[0].payload as { nota: number; total: number; classe: Classe };
                          return <CaixaTooltip titulo={`Nota ${p.nota}`} linhas={[{ cor: COR_CLASSE[p.classe], rotulo: ROTULO_CLASSE[p.classe], valor: `${fmtN(p.total)} (${fmtP(doSetor.length ? (p.total / doSetor.length) * 100 : 0)})` }]} />;
                        })() : null} />
                        <Bar dataKey="total" radius={[6, 6, 0, 0]} isAnimationActive={false} className="cursor-pointer"
                          onClick={(d: { nota?: number; total?: number }) => { if (d?.total && d.nota !== undefined) setFoco(comSetor({ titulo: `Nota ${d.nota} na pesquisa`, fontes: fontesPesquisa, nota: d.nota })); }}>
                          {notas.map(n => <Cell key={n.nota} fill={COR_CLASSE[n.classe]} />)}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : <Vazio altura={260} />}
              </Painel>

              <Painel titulo="Estrelas no Google" subtitulo={googlePlaces ? "Nota geral do perfil (chave de API)." : `Avaliações recebidas no período${avaliacoesPeriodo.length ? ` · ${fmtN(avaliacoesPeriodo.length)}` : ""}.`} icone={Star}
                acao={dados.google.link ? <a href={dados.google.link} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"><ExternalLink size={15} />Ver no Google</a> : undefined}>
                {googlePlaces ? (
                  <div className="flex flex-col items-center justify-center gap-2 py-8 text-center">
                    <span className="text-5xl font-extrabold tabular-nums text-slate-900">{dados.google.media?.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) ?? "—"}</span>
                    <Estrelas n={Math.round(dados.google.media ?? 0)} tamanho={22} />
                    <span className="text-sm text-slate-500">{dados.google.total !== null ? `${fmtN(dados.google.total)} avaliações no Google` : ""}</span>
                    <span className="max-w-sm text-xs text-slate-400">A distribuição por estrelas precisa do acesso completo do Business Profile (OAuth).</span>
                  </div>
                ) : avaliacoesPeriodo.length ? (
                  <div className="space-y-3 py-2">
                    {estrelas.map(e => (
                      <button type="button" key={e.estrelas} disabled={!e.total} onClick={() => setFoco({ titulo: `Google · ${e.estrelas} estrela${e.estrelas > 1 ? "s" : ""}`, fontes: ["google"], estrelas: e.estrelas })}
                        className="flex w-full items-center gap-3 rounded-lg px-1 py-0.5 text-left transition hover:bg-slate-50 disabled:hover:bg-transparent">
                        <span className="w-24 shrink-0"><Estrelas n={e.estrelas} /></span>
                        <div className="h-3 flex-1 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full" style={{ width: `${(e.total / avaliacoesPeriodo.length) * 100}%`, background: COR_CLASSE[e.classe] }} /></div>
                        <span className="w-20 text-right text-sm tabular-nums text-slate-600">{fmtN(e.total)} <span className="text-slate-400">({fmtP((e.total / avaliacoesPeriodo.length) * 100)})</span></span>
                      </button>
                    ))}
                  </div>
                ) : <Vazio altura={200} />}
              </Painel>
            </div>

            <div id="comentarios" className="scroll-mt-4">
            <Painel titulo="Comentários dos pacientes" subtitulo={`${dados.contatos ? "Contato dos pacientes visível pela sua permissão (dados pessoais: use só para retornar o atendimento). " : ""}“A tratar”: detratores e avaliações do Google sem resposta, ainda sem tratativa encerrada, dos mais antigos para os mais novos.`} icone={MessageCircleReply}
              acao={<Alternador valor={lista} onChange={v => setLista(v as Lista)} opcoes={[...(trat ? [["pendentes", `A tratar (${pendentes.length})`] as [string, string]] : []), ["todas", `Todas as fontes (${todos.length})`], ["detrator", `Detratores (${interno.detratores})`], ["neutro", `Neutros (${interno.neutros})`], ["promotor", `Promotores (${interno.promotores})`], ["google", googlePlaces ? "Google (5 relevantes)" : `Google (${avaliacoes.length})`], ...(temForms ? [["forms", `Forms (${doForms.length})`] as [string, string]] : [])]} />}>
              <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
                <label className="flex items-center gap-2 font-semibold text-slate-600"><input type="checkbox" checked={soComentario} onChange={e => setSoComentario(e.target.checked)} className="h-4 w-4 accent-blue-600" />Só com comentário</label>
                {lista === "google" && (
                  <select value={googleFiltro} onChange={e => setGoogleFiltro(e.target.value as typeof googleFiltro)} className="h-9 rounded-lg border border-slate-200 px-2 font-semibold text-slate-700">
                    <option value="todas">Todas</option>{!googlePlaces && <option value="sem-resposta">Sem resposta da clínica</option>}
                    <option value="detrator">Detratores (1–3★)</option><option value="neutro">Neutros (4★)</option><option value="promotor">Promotores (5★)</option>
                  </select>
                )}
                {lista === "todas" && (
                  <select value={todasFiltro} onChange={e => setTodasFiltro(e.target.value as typeof todasFiltro)} className="h-9 rounded-lg border border-slate-200 px-2 font-semibold text-slate-700">
                    <option value="todas">Todas</option><option value="detrator">Detratores</option><option value="neutro">Neutros</option><option value="promotor">Promotores</option>
                  </select>
                )}
                {lista === "forms" && (
                  <select value={formsFiltro} onChange={e => setFormsFiltro(e.target.value as typeof formsFiltro)} className="h-9 rounded-lg border border-slate-200 px-2 font-semibold text-slate-700">
                    <option value="todas">Todas</option><option value="detrator">Detratores</option><option value="neutro">Neutros</option><option value="promotor">Promotores</option>
                  </select>
                )}
                {lista === "google" && googlePlaces && <span className="text-xs text-slate-400">As 5 avaliações que o Google considera mais relevantes, de qualquer data.</span>}
              </div>
              {lista === "pendentes"
                ? <ListaMista itens={pendentes.slice(0, limite)} escala={dados.forms?.escala ?? null} />
                : lista === "google"
                ? <ListaGoogle itens={itensGoogle.slice(0, limite)} semSelo={googlePlaces} />
                : lista === "forms" ? <ListaForms itens={itensForms.slice(0, limite)} escala={dados.forms?.escala ?? null} />
                : lista === "todas" ? <ListaMista itens={itensTodas.slice(0, limite)} escala={dados.forms?.escala ?? null} />
                : <ListaPesquisa itens={itensPesquisa.slice(0, limite)} />}
              {totalLista > limite && (
                <button onClick={() => setLimite(l => l + 50)} className="mt-4 w-full rounded-xl border border-slate-200 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                  Mostrar mais ({fmtN(totalLista - limite)} restantes)
                </button>
              )}
            </Painel>
            </div>
          </div>
        )}
      </div>
      {foco && <GavetaComentarios foco={foco} itens={todos} escala={dados?.forms?.escala ?? null} onFechar={() => setFoco(null)} />}
      {itemTratar && trat && (
        <GavetaTratativa item={itemTratar} dados={trat} onFechar={() => setItemTratar(null)}
          onTratativa={(chave, t) => setTrat(d => (d ? { ...d, tratativas: { ...d.tratativas, [chave]: t } } : d))}
          onRespostaGoogle={(id, resposta, respondidaEm) => {
            setRespostasLocais(r => ({ ...r, [id]: { resposta, respondidaEm } }));
            setItemTratar(i => (i && i.fonte === "google" && i.r.id === id ? { ...i, r: { ...i.r, resposta, respondidaEm } } : i));
          }} />
      )}
    </main>
    </TratativasContexto.Provider>
  );
}

/** Gaveta lateral com os comentários do recorte clicado. Esc ou clique fora fecha. */
function GavetaComentarios({ foco, itens, escala, onFechar }: { foco: Foco; itens: ItemMisto[]; escala: { min: number; max: number } | null; onFechar: () => void }) {
  const [soComentario, setSoComentario] = useState(true);
  const [classe, setClasse] = useState<"todas" | Classe>(foco.classe ?? "todas");
  const [limite, setLimite] = useState(50);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") onFechar(); };
    window.addEventListener("keydown", tecla);
    const overflow = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", tecla); document.body.style.overflow = overflow; };
  }, [onFechar]);
  const doFoco = useMemo(() => filtrarFoco(itens, { ...foco, classe: undefined }), [itens, foco]);
  const contagem = useMemo(() => contar(doFoco.map(i => i.classe)), [doFoco]);
  const visiveis = useMemo(() => doFoco.filter(i => (classe === "todas" || i.classe === classe) && (!soComentario || i.comentario)), [doFoco, classe, soComentario]);
  const semTexto = doFoco.filter(i => (classe === "todas" || i.classe === classe) && !i.comentario).length;
  useEffect(() => { setLimite(50); }, [classe, soComentario]);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[2px]" onClick={onFechar}>
      <aside role="dialog" aria-modal="true" aria-label={foco.titulo} onClick={e => e.stopPropagation()} className="flex h-full w-full max-w-2xl flex-col bg-slate-50 shadow-2xl">
        <header className="border-b border-slate-200 bg-white p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.15em] text-blue-600">Comentários</p>
              <h2 className="text-xl font-extrabold text-slate-900">{foco.titulo}</h2>
              <p className="mt-0.5 text-sm text-slate-500">{fmtN(contagem.total)} {contagem.total === 1 ? "resposta" : "respostas"} · NPS <ChipNps nps={contagem.nps} /></p>
            </div>
            <button onClick={onFechar} aria-label="Fechar" className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"><X size={20} /></button>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
            {(["todas", "detrator", "neutro", "promotor"] as const).map(c => {
              const n = c === "todas" ? contagem.total : c === "promotor" ? contagem.promotores : c === "neutro" ? contagem.neutros : contagem.detratores;
              return (
                <button key={c} onClick={() => setClasse(c)} className={`rounded-full border px-3 py-1 font-semibold transition ${classe === c ? "border-transparent text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}
                  style={classe === c ? { background: c === "todas" ? COR.primaria : COR_CLASSE[c] } : undefined}>
                  {c === "todas" ? "Todas" : ROTULO_CLASSE[c]} ({fmtN(n)})
                </button>
              );
            })}
            <label className="ml-auto flex items-center gap-2 font-semibold text-slate-600"><input type="checkbox" checked={soComentario} onChange={e => setSoComentario(e.target.checked)} className="h-4 w-4 accent-blue-600" />Só com comentário</label>
          </div>
        </header>
        <div className="flex-1 overflow-y-auto p-5">
          {soComentario && semTexto > 0 && <p className="mb-3 text-xs text-slate-500">{fmtN(semTexto)} {semTexto === 1 ? "resposta só com nota está oculta" : "respostas só com nota estão ocultas"}.</p>}
          <ListaMista itens={visiveis.slice(0, limite)} escala={escala} umaColuna />
          {visiveis.length > limite && (
            <button onClick={() => setLimite(l => l + 50)} className="mt-4 w-full rounded-xl border border-slate-200 bg-white py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
              Mostrar mais ({fmtN(visiveis.length - limite)} restantes)
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}

function SeloFonte({ fonte }: { fonte: Fonte }) {
  return <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ background: `color-mix(in srgb, ${COR_FONTE[fonte]} 12%, transparent)`, color: COR_FONTE[fonte] }}><Layers size={11} />{NOME_FONTE[fonte]}</span>;
}

function ListaMista({ itens, escala, umaColuna = false }: { itens: ItemMisto[]; escala: { min: number; max: number } | null; umaColuna?: boolean }) {
  if (!itens.length) return <Vazio altura={140} />;
  return (
    <ul className={`grid gap-3 ${umaColuna ? "" : "md:grid-cols-2"}`}>
      {itens.map(i => i.fonte === "pesquisa" ? <CartaoPesquisa key={i.id} r={i.r} selo />
        : i.fonte === "google" ? <CartaoGoogle key={i.id} a={i.r} selo />
        : <CartaoForms key={i.id} r={i.r} escala={escala} selo />)}
    </ul>
  );
}

function CartaoPesquisa({ r, selo = false }: { r: RespostaNps; selo?: boolean }) {
  const c = classeNota(r.nota);
  const Icone = c === "promotor" ? Smile : c === "neutro" ? Meh : Frown;
  return (
    <li className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-lg font-extrabold text-white" style={{ background: COR_CLASSE[c] }}>{r.nota}</span>
          <div>
            <p className="flex flex-wrap items-center gap-2 font-semibold text-slate-800">{r.setor}{selo && <SeloFonte fonte="pesquisa" />}</p>
            <p className="text-xs text-slate-500">{dataHora(r.data)}{r.protocolo && <> · <span className="font-mono font-semibold text-slate-600">{r.protocolo}</span></>}</p>
          </div>
        </div>
        <Icone size={20} className="shrink-0" style={{ color: COR_CLASSE[c] }} />
      </div>
      {r.comentario ? <p className="mt-3 whitespace-pre-wrap text-sm text-slate-700">{r.comentario}</p> : <p className="mt-3 text-sm italic text-slate-400">Sem comentário.</p>}
      {r.contato && (r.contato.nome || r.contato.telefone) && (
        <p className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2 text-sm text-slate-600">
          <Phone size={14} className="text-slate-400" />{r.contato.nome || "Sem nome"}
          {r.contato.telefone && <a href={`tel:${r.contato.telefone.replace(/[^\d+]/g, "")}`} className="font-semibold text-blue-700 hover:underline">{r.contato.telefone}</a>}
        </p>
      )}
      <RodapeTratativa item={misturar([r], [], [])[0]} />
    </li>
  );
}

/** `semResposta`: pela chave de API o Google não informa a resposta da clínica, então não há selo de resposta. */
function CartaoGoogle({ a, semResposta = false, selo = false }: { a: AvaliacaoGoogle; semResposta?: boolean; selo?: boolean }) {
  return (
    <li className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="flex flex-wrap items-center gap-2 font-semibold text-slate-800">{a.autor}{selo && <SeloFonte fonte="google" />}</p>
          <p className="flex items-center gap-2 text-xs text-slate-500"><Estrelas n={a.estrelas} tamanho={13} />{dataHora(a.criadaEm)}</p>
        </div>
        {semResposta ? null : a.resposta ? <span className="flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-700"><CheckCircle2 size={13} />Respondida</span>
          : <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-700">Sem resposta</span>}
      </div>
      {a.comentario ? <p className="mt-3 whitespace-pre-wrap text-sm text-slate-700">{a.comentario}</p> : <p className="mt-3 text-sm italic text-slate-400">Só a nota, sem comentário.</p>}
      {a.resposta && <p className="mt-3 rounded-xl bg-slate-50 p-3 text-sm text-slate-600"><b className="text-slate-700">Resposta da clínica:</b> {a.resposta}</p>}
      {!semResposta && <RodapeTratativa item={misturar([], [a], [])[0]} />}
    </li>
  );
}

function CartaoForms({ r, escala, selo = false }: { r: RespostaForms; escala: { min: number; max: number } | null; selo?: boolean }) {
  const Icone = r.classe === "promotor" ? Smile : r.classe === "neutro" ? Meh : Frown;
  return (
    <li className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-lg font-extrabold text-white" style={{ background: COR_CLASSE[r.classe] }} title={escala ? `escala ${escala.min} a ${escala.max}` : undefined}>{r.nota}</span>
          <div>
            <p className="flex flex-wrap items-center gap-2 font-semibold text-slate-800">{r.setor}{selo && <SeloFonte fonte="forms" />}</p>
            <p className="text-xs text-slate-500">{dataHora(r.data)}{selo ? "" : " · Google Forms"}</p>
          </div>
        </div>
        <Icone size={20} className="shrink-0" style={{ color: COR_CLASSE[r.classe] }} />
      </div>
      {r.comentario ? <p className="mt-3 whitespace-pre-wrap text-sm text-slate-700">{r.comentario}</p> : <p className="mt-3 text-sm italic text-slate-400">Sem comentário.</p>}
      <RodapeTratativa item={misturar([], [], [r])[0]} />
    </li>
  );
}

function ListaPesquisa({ itens }: { itens: RespostaNps[] }) {
  if (!itens.length) return <Vazio altura={140} />;
  return <ul className="grid gap-3 md:grid-cols-2">{itens.map(r => <CartaoPesquisa key={r.id} r={r} />)}</ul>;
}

function ListaGoogle({ itens, semSelo = false }: { itens: AvaliacaoGoogle[]; semSelo?: boolean }) {
  if (!itens.length) return <Vazio altura={140} />;
  return <ul className="grid gap-3 md:grid-cols-2">{itens.map(a => <CartaoGoogle key={a.id} a={a} semResposta={semSelo} />)}</ul>;
}

function ListaForms({ itens, escala }: { itens: RespostaForms[]; escala: { min: number; max: number } | null }) {
  if (!itens.length) return <Vazio altura={140} />;
  return <ul className="grid gap-3 md:grid-cols-2">{itens.map(r => <CartaoForms key={r.id} r={r} escala={escala} />)}</ul>;
}
