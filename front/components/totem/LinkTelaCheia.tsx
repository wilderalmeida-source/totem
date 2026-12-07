'use client'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Loader2, X } from 'lucide-react'

// Abre o link configurado em Temas ocupando a tela inteira do totem, com o botão de fechar sempre visível.
// sandbox: o site pode rodar scripts e formulários, mas não pode abrir janelas nem trocar a página do totem.
export default function LinkTelaCheia({ url, titulo, onClose }: { url: string; titulo: string; onClose: () => void }) {
  const [carregando, setCarregando] = useState(true)
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', tecla)
    const rolagem = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', tecla); document.body.style.overflow = rolagem }
  }, [onClose])
  return createPortal(
    <div className="fixed inset-0 z-[300] bg-white" role="dialog" aria-modal="true" aria-label={titulo}>
      {carregando && <div className="absolute inset-0 flex items-center justify-center text-slate-500" aria-live="polite"><Loader2 className="mr-3 h-10 w-10 animate-spin" /><span className="text-2xl font-semibold">Carregando…</span></div>}
      <iframe src={url} title={titulo} className="absolute inset-0 h-full w-full border-0" onLoad={() => setCarregando(false)}
        sandbox="allow-scripts allow-same-origin allow-forms allow-downloads" referrerPolicy="no-referrer" allow="fullscreen" />
      <button type="button" onClick={onClose} aria-label="Fechar"
        className="fixed right-5 top-5 z-[301] flex h-20 w-20 items-center justify-center rounded-full bg-slate-900/85 text-white shadow-2xl ring-4 ring-white/80 transition active:scale-95">
        <X className="h-10 w-10" strokeWidth={3} />
      </button>
    </div>,
    document.body,
  )
}
