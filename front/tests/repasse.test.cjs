const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load() {
  const exports = {};
  const source = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../lib/repasse.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  vm.runInNewContext(source, { exports, Math, Map, Set, Number, String, Array, Object });
  return exports;
}

const linha = (medico, modalidade, o = {}) => ({
  medico, modalidade, exames: 10, finalizados: 10, pacientes: 10, convenio: 1000, particular: 0, repasse: 0, rpConvenio: 0, rpParticular: 0,
  calculados: 0, lancados: 0, pendente: { exames: 0, finalizados: 0, convenio: 0, particular: 0 }, ...o,
});

test('previsão usa o percentual do médico na modalidade, senão o da modalidade, senão fica sem base', () => {
  const { percentuais, previsao } = load();
  const p = percentuais([
    { medico: 1, modalidade: 10, exames: 20, convenio: 2000, particular: 1000, rpConvenio: 400, rpParticular: 300 }, // 20% / 30%
    { medico: 2, modalidade: 10, exames: 2, convenio: 200, particular: 0, rpConvenio: 100, rpParticular: 0 },       // poucos exames
  ]);
  const pend = { exames: 4, finalizados: 3, convenio: 500, particular: 100 };
  assert.deepEqual({ ...previsao(linha(1, 10, { pendente: pend }), p) }, { valor: 130, origem: 'medico' });
  // médico 2 com poucos exames: modalidade 10 inteira = (400+100)/(2200) e 300/1000
  const r2 = previsao(linha(2, 10, { pendente: pend }), p);
  assert.equal(r2.origem, 'modalidade');
  assert.equal(r2.valor, Math.round((500 * (500 / 2200) + 100 * 0.3) * 100) / 100);
  assert.equal(previsao(linha(3, 99, { pendente: pend }), p).origem, 'sem_base');
  assert.deepEqual({ ...previsao(linha(1, 10), p) }, { valor: 0, origem: 'nada' });
});

test('agrupa por médico com modalidades, soma calculado + previsão e calcula % efetivo', () => {
  const { agrupar, totais } = load();
  const dados = {
    taxas: [{ medico: 1, modalidade: 10, exames: 20, convenio: 2000, particular: 0, rpConvenio: 200, rpParticular: 0 }],
    linhas: [
      linha(1, 10, { exames: 10, convenio: 1000, repasse: 80, calculados: 8, pendente: { exames: 2, finalizados: 1, convenio: 200, particular: 0 } }),
      linha(1, 20, { exames: 5, convenio: 500, repasse: 50, calculados: 5 }),
      linha(2, 10, { exames: 3, convenio: 300, repasse: 0, calculados: 0, pendente: { exames: 3, finalizados: 0, convenio: 300, particular: 0 } }),
    ],
  };
  const g = agrupar(dados, 'medico');
  assert.equal(g[0].medico, 1);
  assert.equal(g[0].exames, 15);
  assert.equal(g[0].repasse, 130);
  assert.equal(g[0].previsao, 20); // 200 x 10%
  assert.equal(g[0].total, 150);
  assert.equal(g[0].pctRepasse, 10); // 130 / (1500 - 200 ainda pendente)
  assert.equal(g[0].filhos.length, 2);
  assert.equal(g[1].previsao, 30); // médico 2 sem base própria: modalidade 10 = 10%
  const t = totais(g);
  assert.equal(t.exames, 18);
  assert.equal(t.total, 180);
  const porMod = agrupar(dados, 'modalidade');
  assert.equal(porMod.find(x => x.modalidade === 10).filhos.length, 2);
});

test('matriz médico × convênio: top convênios, "outros" e "sem convênio"', () => {
  const { matrizConvenios } = load();
  const r = (medico, convenio, exames, producao = exames * 100) => ({ medico, convenio, exames, finalizados: exames, producao, repasse: 0 });
  const m = matrizConvenios([r(1, 10, 30), r(1, 20, 5), r(1, 30, 2), r(1, null, 4), r(2, 10, 3), r(2, 30, 6), r(2, 40, 1)], 2);
  assert.deepEqual([...m.colunas.map(c => c.chave)], ['10', '30', 'outros', 'sem']);
  assert.deepEqual([...m.colunas.find(c => c.chave === 'outros').outros].sort(), [20, 40]);
  assert.deepEqual([...m.linhas.map(l => l.medico)], [1, 2]);
  assert.equal(m.linhas[0].exames, 41);
  assert.equal(m.linhas[0].celulas.outros.exames, 5);
  assert.equal(m.linhas[0].celulas.sem.exames, 4);
  assert.equal(m.linhas[1].celulas['30'].exames, 6);
  assert.equal(m.linhas[1].celulas.outros.exames, 1);
  assert.equal(m.linhas[1].celulas.sem, undefined);
  assert.equal(m.total.exames, 51);
});
