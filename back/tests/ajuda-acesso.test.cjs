const { test } = require('node:test');
const assert = require('node:assert/strict');
const { areaSemAcesso, podeVerDoc } = require('../src/lib/ajuda-acesso.js');
const { perguntar } = require('../src/lib/ajuda.js');

test('área sem acesso: detecta o assunto e respeita a permissão', () => {
  assert.equal(areaSemAcesso('Quanto faturamos em novembro?', ['DASHBOARD']), 'Faturamento');
  assert.equal(areaSemAcesso('Qual o percentual de glosas da Unimed?', ['COMERCIAL']), 'Faturamento');
  assert.equal(areaSemAcesso('qual o lucro do mês?', ['FATURAMENTO']), 'Financeiro');
  assert.equal(areaSemAcesso('quanto o Dr. X tem de repasse?', ['DASHBOARD']), 'Repasse médico');
  assert.equal(areaSemAcesso('quais solicitantes estão em queda?', ['DASHBOARD']), 'Comercial');
  // Com a permissão (ou *, ou Diretoria para faturamento/financeiro) passa.
  assert.equal(areaSemAcesso('Quanto faturamos em novembro?', ['FATURAMENTO']), null);
  assert.equal(areaSemAcesso('Quanto faturamos em novembro?', ['DIRETORIA']), null);
  assert.equal(areaSemAcesso('qual o lucro do mês?', ['*']), null);
  // Perguntas de operação não são barradas por palavras parecidas.
  assert.equal(areaSemAcesso('quantos exames de drenagem fizemos hoje?', ['DASHBOARD']), null);
  assert.equal(areaSemAcesso('qual a taxa de faltas por convênio?', ['DASHBOARD']), null);
});

test('busca de ajuda só mostra telas que o usuário pode abrir', async () => {
  assert.equal(podeVerDoc(null, []), true);
  assert.equal(podeVerDoc('FATURAMENTO', ['DASHBOARD']), false);
  const todos = await perguntar('onde vejo as glosas dos convênios?');
  assert.ok(todos.resultados.some(r => r.permissao === 'FATURAMENTO'));
  const restrito = await perguntar('onde vejo as glosas dos convênios?', undefined, ['DASHBOARD']);
  assert.ok(restrito.resultados.every(r => r.permissao === null || r.permissao === 'DASHBOARD'));
});
