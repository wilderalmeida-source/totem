import { Prisma } from '../../prisma/app/generated/prisma/client'

// Glosa de um exame (alias "e" = exames), regra unica para todas as telas.
// O Clinux marca a glosa com data/motivo/flag, mas na maioria das vezes nao grava o valor (nr_vl_glosa = 0).
// Nesses casos a glosa e o que nao foi recebido: valor do convenio menos o "V. Conciliado" (nr_ft_convenio).
// Recebimento parcial: so a diferenca conta como glosa.
// Obs.: SQL somente com caracteres LATIN1 (banco do Clinux).

export const temGlosa = Prisma.sql`(COALESCE(e.nr_vl_glosa, 0) > 0 OR e.cd_glosa_tiss IS NOT NULL OR e.sn_glosa IS TRUE OR e.dt_glosa IS NOT NULL)`

export const valorGlosa = Prisma.sql`(CASE
  WHEN COALESCE(e.nr_vl_glosa, 0) > 0 THEN e.nr_vl_glosa
  WHEN ${temGlosa} THEN GREATEST(COALESCE(e.nr_vl_convenio, 0) - COALESCE(e.nr_ft_convenio, 0), 0)
  ELSE 0 END)`
