const { test } = require('node:test');
const assert = require('node:assert/strict');
const { perguntar, ajudaDaTela, obterIndice, termos } = require('../src/lib/ajuda.js');

// Sem carregar o modelo: testa a busca por palavras (o modo de reserva, que sempre funciona).
const primeiro = async (q, tela) => (await perguntar(q, tela)).resultados[0];

test('termos: sem acento, sem palavras vazias e com plural simples', () => {
  assert.deepEqual(termos('Onde vejo as Glosas dos convênios?'), ['glosa', 'convenio']);
});

test('base de ajuda: toda tela do menu tem documento e nenhum id repetido', () => {
  const docs = obterIndice().docs;
  assert.ok(docs.filter(d => d.tipo === 'tela').length >= 50);
  assert.equal(new Set(docs.map(d => d.id)).size, docs.length);
  assert.ok(docs.some(d => d.id === 'tela:/dashboard/atendimento'));
});

test('busca por palavras acha a tela certa para perguntas comuns', async () => {
  assert.equal((await primeiro('onde vejo quem não veio fazer exame?')).href, '/dashboard/atendimento');
  assert.equal((await primeiro('quanto o médico vai receber de repasse')).href, '/repasse');
  assert.equal((await primeiro('lucro do mês')).href, '/dre');
  assert.equal((await primeiro('laudos atrasados')).href, '/laudos');
  assert.equal((await primeiro('onde troco minha senha')).href, '/alterar-senha');
});

test('pergunta sem relação nao finge certeza', async () => {
  const r = await perguntar('receita de bolo de cenoura');
  assert.equal(r.encontrou, false);
});

test('ajuda da tela: explica graficos e cai na tela mais proxima numa subpagina', () => {
  const a = ajudaDaTela('/dashboard/atendimento');
  assert.equal(a.tela.titulo, 'Atendimento e agenda');
  assert.ok(a.graficos.some(g => g.titulo === 'Próximos 14 dias'));
  assert.ok(a.conceitos.some(c => c.titulo.startsWith('Falta')));
  assert.equal(ajudaDaTela('/faturamento/lotes/123').tela.href, '/faturamento/lotes');
});
