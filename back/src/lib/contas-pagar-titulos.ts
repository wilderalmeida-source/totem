// Contas a pagar, título a título (parcelas de lancamentos/pagamentos do Clinux, só despesas, sem ajuste de saldo).
// Usado pelo detalhe dos rankings (clicar num fornecedor, categoria, conta, centro de custo ou forma) e pelo
// painel "Contas do dia" (pagas no dia, que vencem no dia e vencidas em aberto).
//
// Vale de médico: os vales ficam na tela "Débitos do Médico" do Clinux (debitos_medicos). Um título a pagar é
// marcado como vale quando é de um fornecedor ligado a um médico (medicos.cd_fornecedor) e tem o mesmo valor de
// um débito desse médico com data até 5 dias de diferença, ou cita VALE/ADIANT no histórico.

export type Titulo = {
  lancamento: number; fornecedor: string | null; conta: string | null; grupo: string | null; centro: string | null
  historico: string | null; documento: string | null; emissao: string | null; vencimento: string | null; pagamento: string | null
  previsto: number; pago: number; acrescimos: number; desconto: number; forma: string | null; banco: string | null; vale: boolean
}

export type ResumoLista = { titulos: number; valor: number }
const somar = (l: Titulo[], campo: 'previsto' | 'pago') => Math.round(l.reduce((s, t) => s + t[campo], 0) * 100) / 100

/** Separa as parcelas do dia: pagas no dia, que vencem no dia (pagas ou não) e vencidas antes do dia ainda em aberto. */
export function separarDia(linhas: Titulo[], dia: string) {
  const pagas = linhas.filter(t => t.pagamento === dia).sort((a, b) => b.pago - a.pago)
  const vencem = linhas.filter(t => t.vencimento === dia).sort((a, b) => Number(!!a.pagamento) - Number(!!b.pagamento) || b.previsto - a.previsto)
  const vencidas = linhas.filter(t => !t.pagamento && t.vencimento !== null && t.vencimento < dia)
    .sort((a, b) => (a.vencimento ?? '').localeCompare(b.vencimento ?? '') || b.previsto - a.previsto)
  const vencemAbertas = vencem.filter(t => !t.pagamento)
  return {
    pagas: { titulos: pagas.length, valor: somar(pagas, 'pago'), lista: pagas },
    vencem: {
      titulos: vencem.length, valor: somar(vencem, 'previsto'),
      abertas: { titulos: vencemAbertas.length, valor: somar(vencemAbertas, 'previsto') },
      lista: vencem,
    },
    vencidas: { titulos: vencidas.length, valor: somar(vencidas, 'previsto'), lista: vencidas },
    vales: { titulos: pagas.filter(t => t.vale).length, valor: somar(pagas.filter(t => t.vale), 'pago') },
  }
}
