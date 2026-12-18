"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FileScan, MonitorCog, Network, Pencil, Plus, RefreshCw, Search, Siren, Trash2, X, Zap } from "lucide-react";
import Pictograma from "@/components/equipamentos/Pictograma";
import { ResultadoTesteView, Rotulo, SeloSituacao, arquivoBase64, campo, enviar, usePermissaoEquipamentos } from "@/components/equipamentos/comum";
import { AvisoCarregando } from "@/components/dashboard/carregando";
import { PainelDocumentos } from "@/components/documentos/Documentos";
import { ORDEM_TIPOS, SITUACAO, TIPOS, tipoPorModalidade, type Equipamento, type ResultadoTeste, type Situacao, type TipoEquipamento } from "@/lib/equipamentos";

type Form = {
  nome: string; tipo: TipoEquipamento; sala: string; modalidade: string; fabricante: string; modelo: string; numeroSerie: string
  patrimonio: string; estacao: string; software: string; instalacao: string; ip: string; aeTitle: string; porta: string; ativo: boolean; observacao: string
};
const VAZIO: Form = { nome: "", tipo: "tc", sala: "", modalidade: "", fabricante: "", modelo: "", numeroSerie: "", patrimonio: "", estacao: "", software: "", instalacao: "", ip: "", aeTitle: "", porta: "104", ativo: true, observacao: "" };
const deEquip = (e: Equipamento): Form => ({
  nome: e.nome, tipo: e.tipo, sala: e.sala ?? "", modalidade: e.modalidade ?? "", fabricante: e.fabricante ?? "", modelo: e.modelo ?? "", numeroSerie: e.numeroSerie ?? "",
  patrimonio: e.patrimonio ?? "", estacao: e.estacao ?? "", software: e.software ?? "", instalacao: e.instalacao ?? "", ip: e.ip ?? "", aeTitle: e.aeTitle ?? "",
  porta: e.porta ? String(e.porta) : "", ativo: e.ativo, observacao: e.observacao ?? "",
});
const ORDEM_SITUACAO: Situacao[] = ["falha", "manutencao", "ok", "inativo"];

export default function EquipamentosPage() {
  const { gerir } = usePermissaoEquipamentos();
  const [lista, setLista] = useState<Equipamento[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<Situacao | "">("");
  const [editando, setEditando] = useState<Equipamento | "novo" | null>(null);
  const [testando, setTestando] = useState<number | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const res = await fetch("/api/backend/clinux/equipamentos", { cache: "no-store" });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? "Não foi possível carregar os equipamentos.");
      setLista(j.equipamentos ?? []); setErro("");
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível carregar os equipamentos."); }
    finally { setCarregando(false); }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  const contagem = useMemo(() => Object.fromEntries(ORDEM_SITUACAO.map(s => [s, lista.filter(e => e.situacao === s).length])) as Record<Situacao, number>, [lista]);
  const visiveis = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return lista.filter(e => (!filtro || e.situacao === filtro) && (!q || [e.nome, e.sala, e.fabricante, e.modelo, e.numeroSerie, e.aeTitle, e.ip, TIPOS[e.tipo].nome].some(t => t?.toLowerCase().includes(q))))
      .sort((a, b) => ORDEM_SITUACAO.indexOf(a.situacao) - ORDEM_SITUACAO.indexOf(b.situacao) || a.nome.localeCompare(b.nome, "pt-BR"));
  }, [lista, busca, filtro]);

  async function testar(e: Equipamento) {
    setTestando(e.id);
    try {
      const { teste } = await enviar<{ teste: ResultadoTeste }>(`/api/backend/clinux/equipamentos/${e.id}/testar`, "POST");
      setLista(l => l.map(x => (x.id === e.id ? { ...x, ultimoTeste: teste } : x)));
    } catch (err) { alert(err instanceof Error ? err.message : "Não foi possível testar."); }
    finally { setTestando(null); }
  }

  return (
    <main className="p-4 md:p-8">
      <AvisoCarregando ativo={carregando} mensagem="Carregando os equipamentos…" />
      <div className="mx-auto max-w-[1400px] space-y-6 pb-20">
        <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex items-center gap-4">
            <span className="system-icon flex h-14 w-14 items-center justify-center rounded-2xl"><MonitorCog size={28} /></span>
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-600">Equipamentos</p>
              <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">Equipamentos</h1>
              <p className="text-sm text-slate-500">Situação de cada equipamento pelos chamados abertos, dados do aparelho e teste de comunicação DICOM (ping e C-ECHO). Nenhum chamado é aberto automaticamente.</p>
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={() => void carregar()} disabled={carregando} className="flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60">
              <RefreshCw size={16} className={carregando ? "animate-spin" : ""} />Atualizar
            </button>
            {gerir && <button onClick={() => setEditando("novo")} className="flex h-10 items-center gap-2 whitespace-nowrap rounded-xl bg-blue-600 px-4 text-sm font-bold text-white hover:bg-blue-700"><Plus size={16} />Novo equipamento</button>}
          </div>
        </header>

        {erro && <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{erro}</p>}

        <section className="flex flex-wrap items-center gap-2 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
          <button onClick={() => setFiltro("")} className={`rounded-2xl px-4 py-2 text-sm font-bold ${!filtro ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600"}`}>Todos · {lista.length}</button>
          {ORDEM_SITUACAO.filter(s => s !== "inativo" || contagem.inativo).map(s => (
            <button key={s} onClick={() => setFiltro(filtro === s ? "" : s)} className="rounded-2xl border px-4 py-2 text-sm font-bold transition"
              style={filtro === s ? { background: SITUACAO[s].cor, color: "#fff", borderColor: SITUACAO[s].cor } : { color: SITUACAO[s].cor, background: SITUACAO[s].fundo, borderColor: SITUACAO[s].borda }}>
              {SITUACAO[s].nome} · {contagem[s]}
            </button>
          ))}
          <label className="ml-auto flex items-center gap-2 rounded-2xl border border-slate-200 px-3 py-2 text-sm">
            <Search size={16} className="text-slate-400" />
            <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar nome, sala, série, AE…" className="w-56 bg-transparent outline-none" />
          </label>
        </section>

        {!visiveis.length && !carregando ? (
          <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-12 text-center">
            <MonitorCog size={36} className="mx-auto text-slate-300" />
            <p className="mt-3 font-semibold text-slate-600">{lista.length ? "Nenhum equipamento com esse filtro." : "Nenhum equipamento cadastrado."}</p>
            {!lista.length && gerir && <button onClick={() => setEditando("novo")} className="mt-4 rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white">Cadastrar o primeiro</button>}
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {visiveis.map(e => (
              <article key={e.id} className="flex flex-col rounded-3xl border bg-white p-5 shadow-sm transition hover:shadow-md" style={{ borderColor: e.situacao === "falha" ? SITUACAO.falha.borda : e.situacao === "manutencao" ? SITUACAO.manutencao.borda : undefined }}>
                <div className="flex items-start gap-4">
                  <Pictograma tipo={e.tipo} situacao={e.situacao} tamanho={80} className="shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="truncate text-lg font-extrabold text-slate-900" title={e.nome}>{e.nome}</h2>
                      <SeloSituacao situacao={e.situacao} />
                    </div>
                    <p className="text-sm text-slate-500">{TIPOS[e.tipo].nome}{e.sala ? ` · ${e.sala}` : ""}</p>
                    <p className="mt-1 truncate text-sm text-slate-700">{[e.fabricante, e.modelo].filter(Boolean).join(" ") || <span className="text-slate-400">Fabricante e modelo não informados</span>}</p>
                    {e.numeroSerie && <p className="text-xs text-slate-500">Série <b className="text-slate-700">{e.numeroSerie}</b>{e.patrimonio ? ` · Patrimônio ${e.patrimonio}` : ""}</p>}
                  </div>
                </div>

                {e.chamadosAbertos.length > 0 && (
                  <ul className="mt-4 space-y-1 rounded-2xl p-3 text-sm" style={{ background: SITUACAO[e.situacao === "falha" ? "falha" : "manutencao"].fundo }}>
                    {e.chamadosAbertos.slice(0, 2).map(c => (
                      <li key={c.id} className="text-slate-700">
                        <b>{c.tipo === "falha" ? "Falha" : "Manutenção"}</b>{c.numeroOs ? ` · OS ${c.numeroOs}` : ""} · desde {new Date(c.inicio).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}
                        {c.descricao && <span className="block truncate text-xs text-slate-500">{c.descricao}</span>}
                      </li>
                    ))}
                  </ul>
                )}

                <div className="mt-4 rounded-2xl border border-slate-100 bg-slate-50 p-3 text-xs">
                  <p className="flex items-center gap-1.5 font-semibold text-slate-600"><Network size={14} />
                    {e.ip && e.aeTitle && e.porta ? <span>{e.aeTitle} · {e.ip}:{e.porta}</span> : <span className="text-slate-400">Rede DICOM não cadastrada</span>}
                  </p>
                  <div className="mt-1.5">{e.ultimoTeste ? <ResultadoTesteView teste={e.ultimoTeste} compacto /> : <span className="text-slate-400">Ainda não testado</span>}</div>
                </div>

                <div className="mt-4 flex flex-wrap gap-2 pt-1">
                  <button onClick={() => void testar(e)} disabled={!e.ip || !e.aeTitle || !e.porta || testando === e.id} title="Ping, porta e C-ECHO"
                    className="flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                    <Zap size={15} className={testando === e.id ? "animate-pulse" : ""} />{testando === e.id ? "Testando…" : "Testar conexão"}
                  </button>
                  {gerir && <Link href={`/equipamentos/chamados?novo=${e.id}`} className="flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"><Siren size={15} />Chamado</Link>}
                  {gerir && <button onClick={() => setEditando(e)} className="ml-auto flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-50"><Pencil size={15} />Editar</button>}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
      {editando && <FormEquipamento atual={editando === "novo" ? null : editando} onFechar={() => setEditando(null)} onSalvo={() => { setEditando(null); void carregar(); }} />}
    </main>
  );
}

function FormEquipamento({ atual, onFechar, onSalvo }: { atual: Equipamento | null; onFechar: () => void; onSalvo: () => void }) {
  const [f, setF] = useState<Form>(atual ? deEquip(atual) : VAZIO);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [teste, setTeste] = useState<ResultadoTeste | null>(null);
  const [testando, setTestando] = useState(false);
  const [lendo, setLendo] = useState(false);
  const arquivo = useRef<HTMLInputElement>(null);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF(x => ({ ...x, [k]: v }));

  const corpo = () => ({
    ...f, porta: f.porta ? Number(f.porta) : null, instalacao: f.instalacao || null,
    ...Object.fromEntries((["sala", "modalidade", "fabricante", "modelo", "numeroSerie", "patrimonio", "estacao", "software", "ip", "aeTitle", "observacao"] as const).map(k => [k, f[k].trim() || null])),
  });

  async function salvar() {
    setSalvando(true); setErro("");
    try {
      await enviar(atual ? `/api/backend/clinux/equipamentos/${atual.id}` : "/api/backend/clinux/equipamentos", atual ? "PUT" : "POST", corpo());
      onSalvo();
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível salvar."); }
    finally { setSalvando(false); }
  }
  async function excluir() {
    if (!atual || !confirm(`Excluir "${atual.nome}"? Os chamados dele também serão excluídos e saem da disponibilidade.`)) return;
    try { await enviar(`/api/backend/clinux/equipamentos/${atual.id}`, "DELETE"); onSalvo(); }
    catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível excluir."); }
  }
  async function testar() {
    setTestando(true); setErro(""); setTeste(null);
    try { setTeste((await enviar<{ teste: ResultadoTeste }>("/api/backend/clinux/equipamentos/testar", "POST", { ip: f.ip.trim(), aeTitle: f.aeTitle.trim(), porta: Number(f.porta) })).teste); }
    catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível testar."); }
    finally { setTestando(false); }
  }
  async function lerDicom(file: File) {
    setLendo(true); setErro(""); setAviso("");
    try {
      const conteudo = await arquivoBase64(file, 2 * 1024 * 1024);
      const { dados } = await enviar<{ dados: Record<string, string | null> }>("/api/backend/clinux/equipamentos/ler-dicom", "POST", { nome: file.name, tipo: file.type || "application/dicom", conteudo });
      // Só preenche campos vazios: o que a pessoa já digitou não é trocado.
      const preenchidos: string[] = [];
      const n = { ...f };
      const por = (k: keyof Form, v: string | null | undefined, rotulo: string) => { if (v && !String(n[k]).trim()) { (n[k] as string) = v; preenchidos.push(rotulo); } };
      por("fabricante", dados.fabricante, "fabricante"); por("modelo", dados.modelo, "modelo"); por("numeroSerie", dados.numeroSerie, "número de série");
      por("estacao", dados.estacao, "estação"); por("software", dados.software, "software"); por("modalidade", dados.modalidade, "modalidade");
      por("aeTitle", dados.aeOrigem?.slice(0, 16), "AE Title");
      const t = tipoPorModalidade(dados.modalidade);
      if (t && !atual && f.tipo === VAZIO.tipo && t !== f.tipo) { n.tipo = t; preenchidos.push("tipo"); }
      if (!n.nome.trim() && (dados.modelo || dados.estacao)) { n.nome = [dados.modelo, dados.estacao].filter(Boolean).join(" · ").slice(0, 150); preenchidos.push("nome"); }
      setF(n);
      setAviso(preenchidos.length ? `Preenchido pelo arquivo: ${preenchidos.join(", ")}. Confira antes de salvar.` : "O arquivo não trouxe dados novos (os campos já preenchidos não são trocados).");
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível ler o arquivo."); }
    finally { setLendo(false); if (arquivo.current) arquivo.current.value = ""; }
  }

  const podeTestar = f.ip.trim() && f.aeTitle.trim() && Number(f.porta) > 0;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4" onClick={onFechar}>
      <div role="dialog" aria-label={atual ? "Editar equipamento" : "Novo equipamento"} onClick={e => e.stopPropagation()} className="my-6 w-full max-w-4xl rounded-3xl bg-white p-6 shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="text-2xl font-extrabold text-slate-900">{atual ? "Editar equipamento" : "Novo equipamento"}</h2>
          <button onClick={onFechar} aria-label="Fechar" className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"><X size={20} /></button>
        </div>

        <p className="mt-5 text-xs font-bold uppercase tracking-wider text-slate-500">Tipo (define o pictograma)</p>
        <div className="mt-2 grid grid-cols-4 gap-2 sm:grid-cols-7">
          {ORDEM_TIPOS.map(t => (
            <button key={t} type="button" onClick={() => set("tipo", t)} className={`flex flex-col items-center gap-1 rounded-2xl border p-2 text-[11px] font-semibold leading-tight transition ${f.tipo === t ? "border-blue-500 bg-blue-50 text-blue-800 ring-2 ring-blue-100" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
              <Pictograma tipo={t} tamanho={44} />{TIPOS[t].nome}
            </button>
          ))}
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3 rounded-2xl border border-blue-100 bg-blue-50/60 p-3 text-sm">
          <FileScan size={18} className="text-blue-600" />
          <span className="flex-1 text-slate-700">Tem uma imagem DICOM (.dcm) feita neste equipamento? O sistema lê fabricante, modelo, número de série, estação e software do arquivo. Nada do paciente é lido.</span>
          <input ref={arquivo} type="file" accept=".dcm,application/dicom,*/*" className="hidden" onChange={e => { const file = e.target.files?.[0]; if (file) void lerDicom(file); }} />
          <button type="button" onClick={() => arquivo.current?.click()} disabled={lendo} className="rounded-xl bg-white px-3 py-2 font-bold text-blue-700 shadow-sm hover:bg-blue-50 disabled:opacity-60">{lendo ? "Lendo…" : "Ler arquivo DICOM"}</button>
        </div>
        {aviso && <p className="mt-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800">{aviso}</p>}

        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Rotulo texto="Nome *" className="lg:col-span-2"><input className={campo} value={f.nome} onChange={e => set("nome", e.target.value)} placeholder="Ex.: Tomógrafo sala 2" maxLength={150} /></Rotulo>
          <Rotulo texto="Sala"><input className={campo} value={f.sala} onChange={e => set("sala", e.target.value)} placeholder="Ex.: Sala 2" maxLength={100} /></Rotulo>
          <Rotulo texto="Fabricante"><input className={campo} value={f.fabricante} onChange={e => set("fabricante", e.target.value)} maxLength={150} /></Rotulo>
          <Rotulo texto="Modelo"><input className={campo} value={f.modelo} onChange={e => set("modelo", e.target.value)} maxLength={150} /></Rotulo>
          <Rotulo texto="Número de série"><input className={campo} value={f.numeroSerie} onChange={e => set("numeroSerie", e.target.value)} maxLength={80} /></Rotulo>
          <Rotulo texto="Patrimônio"><input className={campo} value={f.patrimonio} onChange={e => set("patrimonio", e.target.value)} maxLength={60} /></Rotulo>
          <Rotulo texto="Modalidade DICOM"><input className={campo} value={f.modalidade} onChange={e => set("modalidade", e.target.value)} placeholder={TIPOS[f.tipo].modalidade || "Ex.: CT"} maxLength={60} /></Rotulo>
          <Rotulo texto="Data de instalação"><input type="date" className={campo} value={f.instalacao} onChange={e => set("instalacao", e.target.value)} /></Rotulo>
          <Rotulo texto="Estação (Station Name)"><input className={campo} value={f.estacao} onChange={e => set("estacao", e.target.value)} maxLength={100} /></Rotulo>
          <Rotulo texto="Versão de software" className="lg:col-span-2"><input className={campo} value={f.software} onChange={e => set("software", e.target.value)} maxLength={150} /></Rotulo>
        </div>

        <div className="mt-5 rounded-2xl border border-slate-200 p-4">
          <p className="flex items-center gap-2 text-sm font-bold text-slate-800"><Network size={16} />Rede DICOM <span className="font-normal text-slate-500">— para o teste de ping e C-ECHO</span></p>
          <div className="mt-3 grid gap-4 sm:grid-cols-[2fr_1.5fr_1fr_auto] sm:items-end">
            <Rotulo texto="IP ou nome"><input className={campo} value={f.ip} onChange={e => set("ip", e.target.value)} placeholder="192.168.0.50" maxLength={253} /></Rotulo>
            <Rotulo texto="AE Title"><input className={`${campo} uppercase`} value={f.aeTitle} onChange={e => set("aeTitle", e.target.value.toUpperCase())} placeholder="CT_SALA2" maxLength={16} /></Rotulo>
            <Rotulo texto="Porta"><input className={campo} value={f.porta} onChange={e => set("porta", e.target.value.replace(/\D/g, ""))} placeholder="104" maxLength={5} inputMode="numeric" /></Rotulo>
            <button type="button" onClick={() => void testar()} disabled={!podeTestar || testando} className="flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
              <Zap size={16} className={testando ? "animate-pulse" : ""} />{testando ? "Testando…" : "Testar"}
            </button>
          </div>
          {teste && <div className="mt-3 rounded-xl bg-slate-50 p-3"><ResultadoTesteView teste={teste} /></div>}
          <p className="mt-2 text-xs text-slate-400">O C-ECHO usa o AE Title de origem configurado no servidor (DICOM_AE_LOCAL, padrão TOTEM). Se o equipamento recusar, cadastre esse AE Title nele.</p>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-[1fr_auto] sm:items-start">
          <Rotulo texto="Observação"><textarea className={`${campo} h-20 py-2`} value={f.observacao} onChange={e => set("observacao", e.target.value)} maxLength={2000} /></Rotulo>
          <label className="mt-6 flex items-center gap-2 text-sm font-semibold text-slate-700"><input type="checkbox" checked={f.ativo} onChange={e => set("ativo", e.target.checked)} />Ativo (entra na disponibilidade)</label>
        </div>

        {atual
          ? <div className="mt-5"><PainelDocumentos vinculo={{ entidade: "equipamento", ref: String(atual.id) }} titulo="Documentos do equipamento" categoriaPadrao="Nota fiscal" /></div>
          : <p className="mt-5 text-xs text-slate-400">Depois de salvar, abra o equipamento para anexar nota fiscal, contrato de manutenção, manual e outros documentos.</p>}

        {erro && <p role="alert" className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{erro}</p>}
        <div className="mt-6 flex items-center gap-2">
          {atual && <button onClick={() => void excluir()} className="flex items-center gap-1.5 rounded-xl px-3 py-2.5 text-sm font-bold text-red-600 hover:bg-red-50"><Trash2 size={16} />Excluir</button>}
          <button onClick={onFechar} className="ml-auto rounded-xl px-4 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-100">Cancelar</button>
          <button onClick={() => void salvar()} disabled={salvando || f.nome.trim().length < 2} className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-60">{salvando ? "Salvando…" : "Salvar"}</button>
        </div>
      </div>
    </div>
  );
}
