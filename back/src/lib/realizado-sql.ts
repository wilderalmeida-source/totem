import { Prisma } from '../../prisma/app/generated/prisma/client'

// Exame realizado, regra unica para todas as telas.
// Paciente que agendou e nao veio fica no Clinux como atendimento nao cancelado, mas sem ficha, entrada
// ou saida: nao e producao, nao e pendencia de faturamento e nao entra em receita.
// O painel do Clinux (Gestao a Vista) usa o mesmo criterio. Exame ja ligado a uma fatura (cd_lancamento)
// continua contando, para o faturado bater com o enviado ao convenio.
// Obs.: SQL somente com caracteres LATIN1 (banco do Clinux).

const apelido = (s: string) => { if (!/^[a-z][a-z0-9_]*$/.test(s)) throw new Error('apelido invalido'); return s }

// Paciente chegou (alias de atendimentos).
export const chegouTexto = (a = 'a') => { a = apelido(a); return `(${a}.dt_hora_ficha IS NOT NULL OR ${a}.dt_hora_entrada IS NOT NULL OR ${a}.dt_hora_saida IS NOT NULL)` }
// Exame realizado (alias de atendimentos e de exames).
export const realizadoTexto = (a = 'a', e = 'e') => `(${chegouTexto(a)} OR ${apelido(e)}.cd_lancamento IS NOT NULL)`

export const chegou = (a = 'a') => Prisma.raw(chegouTexto(a))
export const realizado = (a = 'a', e = 'e') => Prisma.raw(realizadoTexto(a, e))
