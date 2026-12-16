const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load() {
  const exports = {};
  const source = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../lib/perfil-pacientes.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  vm.runInNewContext(source, { exports, Math, Map, Set, Number, String, Array, Object });
  return exports;
}
const FAIXAS = [0, 12, 18, 30, 40, 50, 60, 70, 80];
const plain = v => JSON.parse(JSON.stringify(v));

test('faixas: rótulos e classificação da idade', () => {
  const { rotuloFaixa, faixaDaIdade } = load();
  assert.equal(rotuloFaixa(FAIXAS, 0), '0 a 11');
  assert.equal(rotuloFaixa(FAIXAS, 8), '80 ou mais');
  assert.equal(rotuloFaixa(FAIXAS, -1), 'Sem idade');
  assert.equal(faixaDaIdade(FAIXAS, 17), 1);
  assert.equal(faixaDaIdade(FAIXAS, 18), 2);
  assert.equal(faixaDaIdade(FAIXAS, 95), 8);
});

test('resumo de pacientes: sexo, faixas, média, mediana e idade mais comum', () => {
  const { resumoPacientes } = load();
  const r = resumoPacientes([
    { idade: 35, sexo: 'F', pacientes: 6, exames: 9 },
    { idade: 45, sexo: 'F', pacientes: 2, exames: 2 },
    { idade: 35, sexo: 'M', pacientes: 1, exames: 1 },
    { idade: 70, sexo: 'M', pacientes: 1, exames: 3 },
    { idade: null, sexo: 'I', pacientes: 2, exames: 2 },
  ], FAIXAS);
  assert.equal(r.total, 12);
  assert.deepEqual(plain(r.porSexo.map(s => [s.sexo, s.pacientes])), [['F', 8], ['M', 2], ['I', 2]]);
  assert.equal(r.faixaTopo.rotulo, '30 a 39');
  assert.equal(r.faixaTopo.F, 6);
  assert.equal(r.porFaixa.find(f => f.faixa === -1).pacientes, 2);
  assert.equal(r.semIdade, 2);
  assert.equal(r.media, 40.5); // (35*7 + 45*2 + 70) / 10
  assert.equal(r.mediana, 35);
  assert.equal(r.moda, 35);
});

test('ranking de exames: soma por procedimento e respeita sexo e faixa', () => {
  const { rankingExames } = load();
  const l = (procedimento, sexo, faixa, exames) => ({ procedimento, modalidade: 1, sexo, faixa, exames, valor: exames * 10 });
  const linhas = [l(1, 'F', 3, 10), l(1, 'M', 3, 2), l(2, 'F', 5, 4), l(2, 'F', 3, 5), l(3, 'M', 6, 8)];
  const todos = rankingExames(linhas);
  assert.equal(todos.total, 29);
  assert.deepEqual(plain(todos.itens.map(i => [i.procedimento, i.exames])), [[1, 12], [2, 9], [3, 8]]);
  assert.equal(todos.itens[0].F, 10);
  const mulheres30 = rankingExames(linhas, { sexo: 'F', faixa: 3 });
  assert.deepEqual(plain(mulheres30.itens.map(i => [i.procedimento, i.exames])), [[1, 10], [2, 5]]);
  assert.equal(mulheres30.itens[0].pct, 66.7);
});
