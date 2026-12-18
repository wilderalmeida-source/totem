"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CalendarRange, Clock3, Plus, RefreshCw, Siren, Sparkles, Trash2, Wallet, Wrench, X } from "lucide-react";
import Pictograma from "@/components/equipamentos/Pictograma";
import { Rotulo, arquivoBase64, campo, enviar, usePermissaoEquipamentos } from "@/components/equipamentos/comum";
import { COR, Kpi } from "@/components/dashboard/wait-charts";
import { AvisoCarregando } from "@/components/dashboard/carregando";
import { PainelDocumentos, useConfigDocumentos } from "@/components/documentos/Documentos";
import { enviarDocumento, fichaVazia } from "@/lib/documentos";
import {
  STATUS_CHAMADO, TIPOS, TIPO_CHAMADO, deInputLocal, duracaoTexto, limitesPeriodo, paraInputLocal, paradaNoPeriodo, uniao,
  type Chamado, type Equipamento, type StatusChamado, type TipoChamado,
} from "@/lib/equipamentos";

const PRESETS = [{ id: "30", label: "30 dias", dias: 30 }, { id: "90", label: "90 dias", dias: 90 }, { id: "365", label: "12 meses", dias: 365 }];
const hojeIso = (desloc = 0) => { const d = new Date(); d.setDate(d.getDate() + desloc); return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d); };
const R$ = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataHora = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—");

type Form = {
  equipamentoId: string; tipo: TipoChamado; status: StatusChamado; numeroOs: string; empresa: string; tecnico: string
  inicio: string; fim: string; indisponivel: boolean; descricao: string; causa: string; solucao: string; pecas: string; custo: string; origem: "manual" | "ia"
};
const agoraLocal = () => paraInputLocal(new Date().toISOString());
const VAZIO = (equipamentoId = ""): Form => ({ equipamentoId, tipo: "falha", status: "aberto", numeroOs: "", empresa: "", tecnico: "", inicio: agoraLocal(), fim: "", indisponivel: true, descricao: "", causa: "", solucao: "", pecas: "", custo: "", origem: "manual" });
const deChamado = (c: Chamado): Form => ({
  equipamentoId: String(c.equipamentoId), tipo: c.tipo, status: c.status, numeroOs: c.numeroOs ?? "", empresa: c.empresa ?? "", tecnico: c.tecnico ?? "",
  inicio: paraInputLocal(c.inicio), fim: paraInputLocal(c.fim), indisponivel: c.indisponivel, descricao: c.descricao ?? "", causa: c.causa ?? "",
  solucao: c.solucao ?? "", pecas: c.pecas ?? "", custo: c.custo === null ? "" : String(c.custo).replace(".", ","), origem: c.origem,
});

type CamposOS = {
  numeroOs: string | null; tipo: TipoChamado | null; empresa: string | null; tecnico: string | null; inicio: string | null; fim: string | null
  descricao: string | null; causa: string | null; solucao: string | null; pecas: string | null; custo: number | null
  equipamento: { nome: string | null; modelo: string | null; numeroSerie: string | null }
};
const norm = (s: string | null | undefined) => (s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

export default function ChamadosPage() {
  const { gerir } = usePermissaoEquipamentos();
  const [preset, setPreset] = useState("90");
  const [inicio, setInicio] = useState(hojeIso(-89));
  const [fim, setFim] = useState(hojeIso());
  const [equipamentos, setEquipamentos] = useState<Equipamento[]>([]);
  const [chamados, setChamados] = useState<Chamado[]>([]);
  const [iaAtiva, setIaAtiva] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [equip, setEquip] = useState("");
  const [status, setStatus] = useState<StatusChamado | "abertos" | "">("");
  const [editando, setEditando] = useState<{ chamado: Chamado | null; equipamentoId?: string; lerOs?: boolean } | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const [re, rc] = await Promise.all([
        fetch("/api/backend/clinux/equipamentos", { cache: "no-store" }),
        fetch(`/api/backend/clinux/equipamentos/chamados?${new URLSearchParams({ inicio, fim })}`, { cache: "no-store" }),
      ]);
      const [je, jc] = await Promise.all([re.json(), rc.json()]);
      if (!re.ok) throw new Error(je.error ?? "Não foi possível carregar os equipamentos.");
      if (!rc.ok) throw new Error(jc.error ?? "Não foi possível carregar os chamados.");
      setEquipamentos(je.equipamentos ?? []); setIaAtiva(je.iaAtiva === true); setChamados(jc.chamados ?? []); setErro("");
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível carregar."); }
    finally { setCarregando(false); }
  }, [inicio, fim]);
  useEffect(() => { void carregar(); }, [carregar]);
  // Vindo do cadastro ("Registrar chamado"): abre o formulário com o equipamento.
  useEffect(() => {
    const novo = new URLSearchParams(window.location.search).get("novo");
    if (novo && /^\d+$/.test(novo)) { setEditando({ chamado: null, equipamentoId: novo }); window.history.replaceState(null, "", window.location.pathname); }
  }, []);

  const porId = useMemo(() => new Map(equipamentos.map(e => [e.id, e])), [equipamentos]);
  const agora = Date.now();
  const { a, b } = limitesPeriodo(inicio, fim, agora);
  const visiveis = useMemo(() => chamados.filter(c =>
    (!equip || c.equipamentoId === Number(equip)) &&
    (!status || (status === "abertos" ? c.status === "aberto" || c.status === "em_atendimento" : c.status === status)),
  ), [chamados, equip, status]);
  const kpi = useMemo(() => {
    const validos = visiveis.filter(c => c.status !== "cancelado");
    const porEquip = new Map<number, Array<[number, number]>>();
    for (const c of validos) { const p = paradaNoPeriodo(c, a, b, agora); if (p) porEquip.set(c.equipamentoId, [...(porEquip.get(c.equipamentoId) ?? []), p]); }
    return {
      total: validos.length,
      abertos: validos.filter(c => c.status === "aberto" || c.status === "em_atendimento").length,
      parado: [...porEquip.values()].reduce((s, l) => s + uniao(l), 0),
      custo: validos.reduce((s, c) => s + (c.custo ?? 0), 0),
      falhas: validos.filter(c => c.tipo === "falha").length,
    };
  }, [visiveis, a, b, agora]);

  return (
    <main className="p-4 md:p-8">
      <AvisoCarregando ativo={carregando} mensagem="Carregando os chamados…" />
      <div className="mx-auto max-w-[1400px] space-y-6 pb-20">
        <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex items-center gap-4">
            <span className="system-icon flex h-14 w-14 items-center justify-center rounded-2xl"><Siren size={28} /></span>
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-600">Equipamentos</p>
              <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">Falhas e chamados</h1>
              <p className="text-sm text-slate-500">Registro das falhas e manutenções com OS e tempo de equipamento parado. A IA pode ler o documento da OS e preencher os campos.</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => void carregar()} disabled={carregando} className="flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60">
              <RefreshCw size={16} className={carregando ? "animate-spin" : ""} />Atualizar
            </button>
            {gerir && iaAtiva && <button onClick={() => setEditando({ chamado: null, lerOs: true })} disabled={!equipamentos.length} className="flex h-10 items-center gap-2 rounded-xl border border-violet-200 bg-violet-50 px-3 text-sm font-bold text-violet-700 hover:bg-violet-100 disabled:opacity-50"><Sparkles size={16} />Ler OS com IA</button>}
            {gerir && <button onClick={() => setEditando({ chamado: null })} disabled={!equipamentos.length} className="flex h-10 items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-50"><Plus size={16} />Novo chamado</button>}
          </div>
        </header>

        {erro && <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{erro}</p>}
        {!carregando && !equipamentos.length && <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-800">Cadastre os equipamentos primeiro (tela Equipamentos) para registrar chamados.</p>}

        <section className="flex flex-wrap items-center gap-2 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex rounded-2xl bg-slate-100 p-1">
            {PRESETS.map(p => (
              <button key={p.id} onClick={() => { setPreset(p.id); setInicio(hojeIso(-(p.dias - 1))); setFim(hojeIso()); }}
                className={`rounded-xl px-4 py-2 text-sm font-bold transition ${preset === p.id ? "bg-blue-600 text-white shadow" : "text-slate-600 hover:text-slate-900"}`}>{p.label}</button>
            ))}
          </div>
          <label className="flex items-center gap-2 rounded-2xl border border-slate-200 px-3 py-1.5 text-sm">
            <CalendarRange size={16} className="text-slate-400" />
            <input type="date" value={inicio} max={fim} onChange={e => { if (e.target.value) { setPreset(""); setInicio(e.target.value); } }} className="bg-transparent outline-none" />
            <span className="text-slate-400">até</span>
            <input type="date" value={fim} min={inicio} onChange={e => { if (e.target.value) { setPreset(""); setFim(e.target.value); } }} className="bg-transparent outline-none" />
          </label>
          <select value={equip} onChange={e => setEquip(e.target.value)} aria-label="Equipamento" className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700">
            <option value="">Todos os equipamentos</option>
            {equipamentos.map(e => <option key={e.id} value={e.id}>{e.nome}</option>)}
          </select>
          <select value={status} onChange={e => setStatus(e.target.value as StatusChamado | "abertos" | "")} aria-label="Situação" className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700">
            <option value="">Todas as situações</option>
            <option value="abertos">Abertos e em atendimento</option>
            {(Object.keys(STATUS_CHAMADO) as StatusChamado[]).map(s => <option key={s} value={s}>{STATUS_CHAMADO[s].nome}</option>)}
          </select>
        </section>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Kpi titulo="Chamados no período" valor={kpi.total.toLocaleString("pt-BR")} icone={Siren} variacao={null} detalhe={`${kpi.falhas} falhas · ${kpi.total - kpi.falhas} manutenções`} destaque={COR.primaria} />
          <Kpi titulo="Abertos agora" valor={kpi.abertos.toLocaleString("pt-BR")} icone={AlertTriangle} variacao={null} detalhe="abertos ou em atendimento" destaque={COR.critico} />
          <Kpi titulo="Tempo parado" valor={duracaoTexto(kpi.parado)} icone={Clock3} variacao={null} detalhe="soma por equipamento, sem contar sobreposição" destaque={COR.atencao} />
          <Kpi titulo="Custo dos chamados" valor={R$(kpi.custo)} icone={Wallet} variacao={null} detalhe="valores informados nas OS" destaque={COR.secundaria} />
        </div>

        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          {!visiveis.length ? <p className="py-10 text-center text-sm text-slate-400">Nenhum chamado no período. Sem chamados, a disponibilidade é 100%.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[960px] text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs font-bold uppercase tracking-wider text-slate-500">
                    <th className="py-2 pr-3">Equipamento</th><th className="px-3">Chamado</th><th className="px-3">Início</th><th className="px-3">Fim</th><th className="px-3">Parado</th><th className="px-3">Situação</th><th className="pl-3 text-right">Custo</th>
                  </tr>
                </thead>
                <tbody>
                  {visiveis.map(c => {
                    const e = porId.get(c.equipamentoId);
                    const parado = c.indisponivel && c.status !== "cancelado" ? (c.fim ? Date.parse(c.fim) : agora) - Date.parse(c.inicio) : 0;
                    return (
                      <tr key={c.id} onClick={() => gerir && setEditando({ chamado: c })} className={`border-b border-slate-100 align-top ${gerir ? "cursor-pointer hover:bg-slate-50" : ""}`}>
                        <td className="py-3 pr-3">
                          <div className="flex items-center gap-3">
                            {e && <Pictograma tipo={e.tipo} tamanho={40} />}
                            <div><p className="font-bold text-slate-900">{e?.nome ?? `Equipamento ${c.equipamentoId}`}</p><p className="text-xs text-slate-500">{e ? TIPOS[e.tipo].nome : ""}{e?.sala ? ` · ${e.sala}` : ""}</p></div>
                          </div>
                        </td>
                        <td className="max-w-[340px] px-3 py-3">
                          <p className="font-semibold text-slate-800">{c.tipo === "falha" ? "Falha" : "Manutenção"}{c.numeroOs ? ` · OS ${c.numeroOs}` : ""}{c.origem === "ia" && <Sparkles size={12} className="ml-1 inline text-violet-500" aria-label="preenchido pela IA" />}</p>
                          {c.descricao && <p className="line-clamp-2 text-xs text-slate-500">{c.descricao}</p>}
                          {c.empresa && <p className="text-xs text-slate-400">{c.empresa}{c.tecnico ? ` · ${c.tecnico}` : ""}</p>}
                        </td>
                        <td className="px-3 py-3 tabular-nums text-slate-600">{dataHora(c.inicio)}</td>
                        <td className="px-3 py-3 tabular-nums text-slate-600">{c.fim ? dataHora(c.fim) : <span className="font-semibold text-red-600">em aberto</span>}</td>
                        <td className="px-3 py-3 tabular-nums text-slate-700">{c.indisponivel ? duracaoTexto(Math.max(0, parado)) : <span className="text-xs text-slate-400">não parou</span>}</td>
                        <td className="px-3 py-3"><span className="rounded-full px-2.5 py-1 text-xs font-bold" style={{ color: STATUS_CHAMADO[c.status].cor, background: STATUS_CHAMADO[c.status].fundo }}>{STATUS_CHAMADO[c.status].nome}</span></td>
                        <td className="py-3 pl-3 text-right tabular-nums text-slate-700">{c.custo !== null ? R$(c.custo) : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
      {editando && <FormChamado equipamentos={equipamentos} iaAtiva={iaAtiva} atual={editando.chamado} equipamentoId={editando.equipamentoId} lerOsAoAbrir={editando.lerOs === true}
        onFechar={() => setEditando(null)} onSalvo={() => { setEditando(null); void carregar(); }} />}
    </main>
  );
}

function FormChamado({ equipamentos, iaAtiva, atual, equipamentoId, lerOsAoAbrir, onFechar, onSalvo }: {
  equipamentos: Equipamento[]; iaAtiva: boolean; atual: Chamado | null; equipamentoId?: string; lerOsAoAbrir: boolean; onFechar: () => void; onSalvo: () => void
}) {
  const [f, setF] = useState<Form>(atual ? deChamado(atual) : VAZIO(equipamentoId ?? ""));
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [lendo, setLendo] = useState(false);
  const arquivo = useRef<HTMLInputElement>(null);
  const anexo = useRef<HTMLInputElement>(null);
  // OS guardada no gerenciador de documentos (Backblaze B2) ao salvar o chamado, ligada ao equipamento e ao chamado.
  const { config: docs } = useConfigDocumentos();
  const podeGuardar = !!docs?.armazenamento && !!docs.pode.gerir;
  const [osArquivo, setOsArquivo] = useState<File | null>(null);
  const [guardarOs, setGuardarOs] = useState(true);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF(x => ({ ...x, [k]: v }));
  useEffect(() => { if (lerOsAoAbrir) arquivo.current?.click(); }, [lerOsAoAbrir]);
  const eq = equipamentos.find(e => String(e.id) === f.equipamentoId);

  async function lerOs(file: File) {
    if (file.size > 10 * 1024 * 1024) { setErro("A OS tem mais de 10 MB. Envie um arquivo menor."); return; }
    setLendo(true); setErro(""); setAviso(""); setOsArquivo(file);
    try {
      const conteudo = await arquivoBase64(file);
      const { campos } = await enviar<{ campos: CamposOS }>("/api/backend/clinux/equipamentos/chamados/ler-os", "POST", { nome: file.name, tipo: file.type || "application/pdf", conteudo });
      const n = { ...f, origem: "ia" as const };
      const lidos: string[] = [];
      const por = (k: keyof Form, v: string | null, rotulo: string) => { if (v) { (n[k] as string) = v; lidos.push(rotulo); } };
      por("numeroOs", campos.numeroOs, "nº da OS"); por("empresa", campos.empresa, "empresa"); por("tecnico", campos.tecnico, "técnico");
      por("descricao", campos.descricao, "defeito"); por("causa", campos.causa, "causa"); por("solucao", campos.solucao, "solução"); por("pecas", campos.pecas, "peças");
      if (campos.inicio) { n.inicio = campos.inicio.slice(0, 16); lidos.push("início"); }
      if (campos.fim) { n.fim = campos.fim.slice(0, 16); n.status = "resolvido"; lidos.push("fim"); }
      if (campos.tipo) { n.tipo = campos.tipo; lidos.push("tipo"); }
      if (campos.custo !== null) { n.custo = String(campos.custo).replace(".", ","); lidos.push("custo"); }
      // Equipamento: pelo número de série; sem ele, pelo modelo (se só um equipamento tiver esse modelo).
      let achou = "";
      const serie = norm(campos.equipamento.numeroSerie);
      const porSerie = serie ? equipamentos.find(e => norm(e.numeroSerie) === serie) : undefined;
      const modelo = norm(campos.equipamento.modelo);
      const porModelo = !porSerie && modelo ? equipamentos.filter(e => norm(e.modelo) && (norm(e.modelo).includes(modelo) || modelo.includes(norm(e.modelo)))) : [];
      const alvo = porSerie ?? (porModelo.length === 1 ? porModelo[0] : undefined);
      if (alvo) { n.equipamentoId = String(alvo.id); achou = ` Equipamento identificado pelo ${porSerie ? "número de série" : "modelo"}: ${alvo.nome}.`; }
      else if (campos.equipamento.numeroSerie || campos.equipamento.modelo) achou = ` A OS cita ${[campos.equipamento.modelo, campos.equipamento.numeroSerie && `série ${campos.equipamento.numeroSerie}`].filter(Boolean).join(", ")}, mas nenhum equipamento cadastrado bate: escolha o equipamento.`;
      setF(n);
      setAviso(lidos.length ? `A IA preencheu: ${lidos.join(", ")}.${achou} Confira tudo antes de salvar.` : `A IA não encontrou os campos no documento.${achou}`);
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível ler a OS."); }
    finally { setLendo(false); if (arquivo.current) arquivo.current.value = ""; }
  }

  async function salvar() {
    setSalvando(true); setErro("");
    try {
      const custo = f.custo.trim() ? Number(f.custo.replace(/\./g, "").replace(",", ".")) : null;
      if (custo !== null && !Number.isFinite(custo)) throw new Error("Custo inválido.");
      const corpo = {
        equipamentoId: Number(f.equipamentoId), tipo: f.tipo, status: f.status, indisponivel: f.indisponivel, origem: f.origem, custo,
        inicio: deInputLocal(f.inicio), fim: deInputLocal(f.fim),
        ...Object.fromEntries((["numeroOs", "empresa", "tecnico", "descricao", "causa", "solucao", "pecas"] as const).map(k => [k, f[k].trim() || null])),
      };
      const { chamado } = await enviar<{ chamado: Chamado }>(atual ? `/api/backend/clinux/equipamentos/chamados/${atual.id}` : "/api/backend/clinux/equipamentos/chamados", atual ? "PUT" : "POST", corpo);
      if (osArquivo && guardarOs && podeGuardar && docs) {
        try {
          const cat = docs.categorias.find(c => /ordem de servi/i.test(c.nome));
          await enviarDocumento(osArquivo, { ficha: {
            ...fichaVazia([{ entidade: "equipamento", ref: String(corpo.equipamentoId) }, { entidade: "chamado", ref: String(chamado.id) }]),
            titulo: `OS ${f.numeroOs.trim() || osArquivo.name}`.slice(0, 200), categoriaId: cat?.id ?? null, numero: f.numeroOs.trim() || null,
            fornecedor: f.empresa.trim() || null, dataDocumento: f.inicio ? f.inicio.slice(0, 10) : null, valor: custo, descricao: f.descricao.trim() || null,
          } });
        } catch (e) {
          // O chamado já foi salvo: avisa e fecha (salvar de novo criaria outro chamado).
          window.alert(`O chamado foi salvo, mas a OS não foi guardada nos documentos: ${e instanceof Error ? e.message : "erro"}.\n\nAbra o chamado e anexe a OS no quadro "Documentos do chamado".`);
        }
      }
      onSalvo();
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível salvar."); }
    finally { setSalvando(false); }
  }
  async function excluir() {
    if (!atual || !confirm("Excluir este chamado? Ele sai do cálculo da disponibilidade.")) return;
    try { await enviar(`/api/backend/clinux/equipamentos/chamados/${atual.id}`, "DELETE"); onSalvo(); }
    catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível excluir."); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4" onClick={onFechar}>
      <div role="dialog" aria-label={atual ? "Editar chamado" : "Novo chamado"} onClick={e => e.stopPropagation()} className="my-6 w-full max-w-3xl rounded-3xl bg-white p-6 shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="text-2xl font-extrabold text-slate-900">{atual ? "Editar chamado" : "Novo chamado"}</h2>
          <button onClick={onFechar} aria-label="Fechar" className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"><X size={20} /></button>
        </div>

        {iaAtiva ? (
          <div className="mt-5 flex flex-wrap items-center gap-3 rounded-2xl border border-violet-200 bg-violet-50 p-3 text-sm">
            <Sparkles size={18} className="text-violet-600" />
            <span className="flex-1 text-slate-700">Envie a OS (PDF, foto JPG/PNG ou Word) e a IA preenche os campos. {podeGuardar ? "Ao salvar, a OS fica guardada nos documentos do equipamento e do chamado." : "O documento é lido pela IA da Cloudflare e não fica guardado no sistema."}</span>
            <input ref={arquivo} type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.docx,application/pdf,image/*" className="hidden" onChange={e => { const file = e.target.files?.[0]; if (file) void lerOs(file); }} />
            <button type="button" onClick={() => arquivo.current?.click()} disabled={lendo} className="rounded-xl bg-violet-600 px-3 py-2 font-bold text-white hover:bg-violet-700 disabled:opacity-60">{lendo ? "Lendo a OS…" : "Ler OS com IA"}</button>
          </div>
        ) : <p className="mt-4 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-500">Leitura da OS com IA indisponível: a IA não está configurada no servidor (CF_ACCOUNT_ID e CF_AI_TOKEN).</p>}
        {aviso && <p className="mt-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800">{aviso}</p>}
        {podeGuardar && (
          <div className="mt-2 flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 px-3 py-2 text-sm">
            {osArquivo ? <>
              <label className="flex flex-1 items-center gap-2 font-semibold text-slate-700"><input type="checkbox" checked={guardarOs} onChange={e => setGuardarOs(e.target.checked)} />Guardar a OS &quot;{osArquivo.name}&quot; nos documentos ao salvar</label>
              <button type="button" onClick={() => setOsArquivo(null)} className="text-xs font-semibold text-slate-500 hover:text-red-600">Tirar</button>
            </> : <>
              <span className="flex-1 text-slate-500">Sem ler com IA? Anexe a OS para guardá-la junto com o chamado.</span>
              <input ref={anexo} type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.docx,.doc,application/pdf,image/*" className="hidden" onChange={e => { const file = e.target.files?.[0]; if (file) { setOsArquivo(file); setGuardarOs(true); } e.target.value = ""; }} />
              <button type="button" onClick={() => anexo.current?.click()} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100">Anexar OS</button>
            </>}
          </div>
        )}

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <Rotulo texto="Equipamento *" className="sm:col-span-2">
            <div className="flex items-center gap-3">
              {eq && <Pictograma tipo={eq.tipo} tamanho={44} />}
              <select className={campo} value={f.equipamentoId} onChange={e => set("equipamentoId", e.target.value)}>
                <option value="">Escolha o equipamento</option>
                {equipamentos.map(e => <option key={e.id} value={e.id}>{e.nome}{e.sala ? ` — ${e.sala}` : ""}{e.numeroSerie ? ` (série ${e.numeroSerie})` : ""}</option>)}
              </select>
            </div>
          </Rotulo>
          <Rotulo texto="Tipo">
            <select className={campo} value={f.tipo} onChange={e => set("tipo", e.target.value as TipoChamado)}>
              {(Object.keys(TIPO_CHAMADO) as TipoChamado[]).map(t => <option key={t} value={t}>{TIPO_CHAMADO[t]}</option>)}
            </select>
          </Rotulo>
          <Rotulo texto="Situação">
            <select className={campo} value={f.status} onChange={e => { const s = e.target.value as StatusChamado; setF(x => ({ ...x, status: s, fim: s === "resolvido" && !x.fim ? agoraLocal() : x.fim })); }}>
              {(Object.keys(STATUS_CHAMADO) as StatusChamado[]).map(s => <option key={s} value={s}>{STATUS_CHAMADO[s].nome}</option>)}
            </select>
          </Rotulo>
          <Rotulo texto="Nº da OS"><input className={campo} value={f.numeroOs} onChange={e => set("numeroOs", e.target.value)} maxLength={60} /></Rotulo>
          <Rotulo texto="Empresa"><input className={campo} value={f.empresa} onChange={e => set("empresa", e.target.value)} maxLength={150} /></Rotulo>
          <Rotulo texto="Técnico"><input className={campo} value={f.tecnico} onChange={e => set("tecnico", e.target.value)} maxLength={150} /></Rotulo>
          <Rotulo texto="Custo (R$)"><input className={campo} value={f.custo} onChange={e => set("custo", e.target.value.replace(/[^\d.,]/g, ""))} inputMode="decimal" placeholder="0,00" /></Rotulo>
        </div>

        <div className="mt-5 rounded-2xl border border-slate-200 p-4">
          <label className="flex items-center gap-2 text-sm font-bold text-slate-800">
            <input type="checkbox" checked={f.indisponivel} onChange={e => set("indisponivel", e.target.checked)} />
            O equipamento ficou parado (indisponível) — conta na disponibilidade
          </label>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <Rotulo texto={f.indisponivel ? "Início da parada *" : "Abertura do chamado *"}><input type="datetime-local" className={campo} value={f.inicio} onChange={e => set("inicio", e.target.value)} /></Rotulo>
            <Rotulo texto={f.indisponivel ? "Fim da parada (equipamento liberado)" : "Conclusão"}><input type="datetime-local" className={campo} value={f.fim} min={f.inicio} onChange={e => set("fim", e.target.value)} /></Rotulo>
          </div>
          <p className="mt-2 text-xs text-slate-400">Sem fim, a parada conta até agora. Ao marcar como resolvido sem fim, o sistema usa o momento atual.</p>
        </div>

        <div className="mt-5 grid gap-4">
          <Rotulo texto="Defeito relatado"><textarea className={`${campo} h-20 py-2`} value={f.descricao} onChange={e => set("descricao", e.target.value)} maxLength={4000} /></Rotulo>
          <div className="grid gap-4 sm:grid-cols-2">
            <Rotulo texto="Causa encontrada"><textarea className={`${campo} h-20 py-2`} value={f.causa} onChange={e => set("causa", e.target.value)} maxLength={4000} /></Rotulo>
            <Rotulo texto="Serviço executado"><textarea className={`${campo} h-20 py-2`} value={f.solucao} onChange={e => set("solucao", e.target.value)} maxLength={4000} /></Rotulo>
          </div>
          <Rotulo texto="Peças trocadas"><input className={campo} value={f.pecas} onChange={e => set("pecas", e.target.value)} maxLength={2000} /></Rotulo>
        </div>

        {atual && <div className="mt-5"><PainelDocumentos vinculo={{ entidade: "chamado", ref: String(atual.id) }} titulo="Documentos do chamado" categoriaPadrao="Ordem de serviço (OS)" /></div>}

        {erro && <p role="alert" className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{erro}</p>}
        <div className="mt-6 flex items-center gap-2">
          {atual && <button onClick={() => void excluir()} className="flex items-center gap-1.5 rounded-xl px-3 py-2.5 text-sm font-bold text-red-600 hover:bg-red-50"><Trash2 size={16} />Excluir</button>}
          <span className="hidden items-center gap-1 text-xs text-slate-400 sm:flex"><Wrench size={12} />{atual ? `Registrado por ${atual.criadoPor}` : ""}</span>
          <button onClick={onFechar} className="ml-auto rounded-xl px-4 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-100">Cancelar</button>
          <button onClick={() => void salvar()} disabled={salvando || !f.equipamentoId || !f.inicio} className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-60">{salvando ? "Salvando…" : "Salvar"}</button>
        </div>
      </div>
    </div>
  );
}
