// Gerenciador de documentos (front). O arquivo vai do navegador direto para o Backblaze B2 com um link assinado
// (o servidor só reserva, confere e grava a ficha). Ver/baixar abre um link assinado que expira.

export type Entidade = "equipamento" | "chamado";
export type Vinculo = { entidade: Entidade; ref: string };
export type Categoria = { id: number; nome: string; descricao: string | null; exigeValidade: boolean; ativo: boolean; ordem: number };
export type Versao = { id: number; numero: number; nomeArquivo: string; tipo: string; tamanho: number; sha256: string | null; comentario: string | null; enviadoPor: string; enviadoEm: string };
export type Documento = {
  id: number; titulo: string; descricao: string | null; categoriaId: number | null; categoria: string | null
  numero: string | null; fornecedor: string | null; dataDocumento: string | null; validade: string | null; valor: number | null
  tags: string[]; sigiloso: boolean; versaoAtual: Versao | null; versoes: number; vinculos: Vinculo[]
  excluidoEm: string | null; excluidoPor: string | null; criadoEm: string; criadoPor: string; atualizadoEm: string; atualizadoPor: string
};
export type Ficha = {
  titulo: string; descricao: string | null; categoriaId: number | null; numero: string | null; fornecedor: string | null
  dataDocumento: string | null; validade: string | null; valor: number | null; tags: string[]; sigiloso: boolean; vinculos: Vinculo[]
};
export type ConfigDocumentos = {
  armazenamento: boolean; tamanhoMaximo: number; minutosLink: number; tiposAceitos: Record<string, string[]>; ia: boolean
  categorias: Categoria[]; resumo: { total: number; bytes: number; vencidos: number; vencendo: number } | null
  pode: { ver: boolean; verTodos: boolean; gerir: boolean; gerirTodos: boolean }
};
export type Evento = { id: number; tipo: string; versao: number | null; detalhe: unknown; por: string; em: string };

export const ROTULO_ENTIDADE: Record<Entidade, string> = { equipamento: "Equipamento", chamado: "Chamado" };
export const ROTULO_EVENTO: Record<string, string> = {
  enviou: "Enviou o documento", nova_versao: "Enviou nova versão", visualizou: "Visualizou", baixou: "Baixou", editou: "Editou a ficha",
  vinculou: "Ligou a um item", lixeira: "Mandou para a lixeira", restaurou: "Restaurou da lixeira", restaurou_versao: "Voltou para uma versão anterior",
  leu_os: "IA leu a OS",
};
export const chaveVinculo = (v: Vinculo) => `${v.entidade}:${v.ref}`;

export function formatarBytes(n: number) {
  if (n < 1024) return `${n} B`;
  const u = ["KB", "MB", "GB", "TB"]; let v = n / 1024, i = 0;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v.toLocaleString("pt-BR", { maximumFractionDigits: v < 10 ? 1 : 0 })} ${u[i]}`;
}
export const dataBr = (d: string | null) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "—");
export const dataHoraBr = (d: string) => new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Situação da validade em relação a hoje (data ISO local). */
export function situacaoValidade(validade: string | null, hoje: string): "vencido" | "vencendo" | "ok" | null {
  if (!validade) return null;
  if (validade < hoje) return "vencido";
  const limite = new Date(`${hoje}T12:00:00Z`); limite.setUTCDate(limite.getUTCDate() + 30);
  return validade <= limite.toISOString().slice(0, 10) ? "vencendo" : "ok";
}

/** Título sugerido a partir do nome do arquivo (sem extensão, sem _ e -). */
export const tituloDoArquivo = (nome: string) => nome.replace(/\.[a-z0-9]{1,5}$/i, "").replace(/[_]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 200) || nome;

export const extensoesAceitas = (tipos: Record<string, string[]>) => [...new Set(Object.values(tipos).flat())].map(e => `.${e}`).join(",");

/** SHA-256 do arquivo (detecta duplicados). Navegador sem HTTPS não tem crypto.subtle: segue sem o hash. */
export async function hashArquivo(f: File): Promise<string | null> {
  if (typeof crypto === "undefined" || !crypto.subtle || f.size > 200 * 1024 * 1024) return null;
  try { return [...new Uint8Array(await crypto.subtle.digest("SHA-256", await f.arrayBuffer()))].map(b => b.toString(16).padStart(2, "0")).join(""); }
  catch { return null; }
}

async function json<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { cache: "no-store", ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { error?: string }).error ?? `Erro ${r.status}`);
  return j as T;
}
export const api = {
  get: <T,>(url: string) => json<T>(url),
  post: <T,>(url: string, corpo?: unknown) => json<T>(url, { method: "POST", body: JSON.stringify(corpo ?? {}) }),
  put: <T,>(url: string, corpo: unknown) => json<T>(url, { method: "PUT", body: JSON.stringify(corpo) }),
  del: <T,>(url: string) => json<T>(url, { method: "DELETE" }),
};
const BASE = "/api/backend/clinux/documentos";
export const urlDocs = (sufixo = "") => `${BASE}${sufixo}`;

/** PUT direto no B2 com progresso (fetch não informa progresso de envio). */
function putComProgresso(url: string, arquivo: File, cabecalhos: Record<string, string>, onProgresso: (pct: number) => void, sinal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("PUT", url);
    for (const [k, v] of Object.entries(cabecalhos)) x.setRequestHeader(k, v);
    x.upload.onprogress = e => { if (e.lengthComputable) onProgresso(Math.round((e.loaded / e.total) * 100)); };
    x.onload = () => (x.status >= 200 && x.status < 300 ? resolve() : reject(new Error(`O armazenamento recusou o arquivo (HTTP ${x.status}).`)));
    // Erro de rede no PUT quase sempre é o CORS do bucket sem a origem deste sistema.
    x.onerror = () => reject(new Error("Não foi possível enviar ao armazenamento. Verifique a internet e se o CORS do bucket no Backblaze libera este endereço."));
    x.onabort = () => reject(new Error("Envio cancelado."));
    sinal?.addEventListener("abort", () => x.abort());
    x.send(arquivo);
  });
}

export type ResultadoEnvio = { documento: Documento };
export type EtapaEnvio = "hash" | "reservando" | "enviando" | "conferindo";

/**
 * Envia um arquivo: reserva no servidor, PUT direto no B2 e confirma.
 * alvo = ficha de um documento novo, ou { documentoId } para uma nova versão.
 * Se houver arquivo idêntico já guardado, chama aoDuplicado (devolver false cancela).
 */
export async function enviarDocumento(arquivo: File, alvo: { ficha: Ficha } | { documentoId: number; comentario?: string | null }, o: {
  onEtapa?: (e: EtapaEnvio) => void; onProgresso?: (pct: number) => void; aoDuplicado?: (docs: Array<{ id: number; titulo: string }>) => boolean | Promise<boolean>; sinal?: AbortSignal
} = {}): Promise<ResultadoEnvio | null> {
  o.onEtapa?.("hash");
  const sha256 = await hashArquivo(arquivo);
  o.onEtapa?.("reservando");
  const res = await api.post<{ envioId: number; url: string; cabecalhos: Record<string, string>; duplicados: Array<{ id: number; titulo: string }> }>(urlDocs("/envios"), {
    nome: arquivo.name, tipo: arquivo.type, tamanho: arquivo.size, sha256, documentoId: "documentoId" in alvo ? alvo.documentoId : null,
  });
  if (res.duplicados.length && o.aoDuplicado && !(await o.aoDuplicado(res.duplicados))) return null;
  o.onEtapa?.("enviando");
  await putComProgresso(res.url, arquivo, res.cabecalhos, p => o.onProgresso?.(p), o.sinal);
  o.onEtapa?.("conferindo");
  return api.post<ResultadoEnvio>(urlDocs(`/envios/${res.envioId}/confirmar`), "documentoId" in alvo
    ? { documentoId: alvo.documentoId, comentario: alvo.comentario ?? null }
    : { ficha: alvo.ficha });
}

/** Abre o documento (nova aba) ou baixa, com link temporário. A aba é aberta antes do pedido para o navegador não bloquear. */
export async function abrirDocumento(id: number, modo: "ver" | "baixar", versaoId?: number) {
  const aba = modo === "ver" ? window.open("about:blank", "_blank") : null;
  try {
    const r = await api.post<{ url: string; abreNoNavegador: boolean }>(urlDocs(`/${id}/link`), { modo, versaoId });
    if (aba) { aba.opener = null; aba.location.href = r.url; }
    else { const a = document.createElement("a"); a.href = r.url; a.rel = "noopener"; document.body.appendChild(a); a.click(); a.remove(); }
  } catch (e) { aba?.close(); throw e; }
}

export const fichaVazia = (vinculos: Vinculo[] = []): Ficha => ({
  titulo: "", descricao: null, categoriaId: null, numero: null, fornecedor: null, dataDocumento: null, validade: null, valor: null, tags: [], sigiloso: false, vinculos,
});
export const fichaDe = (d: Documento): Ficha => ({
  titulo: d.titulo, descricao: d.descricao, categoriaId: d.categoriaId, numero: d.numero, fornecedor: d.fornecedor, dataDocumento: d.dataDocumento,
  validade: d.validade, valor: d.valor, tags: d.tags, sigiloso: d.sigiloso, vinculos: d.vinculos.map(v => ({ entidade: v.entidade, ref: v.ref })),
});
