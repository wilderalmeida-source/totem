import { FastifyInstance } from "fastify";
import { z } from "zod";
import { PrismaLog } from "../../config/prismalog";
import { noticeSettings } from '../lib/panel-notices';
import { consultarPrivacidade, salvarPrivacidade, privacidadeSchema } from '../lib/privacidade';

const atraso = z.object({ toleranceMinutes: z.number().int().min(0).max(1440), timeBasis: z.enum(["EXAM", "ARRIVAL"]) });

export async function configuracoesTotemRoutes(fastify: FastifyInstance) {
  fastify.get('/clinux/informativos-config', async () => {
    const rows = await PrismaLog.$queryRaw<Array<{ config: unknown }>>`SELECT config FROM configuracao_informativos WHERE id = 1`;
    return noticeSettings.parse(rows[0]?.config ?? { enabled: true, items: [] });
  });
  fastify.put('/clinux/informativos-config', async (request, reply) => {
    const parsed = noticeSettings.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Informativos inválidos. Confira os campos e as durações.' });
    const json = JSON.stringify(parsed.data);
    await PrismaLog.$executeRaw`INSERT INTO configuracao_informativos (id, config) VALUES (1, ${json}::jsonb) ON CONFLICT (id) DO UPDATE SET config = EXCLUDED.config`;
    return parsed.data;
  });
  fastify.get('/clinux/temas-config', async () => {
    const rows = await PrismaLog.$queryRaw<Array<{ tema: string; modo: string }>>`SELECT tema, modo FROM configuracao_visual WHERE id = 1`;
    return { theme: rows[0]?.tema ?? 'theme2', mode: rows[0]?.modo ?? 'light' };
  });
  fastify.put('/clinux/temas-config', async (request) => {
    const body = z.object({ theme: z.enum(['theme1', 'theme2']), mode: z.enum(['light', 'dark']) }).strict().parse(request.body);
    await PrismaLog.$executeRaw`INSERT INTO configuracao_visual (id, tema, modo) VALUES (1, ${body.theme}, ${body.mode}) ON CONFLICT (id) DO UPDATE SET tema = EXCLUDED.tema, modo = EXCLUDED.modo`;
    return body;
  });
  fastify.get('/clinux/privacidade-config', async () => consultarPrivacidade());
  fastify.put('/clinux/privacidade-config', async (request, reply) => {
    const parsed = privacidadeSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Configuração de privacidade inválida.' });
    await salvarPrivacidade(parsed.data);
    return parsed.data;
  });
  fastify.get("/clinux/atrasos-config", async () => {
    const value = await PrismaLog.configuracao_atraso.findUnique({ where: { id: 1 } });
    return { toleranceMinutes: value?.toleranciaMinutos ?? 0, timeBasis: value?.baseHorario === "EXAME" ? "EXAM" : "ARRIVAL" };
  });
  fastify.put("/clinux/atrasos-config", async (request, reply) => {
    const body = atraso.parse(request.body);
    await PrismaLog.configuracao_atraso.upsert({ where: { id: 1 }, update: { toleranciaMinutos: body.toleranceMinutes, baseHorario: body.timeBasis === "EXAM" ? "EXAME" : "CHEGADA" }, create: { id: 1, toleranciaMinutos: body.toleranceMinutes, baseHorario: body.timeBasis === "EXAM" ? "EXAME" : "CHEGADA" } });
    return reply.send(body);
  });
}
