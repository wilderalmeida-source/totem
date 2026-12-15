const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load() {
  const exports = {};
  const source = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../lib/comercial.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  vm.runInNewContext(source, { exports, Math, Map, Set, Number, String, Array, Object, Date, Infinity });
  return exports;
}

// Mês de referência: nov/2026 (hoje é 07/12/2026). 12 meses: dez/25 a nov/26.
const meses = ['2025-12', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];
const serie = (medico, valores) => valores.map((exames, i) => ({ mes: meses[i], medico, exames, pacientes: exames, valor: exames * 100 })).filter(x => x.exames);

test('situação: parou, queda, crescendo, novo, ocasional e estável', () => {
  const { montarMedicos } = load();
  const dados = {
    periodo: { inicio: '2026-09-01', fim: '2026-11-30' }, hoje: '2026-12-07',
    totais: { exames: 1000, pacientes: 800, valor: 100000, semSolicitante: 0 },
    periodoMedicos: [{ medico: 2, exames: 30, pacientes: 25, valor: 3000, convenio: 3000, particular: 0 }],
    mensal: [
      ...serie(1, [10, 10, 10, 10, 10, 10, 10, 10, 10, 0, 0, 0]),   // parou: último em set
      ...serie(2, [10, 10, 10, 10, 10, 10, 10, 10, 10, 3, 3, 3]),   // queda
      ...serie(3, [2, 2, 2, 2, 2, 2, 2, 2, 2, 6, 6, 6]),            // crescendo
      ...serie(5, [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0]),            // ocasional
      ...serie(6, [5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5]),            // estável
    ],
    historico: [
      { medico: 1, primeiro: '2024-01-10', ultimo: '2026-08-28' },
      { medico: 2, primeiro: '2024-01-10', ultimo: '2026-11-28' },
      { medico: 3, primeiro: '2024-01-10', ultimo: '2026-11-28' },
      { medico: 4, primeiro: '2026-10-20', ultimo: '2026-11-25' },
      { medico: 5, primeiro: '2024-01-10', ultimo: '2026-10-10' },
      { medico: 6, primeiro: '2024-01-10', ultimo: '2026-12-01' },
    ],
    modalidades: [], convenios: [], medicos: {}, nomes: { modalidades: {}, convenios: {} }, atualizadoEm: '',
  };
  dados.mensal.push({ mes: '2026-11', medico: 4, exames: 2, pacientes: 2, valor: 200 });
  const m = Object.fromEntries(montarMedicos(dados).map(x => [x.id, x]));
  assert.equal(m[1].situacao, 'parou');
  assert.equal(m[1].perdaMensal, 750);
  assert.equal(m[2].situacao, 'queda');
  assert.equal(m[2].perdaMensal, 700);
  assert.equal(m[3].situacao, 'crescendo');
  assert.equal(m[4].situacao, 'novo');
  assert.equal(m[5].situacao, 'ocasional');
  assert.equal(m[6].situacao, 'estavel');
  assert.equal(m[2].participacaoExames, 3);
  assert.equal(m[2].examesPorPaciente, 1.2);
  assert.equal(m[2].crescimento, 0);
  // Tendência: últimos 3 meses x 9 anteriores.
  assert.equal(m[3].ganhoMensal, 400);
  assert.equal(m[3].variacaoTendencia, 200);
  assert.equal(m[3].diferencaMensal, 4);
  assert.equal(m[2].variacaoTendencia, -70);
  assert.equal(m[2].diferencaMensal, -7);
  assert.equal(m[2].ganhoMensal, 0);
  assert.equal(m[4].variacaoTendencia, null);
});

test('tendências: grupos e ordem de prioridade', () => {
  const { tendencias } = load();
  const med = (id, situacao, extra = {}) => ({ id, situacao, primeiro: null, valor: 0, ganhoMensal: 0, perdaMensal: 0, diferencaMensal: 0, ...extra });
  const t = tendencias([
    med(1, 'novo', { primeiro: '2026-10-01', valor: 900 }), med(2, 'novo', { primeiro: '2026-11-15', valor: 100 }),
    med(3, 'crescendo', { ganhoMensal: 100 }), med(4, 'crescendo', { ganhoMensal: 500 }),
    med(5, 'queda', { perdaMensal: 50 }), med(6, 'queda', { perdaMensal: 800 }),
    med(7, 'parou', { perdaMensal: 10 }), med(8, 'estavel'),
  ]);
  assert.deepEqual(t.novo.map(m => m.id), [2, 1]);
  assert.deepEqual(t.crescendo.map(m => m.id), [4, 3]);
  assert.deepEqual(t.queda.map(m => m.id), [6, 5]);
  assert.deepEqual(t.parou.map(m => m.id), [7]);
});

test('concentração e curva ABC', () => {
  const { concentracao, curvaAbc, mesReferencia } = load();
  assert.equal(concentracao([60, 30, 10], 1), 60);
  assert.equal(curvaAbc([60, 30, 10], 80), 2);
  assert.equal(mesReferencia('2026-12-07', '2026-12-07'), '2026-11');
  assert.equal(mesReferencia('2026-10-31', '2026-12-07'), '2026-10');
});
