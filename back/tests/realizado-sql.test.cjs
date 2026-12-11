const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chegouTexto, realizadoTexto } = require('../src/lib/realizado-sql.js');

test('exame realizado: paciente chegou (ficha, entrada ou saida) ou exame ja em fatura', () => {
  assert.equal(chegouTexto(), '(a.dt_hora_ficha IS NOT NULL OR a.dt_hora_entrada IS NOT NULL OR a.dt_hora_saida IS NOT NULL)');
  assert.equal(realizadoTexto('a2', 'e2'), '((a2.dt_hora_ficha IS NOT NULL OR a2.dt_hora_entrada IS NOT NULL OR a2.dt_hora_saida IS NOT NULL) OR e2.cd_lancamento IS NOT NULL)');
});

test('apelido de tabela invalido e recusado (evita SQL montado por engano)', () => {
  assert.throws(() => realizadoTexto('a; DROP', 'e'));
  assert.throws(() => chegouTexto('A'));
});
