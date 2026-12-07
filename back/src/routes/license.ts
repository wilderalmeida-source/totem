import { FastifyInstance, FastifyRequest } from 'fastify'
import { PrismaLog } from '../../config/prismalog'
import { recordAudit } from '../lib/persistent-audit'
import { LicenseManager, LicenseError, requiresLicense } from '../lib/license-manager'
import { readLicenseAdminProof } from '../lib/license-admin-proof'

const messages: Record<string, string> = {
  LICENSE_CONFIG_INVALID: 'Configure LICENSE_SERVER_URL e LICENSE_PUBLIC_KEY_JWK no ambiente do backend e recrie o container.',
  LICENSE_FILE_INVALID: 'Arquivo inválido. Envie o JSON de acesso da instalação baixado no painel de licenças.',
  LICENSE_CREDENTIAL_INVALID: 'A credencial não foi reconhecida. Baixe uma nova credencial no painel de licenças.',
  LICENSE_NOT_ACTIVE: 'Esta licença está bloqueada ou expirada no serviço de licenças.',
  LICENSE_SIGNATURE_INVALID: 'Não foi possível confirmar a autenticidade da licença.',
  LICENSE_VERSION_INVALID: 'O serviço retornou uma versão antiga da licença.',
  LICENSE_SERVER_UNREACHABLE: 'Não foi possível conectar ao serviço de licenças. Confira a conexão do backend com a internet.',
  LICENSE_SERVER_UNAVAILABLE: 'O serviço de licenças está temporariamente indisponível.',
  LICENSE_STORAGE_FAILED: 'Não foi possível guardar a licença. Confira o volume persistente do backend.',
}

async function authorized(request: FastifyRequest) {
  const actor = readLicenseAdminProof(request.headers['x-license-admin-proof'], request.headers.authorization,
    request.method, request.url.split('?')[0], request.body)
  if (!actor) return null
  if (actor.source === 'database') {
    const user = await PrismaLog.adminUser.findUnique({ where: { username: actor.sub } })
    if (!user?.active || user.mustChangePassword || user.updatedAt.toISOString() !== actor.version ||
      !user.permissions.some(p => p === '*' || p === 'USUARIOS')) return null
  }
  return actor
}

/**
 * Dias até a licença vencer, em dias do calendário de São Paulo (0 = vence hoje, 1 = amanhã), só quando faltam até
 * LICENSE_AVISO_DIAS (padrão 30; 0 desliga o aviso). Já vencida: null (o totem já fica indisponível).
 */
export function diasParaExpirar(expiraEm: string | null | undefined, agora = Date.now(), env: NodeJS.ProcessEnv = process.env) {
  const limite = Number.parseInt(env.LICENSE_AVISO_DIAS ?? '30', 10)
  const fim = expiraEm ? Date.parse(expiraEm) : NaN
  if (!Number.isFinite(limite) || limite <= 0 || !Number.isFinite(fim) || fim <= agora) return null
  const dia = (ms: number) => Date.parse(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms)))
  const dias = Math.round((dia(fim) - dia(agora)) / 86_400_000)
  return dias <= limite ? Math.max(0, dias) : null
}

export async function licensingRoutes(app: FastifyInstance, manager: LicenseManager) {
  app.addHook('preHandler', async (request, reply) => {
    if (!requiresLicense(request.method, request.routeOptions.url ?? request.url.split('?')[0])) return
    const status = manager.status()
    if (!status.allowed) return reply.code(503).header('Cache-Control', 'no-store').send({
      error: 'Totem temporariamente indisponível. Procure a recepção.', code: 'LICENSE_UNAVAILABLE',
    })
  })
  // Minimal availability is safe for the kiosk; credentials and IDs are admin-only.
  app.get('/clinux/license/availability', async (_request, reply) => {
    reply.header('Cache-Control', 'no-store')
    const status = manager.status()
    const expiraEm = (status as { licenseExpiresAt?: string | null }).licenseExpiresAt
    const dias = status.allowed && expiraEm ? diasParaExpirar(expiraEm) : null
    // Aviso de vencimento na tela inicial do totem: só o número de dias, e só perto do fim.
    return dias === null ? { allowed: status.allowed } : { allowed: status.allowed, expiraEmDias: dias }
  })
  app.get('/clinux/license', async (request, reply) => {
    reply.header('Cache-Control', 'no-store')
    if (!(await authorized(request))) return reply.code(403).send({ error: 'Acesso não permitido.' })
    return manager.status()
  })
  app.post('/clinux/license/activate', { bodyLimit: 8192 }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store')
    const actor = await authorized(request)
    if (!actor) return reply.code(403).send({ error: 'Acesso não permitido.' })
    try {
      const status = await manager.activate(request.body)
      recordAudit({ category: 'ADMIN', actor: actor.sub, action: 'licenca_enviada', step: 'licenciamento',
        metadata: { state: status.state, installationId: status.installationId, outcome: status.allowed ? 'CONCLUIDO' : 'BLOQUEADO' } })
      return status
    } catch (error) {
      const code = error instanceof LicenseError ? error.code : 'LICENSE_STORAGE_FAILED'
      recordAudit({ category: 'ADMIN', actor: actor.sub, action: 'licenca_envio_falhou', step: 'licenciamento', metadata: { code, outcome: 'FALHOU' } })
      return reply.code(error instanceof LicenseError ? error.status : 503).send({ error: messages[code] ?? 'Não foi possível validar a licença.', code })
    }
  })
  app.post('/clinux/license/refresh', { bodyLimit: 1024 }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store')
    const actor = await authorized(request)
    if (!actor) return reply.code(403).send({ error: 'Acesso não permitido.' })
    await manager.refresh()
    const status = manager.status()
    recordAudit({ category: 'ADMIN', actor: actor.sub, action: 'licenca_consultada', step: 'licenciamento', metadata: { state: status.state, outcome: status.errorCode ? 'FALHOU' : 'CONCLUIDO' } })
    return status
  })
}
