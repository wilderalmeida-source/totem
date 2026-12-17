"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, ClipboardCheck, Globe, History, Loader2, Phone, ShieldAlert, Sparkles, Star, Trash2, X } from "lucide-react";
import type { ItemMisto } from "@/lib/nps";
import {
  FINAIS, LIMITE_RESPOSTA, STATUS_TRATATIVA, chaveTratativa, infoStatus, modeloSugerido, modelosResposta, precisaTratar, refDoItem, statusDoItem, termosSensiveis,
  type EventoHistorico, type RespostaTratativas, type StatusTratativa, type Tratativa,
} from "@/lib/nps-tratativas";

type Ctx = { dados: RespostaTratativas | null; abrir: (item: ItemMisto) => void };
export const TratativasContexto = createContext<Ctx>({ dados: null, abrir: () => undefined });

const dataHora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });

export function ChipStatus({ status }: { status: StatusTratativa }) {
  const s = infoStatus(status);
  return <span className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold" style={{ color: s.cor, background: s.fundo }}>
    {FINAIS.includes(status) ? <CheckCircle2 size={13} /> : null}{s.nome}
  </span>;
}

/** Rodapé dos cartões de comentário: situação da tratativa e botão para tratar/responder. */
export function RodapeTratativa({ item }: { item: ItemMisto }) {
  const { dados, abrir } = useContext(TratativasContexto);
  if (!dados) return null;
  const t = dados.tratativas[chaveTratativa(item)];
  if (!t && !precisaTratar(item)) return null;
  const status = statusDoItem(item, dados.tratativas);
  const podeResponder = item.fonte === "google" && dados.googleResponde && dados.pode.responder;
  const acao = podeResponder && !item.r.resposta ? "Responder" : dados.pode.tratar || podeResponder ? "Tratar" : "Ver tratativa";
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2 text-xs text-slate-500">
      <ChipStatus status={status} />
      {t?.responsavel && <span>com <b className="text-slate-700">{t.responsavel}</b></span>}
      {t && <span>· {dataHora(t.atualizadoEm)}</span>}
      <button type="button" onClick={() => abrir(item)} className="ml-auto inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-bold text-slate-700 hover:bg-slate-50">
        <ClipboardCheck size={13} />{acao}
      </button>
    </div>
  );
}

const NOME_EVENTO: Record<EventoHistorico["tipo"], string> = {
  status: "Situação", anotacao: "Anotação", resposta_google: "Resposta publicada no Google", resposta_google_apagada: "Resposta apagada do Google",
};

type Props = {
  item: ItemMisto; dados: RespostaTratativas; onFechar: () => void
  onTratativa: (chave: string, t: Tratativa) => void
  onRespostaGoogle: (id: string, resposta: string | null, respondidaEm: string | null) => void
};

/** Gaveta da tratativa: situação, responsável, anotações, histórico e (Google) a resposta pública. */
export function GavetaTratativa({ item, dados, onFechar, onTratativa, onRespostaGoogle }: Props) {
  const chave = chaveTratativa(item);
  const atual = dados.tratativas[chave];
  const [status, setStatus] = useState<StatusTratativa>(statusDoItem(item, dados.tratativas));
  const [responsavel, setResponsavel] = useState(atual?.responsavel ?? "");
  const [anotacao, setAnotacao] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [mensagem, setMensagem] = useState<{ tipo: "ok" | "aviso" | "erro"; texto: string } | null>(null);
  const [historico, setHistorico] = useState<EventoHistorico[] | null>(null);
  const [versao, setVersao] = useState(0);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") onFechar(); };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [onFechar]);

  useEffect(() => {
    const { fonte, ref } = refDoItem(item);
    fetch(`/api/backend/clinux/nps/tratativas/historico?${new URLSearchParams({ fonte, ref })}`, { cache: "no-store" })
      .then(r => r.json()).then(j => setHistorico(Array.isArray(j.historico) ? j.historico : [])).catch(() => setHistorico([]));
  }, [item, versao]);

  async function salvar() {
    setSalvando(true); setMensagem(null);
    try {
      const res = await fetch("/api/backend/clinux/nps/tratativas", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...refDoItem(item), status, responsavel: responsavel.trim() || null, anotacao: anotacao.trim() || null }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error ?? "Não foi possível salvar.");
      if (j.tratativa) onTratativa(chave, j.tratativa);
      setAnotacao(""); setVersao(v => v + 1);
      setMensagem(j.aviso ? { tipo: "aviso", texto: j.aviso } : { tipo: "ok", texto: "Tratativa salva." });
    } catch (e) {
      setMensagem({ tipo: "erro", texto: e instanceof Error ? e.message : "Não foi possível salvar." });
    } finally { setSalvando(false); }
  }

  const contato = item.fonte === "pesquisa" ? item.r.contato : undefined;
  const nota = item.fonte === "google" ? null : item.r.nota;

  return (
    <div className="fixed inset-0 z-[60] flex justify-end bg-slate-900/40 backdrop-blur-[2px]" onClick={onFechar}>
      <aside role="dialog" aria-modal="true" aria-label="Tratativa" onClick={e => e.stopPropagation()} className="flex h-full w-full max-w-xl flex-col bg-slate-50 shadow-2xl">
        <header className="border-b border-slate-200 bg-white p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-[0.15em] text-blue-600">Tratativa · {item.fonte === "pesquisa" ? "Pesquisa da clínica" : item.fonte === "google" ? "Google" : "Google Forms"}</p>
              <h2 className="flex flex-wrap items-center gap-2 text-lg font-extrabold text-slate-900">
                {item.fonte === "google" ? <>{item.r.autor} <span className="inline-flex">{[1, 2, 3, 4, 5].map(i => <Star key={i} size={15} className={i <= item.r.estrelas ? "fill-amber-400 text-amber-400" : "text-slate-300"} />)}</span></>
                  : <>Nota {nota} · {item.setor}</>}
              </h2>
              <p className="text-xs text-slate-500">{dataHora(item.data)}{item.fonte === "pesquisa" && item.r.protocolo ? ` · ${item.r.protocolo}` : ""}</p>
            </div>
            <button onClick={onFechar} aria-label="Fechar" className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"><X size={20} /></button>
          </div>
          {item.comentario ? <p className="mt-3 max-h-40 overflow-y-auto whitespace-pre-wrap rounded-xl bg-slate-50 p-3 text-sm text-slate-700">{item.comentario}</p> : <p className="mt-3 text-sm italic text-slate-400">Sem comentário.</p>}
          {contato && (contato.nome || contato.telefone) && (
            <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-600"><Phone size={14} className="text-slate-400" />{contato.nome || "Sem nome"}
              {contato.telefone && <a href={`tel:${contato.telefone.replace(/[^\d+]/g, "")}`} className="font-semibold text-blue-700 hover:underline">{contato.telefone}</a>}
            </p>
          )}
        </header>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {item.fonte === "google" && <RespostaGoogle item={item} dados={dados} onPublicada={(r, em) => { onRespostaGoogle(item.r.id, r, em); setVersao(v => v + 1); }} />}

          <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
            <h3 className="flex items-center gap-2 font-bold text-slate-800"><ClipboardCheck size={17} className="text-blue-600" />Tratativa interna</h3>
            <p className="text-xs text-slate-500">Fica só no Totem (não é publicada).{item.fonte === "pesquisa" ? " Ao encerrar, a resposta também é marcada como resolvida no sistema de NPS." : ""}</p>
            {dados.pode.tratar ? (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {STATUS_TRATATIVA.map(s => (
                    <button key={s.id} type="button" onClick={() => setStatus(s.id)}
                      className={`rounded-full border px-3 py-1 text-xs font-bold transition ${status === s.id ? "border-transparent" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}
                      style={status === s.id ? { color: s.cor, background: s.fundo, boxShadow: `inset 0 0 0 1.5px ${s.cor}` } : undefined}>{s.nome}</button>
                  ))}
                </div>
                <label className="block text-sm font-semibold text-slate-600">Responsável
                  <input value={responsavel} onChange={e => setResponsavel(e.target.value)} maxLength={100} placeholder="Quem está cuidando" className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2 text-sm font-normal" />
                </label>
                <label className="block text-sm font-semibold text-slate-600">Anotação
                  <textarea value={anotacao} onChange={e => setAnotacao(e.target.value)} maxLength={2000} rows={3} placeholder="O que foi feito: contato, combinado, solução…" className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-sm font-normal" />
                </label>
                <button type="button" onClick={() => void salvar()} disabled={salvando} className="inline-flex h-9 items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-60">
                  {salvando && <Loader2 size={15} className="animate-spin" />}Salvar tratativa
                </button>
              </>
            ) : (
              <p className="flex items-center gap-2 text-sm text-slate-600"><ChipStatus status={status} />{atual?.responsavel && <>com <b>{atual.responsavel}</b></>}<span className="text-xs text-slate-400">· sem permissão para alterar (NPS — registrar tratativas)</span></p>
            )}
            {mensagem && <Mensagem {...mensagem} />}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <h3 className="mb-3 flex items-center gap-2 font-bold text-slate-800"><History size={17} className="text-blue-600" />Histórico</h3>
            {historico === null ? <p className="text-sm text-slate-400">Carregando…</p> : historico.length ? (
              <ol className="space-y-3 border-l-2 border-slate-100 pl-4">
                {historico.map(h => (
                  <li key={h.id} className="text-sm">
                    <p className="text-xs text-slate-500"><b className="text-slate-700">{h.por}</b> · {dataHora(h.em)} · {NOME_EVENTO[h.tipo]}</p>
                    {h.tipo === "status" && h.status && <p className="mt-1 flex flex-wrap items-center gap-2"><ChipStatus status={h.status} />{h.texto && <span className="text-slate-600">{h.texto}</span>}</p>}
                    {h.tipo !== "status" && h.texto && <p className="mt-1 whitespace-pre-wrap text-slate-700">{h.texto}</p>}
                  </li>
                ))}
              </ol>
            ) : <p className="text-sm text-slate-400">Nada registrado ainda.</p>}
          </section>
        </div>
      </aside>
    </div>
  );
}

function Mensagem({ tipo, texto }: { tipo: "ok" | "aviso" | "erro"; texto: string }) {
  const cls = tipo === "ok" ? "border-emerald-200 bg-emerald-50 text-emerald-700" : tipo === "aviso" ? "border-amber-200 bg-amber-50 text-amber-800" : "border-red-200 bg-red-50 text-red-700";
  return <p className={`flex items-start gap-2 rounded-xl border p-2.5 text-sm font-semibold ${cls}`}>{tipo === "ok" ? <CheckCircle2 size={16} className="mt-0.5 shrink-0" /> : <AlertTriangle size={16} className="mt-0.5 shrink-0" />}{texto}</p>;
}

/** Resposta pública da clínica no Google: modelos, rascunho da IA, alerta de sigilo e confirmação antes de publicar. */
function RespostaGoogle({ item, dados, onPublicada }: { item: Extract<ItemMisto, { fonte: "google" }>; dados: RespostaTratativas; onPublicada: (resposta: string | null, em: string | null) => void }) {
  const a = item.r;
  const modelos = useMemo(() => modelosResposta(dados.contatoClinica), [dados.contatoClinica]);
  const inicial = a.resposta ?? (a.comentario ? modelos.find(m => m.id === modeloSugerido(a.estrelas))?.texto : modelos.find(m => m.id === "sem-texto")?.texto) ?? "";
  const [texto, setTexto] = useState(inicial);
  const [editando, setEditando] = useState(!a.resposta);
  const [confirmar, setConfirmar] = useState<"publicar" | "apagar" | null>(null);
  const [ocupado, setOcupado] = useState<"publicar" | "apagar" | "ia" | null>(null);
  const [mensagem, setMensagem] = useState<{ tipo: "ok" | "aviso" | "erro"; texto: string } | null>(null);
  const alertas = termosSensiveis(texto);
  const pode = dados.googleResponde && dados.pode.responder;

  async function pedir(acao: "publicar" | "apagar") {
    setOcupado(acao); setMensagem(null);
    try {
      const { ref, dia } = refDoItem(item);
      const res = acao === "publicar"
        ? await fetch("/api/backend/clinux/nps/google/resposta", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: ref, dia, texto }) })
        : await fetch(`/api/backend/clinux/nps/google/resposta?${new URLSearchParams({ id: ref, dia })}`, { method: "DELETE" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error ?? "O Google recusou o pedido.");
      if (acao === "publicar") { onPublicada(j.resposta, j.respondidaEm); setTexto(j.resposta); setEditando(false); }
      else { onPublicada(null, null); setEditando(true); }
      setMensagem(j.aviso ? { tipo: "aviso", texto: j.aviso } : { tipo: "ok", texto: acao === "publicar" ? "Resposta publicada no Google." : "Resposta apagada do Google." });
    } catch (e) {
      setMensagem({ tipo: "erro", texto: e instanceof Error ? e.message : "Falha ao falar com o Google." });
    } finally { setOcupado(null); setConfirmar(null); }
  }

  async function sugerir() {
    setOcupado("ia"); setMensagem(null);
    try {
      const res = await fetch("/api/backend/clinux/nps/google/rascunho", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ estrelas: a.estrelas, comentario: a.comentario }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.texto) throw new Error(j.error ?? "A IA não devolveu um texto.");
      setTexto(j.texto);
      setMensagem({ tipo: "aviso", texto: "Rascunho da IA: revise antes de publicar." });
    } catch (e) {
      setMensagem({ tipo: "erro", texto: e instanceof Error ? e.message : "Não foi possível gerar o rascunho." });
    } finally { setOcupado(null); }
  }

  return (
    <section className="space-y-3 rounded-2xl border border-blue-200 bg-white p-4">
      <h3 className="flex items-center gap-2 font-bold text-slate-800"><Globe size={17} className="text-blue-600" />Resposta pública no Google</h3>
      {!dados.googleResponde ? (
        <p className="text-sm text-slate-500">Para responder pelo sistema é preciso o acesso completo do Google Business Profile (OAuth). Pela chave de API o Google só deixa ler.</p>
      ) : !editando && a.resposta ? (
        <>
          <p className="whitespace-pre-wrap rounded-xl bg-slate-50 p-3 text-sm text-slate-700">{a.resposta}</p>
          {a.respondidaEm && <p className="text-xs text-slate-400">Publicada em {dataHora(a.respondidaEm)}</p>}
          {pode && (confirmar === "apagar" ? (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
              <span className="font-semibold">Apagar a resposta do Google? Ela some do perfil para todos.</span>
              <button type="button" onClick={() => void pedir("apagar")} disabled={ocupado !== null} className="rounded-lg bg-red-600 px-3 py-1 font-bold text-white disabled:opacity-60">{ocupado === "apagar" ? "Apagando…" : "Apagar"}</button>
              <button type="button" onClick={() => setConfirmar(null)} className="rounded-lg border border-red-200 bg-white px-3 py-1 font-bold">Cancelar</button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setEditando(true)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-bold text-slate-700 hover:bg-slate-50">Editar resposta</button>
              <button type="button" onClick={() => setConfirmar("apagar")} className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-sm font-bold text-red-700 hover:bg-red-50"><Trash2 size={14} />Apagar</button>
            </div>
          ))}
        </>
      ) : !pode ? (
        <p className="text-sm text-slate-500">Ainda sem resposta da clínica. Responder exige a permissão “NPS — responder avaliações no Google”.</p>
      ) : (
        <>
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <ShieldAlert size={16} className="mt-0.5 shrink-0" />
            <span><b>Sigilo em saúde (CFM e LGPD):</b> a resposta é pública. Não confirme que a pessoa é paciente e não cite exame, data, resultado, médico ou qualquer dado do atendimento. Convide para falar com a clínica por um canal privado.</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select defaultValue="" onChange={e => { const m = modelos.find(x => x.id === e.target.value); if (m) setTexto(m.texto); e.target.value = ""; }} className="h-9 rounded-lg border border-slate-200 px-2 text-sm font-semibold text-slate-700">
              <option value="">Usar um modelo…</option>{modelos.map(m => <option key={m.id} value={m.id}>{m.nome}</option>)}
            </select>
            {dados.ia && (
              <button type="button" onClick={() => void sugerir()} disabled={ocupado !== null} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-violet-200 px-3 text-sm font-bold text-violet-700 hover:bg-violet-50 disabled:opacity-60">
                {ocupado === "ia" ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}Sugerir com IA
              </button>
            )}
          </div>
          <textarea value={texto} onChange={e => { setTexto(e.target.value); setConfirmar(null); }} maxLength={LIMITE_RESPOSTA} rows={6} className="w-full rounded-lg border border-slate-200 p-2 text-sm" />
          <div className="flex items-center justify-between text-xs text-slate-400"><span>{texto.trim().length.toLocaleString("pt-BR")} / {LIMITE_RESPOSTA.toLocaleString("pt-BR")}</span>{dados.ia && <span>A IA recebe só a nota e o comentário, nunca o nome do autor.</span>}</div>
          {alertas.length > 0 && (
            <p className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-2.5 text-sm text-red-700"><AlertTriangle size={16} className="mt-0.5 shrink-0" />
              <span>O texto parece citar: <b>{alertas.join(", ")}</b>. Revise para não expor dados do atendimento.</span></p>
          )}
          {confirmar === "publicar" ? (
            <div className="space-y-2 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
              <p className="font-semibold">Publicar esta resposta no Google? Ela fica pública na hora, no Google Maps e na Pesquisa{a.resposta ? ", substituindo a resposta atual" : ""}.</p>
              <div className="flex gap-2">
                <button type="button" onClick={() => void pedir("publicar")} disabled={ocupado !== null} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 font-bold text-white disabled:opacity-60">{ocupado === "publicar" && <Loader2 size={14} className="animate-spin" />}Confirmar publicação</button>
                <button type="button" onClick={() => setConfirmar(null)} className="rounded-lg border border-blue-200 bg-white px-3 py-1.5 font-bold">Voltar</button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setConfirmar("publicar")} disabled={!texto.trim() || ocupado !== null} className="inline-flex h-9 items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-60"><Globe size={15} />Publicar no Google</button>
              {a.resposta && <button type="button" onClick={() => { setTexto(a.resposta ?? ""); setEditando(false); }} className="h-9 rounded-xl border border-slate-200 px-3 text-sm font-bold text-slate-700 hover:bg-slate-50">Cancelar edição</button>}
            </div>
          )}
        </>
      )}
      {mensagem && <Mensagem {...mensagem} />}
    </section>
  );
}
