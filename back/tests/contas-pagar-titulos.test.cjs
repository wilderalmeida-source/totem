const { test } = require('node:test');
const assert = require('node:assert/strict');
const { separarDia } = require('../src/lib/contas-pagar-titulos.js');

const t = (lancamento, vencimento, pagamento, previsto, pago = 0, vale = false) => ({
  lancamento, fornecedor: 'F', conta: 'C', grupo: 'G', centro: null, historico: null, documento: null, emissao: null,
  vencimento, pagamento, previsto, pago, acrescimos: 0, desconto: 0, forma: null, banco: null, vale,
});

test('contas do dia: pagas, que vencem (pagas ou não) e vencidas em aberto', () => {
  const dia = '2026-12-15';
  const r = separarDia([
    t(1, '2026-12-15', '2026-12-15', 100, 100),       // vence e foi paga hoje
    t(2, '2026-12-15', null, 300),                    // vence hoje, em aberto
    t(3, '2026-12-10', '2026-12-15', 50, 55),         // vencida, paga hoje com juros
    t(4, '2026-12-01', null, 80),                     // vencida em aberto
    t(5, '2026-11-20', null, 20),                     // vencida em aberto (mais antiga)
    t(6, '2026-12-20', '2026-12-15', 40, 40, true),   // vale pago hoje, antecipado
  ], dia);
  assert.deepEqual(r.pagas.lista.map(x => x.lancamento), [1, 3, 6]);
  assert.equal(r.pagas.valor, 195);
  assert.deepEqual(r.vencem.lista.map(x => x.lancamento), [2, 1]); // em aberto primeiro
  assert.equal(r.vencem.valor, 400);
  assert.deepEqual(r.vencem.abertas, { titulos: 1, valor: 300 });
  assert.deepEqual(r.vencidas.lista.map(x => x.lancamento), [5, 4]); // mais antiga primeiro
  assert.equal(r.vencidas.valor, 100);
  assert.deepEqual(r.vales, { titulos: 1, valor: 40 });
});
