"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  AlertTriangle, Archive, ArchiveRestore, CalendarClock, CheckCircle2, ChevronLeft, ChevronRight, Download, Eye, FileText, FolderOpen, History,
  Link2, Loader2, Lock, Pencil, Plus, RefreshCw, Search, Settings2, Tag, Trash2, Upload, X,
} from "lucide-react";
import { Kpi, COR } from "@/components/dashboard/wait-charts";
import { campo, Rotulo } from "@/components/equipamentos/comum";
import {
  ROTULO_ENTIDADE, ROTULO_EVENTO, abrirDocumento, api, chaveVinculo, dataBr, dataHoraBr, enviarDocumento, extensoesAceitas, fichaDe, fichaVazia,
  formatarBytes, situacaoValidade, tituloDoArquivo, urlDocs,
  type Categoria, type ConfigDocumentos, type Documento, type Entidade, type EtapaEnvio, type Evento, type Ficha, type Versao, type Vinculo,
} from "@/lib/documentos";

const hojeIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const msg = (e: unknown) => (e instanceof Error ? e.message : "Não foi possível concluir.");

export function useConfigDocumentos() {
  const [config, setConfig] = useState<ConfigDocumentos | null>(null);
  const [erro, setErro] = useState("");
  const recarregar = useCallback(() => { api.get<ConfigDocumentos>(urlDocs("/config")).then(c => { setConfig(c); setErro(""); }).catch(e => setErro(msg(e))); }, []);
  useEffect(() => { recarregar(); }, [recarregar]);
  return { config, erro, recarregar };
}

// ---------------- Peças pequenas ----------------

function SeloValidade({ validade }: { validade: string | null }) {
  const s = situacaoValidade(validade, hojeIso());
  if (!s) return null;
  const c = { vencido: "bg-red-50 text-red-700", vencendo: "bg-amber-50 text-amber-800", ok: "bg-slate-100 text-slate-600" }[s];
  return <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${c}`}><CalendarClock size={12} />{s === "vencido" ? "Vencido em" : s === "vencendo" ? "Vence em" : "Válido até"} {dataBr(validade)}</span>;
}

function Modal({ titulo, onFechar, children, largura = "max-w-3xl" }: { titulo: string; onFechar: () => void; children: ReactNode; largura?: string }) {
  useEffect(() => { const f = (e: KeyboardEvent) => { if (e.key === "Escape") onFechar(); }; window.addEventListener("keydown", f); return () => window.removeEventListener("keydown", f); }, [onFechar]);
  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4" onClick={onFechar}>
      <div role="dialog" aria-label={titulo} onClick={e => e.stopPropagation()} className={`my-6 w-full ${largura} rounded-3xl bg-white p-6 shadow-2xl`}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xl font-extrabold text-slate-900">{titulo}</h2>
          <button onClick={onFechar} aria-label="Fechar" className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"><X size={20} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

// ---------------- Vínculos ----------------

type Opcao = { id: number; nome: string };
/** Equipamentos e chamados para ligar o documento (sem permissão de equipamentos, a lista vem vazia). */
function useOpcoesVinculo() {
  const [equipamentos, setEquipamentos] = useState<Opcao[] | null>(null);
  useEffect(() => {
    api.get<{ equipamentos: Array<{ id: number; nome: string; sala: string | null }> }>("/api/backend/clinux/equipamentos")
      .then(r => setEquipamentos(r.equipamentos.map(e => ({ id: e.id, nome: `${e.nome}${e.sala ? ` — ${e.sala}` : ""}` }))))
      .catch(() => setEquipamentos([]));
  }, []);
  return equipamentos;
}

function SeletorVinculos({ valor, onChange, nomes, travados = [] }: { valor: Vinculo[]; onChange: (v: Vinculo[]) => void; nomes: Record<string, string>; travados?: Vinculo[] }) {
  const equipamentos = useOpcoesVinculo();
  const [tipo, setTipo] = useState<Entidade>("equipamento");
  const [equip, setEquip] = useState("");
  const [chamados, setChamados] = useState<Opcao[]>([]);
  const [conhecidos, setConhecidos] = useState<Record<string, string>>({});
  useEffect(() => {
    if (tipo !== "chamado" || !equip) { setChamados([]); return; }
    api.get<{ chamados: Array<{ id: number; numeroOs: string | null; inicio: string; tipo: string }> }>(`/api/backend/clinux/equipamentos/chamados?equipamento=${equip}`)
      .then(r => setChamados(r.chamados.map(c => ({ id: c.id, nome: `${c.numeroOs ? `OS ${c.numeroOs}` : `Chamado ${c.id}`} · ${dataBr(c.inicio)}` }))))
      .catch(() => setChamados([]));
  }, [tipo, equip]);
  const travado = (v: Vinculo) => travados.some(t => chaveVinculo(t) === chaveVinculo(v));
  const add = (v: Vinculo, nome: string) => {
    if (!valor.some(x => chaveVinculo(x) === chaveVinculo(v))) onChange([...valor, v]);
    setConhecidos(c => ({ ...c, [chaveVinculo(v)]: nome }));
  };
  const nomeDe = (v: Vinculo) => nomes[chaveVinculo(v)] ?? conhecidos[chaveVinculo(v)] ?? equipamentos?.find(e => v.entidade === "equipamento" && String(e.id) === v.ref)?.nome ?? `${ROTULO_ENTIDADE[v.entidade]} ${v.ref}`;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {valor.map(v => (
          <span key={chaveVinculo(v)} className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-800">
            <Link2 size={12} />{ROTULO_ENTIDADE[v.entidade]}: {nomeDe(v)}
            {!travado(v) && <button type="button" onClick={() => onChange(valor.filter(x => chaveVinculo(x) !== chaveVinculo(v)))} aria-label="Tirar vínculo" className="ml-0.5 rounded-full p-0.5 hover:bg-blue-100"><X size={12} /></button>}
          </span>
        ))}
        {!valor.length && <span className="text-xs text-slate-400">Nenhum vínculo: o documento fica só no gerenciador.</span>}
      </div>
      {equipamentos && equipamentos.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <select className={`${campo} !h-9 !w-auto`} value={tipo} onChange={e => setTipo(e.target.value as Entidade)}>
            <option value="equipamento">Equipamento</option><option value="chamado">Chamado de um equipamento</option>
          </select>
          <select className={`${campo} !h-9 !w-auto max-w-[280px]`} value={equip} onChange={e => { setEquip(e.target.value); const eq = equipamentos.find(x => String(x.id) === e.target.value); if (tipo === "equipamento" && eq) add({ entidade: "equipamento", ref: String(eq.id) }, eq.nome); }}>
            <option value="">{tipo === "equipamento" ? "Ligar a um equipamento…" : "Escolha o equipamento…"}</option>
            {equipamentos.map(e => <option key={e.id} value={e.id}>{e.nome}</option>)}
          </select>
          {tipo === "chamado" && equip && (
            <select className={`${campo} !h-9 !w-auto max-w-[280px]`} value="" onChange={e => { const c = chamados.find(x => String(x.id) === e.target.value); if (c) add({ entidade: "chamado", ref: String(c.id) }, c.nome); }}>
              <option value="">{chamados.length ? "Ligar ao chamado…" : "Sem chamados"}</option>
              {chamados.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------- Ficha ----------------

function CamposFicha({ f, set, categorias, config, nomes, travados, semTitulo = false }: {
  f: Ficha; set: (f: Ficha) => void; categorias: Categoria[]; config: ConfigDocumentos; nomes: Record<string, string>; travados?: Vinculo[]; semTitulo?: boolean
}) {
  const [tag, setTag] = useState("");
  const cat = categorias.find(c => c.id === f.categoriaId);
  const p = <K extends keyof Ficha>(k: K, v: Ficha[K]) => set({ ...f, [k]: v });
  const addTag = () => { const t = tag.trim().toLowerCase().slice(0, 40); if (t && !f.tags.includes(t) && f.tags.length < 20) p("tags", [...f.tags, t]); setTag(""); };
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {!semTitulo && <Rotulo texto="Título *" className="sm:col-span-2"><input className={campo} value={f.titulo} onChange={e => p("titulo", e.target.value)} maxLength={200} placeholder="Ex.: NF 1234 — tomógrafo" /></Rotulo>}
      <Rotulo texto="Categoria">
        <select className={campo} value={f.categoriaId ?? ""} onChange={e => p("categoriaId", e.target.value ? Number(e.target.value) : null)}>
          <option value="">Sem categoria</option>
          {categorias.filter(c => c.ativo || c.id === f.categoriaId).map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select>
      </Rotulo>
      <Rotulo texto="Número (NF, contrato, OS…)"><input className={campo} value={f.numero ?? ""} onChange={e => p("numero", e.target.value || null)} maxLength={80} /></Rotulo>
      <Rotulo texto="Fornecedor / empresa"><input className={campo} value={f.fornecedor ?? ""} onChange={e => p("fornecedor", e.target.value || null)} maxLength={200} /></Rotulo>
      <Rotulo texto="Valor (R$)"><input className={campo} inputMode="decimal" value={f.valor ?? ""} onChange={e => { const v = e.target.value.replace(",", "."); p("valor", v === "" || Number.isNaN(Number(v)) ? null : Number(v)); }} placeholder="0,00" /></Rotulo>
      <Rotulo texto="Data do documento"><input type="date" className={campo} value={f.dataDocumento ?? ""} onChange={e => p("dataDocumento", e.target.value || null)} /></Rotulo>
      <Rotulo texto={cat?.exigeValidade ? "Validade / vencimento *" : "Validade / vencimento"}><input type="date" className={campo} value={f.validade ?? ""} onChange={e => p("validade", e.target.value || null)} /></Rotulo>
      <Rotulo texto="Descrição" className="sm:col-span-2"><textarea className={`${campo} !h-20 py-2`} value={f.descricao ?? ""} onChange={e => p("descricao", e.target.value || null)} maxLength={4000} /></Rotulo>
      <div className="sm:col-span-2">
        <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-500">Etiquetas</span>
        <div className="flex flex-wrap items-center gap-2">
          {f.tags.map(t => <span key={t} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700"><Tag size={11} />{t}<button type="button" onClick={() => p("tags", f.tags.filter(x => x !== t))} aria-label={`Tirar ${t}`}><X size={11} /></button></span>)}
          <input className={`${campo} !h-8 !w-44`} value={tag} onChange={e => setTag(e.target.value)} onKeyDown={e => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addTag(); } }} onBlur={addTag} placeholder="Digite e Enter" maxLength={40} />
        </div>
      </div>
      <div className="sm:col-span-2">
        <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-500">Ligado a</span>
        <SeletorVinculos valor={f.vinculos} onChange={v => p("vinculos", v)} nomes={nomes} travados={travados} />
        {!config.pode.gerirTodos && <p className="mt-1 text-xs text-slate-500">Com a permissão de equipamentos, o documento precisa estar ligado a um equipamento ou chamado.</p>}
      </div>
      {config.pode.gerirTodos && (
        <label className="flex cursor-pointer items-start gap-2 rounded-xl bg-slate-50 p-3 text-sm sm:col-span-2">
          <input type="checkbox" checked={f.sigiloso} onChange={e => p("sigiloso", e.target.checked)} className="mt-0.5" />
          <span><b className="flex items-center gap-1 text-slate-800"><Lock size={13} />Sigiloso</b><span className="text-slate-500">Só quem gerencia documentos vê (ex.: contratos com valores, documentos de pessoal).</span></span>
        </label>
      )}
    </div>
  );
}

// ---------------- Envio ----------------

type ItemEnvio = { arquivo: File; titulo: string; etapa: EtapaEnvio | "fila" | "ok" | "erro" | "cancelado"; progresso: number; erro?: string; documento?: Documento };
const ROTULO_ETAPA: Record<ItemEnvio["etapa"], string> = { fila: "Na fila", hash: "Preparando…", reservando: "Reservando…", enviando: "Enviando", conferindo: "Conferindo…", ok: "Enviado", erro: "Erro", cancelado: "Cancelado" };

export function ModalEnvio({ config, vinculos = [], categoriaPadrao, onFechar, onEnviados, documentoId }: {
  config: ConfigDocumentos; vinculos?: Vinculo[]; categoriaPadrao?: number | null; onFechar: () => void; onEnviados: (docs: Documento[]) => void
  /** Nova versão de um documento existente (um arquivo só, sem ficha). */ documentoId?: number
}) {
  const [itens, setItens] = useState<ItemEnvio[]>([]);
  const [ficha, setFicha] = useState<Ficha>(() => ({ ...fichaVazia(vinculos), categoriaId: categoriaPadrao ?? null }));
  const [comentario, setComentario] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [arrastando, setArrastando] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);
  const cancelar = useRef<AbortController | null>(null);
  const novaVersao = documentoId !== undefined;

  const adicionar = (lista: FileList | File[]) => {
    const novos = [...lista].map(a => ({ arquivo: a, titulo: tituloDoArquivo(a.name), etapa: "fila" as const, progresso: 0, ...(a.size > config.tamanhoMaximo ? { etapa: "erro" as const, erro: `Passa do limite de ${formatarBytes(config.tamanhoMaximo)}.` } : {}) }));
    setItens(x => (novaVersao ? novos.slice(0, 1) : [...x, ...novos].slice(0, 30)));
  };
  const atualizar = (i: number, d: Partial<ItemEnvio>) => setItens(x => x.map((it, j) => (j === i ? { ...it, ...d } : it)));

  async function enviarTodos() {
    setErro("");
    const cat = config.categorias.find(c => c.id === ficha.categoriaId);
    if (!novaVersao && cat?.exigeValidade && !ficha.validade) { setErro(`Informe a validade: a categoria "${cat.nome}" exige.`); return; }
    if (!novaVersao && !config.pode.gerirTodos && !ficha.vinculos.length) { setErro("Ligue o documento a um equipamento ou chamado."); return; }
    setEnviando(true);
    const ctrl = new AbortController(); cancelar.current = ctrl;
    const feitos: Documento[] = [];
    for (let i = 0; i < itens.length; i++) {
      const it = itens[i];
      if (it.etapa !== "fila" && it.etapa !== "erro") continue;
      if (it.arquivo.size > config.tamanhoMaximo) continue;
      if (!novaVersao && it.titulo.trim().length < 2) { atualizar(i, { etapa: "erro", erro: "Dê um título." }); continue; }
      try {
        const r = await enviarDocumento(it.arquivo, novaVersao ? { documentoId: documentoId!, comentario: comentario || null } : { ficha: { ...ficha, titulo: it.titulo.trim() } }, {
          onEtapa: e => atualizar(i, { etapa: e, erro: undefined }), onProgresso: p => atualizar(i, { progresso: p }), sinal: ctrl.signal,
          aoDuplicado: docs => window.confirm(`"${it.arquivo.name}" já está guardado em: ${docs.map(d => d.titulo).join(", ")}.\n\nEnviar mesmo assim?`),
        });
        if (!r) { atualizar(i, { etapa: "cancelado" }); continue; }
        atualizar(i, { etapa: "ok", progresso: 100, documento: r.documento }); feitos.push(r.documento);
      } catch (e) {
        atualizar(i, { etapa: ctrl.signal.aborted ? "cancelado" : "erro", erro: msg(e) });
        if (ctrl.signal.aborted) break;
      }
    }
    setEnviando(false); cancelar.current = null;
    if (feitos.length) onEnviados(feitos);
  }
  const pendentes = itens.filter(i => i.etapa === "fila" || (i.etapa === "erro" && i.arquivo.size <= config.tamanhoMaximo)).length;
  const terminou = itens.length > 0 && itens.every(i => i.etapa === "ok" || i.etapa === "cancelado");

  return (
    <Modal titulo={novaVersao ? "Enviar nova versão" : "Enviar documentos"} onFechar={() => { if (!enviando) onFechar(); }}>
      {!config.armazenamento ? <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">O armazenamento (Backblaze B2) não está configurado no servidor.</p> : (
        <div className="mt-5 space-y-5">
          <div onDragOver={e => { e.preventDefault(); setArrastando(true); }} onDragLeave={() => setArrastando(false)} onDrop={e => { e.preventDefault(); setArrastando(false); if (!enviando) adicionar(e.dataTransfer.files); }}
            onClick={() => !enviando && entrada.current?.click()}
            className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-6 text-center transition ${arrastando ? "border-blue-400 bg-blue-50" : "border-slate-200 hover:border-blue-300 hover:bg-slate-50"}`}>
            <Upload size={26} className="text-blue-600" />
            <p className="text-sm font-semibold text-slate-700">{novaVersao ? "Arraste o arquivo ou clique para escolher" : "Arraste os arquivos ou clique para escolher (até 30 por vez)"}</p>
            <p className="text-xs text-slate-500">PDF, imagens, Word, Excel, XML de nota, TXT/CSV ou ZIP · até {formatarBytes(config.tamanhoMaximo)} cada</p>
            <input ref={entrada} type="file" multiple={!novaVersao} accept={extensoesAceitas(config.tiposAceitos)} className="hidden" onChange={e => { if (e.target.files) adicionar(e.target.files); e.target.value = ""; }} />
          </div>

          {itens.length > 0 && (
            <ul className="space-y-2">
              {itens.map((it, i) => (
                <li key={`${it.arquivo.name}-${i}`} className="rounded-2xl border border-slate-100 p-3">
                  <div className="flex items-center gap-3">
                    <FileText size={18} className="shrink-0 text-slate-400" />
                    <div className="min-w-0 flex-1">
                      {novaVersao ? <p className="truncate text-sm font-semibold">{it.arquivo.name}</p>
                        : <input className={`${campo} !h-9`} value={it.titulo} disabled={enviando || it.etapa === "ok"} onChange={e => atualizar(i, { titulo: e.target.value })} aria-label="Título" maxLength={200} />}
                      <p className="mt-0.5 truncate text-xs text-slate-500">{it.arquivo.name} · {formatarBytes(it.arquivo.size)}</p>
                    </div>
                    <span className={`shrink-0 text-xs font-bold ${it.etapa === "ok" ? "text-emerald-700" : it.etapa === "erro" ? "text-red-600" : "text-slate-500"}`}>
                      {it.etapa === "ok" ? <CheckCircle2 size={16} className="inline" /> : null} {ROTULO_ETAPA[it.etapa]}{it.etapa === "enviando" ? ` ${it.progresso}%` : ""}
                    </span>
                    {!enviando && it.etapa !== "ok" && <button type="button" onClick={() => setItens(x => x.filter((_, j) => j !== i))} aria-label="Tirar da lista" className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"><X size={16} /></button>}
                  </div>
                  {(it.etapa === "enviando" || it.etapa === "conferindo") && <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-blue-600 transition-all" style={{ width: `${it.progresso}%` }} /></div>}
                  {it.erro && <p className="mt-1 text-xs font-semibold text-red-600">{it.erro}</p>}
                </li>
              ))}
            </ul>
          )}

          {novaVersao
            ? <Rotulo texto="O que mudou nesta versão"><input className={campo} value={comentario} onChange={e => setComentario(e.target.value)} maxLength={500} placeholder="Ex.: contrato renovado para 2027" /></Rotulo>
            : <div className="rounded-2xl bg-slate-50 p-4"><p className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">Ficha (vale para todos os arquivos desta vez)</p>
              <CamposFicha f={ficha} set={setFicha} categorias={config.categorias} config={config} nomes={{}} travados={vinculos} semTitulo /></div>}

          {erro && <p className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700">{erro}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            {enviando ? <button type="button" onClick={() => cancelar.current?.abort()} className="h-11 rounded-xl border border-slate-200 px-4 font-semibold text-slate-700 hover:bg-slate-50">Cancelar envio</button>
              : <button type="button" onClick={onFechar} className="h-11 rounded-xl border border-slate-200 px-4 font-semibold text-slate-700 hover:bg-slate-50">{terminou ? "Fechar" : "Cancelar"}</button>}
            {!terminou && <button type="button" onClick={() => void enviarTodos()} disabled={enviando || !pendentes} className="flex h-11 items-center gap-2 rounded-xl bg-blue-600 px-5 font-bold text-white hover:bg-blue-700 disabled:opacity-50">
              {enviando ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />}{enviando ? "Enviando…" : `Enviar ${pendentes || ""}`}</button>}
          </div>
          <p className="text-xs text-slate-400">O arquivo vai direto para o armazenamento na nuvem (Backblaze B2); o servidor da clínica guarda só a ficha.</p>
        </div>
      )}
    </Modal>
  );
}

// ---------------- Detalhe ----------------

export function GavetaDocumento({ id, config, onFechar, onMudou }: { id: number; config: ConfigDocumentos; onFechar: () => void; onMudou: () => void }) {
  const [dados, setDados] = useState<{ documento: Documento; versoes: Versao[]; eventos: Evento[]; nomes: Record<string, string>; pode: { gerir: boolean } } | null>(null);
  const [erro, setErro] = useState("");
  const [editando, setEditando] = useState<Ficha | null>(null);
  const [novaVersao, setNovaVersao] = useState(false);
  const [aba, setAba] = useState<"versoes" | "historico">("versoes");
  const [ocupado, setOcupado] = useState(false);
  const carregar = useCallback(() => { api.get<NonNullable<typeof dados>>(urlDocs(`/${id}`)).then(d => { setDados(d); setErro(""); }).catch(e => setErro(msg(e))); }, [id]);
  useEffect(() => { carregar(); }, [carregar]);
  const d = dados?.documento;
  const agir = async (f: () => Promise<unknown>, depois?: () => void) => {
    setOcupado(true); setErro("");
    try { await f(); carregar(); onMudou(); depois?.(); } catch (e) { setErro(msg(e)); } finally { setOcupado(false); }
  };
  const abrir = (modo: "ver" | "baixar", versaoId?: number) => abrirDocumento(id, modo, versaoId).then(carregar).catch(e => setErro(msg(e)));

  return (
    <Modal titulo={d ? d.titulo : "Documento"} onFechar={onFechar} largura="max-w-4xl">
      {erro && <p className="mt-3 rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700">{erro}</p>}
      {!dados ? !erro && <p className="mt-6 flex items-center gap-2 text-sm text-slate-500"><Loader2 size={16} className="animate-spin" />Carregando…</p> : d && (
        <div className="mt-4 space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            {d.categoria && <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-bold text-blue-800">{d.categoria}</span>}
            {d.sigiloso && <span className="inline-flex items-center gap-1 rounded-full bg-slate-800 px-2.5 py-1 text-xs font-bold text-white"><Lock size={11} />Sigiloso</span>}
            <SeloValidade validade={d.validade} />
            {d.excluidoEm && <span className="rounded-full bg-red-50 px-2.5 py-1 text-xs font-bold text-red-700">Na lixeira desde {dataHoraBr(d.excluidoEm)}</span>}
          </div>

          <div className="flex flex-wrap gap-2">
            <button onClick={() => void abrir("ver")} className="flex h-10 items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-bold text-white hover:bg-blue-700"><Eye size={16} />Ver</button>
            <button onClick={() => void abrir("baixar")} className="flex h-10 items-center gap-2 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"><Download size={16} />Baixar</button>
            {dados.pode.gerir && !d.excluidoEm && <>
              <button onClick={() => setEditando(fichaDe(d))} className="flex h-10 items-center gap-2 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"><Pencil size={16} />Editar ficha</button>
              <button onClick={() => setNovaVersao(true)} className="flex h-10 items-center gap-2 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"><Upload size={16} />Nova versão</button>
              <button disabled={ocupado} onClick={() => { if (window.confirm("Mandar este documento para a lixeira? Dá para restaurar depois.")) void agir(() => api.del(urlDocs(`/${id}`))); }} className="flex h-10 items-center gap-2 rounded-xl border border-red-200 px-4 text-sm font-semibold text-red-700 hover:bg-red-50"><Archive size={16} />Lixeira</button>
            </>}
            {dados.pode.gerir && d.excluidoEm && <button disabled={ocupado} onClick={() => void agir(() => api.post(urlDocs(`/${id}/restaurar`)))} className="flex h-10 items-center gap-2 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"><ArchiveRestore size={16} />Restaurar</button>}
            {config.pode.gerirTodos && d.excluidoEm && <button disabled={ocupado} onClick={() => { if (window.confirm(`Excluir DEFINITIVAMENTE "${d.titulo}" e as ${d.versoes} versão(ões) do armazenamento? Não dá para desfazer.`)) void agir(() => api.del(urlDocs(`/${id}/definitivo`)), onFechar); }} className="flex h-10 items-center gap-2 rounded-xl bg-red-600 px-4 text-sm font-bold text-white hover:bg-red-700"><Trash2 size={16} />Excluir definitivamente</button>}
          </div>
          <p className="text-xs text-slate-400">Ver e baixar usam um link que vale {config.minutosLink} minutos, direto do armazenamento. Cada acesso fica no histórico.</p>

          {editando ? (
            <div className="rounded-2xl border border-slate-200 p-4">
              <CamposFicha f={editando} set={setEditando} categorias={config.categorias} config={config} nomes={dados.nomes} />
              <div className="mt-4 flex justify-end gap-2">
                <button onClick={() => setEditando(null)} className="h-10 rounded-xl border border-slate-200 px-4 font-semibold text-slate-700 hover:bg-slate-50">Cancelar</button>
                <button disabled={ocupado} onClick={() => void agir(() => api.put(urlDocs(`/${id}`), editando), () => setEditando(null))} className="h-10 rounded-xl bg-blue-600 px-5 font-bold text-white hover:bg-blue-700 disabled:opacity-50">Salvar</button>
              </div>
            </div>
          ) : (
            <dl className="grid gap-x-6 gap-y-3 rounded-2xl bg-slate-50 p-4 text-sm sm:grid-cols-3">
              {([["Número", d.numero], ["Fornecedor", d.fornecedor], ["Valor", d.valor === null ? null : d.valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })],
                ["Data do documento", d.dataDocumento ? dataBr(d.dataDocumento) : null], ["Validade", d.validade ? dataBr(d.validade) : null],
                ["Arquivo atual", d.versaoAtual ? `${d.versaoAtual.nomeArquivo} · ${formatarBytes(d.versaoAtual.tamanho)}` : null]] as Array<[string, string | null]>).map(([k, v]) => (
                <div key={k}><dt className="text-xs font-bold uppercase tracking-wider text-slate-400">{k}</dt><dd className="mt-0.5 break-words font-semibold text-slate-800">{v ?? "—"}</dd></div>
              ))}
              {d.descricao && <div className="sm:col-span-3"><dt className="text-xs font-bold uppercase tracking-wider text-slate-400">Descrição</dt><dd className="mt-0.5 whitespace-pre-line text-slate-700">{d.descricao}</dd></div>}
              <div className="sm:col-span-3"><dt className="text-xs font-bold uppercase tracking-wider text-slate-400">Ligado a</dt><dd className="mt-1 flex flex-wrap gap-2">
                {d.vinculos.length ? d.vinculos.map(v => <span key={chaveVinculo(v)} className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-800"><Link2 size={12} />{ROTULO_ENTIDADE[v.entidade]}: {dados.nomes[chaveVinculo(v)] ?? v.ref}</span>) : <span className="text-slate-400">—</span>}
              </dd></div>
              {d.tags.length > 0 && <div className="sm:col-span-3"><dt className="text-xs font-bold uppercase tracking-wider text-slate-400">Etiquetas</dt><dd className="mt-1 flex flex-wrap gap-1">{d.tags.map(t => <span key={t} className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-slate-600">{t}</span>)}</dd></div>}
              <div className="text-xs text-slate-400 sm:col-span-3">Criado por {d.criadoPor} em {dataHoraBr(d.criadoEm)} · alterado por {d.atualizadoPor} em {dataHoraBr(d.atualizadoEm)}</div>
            </dl>
          )}

          <div>
            <div className="mb-3 flex gap-2">
              {([["versoes", `Versões (${dados.versoes.length})`, FolderOpen], ["historico", "Histórico", History]] as const).map(([k, rot, Ic]) => (
                <button key={k} onClick={() => setAba(k)} className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-bold ${aba === k ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}><Ic size={14} />{rot}</button>
              ))}
            </div>
            {aba === "versoes" ? (
              <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-100">
                {dados.versoes.map(v => (
                  <li key={v.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                    <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-600">v{v.numero}</span>
                    <div className="min-w-0 flex-1"><p className="truncate font-semibold text-slate-800">{v.nomeArquivo}</p><p className="text-xs text-slate-500">{formatarBytes(v.tamanho)} · {v.enviadoPor} · {dataHoraBr(v.enviadoEm)}{v.comentario ? ` · ${v.comentario}` : ""}</p></div>
                    {d.versaoAtual?.id === v.id ? <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-700">Atual</span>
                      : dados.pode.gerir && !d.excluidoEm && <button disabled={ocupado} onClick={() => void agir(() => api.post(urlDocs(`/${id}/versao-atual`), { versaoId: v.id }))} className="rounded-lg px-2 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50">Tornar atual</button>}
                    <button onClick={() => void abrir("ver", v.id)} aria-label="Ver versão" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"><Eye size={15} /></button>
                    <button onClick={() => void abrir("baixar", v.id)} aria-label="Baixar versão" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"><Download size={15} /></button>
                  </li>
                ))}
              </ul>
            ) : (
              <ul className="max-h-[320px] space-y-1 overflow-y-auto rounded-2xl border border-slate-100 p-3 text-sm">
                {dados.eventos.map(e => <li key={e.id} className="flex flex-wrap gap-x-2 text-slate-700"><span className="tabular-nums text-slate-400">{dataHoraBr(e.em)}</span><b>{e.por}</b><span>{ROTULO_EVENTO[e.tipo] ?? e.tipo}{e.versao ? ` (v${e.versao})` : ""}</span></li>)}
                {!dados.eventos.length && <li className="text-slate-400">Sem registros.</li>}
              </ul>
            )}
          </div>
        </div>
      )}
      {novaVersao && d && <ModalEnvio config={config} documentoId={d.id} onFechar={() => setNovaVersao(false)} onEnviados={() => { setNovaVersao(false); carregar(); onMudou(); }} />}
    </Modal>
  );
}

// ---------------- Lista ----------------

function LinhaDocumento({ d, nomes, onAbrir }: { d: Documento; nomes: Record<string, string>; onAbrir: () => void }) {
  return (
    <tr onClick={onAbrir} className="cursor-pointer border-t border-slate-100 align-top hover:bg-slate-50">
      <td className="px-3 py-3">
        <p className="flex items-center gap-1.5 font-semibold text-slate-900">{d.sigiloso && <Lock size={13} className="shrink-0 text-slate-500" />}{d.titulo}</p>
        <p className="mt-0.5 truncate text-xs text-slate-500">{d.versaoAtual?.nomeArquivo} · {formatarBytes(d.versaoAtual?.tamanho ?? 0)}{d.versoes > 1 ? ` · ${d.versoes} versões` : ""}</p>
        {d.tags.length > 0 && <p className="mt-1 flex flex-wrap gap-1">{d.tags.slice(0, 4).map(t => <span key={t} className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600">{t}</span>)}</p>}
      </td>
      <td className="px-3 py-3 text-sm text-slate-700">{d.categoria ?? "—"}{d.numero && <span className="block text-xs text-slate-500">nº {d.numero}</span>}</td>
      <td className="max-w-[260px] px-3 py-3 text-xs text-slate-600">{d.vinculos.slice(0, 3).map(v => <span key={chaveVinculo(v)} className="block truncate">{ROTULO_ENTIDADE[v.entidade]}: {nomes[chaveVinculo(v)] ?? v.ref}</span>)}{d.vinculos.length > 3 && <span className="text-slate-400">+{d.vinculos.length - 3}</span>}{!d.vinculos.length && "—"}</td>
      <td className="px-3 py-3"><SeloValidade validade={d.validade} /></td>
      <td className="whitespace-nowrap px-3 py-3 text-xs text-slate-500">{dataHoraBr(d.atualizadoEm)}<span className="block">{d.atualizadoPor}</span></td>
    </tr>
  );
}

type Filtros = { busca: string; categoria: string; validade: string; entidade: string; lixeira: boolean; pagina: number };

/** Tela completa. escopoEquipamentos = mesma tela, só com os documentos de equipamentos e chamados. */
export function GerenciadorDocumentos({ escopoEquipamentos = false }: { escopoEquipamentos?: boolean }) {
  const { config, erro: erroConfig, recarregar } = useConfigDocumentos();
  const [f, setF] = useState<Filtros>({ busca: "", categoria: "", validade: "", entidade: "", lixeira: false, pagina: 1 });
  const [busca, setBusca] = useState("");
  const [lista, setLista] = useState<{ documentos: Documento[]; total: number; nomes: Record<string, string>; porPagina: number } | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [aberto, setAberto] = useState<number | null>(null);
  const [enviar, setEnviar] = useState(false);
  const [categorias, setCategorias] = useState(false);
  const [versao, setVersao] = useState(0);

  useEffect(() => { const t = setTimeout(() => setF(x => (x.busca === busca ? x : { ...x, busca, pagina: 1 })), 350); return () => clearTimeout(t); }, [busca]);
  useEffect(() => {
    if (!config?.pode.ver) return;
    let vivo = true; setCarregando(true);
    const qs = new URLSearchParams({ pagina: String(f.pagina), porPagina: "50", ...(f.busca ? { busca: f.busca } : {}), ...(f.categoria ? { categoria: f.categoria } : {}),
      ...(f.validade ? { validade: f.validade } : {}), ...(f.entidade ? { entidade: f.entidade } : {}), ...(f.lixeira ? { lixeira: "1" } : {}), ...(escopoEquipamentos ? { escopo: "equipamentos" } : {}) });
    api.get<NonNullable<typeof lista>>(`${urlDocs()}?${qs}`).then(r => { if (vivo) { setLista(r); setErro(""); } }).catch(e => { if (vivo) setErro(msg(e)); }).finally(() => { if (vivo) setCarregando(false); });
    return () => { vivo = false; };
  }, [config, f, versao, escopoEquipamentos]);
  const mudou = () => { setVersao(v => v + 1); recarregar(); };
  const paginas = lista ? Math.max(1, Math.ceil(lista.total / lista.porPagina)) : 1;
  const set = (d: Partial<Filtros>) => setF(x => ({ ...x, ...d, pagina: d.pagina ?? 1 }));

  if (erroConfig) return <p className="rounded-2xl bg-red-50 p-4 text-sm font-semibold text-red-700">{erroConfig}</p>;
  if (!config) return <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 size={16} className="animate-spin" />Carregando…</p>;
  const r = config.resumo;
  return (
    <div className="space-y-6">
      {!config.armazenamento && <p className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><AlertTriangle size={18} className="shrink-0" />O armazenamento (Backblaze B2) ainda não está configurado no servidor: dá para ver a lista, mas não enviar nem abrir arquivos. Variáveis B2_ENDPOINT, B2_BUCKET, B2_KEY_ID e B2_APP_KEY no back.</p>}
      {r && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Kpi titulo="Documentos" valor={r.total.toLocaleString("pt-BR")} icone={FileText} variacao={null} selo={!config.pode.verTodos ? "de equipamentos" : "todos os documentos"} detalhe="fora os da lixeira" destaque={COR.primaria} />
          <Kpi titulo="Espaço usado" valor={formatarBytes(r.bytes)} icone={FolderOpen} variacao={null} selo="na nuvem" detalhe="versão atual de cada documento (Backblaze B2)" destaque={COR.secundaria} />
          <button className="text-left" onClick={() => set({ validade: "vencendo", lixeira: false })}><Kpi titulo="Vencem em 30 dias" valor={r.vencendo.toLocaleString("pt-BR")} icone={CalendarClock} variacao={null} selo="clique para ver" detalhe="contratos, alvarás, certificados…" destaque={COR.atencao} /></button>
          <button className="text-left" onClick={() => set({ validade: "vencidos", lixeira: false })}><Kpi titulo="Vencidos" valor={r.vencidos.toLocaleString("pt-BR")} icone={AlertTriangle} variacao={null} selo="clique para ver" detalhe="validade já passou" destaque={COR.critico} /></button>
        </div>
      )}

      <section className="flex flex-wrap items-center gap-2 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
        <label className="flex h-10 min-w-[240px] flex-1 items-center gap-2 rounded-xl border border-slate-200 px-3 text-sm">
          <Search size={16} className="text-slate-400" /><input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar título, número, fornecedor, etiqueta ou nome do arquivo" className="w-full bg-transparent outline-none" />
        </label>
        <select className={`${campo} !h-10 !w-auto`} value={f.categoria} onChange={e => set({ categoria: e.target.value })}>
          <option value="">Todas as categorias</option>{config.categorias.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select>
        <select className={`${campo} !h-10 !w-auto`} value={f.validade} onChange={e => set({ validade: e.target.value })}>
          <option value="">Qualquer validade</option><option value="vencendo">Vencem em 30 dias</option><option value="vencidos">Vencidos</option><option value="com_validade">Com validade</option>
        </select>
        {!escopoEquipamentos && config.pode.verTodos && (
          <select className={`${campo} !h-10 !w-auto`} value={f.entidade} onChange={e => set({ entidade: e.target.value })}>
            <option value="">Qualquer vínculo</option><option value="equipamento">Ligados a equipamentos</option><option value="chamado">Ligados a chamados</option>
          </select>
        )}
        {config.pode.gerir && <button onClick={() => set({ lixeira: !f.lixeira })} className={`flex h-10 items-center gap-2 rounded-xl border px-3 text-sm font-semibold ${f.lixeira ? "border-red-200 bg-red-50 text-red-700" : "border-slate-200 text-slate-700 hover:bg-slate-50"}`}><Archive size={15} />Lixeira</button>}
        <button onClick={() => setVersao(v => v + 1)} disabled={carregando} className="flex h-10 items-center gap-2 rounded-xl border border-slate-200 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"><RefreshCw size={15} className={carregando ? "animate-spin" : ""} /></button>
        {config.pode.gerirTodos && !escopoEquipamentos && <button onClick={() => setCategorias(true)} className="flex h-10 items-center gap-2 rounded-xl border border-slate-200 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"><Settings2 size={15} />Categorias</button>}
        {config.pode.gerir && <button onClick={() => setEnviar(true)} disabled={!config.armazenamento} className="flex h-10 items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-50"><Plus size={16} />Enviar documentos</button>}
      </section>

      {erro && <p className="rounded-2xl bg-red-50 p-4 text-sm font-semibold text-red-700">{erro}</p>}
      <div className="overflow-x-auto rounded-3xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase tracking-wider text-slate-500"><tr>
            <th className="px-3 py-3">Documento</th><th className="px-3 py-3">Categoria</th><th className="px-3 py-3">Ligado a</th><th className="px-3 py-3">Validade</th><th className="px-3 py-3">Atualizado</th>
          </tr></thead>
          <tbody>{lista?.documentos.map(d => <LinhaDocumento key={d.id} d={d} nomes={lista.nomes} onAbrir={() => setAberto(d.id)} />)}</tbody>
        </table>
        {lista && !lista.documentos.length && <p className="p-8 text-center text-sm text-slate-400">{f.lixeira ? "A lixeira está vazia." : "Nenhum documento encontrado."}</p>}
        {!lista && carregando && <p className="p-8 text-center text-sm text-slate-400">Carregando…</p>}
      </div>
      {lista && lista.total > lista.porPagina && (
        <div className="flex items-center justify-end gap-2 text-sm">
          <span className="text-slate-500">{lista.total.toLocaleString("pt-BR")} documentos · página {f.pagina} de {paginas}</span>
          <button disabled={f.pagina <= 1} onClick={() => set({ pagina: f.pagina - 1 })} className="rounded-lg border border-slate-200 p-1.5 disabled:opacity-40" aria-label="Página anterior"><ChevronLeft size={16} /></button>
          <button disabled={f.pagina >= paginas} onClick={() => set({ pagina: f.pagina + 1 })} className="rounded-lg border border-slate-200 p-1.5 disabled:opacity-40" aria-label="Próxima página"><ChevronRight size={16} /></button>
        </div>
      )}

      {aberto !== null && <GavetaDocumento id={aberto} config={config} onFechar={() => setAberto(null)} onMudou={mudou} />}
      {enviar && <ModalEnvio config={config} onFechar={() => setEnviar(false)} onEnviados={() => mudou()} />}
      {categorias && <ModalCategorias categorias={config.categorias} onFechar={() => setCategorias(false)} onMudou={recarregar} />}
    </div>
  );
}

function ModalCategorias({ categorias, onFechar, onMudou }: { categorias: Categoria[]; onFechar: () => void; onMudou: () => void }) {
  const [lista, setLista] = useState(categorias);
  const [nova, setNova] = useState("");
  const [erro, setErro] = useState("");
  const salvar = async (c: Categoria | null, dados: Omit<Categoria, "id">) => {
    setErro("");
    try { const r = c ? await api.put<{ categorias: Categoria[] }>(urlDocs(`/categorias/${c.id}`), dados) : await api.post<{ categorias: Categoria[] }>(urlDocs("/categorias"), dados); setLista(r.categorias); onMudou(); return true; }
    catch (e) { setErro(msg(e)); return false; }
  };
  return (
    <Modal titulo="Categorias de documentos" onFechar={onFechar} largura="max-w-2xl">
      <p className="mt-2 text-sm text-slate-500">Desativar esconde a categoria nos envios novos; os documentos dela continuam.</p>
      <ul className="mt-4 divide-y divide-slate-100 rounded-2xl border border-slate-100">
        {lista.map(c => (
          <li key={c.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm">
            <span className={`flex-1 font-semibold ${c.ativo ? "text-slate-800" : "text-slate-400 line-through"}`}>{c.nome}</span>
            <label className="flex items-center gap-1.5 text-xs text-slate-600"><input type="checkbox" checked={c.exigeValidade} onChange={e => void salvar(c, { ...c, exigeValidade: e.target.checked })} />Exige validade</label>
            <label className="flex items-center gap-1.5 text-xs text-slate-600"><input type="checkbox" checked={c.ativo} onChange={e => void salvar(c, { ...c, ativo: e.target.checked })} />Ativa</label>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex gap-2">
        <input className={campo} value={nova} onChange={e => setNova(e.target.value)} placeholder="Nova categoria (ex.: Apólice de seguro)" maxLength={80} />
        <button onClick={() => void salvar(null, { nome: nova.trim(), descricao: null, exigeValidade: false, ativo: true, ordem: (lista.at(-1)?.ordem ?? 0) + 10 }).then(ok => { if (ok) setNova(""); })} disabled={nova.trim().length < 2} className="h-11 shrink-0 rounded-xl bg-blue-600 px-4 font-bold text-white hover:bg-blue-700 disabled:opacity-50">Adicionar</button>
      </div>
      {erro && <p className="mt-3 rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700">{erro}</p>}
    </Modal>
  );
}

// ---------------- Painel compacto (dentro do equipamento / chamado) ----------------

/** Documentos ligados a um equipamento ou chamado, com envio já ligado a ele. */
export function PainelDocumentos({ vinculo, titulo = "Documentos", categoriaPadrao, versao = 0 }: { vinculo: Vinculo; titulo?: string; categoriaPadrao?: string; versao?: number }) {
  const { config } = useConfigDocumentos();
  const [lista, setLista] = useState<Documento[] | null>(null);
  const [erro, setErro] = useState("");
  const [aberto, setAberto] = useState<number | null>(null);
  const [enviar, setEnviar] = useState(false);
  const [recarga, setRecarga] = useState(0);
  useEffect(() => {
    if (!config?.pode.ver) return;
    api.get<{ documentos: Documento[] }>(`${urlDocs()}?entidade=${vinculo.entidade}&ref=${vinculo.ref}&porPagina=100`).then(r => { setLista(r.documentos); setErro(""); }).catch(e => setErro(msg(e)));
  }, [config, vinculo.entidade, vinculo.ref, recarga, versao]);
  const categoriaId = useMemo(() => config?.categorias.find(c => c.nome === categoriaPadrao)?.id ?? null, [config, categoriaPadrao]);
  if (!config?.pode.ver) return null;
  return (
    <div className="rounded-2xl border border-slate-200 p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-sm font-bold text-slate-800"><FolderOpen size={16} className="text-blue-600" />{titulo}{lista ? ` (${lista.length})` : ""}</h3>
        {config.pode.gerir && config.armazenamento && <button type="button" onClick={() => setEnviar(true)} className="flex h-8 items-center gap-1.5 rounded-lg bg-blue-50 px-3 text-xs font-bold text-blue-700 hover:bg-blue-100"><Upload size={13} />Anexar</button>}
      </div>
      {erro && <p className="mt-2 text-xs font-semibold text-red-600">{erro}</p>}
      <ul className="mt-2 divide-y divide-slate-100">
        {lista?.map(d => (
          <li key={d.id} className="flex items-center gap-2 py-2 text-sm">
            <FileText size={15} className="shrink-0 text-slate-400" />
            <button type="button" onClick={() => setAberto(d.id)} className="min-w-0 flex-1 truncate text-left font-semibold text-slate-800 hover:text-blue-700">{d.titulo}</button>
            {d.categoria && <span className="hidden shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 sm:inline">{d.categoria}</span>}
            <SeloValidade validade={d.validade} />
            <button type="button" onClick={() => void abrirDocumento(d.id, "ver").catch(e => setErro(msg(e)))} aria-label="Ver" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"><Eye size={15} /></button>
          </li>
        ))}
        {lista && !lista.length && <li className="py-2 text-xs text-slate-400">Nenhum documento ligado.{config.pode.gerir ? " Anexe nota fiscal, contrato, OS, manual…" : ""}</li>}
      </ul>
      {aberto !== null && <GavetaDocumento id={aberto} config={config} onFechar={() => setAberto(null)} onMudou={() => setRecarga(x => x + 1)} />}
      {enviar && <ModalEnvio config={config} vinculos={[vinculo]} categoriaPadrao={categoriaId} onFechar={() => setEnviar(false)} onEnviados={() => { setEnviar(false); setRecarga(x => x + 1); }} />}
    </div>
  );
}
