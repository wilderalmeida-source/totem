const { test } = require('node:test');
const assert = require('node:assert/strict');
const { competencia } = require('../src/lib/financeiro-sql.js');

// Os padroes do SQL (Postgres ARE) usados aqui tambem sao validos como RegExp do JavaScript.
const sql = competencia.strings.join('?');
const padroes = [...sql.matchAll(/~ '([^']+)'/g)].map(m => new RegExp(m[1]));
const [numerico, porExtenso] = padroes;
const anoNum = new RegExp([...sql.matchAll(/from '([^']+)'/g)][0][1]);
const mesNum = new RegExp([...sql.matchAll(/from '([^']+)'/g)][1][1]);

const ler = h => { const t = h.toUpperCase(); return numerico.test(t) ? `${t.match(anoNum)[1]}-${t.match(mesNum)[1].padStart(2, '0')}` : null };

test('competencia escrita no historico: por extenso, abreviada, com erro de digitacao e com hifen', () => {
  assert.equal(ler('INSS / IRRF COMP 10/2026'), '2026-10');
  assert.equal(ler('INSS / IRRF COMP 12/2025'), '2025-12');
  assert.equal(ler('SALARIOS COMPETENCIA 09/2026'), '2026-09');
  assert.equal(ler('FGTS COMPETÊNCIA 9/2026'), '2026-09');
  assert.equal(ler('HONORARIOS COMPENTENCIA 11/2026'), '2026-11');
  assert.equal(ler('PLANO COMP 10-2026'), '2026-10');
  assert.equal(ler('SOFTWARE COMP10/2026'), '2026-10');
  assert.equal(ler('COMP. 08/2026'), '2026-08');
});

test('palavras parecidas nao viram competencia', () => {
  assert.equal(ler('COMPRA 10/2026 MATERIAL'), null);
  assert.equal(ler('COMPENSACAO 10/2026'), null);
  assert.equal(ler('ACOMPANHAMENTO OBRA'), null);
  assert.equal(ler('COMP 13/2026'), null);
  assert.equal(ler('COMP 10'), null);
  assert.equal(porExtenso.test('COMPETENCIA OUTUBRO 2026'), true);
  assert.equal(porExtenso.test('COMP OUT/2026'), true);
  assert.equal(porExtenso.test('COMPRAS MES 10'), false);
});
