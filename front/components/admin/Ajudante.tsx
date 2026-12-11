"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { BarChart3, BookOpen, ChevronDown, ExternalLink, Lightbulb, ListChecks, Lock, MapPin, Search, Sparkles, X } from "lucide-react";

// Ajudante: explica a tela aberta e responde "onde fica / o que é / como faço" com a base de ajuda do back
// (/clinux/ajuda). Não vê dados de pacientes nem números da tela; só textos de ajuda.

type Tipo = "tela" | "grafico" | "conceito" | "como";
type Resultado = { id: string; tipo: Tipo; titulo: string; texto: string; passos?: string[]; href: string | null; caminho: string | null; permissao: string | null; confianca: number };
type RespostaPergunta = { modo: "significado" | "palavras"; encontrou: boolean; resultados: Resultado[] };
type AjudaTela = {
  tela: { href: string; titulo: string; descricao: string; caminho: string; indicadores: string[] }
  graficos: Array<{ titulo: string; subtitulo: string | null }>
  conceitos: Array<{ titulo: string; texto: string }>
  comoFazer: Array<{ titulo: string; passos: string[] }>
} | null;

const ROTULO: Record<Tipo, { texto: string; cor: string; icone: typeof BookOpen }> = {
  tela: { texto: "Tela", cor: "bg-blue-100 text-blue-800", icone: MapPin },
  grafico: { texto: "Gráfico", cor: "bg-violet-100 text-violet-800", icone: BarChart3 },
  conceito: { texto: "O que significa", cor: "bg-amber-100 text-amber-800", icone: Lightbulb },
  como: { texto: "Passo a passo", cor: "bg-emerald-100 text-emerald-800", icone: ListChecks },
};
const EXEMPLOS = ["Onde vejo as faltas dos pacientes?", "O que é glosa?", "Quanto o médico vai receber?", "Como agendar uma visita?", "Lucro do mês"];

export default function Ajudante({ pathname, permissions, acimaDoPdf }: { pathname: string; permissions: string[]; acimaDoPdf: boolean }) {
  const [aberto, setAberto] = useState(false);
  const [pergunta, setPergunta] = useState("");
  const [resposta, setResposta] = useState<RespostaPergunta | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [daTela, setDaTela] = useState<AjudaTela | undefined>(undefined);
  const [erro, setErro] = useState("");
  const entrada = useRef<HTMLInputElement>(null);

  const pode = (perm: string | null) => perm === null || permissions.includes("*") || permissions.includes(perm);

  useEffect(() => { setDaTela(undefined); setResposta(null); setPergunta(""); }, [pathname]);
  useEffect(() => {
    if (!aberto || daTela !== undefined) return;
    fetch(`/api/backend/clinux/ajuda/tela?${new URLSearchParams({ href: pathname })}`, { cache: "no-store" })
      .then(r => (r.ok ? r.json() : { ajuda: null })).then(j => setDaTela(j.ajuda ?? null)).catch(() => setDaTela(null));
  }, [aberto, daTela, pathname]);
  useEffect(() => {
    if (!aberto) return;
    setTimeout(() => entrada.current?.focus(), 50);
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setAberto(false); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [aberto]);

  async function perguntar(q: string) {
    const texto = q.trim();
    setPergunta(q);
    if (texto.length < 2) { setResposta(null); return; }
    setBuscando(true); setErro("");
    try {
      const r = await fetch(`/api/backend/clinux/ajuda/perguntar?${new URLSearchParams({ q: texto, tela: pathname })}`, { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Não foi possível consultar o ajudante.");
      setResposta(j);
    } catch (e) { setErro(e instanceof Error ? e.message : "Erro"); } finally { setBuscando(false); }
  }

  return (
    <>
      <button data-pdf="ocultar" onClick={() => setAberto(a => !a)} aria-label="Abrir o ajudante" title="Ajudante: dúvidas sobre as telas e os gráficos"
        className={`fixed right-5 z-40 flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-700 shadow-lg transition hover:bg-slate-50 print:hidden ${acimaDoPdf ? "bottom-[5.25rem]" : "bottom-5"}`}>
        <Sparkles size={17} className="text-blue-600" />Ajudante
      </button>

      {aberto && (
        <div data-pdf="ocultar" className="fixed inset-0 z-[80] flex justify-end bg-slate-900/20 print:hidden" onClick={() => setAberto(false)}>
          <aside className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl" onClick={e => e.stopPropagation()} role="dialog" aria-label="Ajudante">
            <header className="flex items-start justify-between gap-3 border-b border-slate-100 p-5">
              <div>
                <h2 className="flex items-center gap-2 text-lg font-extrabold text-slate-900"><Sparkles size={18} className="text-blue-600" />Ajudante</h2>
                <p className="text-xs text-slate-500">Onde fica cada coisa, o que significa cada número e como fazer. Não vê dados de pacientes.</p>
              </div>
              <button onClick={() => setAberto(false)} aria-label="Fechar" className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"><X size={18} /></button>
            </header>

            <form className="border-b border-slate-100 p-4" onSubmit={e => { e.preventDefault(); void perguntar(pergunta); }}>
              <label className="flex h-11 items-center gap-2 rounded-xl border border-slate-200 px-3 focus-within:border-blue-400">
                <Search size={16} className="text-slate-400" />
                <input ref={entrada} value={pergunta} maxLength={200} onChange={e => { setPergunta(e.target.value); if (!e.target.value.trim()) setResposta(null); }}
                  placeholder="Pergunte: onde vejo…, o que é…, como faço…" className="w-full bg-transparent text-sm outline-none" />
                {pergunta && <button type="button" onClick={() => { setPergunta(""); setResposta(null); }} aria-label="Limpar" className="text-slate-400 hover:text-slate-600"><X size={15} /></button>}
              </label>
              {!resposta && <div className="mt-3 flex flex-wrap gap-1.5">{EXEMPLOS.map(x => <button key={x} type="button" onClick={() => void perguntar(x)} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-blue-50 hover:text-blue-700">{x}</button>)}</div>}
            </form>

            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              {erro && <p className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700">{erro}</p>}
              {buscando && <p className="text-sm text-slate-400">Procurando…</p>}
              {resposta && !buscando && (
                <>
                  {!resposta.encontrou && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{resposta.resultados.length ? "Não achei uma resposta certeira. Talvez seja um destes:" : "Não encontrei nada sobre isso. Tente com outras palavras (ex.: o nome da tela ou do indicador)."}</p>}
                  {resposta.resultados.map((r, i) => <Cartao key={r.id} r={r} destaque={i === 0 && resposta.encontrou} pode={pode(r.permissao)} atual={r.href === pathname} onAbrir={() => setAberto(false)} />)}
                </>
              )}
              {!resposta && !buscando && <SobreTela ajuda={daTela} />}
            </div>
            {resposta && <p className="border-t border-slate-100 px-4 py-2 text-[11px] text-slate-400">{resposta.modo === "significado" ? "Busca por significado (IA local) + palavras." : "Busca por palavras (a IA local ainda está carregando ou está desligada)."}</p>}
          </aside>
        </div>
      )}
    </>
  );
}

function Cartao({ r, destaque, pode, atual, onAbrir }: { r: Resultado; destaque: boolean; pode: boolean; atual: boolean; onAbrir: () => void }) {
  const t = ROTULO[r.tipo];
  return (
    <article className={`rounded-2xl border p-4 ${destaque ? "border-blue-200 bg-blue-50/40" : "border-slate-200"}`}>
      <div className="flex items-center gap-2"><span className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${t.cor}`}><t.icone size={11} />{t.texto}</span></div>
      <h3 className="mt-2 font-bold text-slate-900">{r.titulo}</h3>
      {r.passos ? <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm text-slate-600">{r.passos.map(p => <li key={p}>{p}</li>)}</ol> : <p className="mt-1 text-sm text-slate-600">{r.texto}</p>}
      {r.caminho && <p className="mt-2 flex items-center gap-1 text-xs text-slate-500"><MapPin size={12} />{r.caminho}</p>}
      {r.href && (atual ? <p className="mt-2 text-xs font-semibold text-blue-700">Você já está nesta tela.</p>
        : pode ? <Link href={r.href} onClick={onAbrir} className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-blue-700 hover:underline"><ExternalLink size={14} />Abrir a tela</Link>
        : <p className="mt-2 flex items-center gap-1 text-xs font-semibold text-slate-500"><Lock size={12} />Seu usuário não tem acesso a esta tela. Peça a liberação a quem administra os usuários.</p>)}
    </article>
  );
}

function SobreTela({ ajuda }: { ajuda: AjudaTela | undefined }) {
  const [aberto, setAberto] = useState<string | null>(null);
  if (ajuda === undefined) return <p className="text-sm text-slate-400">Carregando a ajuda desta tela…</p>;
  if (ajuda === null) return <p className="text-sm text-slate-500">Escreva uma pergunta acima. Ex.: “onde vejo os laudos atrasados?”.</p>;
  return (
    <div className="space-y-4">
      <section>
        <p className="text-xs font-bold uppercase tracking-wider text-blue-600">Sobre esta tela</p>
        <h3 className="mt-1 font-extrabold text-slate-900">{ajuda.tela.titulo}</h3>
        <p className="text-sm text-slate-600">{ajuda.tela.descricao}</p>
        <p className="mt-1 flex items-center gap-1 text-xs text-slate-500"><MapPin size={12} />{ajuda.tela.caminho}</p>
      </section>
      {ajuda.graficos.length > 0 && (
        <section>
          <p className="mb-1 text-xs font-bold uppercase tracking-wider text-slate-500">Gráficos e quadros</p>
          <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200">
            {ajuda.graficos.map(g => (
              <li key={g.titulo}>
                <button onClick={() => setAberto(a => (a === g.titulo ? null : g.titulo))} className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm font-semibold text-slate-800 hover:bg-slate-50">
                  <span className="flex items-center gap-2"><BarChart3 size={14} className="text-violet-600" />{g.titulo}</span><ChevronDown size={14} className={`text-slate-400 transition ${aberto === g.titulo ? "rotate-180" : ""}`} />
                </button>
                {aberto === g.titulo && <p className="px-3 pb-3 text-sm text-slate-600">{g.subtitulo ?? "Sem explicação cadastrada para este gráfico."}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {ajuda.conceitos.length > 0 && (
        <section className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Como os números são contados</p>
          {ajuda.conceitos.map(c => <div key={c.titulo} className="rounded-2xl bg-amber-50/60 p-3"><p className="flex items-center gap-1 text-sm font-bold text-slate-900"><Lightbulb size={14} className="text-amber-600" />{c.titulo}</p><p className="mt-0.5 text-sm text-slate-600">{c.texto}</p></div>)}
        </section>
      )}
      {ajuda.comoFazer.length > 0 && (
        <section className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Passo a passo</p>
          {ajuda.comoFazer.map(c => <div key={c.titulo} className="rounded-2xl border border-slate-200 p-3"><p className="text-sm font-bold text-slate-900">{c.titulo}</p><ol className="mt-1 list-decimal space-y-0.5 pl-5 text-sm text-slate-600">{c.passos.map(p => <li key={p}>{p}</li>)}</ol></div>)}
        </section>
      )}
    </div>
  );
}
