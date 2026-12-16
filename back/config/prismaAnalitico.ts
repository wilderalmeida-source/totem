import { Pool } from 'pg'
import "dotenv/config";
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient as dbPrisma } from "../prisma/app/generated/prisma/client"

// Conexões SÓ dos analíticos (dashboards, financeiro, faturamento, DRE, repasse, comercial, Ajudante), separadas das
// do totem/painel/guichê (config/prismaDB). Assim uma consulta pesada nunca ocupa as conexões que o totem usa:
// quando os analíticos passam do limite, as consultas deles esperam na fila DESTE pool, e o totem segue livre.
//   ANALITICO_POOL_MAX     conexões simultâneas dos analíticos (padrão 4). Mais = analíticos mais rápidos em paralelo,
//                          porém mais carga no servidor do Clinux.
//   ANALITICO_TIMEOUT_MS   tempo máximo de UMA consulta (padrão 120000 = 2 min). Passou disso, o Postgres cancela a
//                          consulta e a tela mostra erro, em vez de prender o banco indefinidamente.
// Somente leitura: o Clinux nunca é alterado pelos analíticos.
const inteiro = (v: string | undefined, padrao: number, min: number, max: number) => {
  const n = Number(v)
  return Number.isFinite(n) && n >= min ? Math.min(Math.floor(n), max) : padrao
}

export const LIMITES_ANALITICO = {
  conexoes: inteiro(process.env.ANALITICO_POOL_MAX, 4, 1, 20),
  timeoutMs: inteiro(process.env.ANALITICO_TIMEOUT_MS, 120_000, 5_000, 600_000),
}

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: LIMITES_ANALITICO.conexoes,
  statement_timeout: LIMITES_ANALITICO.timeoutMs,
  idleTimeoutMillis: 60_000,
  // Aparece em pg_stat_activity: dá para ver no servidor quem está consultando.
  application_name: 'totem-analiticos',
})
const adapter = new PrismaPg(pool)

export const prisma = new dbPrisma({ adapter })
