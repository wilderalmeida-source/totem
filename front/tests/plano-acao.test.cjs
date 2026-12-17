const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const mod = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname, '../lib/plano-acao.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports: mod, Number, Math, Intl });

test('formata valores e variações por unidade', () => {
  assert.equal(mod.formatarValor(12.34, 'min'), '12,3 min');
  assert.equal(mod.formatarValor(87.5, '%'), '87,5%');
  assert.equal(mod.formatarValor(null, 'h'), '—');
  assert.equal(mod.formatarVariacao(-4.2, '%'), '−4,2 pts');
  assert.equal(mod.formatarVariacao(3, 'min'), '+3 min');
  assert.match(mod.formatarValor(1500, 'R$'), /1\.500/);
  assert.equal(mod.ehCategoriaPlano('recepcao'), true);
  assert.equal(mod.ehCategoriaPlano('experiencia'), false);
});

test('efeito com força da evidência, prazo vencido e resumo', () => {
  assert.equal(mod.textoEfeito({ efeito: 'melhorou', consistente: true }), 'Melhorou · diferença consistente');
  assert.equal(mod.textoEfeito({ efeito: 'piorou', consistente: false }), 'Piorou · pode ser variação normal');
  assert.equal(mod.atrasada({ prazo: '2026-12-01', status: 'em_andamento' }, '2026-12-16'), true);
  assert.equal(mod.atrasada({ prazo: '2026-12-01', status: 'concluida' }, '2026-12-16'), false);
  const acoes = [
    { id: 1, status: 'em_andamento', prazo: '2026-12-01' }, { id: 2, status: 'concluida', prazo: null },
    { id: 3, status: 'cancelada', prazo: null }, { id: 4, status: 'planejada', prazo: null },
  ];
  const r = mod.resumoPlano(acoes, { 1: { efeito: 'melhorou' }, 2: { efeito: 'piorou' }, 3: { efeito: 'melhorou' }, 4: { efeito: 'aguardando' } }, '2026-12-16');
  assert.deepEqual(JSON.parse(JSON.stringify(r)), { total: 3, abertas: 2, atrasadas: 1, melhoraram: 1, pioraram: 1, semEfeito: 0, aguardando: 1 });
});
