import { z } from 'zod'
import { PrismaLog } from '../../config/prismalog'
import { FORMATOS_NOME } from './nome-privacidade'

// Escolhas de privacidade da clínica (tela Temas). Ficam na coluna JSONB "privacidade" de configuracao_visual.
export const privacidadeSchema = z.object({
  painelNome: z.enum(FORMATOS_NOME),
  historicoNome: z.enum(['primeiro_ultimo', 'abreviado', 'iniciais', 'oculto']),
  // 0 = guardar os logs sem prazo; senão, apaga os registros mais antigos que isso.
  logsRetencaoDias: z.number().int().min(0).max(3650),
}).strict()
export type Privacidade = z.infer<typeof privacidadeSchema>

export function retentionDays(value: string | undefined): number | null {
  if (value === undefined || value === '') return 15
  if (value === '0') return null
  if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 3650) {
    throw new Error('AUDIT_RETENTION_DAYS deve ser inteiro entre 1 e 3650, ou 0 para desativar')
  }
  return Number(value)
}

export const PRIVACIDADE_PADRAO: Privacidade = {
  painelNome: 'completo', historicoNome: 'primeiro_ultimo',
  logsRetencaoDias: retentionDays(process.env.AUDIT_RETENTION_DAYS) ?? 0,
}

// A rotina de exclusão e a tela administrativa exigem uma leitura válida, sem fallback de erro.
export async function consultarPrivacidade(): Promise<Privacidade> {
  const rows = await PrismaLog.$queryRaw<Array<{ privacidade: unknown }>>`SELECT privacidade FROM configuracao_visual WHERE id = 1`
  const salvo = rows.length ? z.record(z.string(), z.unknown()).parse(rows[0].privacidade) : {}
  return privacidadeSchema.parse({ ...PRIVACIDADE_PADRAO, ...salvo })
}

let cache: { valor: Privacidade; expira: number } | undefined

/** Lê a configuração (cache de 30 s). Sem a coluna no banco ou com erro, usa o padrão para não parar painel e totem. */
export async function lerPrivacidade(): Promise<Privacidade> {
  if (cache && Date.now() < cache.expira) return cache.valor
  let valor = PRIVACIDADE_PADRAO
  try {
    valor = await consultarPrivacidade()
  } catch { /* Coluna ainda não criada: o padrão mantém o comportamento anterior. */ }
  cache = { valor, expira: Date.now() + 30_000 }
  return valor
}

export async function salvarPrivacidade(valor: Privacidade) {
  const json = JSON.stringify(valor)
  await PrismaLog.$executeRaw`INSERT INTO configuracao_visual (id, privacidade) VALUES (1, ${json}::jsonb) ON CONFLICT (id) DO UPDATE SET privacidade = EXCLUDED.privacidade`
  cache = { valor, expira: Date.now() + 30_000 }
}
