import { NextResponse } from 'next/server'
import { licenseBackend } from '@/lib/license-admin'
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export async function GET() {
  const headers = { 'Cache-Control': 'no-store' }
  try {
    const response = await licenseBackend('/clinux/license/availability', 'GET')
    if (!response.ok) throw new Error()
    const result = await response.json()
    // expiraEmDias: só quando a licença vence em breve (aviso na tela inicial do totem).
    const dias = Number.isInteger(result.expiraEmDias) && result.expiraEmDias >= 0 && result.expiraEmDias <= 366 ? result.expiraEmDias : null
    return NextResponse.json(dias === null ? { allowed: result.allowed === true } : { allowed: result.allowed === true, expiraEmDias: dias }, { headers })
  } catch { return NextResponse.json({ allowed: false }, { status: 503, headers }) }
}
