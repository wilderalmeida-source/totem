import { z } from 'zod'
import { prisma } from '../../../config/prismaAnalitico'
import { perguntar } from '../ajuda'
import * as C from '../ajuda-dados/consultas'
import { executarIntencao, PERMISSOES_INTENCAO, pode, type Listas, type Parametros, type RespostaDados } from '../ajuda-dados/intencoes'
import { DIAS_SEMANA, extrairDiaSemana, extrairMedicos, extrairModalidade, extrairPeriodo, type Opcao, type Periodo } from '../ajuda-dados/parametros'
import { picosPorSetor } from '../dashboard-espera'
import { carregarPicos } from '../../routes/dashboard'
import type { Anonimizador } from './anonimizar'
import type { DefinicaoFerramenta } from './cloudflare'

// Ferramentas que a IA pode pedir. Todas rodam AQUI, no back, só leitura, e devolvem totais (nunca dados de
// paciente). Cada uma exige as mesmas permissões da tela/pergunta equivalente; a IA só recebe a lista das
// ferramentas que o usuário pode usar. O resultado vai para a IA com os nomes trocados por códigos; o usuário
// recebe a tabela original (com nomes), montada aqui e não pela IA.

export type CtxFerramenta = { hoje: string; permissoes: string[]; anon: Anonimizador; listas: Listas }
export type ResultadoFerramenta = { paraIA: unknown; dados?: RespostaDados }
type Ferramenta = {
  nome: string; descricao: string; permissoes: string[] | null
  parametros: Record<string, unknown>
  executar: (args: Record<string, unknown>, ctx: CtxFerramenta) => Promise<ResultadoFerramenta>
}

const P = {
  periodo: { type: 'string', description: 'Período em português: "hoje", "ontem", "esta semana", "semana passada", "este mês", "mês passado", "este ano", "últimos 30 dias", nome do mês ("novembro") ou "AAAA-MM-DD a AAAA-MM-DD". Omitir usa o padrão da ferramenta.' },
  medico: { type: 'string', description: 'Médico como o usuário escreveu (pode ser um código como [Médico 1]). Omitir = todos.' },
  modalidade: { type: 'string', description: 'Modalidade: RM/ressonância, TC/tomografia, US/ultrassom, RX/raio-x, mamografia, densitometria. Omitir = todas.' },
  dia_semana: { type: 'string', description: 'Dia da semana: segunda, terça, quarta, quinta, sexta, sábado ou domingo.' },
  turno: { type: 'string', enum: ['manha', 'tarde', 'dia'], description: 'manha (antes das 12h), tarde (a partir das 12h) ou dia (dia todo).' },
  quantidade: { type: 'integer', minimum: 1, maximum: 30, description: 'Quantidade de colaboradores na recepção/agendamento.' },
}
const obj = (props: Array<keyof typeof P>, obrigatorios: Array<keyof typeof P> = []) =>
  ({ type: 'object', properties: Object.fromEntries(props.map(k => [k, P[k]])), required: obrigatorios })

const texto = z.string().trim().max(120)
const argsSchema = z.object({
  periodo: texto.optional(), medico: texto.optional(), modalidade: texto.optional(), dia_semana: texto.optional(),
  turno: z.enum(['manha', 'tarde', 'dia']).optional(), quantidade: z.coerce.number().int().min(1).max(30).optional(),
}).passthrough()

/** Período de um texto livre ou "AAAA-MM-DD a AAAA-MM-DD" (máximo de 1 ano). */
export function periodoDoTexto(t: string, hoje: string): Periodo | null {
  const m = t.match(/(\d{4}-\d{2}-\d{2})\s*(?:a|até|ate|-|–)\s*(\d{4}-\d{2}-\d{2})/)
  if (m) {
    const [, ini, fim] = m
    if (Number.isNaN(Date.parse(ini)) || Number.isNaN(Date.parse(fim)) || ini > fim || (Date.parse(fim) - Date.parse(ini)) / 86_400_000 > 366) return null
    return { id: 'intervalo', rotulo: `de ${ini.split('-').reverse().join('/')} a ${fim.split('-').reverse().join('/')}`, inicio: ini, fim }
  }
  return extrairPeriodo(t, hoje)
}

/** Converte os argumentos da IA nos parâmetros das perguntas (devolve erros legíveis para a IA corrigir). */
export function interpretarArgs(bruto: unknown, ctx: Pick<CtxFerramenta, 'hoje' | 'anon' | 'listas'>): { p: Parametros; erros: string[] } {
  const a = argsSchema.safeParse(bruto ?? {})
  const erros: string[] = []
  const p: Parametros = { periodo: null, medicos: [], modalidade: null, dia: null, turno: null, qtd: null }
  if (!a.success) return { p, erros: [`Argumentos inválidos: ${a.error.issues.map(i => i.path.join('.')).join(', ')}`] }
  const v = a.data
  if (v.periodo) { p.periodo = periodoDoTexto(v.periodo, ctx.hoje); if (!p.periodo) erros.push(`Período não entendido: "${v.periodo}".`) }
  if (v.medico) {
    p.medicos = extrairMedicos(ctx.anon.real(v.medico), ctx.listas.medicos)
    if (!p.medicos.length) erros.push(`Médico não encontrado: "${v.medico}".`)
  }
  if (v.modalidade) { p.modalidade = extrairModalidade(v.modalidade, ctx.listas.modalidades); if (!p.modalidade) erros.push(`Modalidade não encontrada: "${v.modalidade}".`) }
  if (v.dia_semana) { p.dia = extrairDiaSemana(v.dia_semana); if (p.dia === null) erros.push(`Dia da semana não entendido: "${v.dia_semana}".`) }
  if (v.turno) p.turno = v.turno
  if (v.quantidade) p.qtd = v.quantidade
  return { p, erros }
}

/** O que vai para a IA: resumo e até 40 linhas da tabela (a tela mostra a tabela inteira). */
function resumoParaIA(d: RespostaDados) {
  return {
    titulo: d.titulo, entendi: d.entendi, resumo: d.resumo, avisos: d.avisos,
    tabela: d.tabela ? { colunas: d.tabela.colunas, linhas: d.tabela.linhas.slice(0, 40), totalLinhas: d.tabela.linhas.length } : undefined,
  }
}

function deIntencao(nome: string, intencao: string, descricao: string, props: Array<keyof typeof P>, obrigatorios: Array<keyof typeof P> = []): Ferramenta {
  return {
    nome, descricao, permissoes: PERMISSOES_INTENCAO[intencao] ?? [], parametros: obj(props, obrigatorios),
    async executar(args, ctx) {
      const { p, erros } = interpretarArgs(args, ctx)
      if (erros.length) return { paraIA: { erro: erros.join(' ') } }
      const r = await executarIntencao(intencao, p, ctx.hoje, ctx.permissoes)
      if ('semPermissao' in r) return { paraIA: { erro: 'O usuário não tem permissão para este dado.' } }
      return { paraIA: resumoParaIA(r), dados: r }
    },
  }
}

const FERRAMENTAS: Ferramenta[] = [
  deIntencao('exames_por_medico', 'exames_medico', 'Exames realizados por médico executor. Sem período, mostra hoje, esta semana, este mês e este ano.', ['periodo', 'medico', 'modalidade']),
  deIntencao('repasse_medicos', 'repasse', 'Quanto cada médico vai receber (repasse calculado + previsão − possíveis vales). Padrão: este mês.', ['periodo', 'medico']),
  deIntencao('laudos_assinados', 'laudos', 'Laudos assinados por médico e modalidade, pela data da assinatura. Padrão: hoje.', ['periodo', 'medico', 'modalidade']),
  deIntencao('dias_semana_movimento', 'dia_semana', 'Média de pacientes e exames por dia da semana. Padrão: últimos 90 dias.', ['periodo', 'modalidade']),
  deIntencao('horarios_movimento', 'horario', 'Média de pacientes e exames por hora do dia (pelo horário agendado). Padrão: últimos 90 dias.', ['periodo', 'modalidade', 'dia_semana']),
  deIntencao('equipe_recepcao', 'equipe', 'Simula se a recepção + agendamento dá conta num dia da semana com N colaboradores (modelo de filas, meta de 15 min de espera). Sem quantidade, diz quantos são precisos por hora.', ['dia_semana', 'quantidade'], ['dia_semana']),
  deIntencao('perda_ao_fechar', 'perda', 'Quanto a clínica deixa de produzir se fechar um dia da semana (todo ou um turno): média, cenário com metade remarcando e margem.', ['dia_semana', 'turno'], ['dia_semana']),
  deIntencao('movimento_periodo', 'movimento', 'Agendados, pacientes atendidos, exames, faltas e quem ainda vai chegar num período. Padrão: hoje.', ['periodo', 'modalidade']),
  {
    nome: 'picos_por_setor', permissoes: ['DASHBOARD', 'DIRETORIA'], parametros: obj(['periodo', 'dia_semana']),
    descricao: 'Pacientes por hora (média por dia) que retiraram senha na recepção (atendimento), no agendamento e na entrega de resultados, com as 3 horas de pico de cada setor. Padrão: últimos 90 dias.',
    async executar(args, ctx) {
      const { p, erros } = interpretarArgs(args, ctx)
      if (erros.length) return { paraIA: { erro: erros.join(' ') } }
      const per = p.periodo ?? { inicio: new Date(Date.parse(`${ctx.hoje}T12:00:00Z`) - 89 * 86_400_000).toISOString().slice(0, 10), fim: ctx.hoje, rotulo: 'últimos 90 dias' }
      const r = picosPorSetor(await carregarPicos(per.inicio, per.fim, null), p.dia)
      const nome = { atendimento: 'Recepção (atendimento)', agendamento: 'Agendamento', entrega: 'Entrega de resultados' }
      const dados: RespostaDados = {
        intencao: 'picos', titulo: 'Picos por setor',
        entendi: [`Período: ${per.rotulo}`, ...(p.dia !== null ? [`Só ${DIAS_SEMANA[p.dia]}`] : []), `${r.dias} dias com movimento`],
        resumo: r.setores.map(s => `${nome[s.servico]}: ${s.picos[0] ? `pico ${s.picos[0].hora} (${s.picos[0].mediaDia}/dia)` : 'sem movimento'}`).join(' · '),
        tabela: { colunas: ['Hora', 'Recepção', 'Agendamento', 'Entrega'], formatos: ['texto', 'decimal', 'decimal', 'decimal'], linhas: r.horas.map(h => [h.hora, h.atendimento, h.agendamento, h.entrega]) },
        avisos: ['Pacientes por dia em cada hora, pela hora em que retiraram a senha; média sobre os dias com movimento.'],
        href: '/dashboard',
      }
      return { paraIA: { ...resumoParaIA(dados), setores: r.setores }, dados }
    },
  },
  {
    nome: 'buscar_ajuda', permissoes: null,
    parametros: { type: 'object', properties: { pergunta: { type: 'string', description: 'O que procurar na ajuda do sistema (tela, gráfico, conceito ou passo a passo).' } }, required: ['pergunta'] },
    descricao: 'Procura na ajuda do sistema: onde fica uma tela, o que um gráfico ou indicador mostra, conceitos (glosa, ocupação, comparecimento, repasse...) e passo a passo.',
    async executar(args, ctx) {
      const q = z.object({ pergunta: z.string().trim().min(2).max(200) }).safeParse(args)
      if (!q.success) return { paraIA: { erro: 'Informe o que procurar.' } }
      const r = await perguntar(q.data.pergunta, undefined, ctx.permissoes)
      return { paraIA: { resultados: r.resultados.slice(0, 4).map(d => ({ tipo: d.tipo, titulo: d.titulo, onde: d.caminho, texto: d.texto.slice(0, 500), passos: d.passos })) } }
    },
  },
]

/** Definições das ferramentas que este usuário pode usar (as outras nem são mostradas à IA). */
export function ferramentasDoUsuario(permissoes: string[]) {
  return FERRAMENTAS.filter(f => f.permissoes === null || pode(permissoes, f.permissoes))
}
export const definicoes = (lista: Ferramenta[]): DefinicaoFerramenta[] =>
  lista.map(f => ({ type: 'function', function: { name: f.nome, description: f.descricao, parameters: f.parametros } }))
export const NOMES_FERRAMENTAS = FERRAMENTAS.map(f => f.nome)

// Colaboradores (cadastro de funcionários do Clinux), só para reconhecer e esconder nomes na pergunta.
let colaboradores: { expira: number; lista: Opcao[] } | null = null
export async function obterColaboradores(): Promise<Opcao[]> {
  if (colaboradores && colaboradores.expira > Date.now()) return colaboradores.lista
  const rows = await prisma.$queryRaw<Array<{ id: number; nome: string | null }>>`
    SELECT cd_funcionario AS id, TRIM(ds_funcionario) AS nome FROM funcionarios WHERE ds_funcionario IS NOT NULL`.catch(() => [])
  colaboradores = { expira: Date.now() + 3_600_000, lista: rows.filter(r => r.nome).map(r => ({ id: Number(r.id), nome: r.nome as string })) }
  return colaboradores.lista
}
export const obterListasIA = async () => ({ ...(await C.obterListas()), colaboradores: await obterColaboradores() })
