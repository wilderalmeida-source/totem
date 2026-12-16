const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { formatarNome } = require('../src/lib/nome-privacidade');

function loadPrivacidade(db) {
  const file = path.join(__dirname, '../src/lib/privacidade.js');
  const exports = {}; const realRequire = createRequire(file);
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), { exports, Date, process: { env: {} }, require: n => n === '../../config/prismalog' ? { PrismaLog: db } : realRequire(n) });
  return exports;
}

test('formatos do nome: completo, primeiro e ultimo, abreviado e iniciais, sem particulas', () => {
  const nome = 'MARIA APARECIDA DOS SANTOS';
  assert.equal(formatarNome(nome, 'completo'), nome);
  assert.equal(formatarNome(nome, 'primeiro_ultimo'), 'MARIA SANTOS');
  assert.equal(formatarNome(nome, 'abreviado'), 'MARIA A. S.');
  assert.equal(formatarNome(nome, 'iniciais'), 'M. A. S.');
  assert.equal(formatarNome('  JOSE   DA SILVA ', 'abreviado'), 'JOSE S.');
  assert.equal(formatarNome('ANA', 'primeiro_ultimo'), 'ANA');
  assert.equal(formatarNome('', 'iniciais'), '');
});

test('sem a coluna no banco usa o padrao anterior; valor salvo e validado', async () => {
  const semColuna = loadPrivacidade({ $queryRaw: async () => { throw new Error('column "privacidade" does not exist'); } });
  assert.equal(JSON.stringify(await semColuna.lerPrivacidade()), JSON.stringify({ painelNome: 'completo', historicoNome: 'primeiro_ultimo', logsRetencaoDias: 15 }));
  const salvo = loadPrivacidade({ $queryRaw: async () => [{ privacidade: { painelNome: 'iniciais', historicoNome: 'oculto', logsRetencaoDias: 90 } }] });
  assert.equal((await salvo.lerPrivacidade()).painelNome, 'iniciais');
  assert.equal(salvo.privacidadeSchema.safeParse({ painelNome: 'completo', historicoNome: 'completo', logsRetencaoDias: 0 }).success, false); // historico nunca com nome completo
  assert.equal(salvo.privacidadeSchema.safeParse({ painelNome: 'completo', historicoNome: 'oculto', logsRetencaoDias: -1 }).success, false);
});

test('prazo zero salvo prevalece e leitura inválida nunca autoriza exclusão', async () => {
  const api = loadPrivacidade({ $queryRaw: async () => [{ privacidade: { logsRetencaoDias: 0 } }] });
  assert.equal((await api.consultarPrivacidade()).logsRetencaoDias, 0);
  assert.equal(api.retentionDays('0'), null);
  for (const value of ['-1', '1.5', 'abc', '3651']) assert.throws(() => api.retentionDays(value));
  const invalido = loadPrivacidade({ $queryRaw: async () => [{ privacidade: { logsRetencaoDias: -1 } }] });
  await assert.rejects(invalido.consultarPrivacidade());
});
