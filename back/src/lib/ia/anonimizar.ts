import { normalizar, extrairMedicos, type Opcao } from '../ajuda-dados/parametros'

// Antes de qualquer texto sair para a IA na nuvem, nomes de pessoas viram códigos ([Médico 1], [Paciente 1],
// [Colaborador 1], [Pessoa 1]) e documentos/contatos viram marcadores. A tabela de troca fica só na memória
// desta pergunta: a resposta da IA volta com os códigos e o back recoloca os nomes antes de mostrar ao usuário.

export type TipoPessoa = 'medico' | 'paciente' | 'colaborador' | 'pessoa'
const ROTULO: Record<TipoPessoa, string> = { medico: 'Médico', paciente: 'Paciente', colaborador: 'Colaborador', pessoa: 'Pessoa' }
const RE_TOKEN = /\[?(Médico|Paciente|Colaborador|Pessoa) (\d{1,3})\]?/g

// Palavras que, depois de "paciente", "sr.", "dona"..., indicam que não é um nome.
const NAO_NOME = new Set([
  'que', 'quem', 'com', 'sem', 'no', 'na', 'nos', 'nas', 'em', 'para', 'pra', 'por', 'foi', 'tem', 'teve', 'esta', 'estava', 'ficou', 'chegou',
  'fez', 'mais', 'menos', 'hoje', 'ontem', 'amanha', 'ja', 'nao', 'sim', 'ou', 'e', 'o', 'a', 'os', 'as', 'um', 'uma', 'ao', 'aos', 'pelo', 'pela',
  'esperou', 'esperando', 'aguardando', 'atendido', 'atendida', 'agendado', 'agendada', 'faltou', 'veio', 'reclamou', 'mais', 'tempo', 'qual', 'quais',
])
// Palavras do dia a dia da clínica que podem aparecer num cadastro (ex.: "CLÍNICA X") mas nunca são tratadas como nome.
const NAO_MASCARAR = new Set([
  'clinica', 'exame', 'exames', 'medico', 'medica', 'medicos', 'paciente', 'pacientes', 'recepcao', 'agenda', 'agendamento', 'imagem', 'imagens',
  'diagnostico', 'centro', 'laboratorio', 'hospital', 'radiologia', 'saude', 'convenio', 'particular', 'ressonancia', 'tomografia', 'ultrassom',
  'mamografia', 'densitometria', 'raio', 'laudo', 'laudos', 'semana', 'hoje', 'ontem', 'sabado', 'domingo', 'segunda', 'terca', 'quarta', 'quinta',
  'sexta', 'manha', 'tarde', 'noite', 'quanto', 'quantos', 'quantas', 'atendimento', 'atendimentos', 'faturamento', 'repasse', 'equipe',
])
const LIGACOES = new Set(['de', 'da', 'do', 'dos', 'das', 'e'])
const GATILHO_PACIENTE = /^(paciente|pacientes|sr|sra|senhor|senhora|dona|seu)$/i
// Palavras com inicial maiúscula que não são nomes de pessoa (meses, dias, termos do sistema).
const NAO_PESSOA = new Set([
  'janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
  'domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado', 'feira', 'clinux', 'cdi', 'totem', 'dre', 'nps', 'sus', 'rm', 'tc', 'us', 'rx',
  'quanto', 'quantos', 'quantas', 'qual', 'quais', 'como', 'onde', 'quando', 'por', 'que', 'o', 'a', 'os', 'as', 'me', 'mostre', 'liste', 'compare',
])

export class Anonimizador {
  private porChave = new Map<string, string>()
  private porToken = new Map<string, string>()
  private contagem: Record<TipoPessoa, number> = { medico: 0, paciente: 0, colaborador: 0, pessoa: 0 }

  /** Código da pessoa (o mesmo nome sempre recebe o mesmo código nesta pergunta). */
  token(tipo: TipoPessoa, real: string) {
    const chave = `${tipo}|${normalizar(real)}`
    const existente = this.porChave.get(chave)
    if (existente) return existente
    const t = `[${ROTULO[tipo]} ${++this.contagem[tipo]}]`
    this.porChave.set(chave, t)
    this.porToken.set(t, real)
    return t
  }

  /** Texto real de um código (ou o próprio texto, se não for um código). */
  real(texto: string) {
    return texto.replace(RE_TOKEN, (m, tipo: string, n: string) => this.porToken.get(`[${tipo} ${n}]`) ?? m)
  }

  /** Recoloca os nomes em qualquer texto/objeto vindo da IA. */
  revelar<T>(valor: T): T {
    return andar(valor, s => this.real(s))
  }

  get usados() { return this.porToken.size }

  /** Troca nomes conhecidos (completos, como vêm do banco) em qualquer texto/objeto antes de enviar à IA. */
  mascararNomes<T>(valor: T, nomes: Array<{ nome: string; tipo: TipoPessoa }>): T {
    const lista = nomes.filter(n => n.nome && n.nome.trim().length >= 3).sort((a, b) => b.nome.length - a.nome.length)
    return andar(valor, s => {
      let r = s
      for (const n of lista) if (r.includes(n.nome)) r = r.split(n.nome).join(this.token(n.tipo, n.nome))
      return mascararContatos(r)
    })
  }

  /**
   * Prepara a pergunta do usuário: médicos e colaboradores citados (pelas listas do Clinux), pacientes depois de
   * "paciente", "sr.", "dona"..., sequências de 2+ palavras com inicial maiúscula (provável nome) e documentos/contatos.
   */
  mascararPergunta(pergunta: string, listas: { medicos: Opcao[]; colaboradores: Opcao[] }) {
    const partes = mascararContatos(pergunta).split(/(\s+)/)
    const palavras = partes.map((p, i) => ({ i, texto: p, norm: normalizar(p.replace(/[^\p{L}\p{N}]/gu, '')), espaco: /^\s*$/.test(p) }))
    const marca = new Map<number, TipoPessoa>()

    // Médicos e colaboradores: palavras da pergunta que batem com o nome de quem foi reconhecido.
    const porLista = (lista: Opcao[], tipo: TipoPessoa) => {
      const achados = extrairMedicos(pergunta, lista)
      if (!achados.length) return
      const tokens = new Set(achados.flatMap(a => normalizar(a.nome).split(' ')).filter(w => w.length >= 4 && !NAO_MASCARAR.has(w)))
      for (const p of palavras) if (!p.espaco && !marca.has(p.i) && tokens.has(p.norm)) marca.set(p.i, tipo)
    }
    porLista(listas.medicos, 'medico')
    porLista(listas.colaboradores, 'colaborador')

    // Pacientes: palavras logo depois do gatilho.
    const reais = palavras.filter(p => !p.espaco)
    for (let k = 0; k < reais.length - 1; k++) {
      if (!GATILHO_PACIENTE.test(reais[k].texto.replace(/[.:,]/g, ''))) continue
      const seguintes = reais.slice(k + 1, k + 6)
      const maiusculas = seguintes[0] && /^\p{Lu}/u.test(seguintes[0].texto)
      for (const p of seguintes) {
        if (marca.has(p.i)) break
        if (LIGACOES.has(p.norm)) continue
        if (NAO_NOME.has(p.norm) || !/^\p{L}{2,}[.,;:?!]?$/u.test(p.texto) || (maiusculas && !/^\p{Lu}/u.test(p.texto))) break
        marca.set(p.i, 'paciente')
      }
    }

    // Prováveis nomes: 2+ palavras seguidas com inicial maiúscula (ignorando meses, dias e termos do sistema).
    let seq: typeof reais = []
    const fechar = () => { if (seq.length >= 2) for (const p of seq) marca.set(p.i, 'pessoa'); seq = [] }
    for (const p of reais) {
      if (!marca.has(p.i) && /^\p{Lu}\p{Ll}+[.,;:?!]?$/u.test(p.texto) && !NAO_PESSOA.has(p.norm)) seq.push(p)
      else if (seq.length && LIGACOES.has(p.norm)) continue
      else fechar()
    }
    fechar()

    // Junta palavras marcadas seguidas (com "de", "da"... no meio) num código só.
    const saida: string[] = []
    let k = 0
    while (k < partes.length) {
      const tipo = marca.get(k)
      if (!tipo) { saida.push(partes[k]); k++; continue }
      let fim = k
      for (let j = k + 1; j < partes.length; j++) {
        if (/^\s+$/.test(partes[j])) continue
        if (marca.get(j) === tipo) { fim = j; continue }
        if (LIGACOES.has(normalizar(partes[j])) && marca.get(j + 2) === tipo) continue
        break
      }
      const original = partes.slice(k, fim + 1).join('')
      const pont = original.match(/[.,;:?!]+$/)?.[0] ?? ''
      saida.push(this.token(tipo, original.slice(0, original.length - pont.length)) + pont)
      k = fim + 1
    }
    return saida.join('')
  }
}

/** CPF, e-mail, telefone e sequências longas de dígitos (carteirinha, prontuário) viram marcadores. */
export function mascararContatos(texto: string) {
  return texto
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[e-mail]')
    .replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, '[CPF]')
    .replace(/(\(?\b\d{2}\)?\s?)?\b9?\d{4}[-\s]\d{4}\b/g, '[telefone]')
    .replace(/\b\d{7,}\b/g, '[número]')
}

function andar<T>(valor: T, f: (s: string) => string): T {
  if (typeof valor === 'string') return f(valor) as T
  if (Array.isArray(valor)) return valor.map(v => andar(v, f)) as T
  if (valor && typeof valor === 'object') return Object.fromEntries(Object.entries(valor).map(([k, v]) => [k, andar(v, f)])) as T
  return valor
}
