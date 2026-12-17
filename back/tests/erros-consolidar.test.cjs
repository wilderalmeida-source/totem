const { test } = require('node:test');
const assert = require('node:assert/strict');
const { errosPorAtendimento } = require('../src/lib/erros-consolidar.js');

const alt = (o) => ({ id: 1, cdAtendimento: 10, origem: 'atendimento', coluna: 'cd_plano', registro: 10, antes: 'A', depois: 'B', alteradoEm: '2026-12-01T10:00:00', minutosAposFicha: 5, sempre: false, ...o });

test('erros por atendimento: tolerância, agrupamento, volta ao original e preenchimento', () => {
  const m = errosPorAtendimento([
    alt({}), alt({ id: 2, depois: 'C', alteradoEm: '2026-12-01T10:05:00' }), // mesmo campo: 1 erro
    alt({ id: 3, coluna: 'ds_obs', minutosAposFicha: 1 }), // dentro da tolerância: não conta
    alt({ id: 4, coluna: 'ficha_nao_marcada', minutosAposFicha: 0, sempre: true }), // sempre conta
    alt({ id: 5, cdAtendimento: 11, registro: 11, antes: 'X', depois: 'Y' }), alt({ id: 6, cdAtendimento: 11, registro: 11, antes: 'Y', depois: 'X', alteradoEm: '2026-12-01T11:00:00' }), // voltou: não é erro
    alt({ id: 7, cdAtendimento: 12, registro: 12, antes: null, depois: 'Z' }), // preenchimento
  ], { toleranciaMin: 2, incluirPreenchimentos: true });
  assert.equal(m.get(10), 2);
  assert.equal(m.has(11), false);
  assert.equal(m.get(12), 1);
  assert.equal(errosPorAtendimento([alt({ antes: '' })], { toleranciaMin: 2, incluirPreenchimentos: false }).size, 0);
});
