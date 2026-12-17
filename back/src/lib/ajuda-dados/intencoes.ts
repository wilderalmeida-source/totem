import { prisma } from '../../../config/prismaAnalitico'
import { Prisma } from '../../../prisma/app/generated/prisma/client'
import { realizado } from '../realizado-sql'
import { ajustesMedicos, somarAjustes } from '../debitos-medicos'
import * as C from './consultas'
import { minimoAtendentes, simularHora } from './erlang'
import {
  DIAS_SEMANA, extrairDiaSemana, extrairMedicos, extrairModalidade, extrairPeriodo, extrairQuantidade, extrairTurno, normalizar, periodos,
  type Opcao, type Periodo, type Turno,
} from './parametros'

// Ajudante com dados: catálogo de perguntas que o sistema sabe responder com números.
// A escolha da pergunta é por regras (previsível: o número nunca vem de um "palpite" do modelo); os parâmetros
// (período, médico, modalidade, dia, turno, quantidade) vêm de parametros.ts; o cálculo, de consultas.ts.
// Cada pergunta exige uma das permissões listadas (ou '*').

export type Formato = 'texto' | 'numero' | 'reais' | 'decimal'
export type RespostaDados = {
  intencao: string; titulo: string; entendi: string[]; resumo: string
  tabela?: { colunas: string[]; formatos: Formato[]; linhas: Array<Array<string | number | null>> }
  avisos?: string[]; href?: string
}
export type Listas = { medicos: Opcao[]; modalidades: Opcao[] }
type Contexto = { pergunta: string; hoje: string; listas: Listas }
/** Parâmetros já interpretados: vêm do texto (regras) ou dos argumentos de uma ferramenta (IA). */
export type Parametros = { periodo: Periodo | null; medicos: Opcao[]; modalidade: Opcao | null; dia: number | null; turno: Turno | null; qtd: number | null }
type Execucao = { hoje: string; listas: Listas }
type Intencao = { id: string; permissoes: string[]; casa: (q: string, ctx: Contexto) => boolean; executar: (p: Parametros, ctx: Execucao) => Promise<RespostaDados> }

export function parametrosDoTexto(pergunta: string, hoje: string, listas: Listas): Parametros {
  return {
    periodo: extrairPeriodo(pergunta, hoje), medicos: extrairMedicos(pergunta, listas.medicos), modalidade: extrairModalidade(pergunta, listas.modalidades),
    dia: extrairDiaSemana(pergunta), turno: extrairTurno(pergunta), qtd: extrairQuantidade(pergunta),
  }
}

const reais = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const um = (v: number, casas = 1) => v.toLocaleString('pt-BR', { maximumFractionDigits: casas })
const ultimosDias = (hoje: string, dias: number): Periodo => {
  const ini = new Date(Date.parse(`${hoje}T12:00:00Z`) - (dias - 1) * 86_400_000).toISOString().slice(0, 10)
  return { id: `ultimos${dias}`, rotulo: `últimos ${dias} dias`, inicio: ini, fim: hoje }
}
const nomeDia = (d: number) => DIAS_SEMANA[d]
const plural = (d: number) => (d === 0 || d === 6 ? `${nomeDia(d)}s` : `${nomeDia(d).replace('-feira', '')}s-feiras`)
const META_ESPERA = 15 // min, mesma meta padrão da tela Tempo de espera

/** Médico citado; se houver mais de um com o mesmo nome, a resposta pede para escolher. */
function medicoDaPergunta(p: Parametros): { medico: Opcao | null; ambiguos: Opcao[] } {
  const m = p.medicos
  return m.length === 1 ? { medico: m[0], ambiguos: [] } : { medico: null, ambiguos: m }
}
const respostaAmbigua = (intencao: string, titulo: string, ambiguos: Opcao[]): RespostaDados => ({
  intencao, titulo, entendi: [], resumo: `Encontrei mais de um médico com esse nome: ${ambiguos.map(a => a.nome).join('; ')}. Escreva também o sobrenome.`,
})

const INTENCOES: Intencao[] = [
  // 7. Laudos assinados (vem antes de "exames do médico": "laudos que o médico fez").
  {
    id: 'laudos', permissoes: ['DASHBOARD', 'REPASSE', 'DIRETORIA'],
    casa: q => /\blaud|\bassin/.test(q),
    async executar(p, ctx) {
      const per = p.periodo ?? periodos(ctx.hoje).hoje
      const { medico, ambiguos } = medicoDaPergunta(p)
      if (ambiguos.length > 1) return respostaAmbigua('laudos', 'Laudos assinados', ambiguos)
      const modalidade = p.modalidade
      const rows = await C.laudosAssinados(per, { medico: medico?.id, modalidade: modalidade?.id })
      const total = rows.reduce((s, r) => s + r.laudos, 0)
      const porMed = new Map<number, { nome: string; total: number }>()
      for (const r of rows) { const g = porMed.get(r.medico) ?? { nome: r.nome, total: 0 }; g.total += r.laudos; porMed.set(r.medico, g) }
      const ordem = [...porMed.entries()].sort((a, b) => b[1].total - a[1].total)
      const linhas = ordem.flatMap(([id, g]) => rows.filter(r => r.medico === id).sort((a, b) => b.laudos - a.laudos).map(r => [g.nome, r.nomeModalidade, r.laudos]))
      return {
        intencao: 'laudos', titulo: 'Laudos assinados',
        entendi: [`Período: ${per.rotulo}`, ...(medico ? [`Médico: ${medico.nome}`] : []), ...(modalidade ? [`Modalidade: ${modalidade.nome}`] : [])],
        resumo: total === 0 ? `Nenhum laudo assinado ${per.rotulo}${medico ? ` por ${medico.nome}` : ''}.`
          : medico ? `${medico.nome} assinou ${um(total, 0)} laudo(s) ${per.rotulo}.`
          : `${um(total, 0)} laudos assinados ${per.rotulo} por ${porMed.size} médico(s). Quem mais assinou: ${ordem[0][1].nome} (${um(ordem[0][1].total, 0)}).`,
        tabela: linhas.length ? { colunas: ['Médico', 'Modalidade', 'Laudos'], formatos: ['texto', 'texto', 'numero'], linhas } : undefined,
        avisos: ['Médico = quem assinou o laudo (sem essa informação, o médico executor). Data = dia da assinatura.'],
        href: '/laudos',
      }
    },
  },
  // 2. Quanto cada médico vai receber (repasse calculado + previsão + créditos − vales do "Débitos do Médico").
  {
    id: 'repasse', permissoes: ['REPASSE'],
    casa: q => /\b(repasse|honorario|vales?|adiantamento)\b/.test(q) || (/\b(receber|recebe|ganhar|ganha|pagar|pago)\b/.test(q) && /\b(medic|dr|dra|doutor|doutora|cada um)/.test(q) && !/\bconvenio/.test(q)),
    async executar(p, ctx) {
      const per = p.periodo ?? periodos(ctx.hoje).mes
      const { medico, ambiguos } = medicoDaPergunta(p)
      if (ambiguos.length > 1) return respostaAmbigua('repasse', 'Repasse médico', ambiguos)
      const rows = (await C.repassePorMedico(per, medico?.id)).filter(r => r.exames > 0)
      const ajustes = somarAjustes(await ajustesMedicos(per.inicio, per.fim, rows.map(r => r.medico)).catch(() => []))
      const linhas = rows.map(r => {
        const bruto = r.calculado + r.previsao, a = ajustes.get(r.medico), v = a?.debitos ?? 0, cr = a?.creditos ?? 0
        return { ...r, bruto, vale: v, credito: cr, liquido: bruto + cr - v }
      })
        .sort((a, b) => b.bruto - a.bruto)
      const tot = linhas.reduce((s, r) => ({ bruto: s.bruto + r.bruto, vale: s.vale + r.vale, liquido: s.liquido + r.liquido }), { bruto: 0, vale: 0, liquido: 0 })
      const avisos = [
        'Bruto = repasse já calculado pelo Clinux + previsão dos exames ainda sem repasse (percentual que o médico recebeu na modalidade nos 180 dias anteriores), igual à tela de repasse.',
        'Vales = lançamentos da tela "Débitos do Médico" do Clinux e créditos = "Créditos do Médico", pela data do lançamento dentro do período. Líquido = bruto + créditos − vales.',
      ]
      if (linhas.some(r => r.semBase)) avisos.push('Alguns exames não têm percentual de base para a previsão: o valor deles ficou fora.')
      return {
        intencao: 'repasse', titulo: 'Quanto cada médico vai receber',
        entendi: [`Período: ${per.rotulo} (data do exame)`, ...(medico ? [`Médico: ${medico.nome}`] : [])],
        resumo: linhas.length === 0 ? `Nenhum exame realizado ${per.rotulo}${medico ? ` por ${medico.nome}` : ''}.`
          : medico ? `${medico.nome}: ${reais(linhas[0].bruto)} bruto ${per.rotulo}${linhas[0].vale || linhas[0].credito ? `, ${reais(linhas[0].vale)} em vales${linhas[0].credito ? ` e ${reais(linhas[0].credito)} em créditos` : ''}, líquido estimado ${reais(linhas[0].liquido)}` : ''}.`
          : `${linhas.length} médicos: ${reais(tot.bruto)} bruto ${per.rotulo}${tot.vale ? `, ${reais(tot.vale)} em vales` : ''}, líquido estimado ${reais(tot.liquido)}.`,
        tabela: linhas.length ? {
          colunas: ['Médico', 'Exames', 'Calculado', 'Previsão', 'Bruto', 'Vales', 'Créditos', 'Líquido estimado'],
          formatos: ['texto', 'numero', 'reais', 'reais', 'reais', 'reais', 'reais', 'reais'],
          linhas: linhas.map(r => [r.nome, r.exames, r.calculado, r.previsao, r.bruto, r.vale, r.credito, r.liquido]),
        } : undefined,
        avisos, href: '/repasse',
      }
    },
  },
  // 6. Quanto perco se fechar.
  {
    id: 'perda', permissoes: ['DIRETORIA', 'FINANCEIRO', 'FATURAMENTO'],
    casa: q => /\b(fech|perco|perder|perderia|perda|deixo de (ganhar|faturar)|deixaria de)/.test(q),
    async executar(p, ctx) {
      const d = p.dia
      const turno = p.turno ?? 'dia'
      if (d === null) return { intencao: 'perda', titulo: 'Quanto perco se fechar', entendi: [], resumo: 'Qual dia da semana? Ex.: “quanto perco se fechar no sábado à tarde?”' }
      const datas = await C.producaoPorData(d, turno, 12)
      const rotTurno = turno === 'dia' ? 'o dia todo' : turno === 'tarde' ? 'à tarde (a partir das 12h)' : 'de manhã (antes das 12h)'
      if (!datas.length) return { intencao: 'perda', titulo: 'Quanto perco se fechar', entendi: [`Dia: ${nomeDia(d)}`, `Turno: ${rotTurno}`], resumo: `Não houve produção ${rotTurno} nas ${plural(d)} das últimas 12 semanas: fechar não muda o faturamento.` }
      const media = (k: 'valor' | 'exames' | 'pacientes' | 'repasse') => datas.reduce((s, x) => s + x[k], 0) / datas.length
      const valor = media('valor'), margem = valor - media('repasse')
      const min = Math.min(...datas.map(x => x.valor)), max = Math.max(...datas.map(x => x.valor))
      return {
        intencao: 'perda', titulo: `Fechar ${rotTurno} na ${nomeDia(d)}`,
        entendi: [`Dia: ${nomeDia(d)}`, `Turno: ${rotTurno}`, `Base: ${datas.length} ${plural(d)} das últimas 12 semanas (sem feriados)`],
        resumo: `Cada ${nomeDia(d)} fechado ${rotTurno} deixa de produzir, em média, ${reais(valor)} (${um(media('exames'), 0)} exames, ${um(media('pacientes'), 0)} pacientes). Se metade dos pacientes remarcar para outro dia, a perda cai para cerca de ${reais(valor / 2)}.`,
        tabela: {
          colunas: ['Cenário', 'Por dia', 'Por mês (≈4,3)', 'Por ano (52)'], formatos: ['texto', 'reais', 'reais', 'reais'],
          linhas: [
            ['Ninguém remarca (perda total)', valor, valor * 4.33, valor * 52],
            ['Metade remarca', valor / 2, (valor / 2) * 4.33, (valor / 2) * 52],
            ['Margem perdida (produção − repasse médico), ninguém remarca', margem, margem * 4.33, margem * 52],
          ],
        },
        avisos: [`Variação entre as ${plural(d)} analisadas: de ${reais(min)} a ${reais(max)}.`, 'Produção = valor dos exames realizados (convênio + particular), pelo horário agendado. Não desconta outros custos que também deixariam de existir (ex.: hora extra).'],
        href: '/dashboard/atendimento',
      }
    },
  },
  // 5. Consigo atender tal dia com X colaboradores (recepção e agendamento).
  {
    id: 'equipe', permissoes: ['DASHBOARD', 'DIRETORIA'],
    casa: (q, ctx) => /\b(atendentes?|colaborador|recepcionistas?|funcionari|guiches?)\b/.test(q) || (extrairQuantidade(ctx.pergunta) !== null && /\b(consigo|da pra|dar conta|suficiente|aguenta|preciso)\b/.test(q)),
    async executar(p, ctx) {
      const d = p.dia
      const qtd = p.qtd
      if (d === null) return { intencao: 'equipe', titulo: 'Equipe da recepção', entendi: qtd ? [`Equipe: ${qtd}`] : [], resumo: 'Qual dia da semana? Ex.: “consigo atender o sábado com 3 atendentes?”' }
      const s = await C.senhasPorHora(d, 8)
      const tA = s.tempos.atendimento?.mediana ?? null, tG = s.tempos.agendamento?.mediana ?? null
      const horas = [...new Set(s.horas.map(h => h.hora))].sort((a, b) => a - b)
      const linhas = horas.map(h => {
        const a = s.horas.find(x => x.hora === h && x.setor === 'atendimento'), g = s.horas.find(x => x.hora === h && x.setor === 'agendamento')
        const ca = a?.chegadas ?? 0, cg = g?.chegadas ?? 0, total = ca + cg
        // Equipe única atendendo as duas filas: tempo médio ponderado pelas chegadas.
        const tempo = total > 0 ? ((ca * (tA ?? tG ?? 0)) + (cg * (tG ?? tA ?? 0))) / total : 0
        const sim = qtd ? simularHora(h, total, tempo, qtd) : null
        return { hora: h, ca, cg, total, tempo, sim, minimo: total > 0 && tempo > 0 ? minimoAtendentes(total, tempo, META_ESPERA) : 0, guiches: s.guichesPorHora[h] ? (s.guichesPorHora[h].minimo === s.guichesPorHora[h].maximo ? String(s.guichesPorHora[h].minimo) : `${s.guichesPorHora[h].minimo}-${s.guichesPorHora[h].maximo}`) : '0', espera: a?.espera ?? null }
      }).filter(l => l.total >= 0.5)
      if (!linhas.length || (tA === null && tG === null)) return { intencao: 'equipe', titulo: 'Equipe da recepção', entendi: [`Dia: ${nomeDia(d)}`], resumo: `Não há senhas suficientes nas ${plural(d)} das últimas 8 semanas para calcular.` }
      const pico = linhas.reduce((m, l) => (l.minimo > m.minimo ? l : m), linhas[0])
      const ruins = qtd ? linhas.filter(l => l.sim && (l.sim.sobrecarga || (l.sim.esperaMedia ?? 0) > META_ESPERA)) : []
      const sobrecarga = ruins.some(l => l.sim?.sobrecarga)
      const h2 = (h: number) => `${String(h).padStart(2, '0')}h`
      const resumo = !qtd
        ? `Para a espera média ficar até ${META_ESPERA} min nas ${plural(d)}, são precisos ${pico.minimo} colaborador(es) no pico (${h2(pico.hora)}); nas outras horas, de ${Math.min(...linhas.map(l => l.minimo))} a ${pico.minimo}.`
        : ruins.length === 0 ? `Sim. Com ${qtd} colaborador(es) nas ${plural(d)}, a espera média estimada fica até ${META_ESPERA} min em todas as horas (no pico, ${h2(pico.hora)}, cerca de ${um(pico.sim?.esperaMedia ?? 0)} min).`
        : sobrecarga ? `Não. Com ${qtd} colaborador(es), em ${ruins.filter(l => l.sim?.sobrecarga).map(l => h2(l.hora)).join(', ')} chegam mais pacientes do que a equipe consegue atender (a fila só cresce). No pico seriam precisos ${pico.minimo}.`
        : `Com aperto. Com ${qtd} colaborador(es), a espera passa de ${META_ESPERA} min em ${ruins.map(l => `${h2(l.hora)} (≈${um(l.sim?.esperaMedia ?? 0, 0)} min)`).join(', ')}. Para ficar dentro da meta no pico, ${pico.minimo}.`
      return {
        intencao: 'equipe', titulo: `Equipe da recepção na ${nomeDia(d)}`,
        entendi: [`Dia: ${nomeDia(d)}`, ...(qtd ? [`Equipe: ${qtd} (recepção + agendamento)`] : []), `Base: ${Math.max(s.dias.atendimento ?? 0, s.dias.agendamento ?? 0)} ${plural(d)} das últimas 8 semanas`, `Meta de espera: ${META_ESPERA} min`],
        resumo,
        tabela: {
          colunas: ['Hora', 'Chegadas/h (fichas)', 'Chegadas/h (agendamento)', ...(qtd ? [`Espera estimada com ${qtd} (min)`] : []), `Mínimo para ${META_ESPERA} min`, 'Guichês que chamaram', 'Espera real (min)'],
          formatos: ['texto', 'decimal', 'decimal', ...(qtd ? ['texto' as Formato] : []), 'numero', 'texto', 'decimal'],
          linhas: linhas.map(l => [h2(l.hora), l.ca, l.cg, ...(qtd ? [l.sim?.sobrecarga ? 'sobrecarga' : um(l.sim?.esperaMedia ?? 0)] : []), l.minimo, l.guiches, l.espera]),
        },
        avisos: [
          `Tempo por atendimento: fichas ${tA === null ? '—' : `${um(tA)} min`}, agendamento ${tG === null ? '—' : `${um(tG)} min`} (mediana do intervalo entre chamadas no mesmo guichê).`,
          'Guichês que chamaram = quantos guichês diferentes chamaram senha de fichas ou agendamento naquela hora: o menor e o maior número entre os dias analisados (ex.: 4-6). Quem troca de guichê no meio da hora conta duas vezes.',
          'Modelo de filas (Erlang C): supõe chegadas espalhadas dentro da hora e que qualquer colaborador atende as duas filas. Picos concentrados no início da hora deixam a espera real maior.',
        ],
        href: '/dashboard',
      }
    },
  },
  // 4. Horário com mais pacientes/exames.
  {
    id: 'horario', permissoes: ['DASHBOARD', 'DIRETORIA'],
    casa: q => /\b(horarios?|que horas|qual hora|hora do dia|horas? de pico|pico)\b/.test(q),
    async executar(p, ctx) {
      const per = p.periodo ?? ultimosDias(ctx.hoje, 90)
      const modalidade = p.modalidade
      const d = p.dia
      const r = await C.porHora(per, { modalidade: modalidade?.id, diaSemana: d })
      const dias = Math.max(1, r.diasComMovimento)
      const linhas = r.horas.map(h => ({ ...h, mp: h.pacientes / dias, me: h.exames / dias }))
      const topP = [...linhas].sort((a, b) => b.pacientes - a.pacientes).slice(0, 3), topE = [...linhas].sort((a, b) => b.exames - a.exames)[0]
      const h2 = (h: number) => `${String(h).padStart(2, '0')}h`
      return {
        intencao: 'horario', titulo: 'Horários de maior movimento',
        entendi: [`Período: ${per.rotulo}`, ...(modalidade ? [`Modalidade: ${modalidade.nome}`] : []), ...(d !== null ? [`Só ${plural(d)}`] : [])],
        resumo: !linhas.length ? 'Sem exames realizados nesse período.'
          : `Mais pacientes: ${topP.map(h => `${h2(h.hora)} (${um(h.mp)}/dia)`).join(', ')}. Mais exames: ${h2(topE.hora)} (${um(topE.me)}/dia).`,
        tabela: linhas.length ? { colunas: ['Hora', 'Pacientes por dia', 'Exames por dia'], formatos: ['texto', 'decimal', 'decimal'], linhas: linhas.map(h => [h2(h.hora), h.mp, h.me]) } : undefined,
        avisos: ['Hora do horário agendado; só pacientes que compareceram (regra de exame realizado). Média sobre os dias com movimento.'],
        href: '/dashboard/atendimento',
      }
    },
  },
  // 3. Dia da semana com mais pacientes/exames.
  {
    id: 'dia_semana', permissoes: ['DASHBOARD', 'DIRETORIA'],
    casa: q => /\b(dias? da semana|qual dia|que dia|dias? mais (movimentad|cheio|forte|fraco)|dia mais (movimentad|cheio|forte|fraco))/.test(q),
    async executar(p, ctx) {
      const per = p.periodo ?? ultimosDias(ctx.hoje, 90)
      const modalidade = p.modalidade
      const rows = (await C.porDiaSemana(per, modalidade?.id)).map(r => ({ ...r, mp: r.pacientes / Math.max(1, r.dias), me: r.exames / Math.max(1, r.dias) }))
      const topP = [...rows].sort((a, b) => b.mp - a.mp)[0], topE = [...rows].sort((a, b) => b.me - a.me)[0]
      return {
        intencao: 'dia_semana', titulo: 'Dias da semana mais movimentados',
        entendi: [`Período: ${per.rotulo}`, ...(modalidade ? [`Modalidade: ${modalidade.nome}`] : [])],
        resumo: !rows.length ? 'Sem exames realizados nesse período.'
          : `Mais pacientes: ${nomeDia(topP.dow)} (${um(topP.mp)} por dia). Mais exames${modalidade ? ` de ${modalidade.nome}` : ''}: ${nomeDia(topE.dow)} (${um(topE.me)} por dia).`,
        tabela: rows.length ? { colunas: ['Dia', 'Pacientes por dia', 'Exames por dia', 'Dias no período'], formatos: ['texto', 'decimal', 'decimal', 'numero'], linhas: rows.map(r => [nomeDia(r.dow), r.mp, r.me, r.dias]) } : undefined,
        avisos: ['Média por dia em que houve atendimento (feriados e dias sem movimento não puxam a média para baixo). Só exames realizados.'],
        href: '/dashboard/atendimento',
      }
    },
  },
  // 1. Exames por médico (hoje, semana, mês, ano).
  {
    id: 'exames_medico', permissoes: ['REPASSE', 'DASHBOARD', 'DIRETORIA'],
    casa: (q, ctx) => /\b(exames?|fez|fizeram|realiz|produ)/.test(q) && (/\b(medic|dr|dra|doutor|doutora|cada um)/.test(q) || extrairMedicos(ctx.pergunta, ctx.listas.medicos).length > 0),
    async executar(p, ctx) {
      const pp0 = periodos(ctx.hoje)
      const citado = p.periodo
      const pers = citado ? [citado] : [pp0.hoje, pp0.semana, pp0.mes, pp0.ano]
      const { medico, ambiguos } = medicoDaPergunta(p)
      if (ambiguos.length > 1) return respostaAmbigua('exames_medico', 'Exames por médico', ambiguos)
      const modalidade = p.modalidade
      const rows = (await C.examesPorMedico(pers, { medico: medico?.id, modalidade: modalidade?.id })).sort((a, b) => b.valores[b.valores.length - 1] - a.valores[a.valores.length - 1])
      return {
        intencao: 'exames_medico', titulo: 'Exames por médico',
        entendi: [citado ? `Período: ${citado.rotulo}` : 'Hoje, semana, mês e ano', ...(medico ? [`Médico: ${medico.nome}`] : []), ...(modalidade ? [`Modalidade: ${modalidade.nome}`] : [])],
        resumo: !rows.length ? 'Nenhum exame realizado no período.'
          : medico ? `${medico.nome}: ${pers.map((pp, k) => `${um(rows[0].valores[k], 0)} ${pp.rotulo}`).join(', ')}.`
          : `${rows.length} médicos com exames. ${pers.map((pp, k) => `${pp.rotulo[0].toUpperCase()}${pp.rotulo.slice(1)}: ${um(rows.reduce((s, r) => s + r.valores[k], 0), 0)}`).join(' · ')}.`,
        tabela: rows.length ? { colunas: ['Médico', ...pers.map(pp => pp.rotulo[0].toUpperCase() + pp.rotulo.slice(1))], formatos: ['texto', ...pers.map(() => 'numero' as Formato)], linhas: rows.map(r => [r.nome, ...r.valores]) } : undefined,
        avisos: ['Médico executor do exame; só exames realizados (paciente veio ou exame faturado).'],
        href: '/repasse',
      }
    },
  },
  // Movimento do dia/período ("quantos pacientes tenho hoje?").
  {
    id: 'movimento', permissoes: ['DASHBOARD', 'DIRETORIA'],
    casa: q => /\bquant[oa]s? (pacientes|exames|atendimentos|agendad)/.test(q),
    async executar(p, ctx) {
      const per = p.periodo ?? periodos(ctx.hoje).hoje
      const modalidade = p.modalidade
      const r = (await prisma.$queryRaw<Array<{ agendados: bigint; compareceram: bigint; pacientes: bigint; exames: bigint; faltas: bigint; aguardando: bigint }>>`
        SELECT COUNT(DISTINCT a.cd_atendimento) AS agendados,
               COUNT(DISTINCT a.cd_atendimento) FILTER (WHERE ${realizado()}) AS compareceram,
               COUNT(DISTINCT a.cd_paciente) FILTER (WHERE ${realizado()}) AS pacientes,
               COUNT(*) FILTER (WHERE ${realizado()}) AS exames,
               COUNT(DISTINCT a.cd_atendimento) FILTER (WHERE NOT ${realizado()} AND a.dt_data < ${ctx.hoje}::date) AS faltas,
               COUNT(DISTINCT a.cd_atendimento) FILTER (WHERE NOT ${realizado()} AND a.dt_data >= ${ctx.hoje}::date) AS aguardando
        FROM exames e JOIN atendimentos a ON a.cd_atendimento = e.cd_atendimento
        LEFT JOIN procedimentos pr ON pr.cd_procedimento = e.cd_procedimento LEFT JOIN salas sl ON sl.cd_sala = a.cd_sala
        WHERE a.dt_data BETWEEN ${per.inicio}::date AND ${per.fim}::date AND a.ds_status IS DISTINCT FROM 1 AND a.dt_cancelado IS NULL
          AND a.cd_paciente IS NOT NULL AND a.cd_bloqueio IS NULL
          ${modalidade ? Prisma.sql`AND COALESCE(pr.cd_modalidade, sl.cd_modalidade) = ${modalidade.id}` : Prisma.empty}`)[0]
      const N = (v: bigint | undefined) => Number(v ?? 0)
      return {
        intencao: 'movimento', titulo: 'Movimento',
        entendi: [`Período: ${per.rotulo}`, ...(modalidade ? [`Modalidade: ${modalidade.nome}`] : [])],
        resumo: `${per.rotulo[0].toUpperCase()}${per.rotulo.slice(1)}: ${um(N(r?.agendados), 0)} atendimentos agendados, ${um(N(r?.pacientes), 0)} pacientes já atendidos (${um(N(r?.exames), 0)} exames)${N(r?.aguardando) ? `, ${um(N(r?.aguardando), 0)} ainda por chegar` : ''}${N(r?.faltas) ? `, ${um(N(r?.faltas), 0)} faltas` : ''}.`,
        avisos: ['Atendido = paciente fez ficha, entrada ou saída, ou exame já faturado. Cancelados ficam fora.'],
        href: '/dashboard/atendimento',
      }
    },
  },
]

/** Qual pergunta de dados é esta (ou null). */
export function detectar(pergunta: string, listas: Contexto['listas']) {
  const q = normalizar(pergunta)
  const ctx = { pergunta, hoje: '', listas }
  return INTENCOES.find(i => i.casa(q, ctx)) ?? null
}

export const pode = (permissoes: string[], exigidas: string[]) => permissoes.includes('*') || exigidas.some(p => permissoes.includes(p))

/** Responde com dados se a pergunta for do catálogo e o usuário tiver permissão. */
export async function responderComDados(pergunta: string, hoje: string, permissoes: string[]): Promise<RespostaDados | { semPermissao: string } | null> {
  const listas = await C.obterListas()
  const intencao = detectar(pergunta, listas)
  if (!intencao) return null
  if (!pode(permissoes, intencao.permissoes)) return { semPermissao: intencao.id }
  return intencao.executar(parametrosDoTexto(pergunta, hoje, listas), { hoje, listas })
}

/** Executa uma pergunta do catálogo com parâmetros já prontos (usado pelas ferramentas da IA). */
export async function executarIntencao(id: string, p: Parametros, hoje: string, permissoes: string[]): Promise<RespostaDados | { semPermissao: string }> {
  const intencao = INTENCOES.find(i => i.id === id)
  if (!intencao) throw new Error(`Pergunta desconhecida: ${id}`)
  if (!pode(permissoes, intencao.permissoes)) return { semPermissao: id }
  return intencao.executar(p, { hoje, listas: await C.obterListas() })
}

export const PERMISSOES_INTENCAO: Record<string, string[]> = Object.fromEntries(INTENCOES.map(i => [i.id, i.permissoes]))
export const CATALOGO = INTENCOES.map(i => i.id)
