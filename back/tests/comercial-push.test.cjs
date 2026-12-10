const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');

function carregar() {
  const file = path.join(__dirname, '../src/lib/comercial-push.js');
  const exports = {}; const realRequire = createRequire(file);
  const stub = n => (n === '../../config/prismalog' ? { PrismaLog: {} } : n === './comercial-dados' ? { garantirTabelas: async () => {} } : realRequire(n));
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), { exports, Date, Intl, Buffer, URLSearchParams, process, require: stub });
  return exports;
}

const { lembreteDevido, textoLembrete } = carregar();
const MIN = 60_000;
const inicio = '2026-12-10T17:00:00.000Z'; // 14:00 em Sao Paulo
const t0 = Date.parse(inicio);
const v = { inicio, duracaoMin: 30, medicoNome: 'Dr. Teste', local: 'Consultorio' };

test('janelas dos lembretes de visita', () => {
  assert.equal(lembreteDevido(v, t0 - 25 * 60 * MIN), null);
  assert.equal(lembreteDevido(v, t0 - 24 * 60 * MIN), 'vespera');
  assert.equal(lembreteDevido(v, t0 - 61 * MIN), 'vespera');
  assert.equal(lembreteDevido(v, t0 - 60 * MIN), 'proxima');
  assert.equal(lembreteDevido(v, t0 - 1 * MIN), 'proxima');
  assert.equal(lembreteDevido(v, t0 + 10 * MIN), null); // em andamento
  assert.equal(lembreteDevido(v, t0 + 59 * MIN), null);
  assert.equal(lembreteDevido(v, t0 + 60 * MIN), 'resultado'); // 30 min apos o fim
  assert.equal(lembreteDevido(v, t0 + 30 * MIN + 24 * 60 * MIN), null);
});

test('texto dos lembretes', () => {
  assert.equal(textoLembrete('vespera', v, t0 - 20 * 60 * MIN).titulo, 'Visita amanhã às 14:00');
  assert.equal(textoLembrete('vespera', v, t0 - 3 * 60 * MIN).titulo, 'Visita hoje às 14:00');
  assert.equal(textoLembrete('proxima', v, t0 - 45 * MIN).titulo, 'Visita em 45 min (14:00)');
  assert.equal(textoLembrete('proxima', v, t0 - 45 * MIN).corpo, 'Dr. Teste - Consultorio');
  assert.match(textoLembrete('resultado', v, t0 + 2 * 60 * MIN).corpo, /Dr\. Teste/);
});
