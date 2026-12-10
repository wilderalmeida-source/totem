"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { BellRing, X } from "lucide-react";

// Integração com o app Android do Comercial (Capacitor). No navegador comum não faz nada.
// Dentro do app: pede permissão de notificação, registra o celular para o usuário logado,
// abre a visita ao tocar na notificação e desregistra o celular ao clicar em "Sair".

type Ouvinte = { remove: () => Promise<void> };
type Push = {
  checkPermissions: () => Promise<{ receive: string }>;
  requestPermissions: () => Promise<{ receive: string }>;
  register: () => Promise<void>;
  createChannel?: (c: { id: string; name: string; description?: string; importance?: number; visibility?: number; vibration?: boolean }) => Promise<void>;
  addListener: (evento: string, fn: (dados: never) => void) => Promise<Ouvinte>;
};
type Capacitor = { isNativePlatform?: () => boolean; getPlatform?: () => string; Plugins?: { PushNotifications?: Push } };
type Aviso = { titulo: string; corpo: string; url: string };

const CHAVE_TOKEN = "comercial-fcm-token";
const capacitor = () => (typeof window === "undefined" ? undefined : (window as unknown as { Capacitor?: Capacitor }).Capacitor);
const urlSegura = (u: unknown) => (typeof u === "string" && /^\/comercial(\/|\?|$)/.test(u) ? u : "/comercial/visitas");
let iniciado = false;

async function enviarToken(token: string) {
  const plataforma = capacitor()?.getPlatform?.() === "ios" ? "ios" : "android";
  const r = await fetch("/api/backend/clinux/comercial/dispositivos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, plataforma }) });
  if (r.ok) localStorage.setItem(CHAVE_TOKEN, token);
}

export default function AppNativo() {
  const pathname = usePathname();
  const [aviso, setAviso] = useState<Aviso | null>(null);

  useEffect(() => {
    const cap = capacitor();
    const push = cap?.Plugins?.PushNotifications;
    // Só registra depois do login, nas telas do Comercial (o token fica associado ao usuário da sessão).
    if (!cap?.isNativePlatform?.() || !push || iniciado || !pathname.startsWith("/comercial")) return;
    iniciado = true;
    (async () => {
      await push.addListener("registration", ((t: { value: string }) => { enviarToken(t.value).catch(() => undefined); }) as (d: never) => void);
      await push.addListener("pushNotificationActionPerformed", ((a: { notification?: { data?: { url?: string } } }) => {
        window.location.assign(urlSegura(a.notification?.data?.url));
      }) as (d: never) => void);
      // Com o app aberto o Android não mostra a notificação: aparece um aviso no topo da tela.
      await push.addListener("pushNotificationReceived", ((n: { title?: string; body?: string; data?: { url?: string } }) => {
        setAviso({ titulo: n.title ?? "Comercial", corpo: n.body ?? "", url: urlSegura(n.data?.url) });
      }) as (d: never) => void);
      await push.createChannel?.({ id: "visitas", name: "Visitas", description: "Lembretes das visitas agendadas", importance: 5, visibility: 1, vibration: true }).catch(() => undefined);
      let perm = await push.checkPermissions();
      if (perm.receive === "prompt" || perm.receive === "prompt-with-rationale") perm = await push.requestPermissions();
      if (perm.receive === "granted") await push.register();
    })().catch(() => { iniciado = false; });
  }, [pathname]);

  // "Sair": tira o celular da lista antes de encerrar a sessão (para não receber avisos de outra pessoa).
  useEffect(() => {
    if (!capacitor()?.isNativePlatform?.()) return;
    const aoEnviar = (e: SubmitEvent) => {
      const form = e.target as HTMLFormElement | null;
      const token = localStorage.getItem(CHAVE_TOKEN);
      if (!form || !token || !form.action.endsWith("/api/auth/logout")) return;
      e.preventDefault();
      localStorage.removeItem(CHAVE_TOKEN);
      fetch("/api/backend/clinux/comercial/dispositivos", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) })
        .catch(() => undefined)
        .finally(() => { iniciado = false; form.submit(); });
    };
    document.addEventListener("submit", aoEnviar, true);
    return () => document.removeEventListener("submit", aoEnviar, true);
  }, []);

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 8000);
    return () => clearTimeout(t);
  }, [aviso]);

  if (!aviso) return null;
  return (
    <div className="fixed inset-x-3 top-3 z-[100] mx-auto flex max-w-md items-start gap-3 rounded-2xl border border-blue-200 bg-white p-4 shadow-2xl">
      <BellRing size={20} className="mt-0.5 shrink-0 text-blue-600" />
      <button type="button" className="min-w-0 flex-1 text-left" onClick={() => window.location.assign(aviso.url)}>
        <p className="text-sm font-bold text-slate-900">{aviso.titulo}</p>
        {aviso.corpo && <p className="mt-0.5 text-sm text-slate-600">{aviso.corpo}</p>}
      </button>
      <button type="button" aria-label="Fechar aviso" onClick={() => setAviso(null)} className="text-slate-400 hover:text-slate-700"><X size={18} /></button>
    </div>
  );
}
