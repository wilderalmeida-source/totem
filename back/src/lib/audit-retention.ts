import { PrismaLog } from '../../config/prismalog'
import { recordAudit } from './persistent-audit'

import { consultarPrivacidade } from './privacidade'

export function startAuditRetention() {
  let running = false
  const clean = async () => {
    if (running) return
    running = true
    try {
      const { logsRetencaoDias: days } = await consultarPrivacidade()
      if (days === 0) return
      const cutoff = new Date(Date.now() - days * 86400000)
      // Bounded batch, restricted to the logs database. Never lock clinical tables.
      const removed = await PrismaLog.$executeRaw`
        DELETE FROM "AuditLog" WHERE "id" IN (
          SELECT "id" FROM "AuditLog" WHERE "createdAt" < ${cutoff}
          ORDER BY "createdAt", "id" LIMIT 1000 FOR UPDATE SKIP LOCKED
        )
      `
      if (removed > 0) recordAudit({ category: 'ADMIN', actor: 'sistema', action: 'logs_retencao_aplicada',
        step: 'administracao', metadata: { days, cutoff: cutoff.toISOString(), removed, outcome: 'CONCLUIDO' } })
    } catch {
      console.error('AUDIT_RETENTION_FAILED')
      recordAudit({ category: 'ADMIN', actor: 'sistema', action: 'logs_retencao_falhou',
        step: 'administracao', metadata: { outcome: 'FALHOU' } })
    } finally { running = false }
  }
  const timer = setInterval(() => { void clean() }, 60000)
  timer.unref()
  void clean()
  return () => clearInterval(timer)
}
