'use client'
import { AlertTriangle } from 'lucide-react'
import { useEffect, useState } from 'react'

/** Texto da faixa: "hoje", "amanhã" ou "em N dias". */
export function textoVencimento(dias: number) {
  const quando = dias <= 0 ? 'hoje' : dias === 1 ? 'amanhã' : `em ${dias} dias`
  return `A licença deste sistema expira ${quando}. Entre em contato com o suporte para renovar.`
}

/**
 * Faixa vermelha no topo da tela inicial do totem quando a licença está perto de vencer
 * (o backend só informa os dias dentro do aviso: LICENSE_AVISO_DIAS, padrão 30). Sem aviso, não aparece nada.
 */
export default function LicenseExpiryBanner() {
  const [dias, setDias] = useState<number | null>(null)
  useEffect(() => {
    let ativo = true
    const ler = async () => {
      try {
        const res = await fetch('/api/license/availability', { cache: 'no-store', signal: AbortSignal.timeout(6000) })
        const v = await res.json()
        if (ativo) setDias(res.ok && v.allowed === true && Number.isInteger(v.expiraEmDias) ? v.expiraEmDias : null)
      } catch { /* sem resposta: mantém o que já estava */ }
    }
    void ler()
    const timer = setInterval(() => { void ler() }, 10 * 60_000)
    return () => { ativo = false; clearInterval(timer) }
  }, [])
  if (dias === null) return null
  return (
    <div role="alert" className="license-expiry-banner mb-4 flex w-full items-center justify-center gap-4 rounded-2xl bg-red-600 px-6 py-4 text-center text-2xl font-bold text-white shadow-md">
      <AlertTriangle className="h-8 w-8 shrink-0" aria-hidden="true" />
      <span>{textoVencimento(dias)}</span>
    </div>
  )
}
