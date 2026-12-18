import { persistAudit, auditOutbox } from '../lib/persistent-audit'
import { auditQuery, auditExtraFilters, auditPatientFilter } from '../lib/audit-filters'
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { PrismaLog } from '../../config/prismalog'
import { Prisma } from '../../prisma-logs/app/generated/prisma/clientLog'

// scrypt assíncrono: a versão Sync travava o event loop (~50-100 ms por login), parando o painel e o totem.
function scryptAsync(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) => scrypt(password, salt, 64, (error, key) => error ? reject(error) : resolve(key)))
}

async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex')
  return `${salt}:${(await scryptAsync(password, salt)).toString('hex')}`
}

// Usuário inexistente também passa pelo scrypt, para o tempo de resposta não revelar quais usuários existem.
const DUMMY_HASH = `${'0'.repeat(32)}:${'0'.repeat(128)}`

async function verifyPassword(password: string, stored: string | null | undefined) {
  const [salt, expectedHex] = (stored || DUMMY_HASH).split(':')
  if (!salt || !expectedHex) return false
  const actual = await scryptAsync(password, salt)
  const expected = Buffer.from(expectedHex, 'hex')
  return Boolean(stored) && actual.length === expected.length && timingSafeEqual(actual, expected)
}

const strongPassword = z.string().min(12).max(256)
  .regex(/[a-z]/, 'A senha precisa de uma letra minúscula.')
  .regex(/[A-Z]/, 'A senha precisa de uma letra maiúscula.')
  .regex(/[0-9]/, 'A senha precisa de um número.')
  .regex(/[^a-zA-Z0-9]/, 'A senha precisa de um símbolo.')

const permission = z.enum(['ATENCAO', 'VOZ', 'DICIONARIO', 'GUICHES', 'RECEPCOES', 'PAINEIS', 'STATUS', 'LOGS', 'USUARIOS', 'DASHBOARD', 'DIRECAO', 'CENTRAL_ACOES', 'EQUIPAMENTOS', 'EQUIPAMENTOS_GERIR', 'DOCUMENTOS', 'DOCUMENTOS_GERIR', 'DIRETORIA', 'FINANCEIRO', 'DRE', 'DRE_CONFIG', 'DRE_FECHAR', 'DRE_APROVAR', 'FATURAMENTO', 'NPS', 'NPS_CONTATOS', 'NPS_TRATAR', 'NPS_RESPONDER', 'COMERCIAL', 'COMERCIAL_GESTAO', 'REPASSE'])

const auditGroups = {
  EMISSAO: { OR: [
    { step: { in: ['emissao', 'confirmacao', 'logs.contador', 'logs.reserva_numero', 'clinico.contagem', 'clinico.maior_numero', 'clinico.gravar_senha_e_vinculo', 'clinico.gravar_senha_entrega', 'patientSession.senha', 'patientSession/senha', '/clinux/senhas'] } },
  ] },
  SESSAO: { step: { in: ['sessao', 'patientSession'] } },
  COMUNICACAO: { action: { in: ['resposta_backend', 'resposta_next', 'falha_comunicacao', 'requisicao_falhou', 'proxy_resposta', 'proxy_falhou'] } },
  AUDIO: { OR: [
    { step: { startsWith: 'audio.' } }, { step: { startsWith: 'painel.' } },
    { step: 'tcp.2345' }, { step: '/clinux/voice' },
  ] },
  PACIENTES: { OR: [
    { step: { in: ['pacientesRoute.GET', 'patientSession.POST', '/clinux/pacientes', 'busca_complementar', 'cadastro'] } },
    { step: { startsWith: '/clinux/totem/' } },
  ] },
} satisfies Record<string, Prisma.AuditLogWhereInput>

export async function adminRoutes(fastify: FastifyInstance) {
  fastify.get('/clinux/audit/health', async (_request, reply) => {
    reply.header('Cache-Control', 'no-store')
    return auditOutbox.health()
  })
  fastify.post('/clinux/admin/users/session', async (request, reply) => {
    const body = z.object({ username: z.string().min(1).max(100), version: z.string() }).strict().parse(request.body)
    const user = await PrismaLog.adminUser.findUnique({ where: { username: body.username } })
    if (!user?.active || user.updatedAt.toISOString() !== body.version) {
      return reply.code(401).send({ error: 'Sessao encerrada.' })
    }
    return { permissions: user.permissions, mustChangePassword: user.mustChangePassword }
  })
  fastify.post('/clinux/admin/users/verify', async (request, reply) => {
    const body = z.object({ username: z.string().min(1).max(100), password: z.string().min(1).max(256) }).parse(request.body)
    const user = await PrismaLog.adminUser.findUnique({ where: { username: body.username } })
    if (!(await verifyPassword(body.password, user?.passwordHash)) || !user || !user.active) {
      return reply.code(401).send({ error: 'Usuário ou senha inválidos.' })
    }
    return { username: user.username, displayName: user.displayName, mustChangePassword: user.mustChangePassword, permissions: user.permissions, version: user.updatedAt.toISOString() }
  })

  fastify.get('/clinux/admin/users', async () => PrismaLog.adminUser.findMany({
    select: { id: true, username: true, displayName: true, active: true, mustChangePassword: true, permissions: true, createdAt: true, updatedAt: true },
    orderBy: { username: 'asc' },
  }))

  fastify.post('/clinux/admin/users', async (request, reply) => {
    const body = z.object({
      username: z.string().trim().min(3).max(100).regex(/^[a-zA-Z0-9._-]+$/),
      displayName: z.string().trim().min(2).max(150),
      password: strongPassword,
      permissions: z.array(permission).min(1),
    }).parse(request.body)
    if (body.password.toLowerCase().includes(body.username.toLowerCase())) return reply.code(400).send({ error: 'A senha não pode conter o usuário.' })
    const user = await PrismaLog.adminUser.create({ data: { username: body.username, displayName: body.displayName, passwordHash: await hashPassword(body.password), permissions: body.permissions } })
    return reply.code(201).send({ id: user.id, username: user.username, displayName: user.displayName, active: user.active, mustChangePassword: user.mustChangePassword, permissions: user.permissions })
  })

  fastify.patch('/clinux/admin/users/:id', async (request) => {
    const { id } = z.object({ id: z.coerce.number().int().positive() }).parse(request.params)
    const body = z.object({ displayName: z.string().trim().min(2).max(150).optional(), password: strongPassword.optional(), active: z.boolean().optional(), permissions: z.array(permission).min(1).optional() }).parse(request.body)
    return PrismaLog.adminUser.update({ where: { id }, data: { displayName: body.displayName, active: body.active, permissions: body.permissions, ...(body.password ? { passwordHash: await hashPassword(body.password), mustChangePassword: true } : {}) }, select: { id: true, username: true, displayName: true, active: true, mustChangePassword: true, permissions: true } })
  })

  fastify.delete('/clinux/admin/users/:id', async (request, reply) => {
    const { id } = z.object({ id: z.coerce.number().int().positive() }).parse(request.params)
    const user = await PrismaLog.adminUser.findUnique({ where: { id }, select: { id: true, username: true } })
    if (!user) return reply.code(404).send({ error: 'Usuário não encontrado.' })
    await PrismaLog.adminUser.delete({ where: { id } })
    return reply.code(204).send()
  })

  fastify.post('/clinux/admin/users/change-password', async (request, reply) => {
    const body = z.object({ username: z.string().min(1).max(100), currentPassword: z.string().min(1).max(256), newPassword: strongPassword }).parse(request.body)
    const user = await PrismaLog.adminUser.findUnique({ where: { username: body.username } })
    if (!user || !user.active || !(await verifyPassword(body.currentPassword, user.passwordHash))) return reply.code(401).send({ error: 'Senha atual inválida.' })
    if (await verifyPassword(body.newPassword, user.passwordHash)) return reply.code(400).send({ error: 'A nova senha deve ser diferente da atual.' })
    if (body.newPassword.toLowerCase().includes(user.username.toLowerCase())) return reply.code(400).send({ error: 'A senha não pode conter o usuário.' })
    // Devolve a versão nova (updatedAt) e as permissões: o front grava a sessão com elas. Sem a versão, a sessão
    // antiga deixa de valer e o usuário voltava para o login e, de lá, para a troca de senha de novo.
    const atualizado = await PrismaLog.adminUser.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(body.newPassword), mustChangePassword: false }, select: { permissions: true, updatedAt: true } })
    return { ok: true, permissions: atualizado.permissions, version: atualizado.updatedAt.toISOString() }
  })

  fastify.post('/clinux/audit', async (request, reply) => {
    const body = z.object({ eventId: z.string().uuid().optional(), createdAt: z.string().datetime().optional(), sessionId: z.string().max(100).optional(), actor: z.string().max(100).optional(), category: z.enum(['TOTEM', 'ADMIN']), action: z.string().min(1).max(100), step: z.string().max(100).optional(), metadata: z.record(z.unknown()).optional() }).parse(request.body)
    await persistAudit(body)
    return reply.code(201).send({ ok: true })
  })

  fastify.get('/clinux/audit', async (request, reply) => {
    const query = auditQuery.parse(request.query)
    let matchingFlows: string[] | undefined
    if (query.patientName) {
      const matches = await PrismaLog.auditLog.findMany({
        where: { AND: [auditPatientFilter(query.patientName),
          ...(query.from || query.to ? [{ createdAt: { gte: query.from, lte: query.to } }] : []),
          ...(query.device ? [{ metadata: { path: ['device'], equals: query.device } }] : []),
        ] }, select: { sessionId: true }, distinct: ['sessionId'], take: 501,
      })
      if (matches.length > 500) return reply.code(422).send({ error: 'Muitos atendimentos encontrados. Informe um nome mais completo ou reduza o período.' })
      matchingFlows = matches.flatMap(item => item.sessionId ? [item.sessionId] : [])
    }
    const where: Prisma.AuditLogWhereInput = {
      ...(query.category ? { category: query.category } : {}),
      ...(query.flow ? { OR: [{ sessionId: query.flow }, { metadata: { path: ['traceId'], equals: query.flow } }] } : {}),
      ...(query.device ? { metadata: { path: ['device'], equals: query.device } } : {}),
      AND: [...auditExtraFilters(query), ...(query.group ? [auditGroups[query.group]] : []), ...(matchingFlows ? [{ sessionId: { in: matchingFlows } }] : [])],
    }
    if (query.view === 'flows') {
      // Um atendimento por item: os filtros escolhem os atendimentos e todos os eventos deles voltam juntos,
      // para o resumo não ficar cortado entre páginas.
      const groups = await PrismaLog.auditLog.groupBy({
        by: ['sessionId'], where: { AND: [where, { sessionId: { not: null } }, { category: 'TOTEM' }] },
        _max: { createdAt: true }, orderBy: { _max: { createdAt: 'desc' } },
        skip: (query.page - 1) * query.limit, take: query.limit + 1,
      })
      const flows = groups.slice(0, query.limit).flatMap(group => group.sessionId ? [group.sessionId] : [])
      const items = flows.length ? await PrismaLog.auditLog.findMany({ where: { sessionId: { in: flows } }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: 5000 }) : []
      return { items: items.map((item) => ({ ...item, id: item.id.toString() })), flows, hasMore: groups.length > query.limit, page: query.page }
    }
    const [items, total] = await Promise.all([PrismaLog.auditLog.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (query.page - 1) * query.limit, take: query.limit }), PrismaLog.auditLog.count({ where })])
    return { items: items.map((item) => ({ ...item, id: item.id.toString() })), total, page: query.page }
  })
}
