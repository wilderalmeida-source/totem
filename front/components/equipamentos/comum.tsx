"use client";

import { useEffect, useState, type ReactNode } from "react";
import { CheckCircle2, CircleDashed, XCircle } from "lucide-react";
import { SITUACAO, type ResultadoTeste, type Situacao } from "@/lib/equipamentos";

/** Permissões do usuário logado: pode ver (EQUIPAMENTOS) e pode gerir (EQUIPAMENTOS_GERIR). */
export function usePermissaoEquipamentos() {
  const [gerir, setGerir] = useState(false);
  useEffect(() => {
    fetch("/api/auth/session", { cache: "no-store" }).then(r => r.json())
      .then(d => { const p: string[] = d.permissions ?? []; setGerir(p.includes("*") || p.includes("EQUIPAMENTOS_GERIR")); })
      .catch(() => setGerir(false));
  }, []);
  return { gerir };
}

/** Lê o arquivo (ou só os primeiros `limite` bytes) em base64, sem o prefixo "data:". */
export function arquivoBase64(arquivo: Blob, limite?: number): Promise<string> {
  const parte = limite && arquivo.size > limite ? arquivo.slice(0, limite) : arquivo;
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(new Error("Não foi possível ler o arquivo."));
    r.readAsDataURL(parte);
  });
}

export async function enviar<T>(url: string, metodo: string, corpo?: unknown): Promise<T> {
  const res = await fetch(url, { method: metodo, headers: corpo ? { "Content-Type": "application/json" } : undefined, body: corpo ? JSON.stringify(corpo) : undefined });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error ?? (res.status === 403 ? "Você não tem permissão para esta ação." : "Não foi possível concluir."));
  return j as T;
}

export function SeloSituacao({ situacao }: { situacao: Situacao }) {
  const s = SITUACAO[situacao];
  return <span className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold" style={{ color: s.cor, background: s.fundo, borderColor: s.borda }}>
    <span className="h-2 w-2 rounded-full" style={{ background: s.cor }} />{s.nome}
  </span>;
}

function Linha({ ok, rotulo, detalhe }: { ok: boolean | null; rotulo: string; detalhe: ReactNode }) {
  const Icone = ok === null ? CircleDashed : ok ? CheckCircle2 : XCircle;
  return (
    <li className="flex items-start gap-2">
      <Icone size={16} className={`mt-0.5 shrink-0 ${ok === null ? "text-slate-400" : ok ? "text-emerald-600" : "text-red-600"}`} />
      <span><b className="text-slate-800">{rotulo}</b> <span className="text-slate-500">{detalhe}</span></span>
    </li>
  );
}

/** Resultado do teste: ping, porta TCP e C-ECHO. */
export function ResultadoTesteView({ teste, compacto = false }: { teste: ResultadoTeste; compacto?: boolean }) {
  const ms = (v: number | null) => (v === null ? "" : `${v} ms`);
  if (compacto) {
    const item = (ok: boolean | null, nome: string) => (
      <span className={`inline-flex items-center gap-1 ${ok === null ? "text-slate-400" : ok ? "text-emerald-700" : "text-red-600"}`}>
        {ok === null ? <CircleDashed size={13} /> : ok ? <CheckCircle2 size={13} /> : <XCircle size={13} />}{nome}
      </span>
    );
    return <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold">{item(teste.ping.ok, "Ping")}{item(teste.echo.ok, "C-ECHO")}
      <span className="font-normal text-slate-400">{new Date(teste.em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</span></span>;
  }
  return (
    <ul className="space-y-1.5 text-sm">
      <Linha ok={teste.ping.ok} rotulo="Ping" detalhe={teste.ping.ok ? ms(teste.ping.ms) || "respondeu" : teste.ping.erro} />
      <Linha ok={teste.tcp.ok} rotulo={`Porta ${teste.porta}`} detalhe={teste.tcp.ok ? `aberta ${ms(teste.tcp.ms)}` : teste.tcp.erro} />
      <Linha ok={teste.echo.ok} rotulo={`C-ECHO (${teste.aeTitle})`} detalhe={teste.echo.ok ? `respondeu (status 0000) ${ms(teste.echo.ms)}` : teste.echo.erro} />
    </ul>
  );
}

export const campo = "h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100";
export function Rotulo({ texto, children, className = "" }: { texto: string; children: ReactNode; className?: string }) {
  return <label className={`block ${className}`}><span className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-500">{texto}</span>{children}</label>;
}
