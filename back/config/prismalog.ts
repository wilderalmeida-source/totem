import { Pool } from 'pg'
import "dotenv/config";
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient as dbPrisma } from "../prisma-logs/app/generated/prisma/clientLog"
export const pool = new Pool({
    connectionString: process.env.LOGS_DATABASE_URL
})
const adapter = new PrismaPg(pool)
export const PrismaLog = new dbPrisma({ adapter })