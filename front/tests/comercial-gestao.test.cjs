const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load() {
  const exports = {};
  const source = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../lib/comercial-gestao.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  vm.runInNewContext(source, { exports, Math, Map, Set, Number, String, Array, Object, Date, Intl });
  return exports;
}

// Dezembro/2026: 1/12 é terça. Dias úteis: 22 (sem feriado). Hoje 07/12 (segunda) às 13h = meio dia útil.
const dias = Array.from({ length: 31 }, (_, i) => {
  const d = new Date(Date.UTC(2026, 11, i + 1));
  return { dia: d.toISOString().slice(0, 10), util: d.getUTCDay() !== 0 && d.getUTCDay() !== 6 };
});

test('dias úteis decorridos contam a fração de hoje', () => {
  const { diasUteis } = load();
  const du = diasUteis(dias, '2026-12-07', 13);
  assert.equal(du.total, 23);
  assert.equal(du.decorridos, 4.5); // 1,2,3,4 + meio dia 7
  assert.equal(du.restantes, 18.5);
});

test('metas: % atingido, ritmo esperado, necessário por dia e situação', () => {
  const { montarMetas } = load();
  const d = {
    mes: '2026-12', hoje: '2026-12-07', gestor: true, dias,
    metas: [{ modalidade: 1, meta: 460, atualizadoEm: '', atualizadoPor: '' }, { modalidade: 2, meta: 100, atualizadoEm: '', atualizadoPor: '' }, { modalidade: 3, meta: 50, atualizadoEm: '', atualizadoPor: '' }],
    metasAnteriores: null,
    modalidades: [{ modalidade: 1, realizados: 90, agendados: 200, hoje: 10 }, { modalidade: 2, realizados: 18, agendados: 0, hoje: 0 }, { modalidade: 3, realizados: 60, agendados: 0, hoje: 0 }, { modalidade: 4, realizados: 5, agendados: 0, hoje: 0 }],
    porDia: [], vagas: [{ modalidade: 1, mes: 1000, ateHoje: 200 }], mesAnterior: [{ modalidade: 1, total: 400, ateDia: 80 }], nomes: { 1: 'RM', 2: 'TC', 3: 'US', 4: 'RX' }, atualizadoEm: '',
  };
  const { linhas } = montarMetas(d, 13);
  const rm = linhas.find(l => l.modalidade === 1);
  assert.equal(rm.esperado, 90); // 460 x 4.5/23
  assert.equal(rm.situacao, 'no_ritmo');
  assert.equal(rm.pct, 19.6);
  assert.equal(rm.projecaoAgenda, 290);
  assert.equal(rm.porDiaNecessario, Math.ceil(370 / 18.5));
  assert.equal(rm.variacaoMesAnterior, 12.5);
  assert.equal(rm.ocupacao, 45); // 90 / 200
  assert.equal(rm.ocupacaoMes, 29); // 290 / 1000
  assert.equal(linhas.find(l => l.modalidade === 2).ocupacao, null);
  assert.equal(linhas.find(l => l.modalidade === 2).situacao, 'atencao'); // esperado 20, fez 18 = 90%
  assert.equal(linhas.find(l => l.modalidade === 3).situacao, 'atingida');
  assert.equal(linhas.find(l => l.modalidade === 4).situacao, 'sem_meta');
});

test('efeito da visita: 90 dias antes x depois, aguardando antes de 30 dias', () => {
  const { efeitoVisita, porResponsavel } = load();
  const serie = [];
  const add = (dia, exames) => serie.push({ dia, medico: 7, exames, valor: exames * 100 });
  // antes: 9 exames em 90 dias (3/mês); depois: 12 exames em 60 dias (6/mês)
  for (let i = 0; i < 9; i++) add(new Date(Date.UTC(2026, 6, 10 + i * 7)).toISOString().slice(0, 10), 1);
  for (let i = 0; i < 12; i++) add(new Date(Date.UTC(2026, 9, 2 + i * 4)).toISOString().slice(0, 10), 1);
  const v = { id: 1, cdMedico: 7, medicoNome: 'Dr', responsavel: 'ana', inicio: '2026-10-01T14:00:00Z', duracaoMin: 30, local: null, objetivo: null, status: 'realizada', resultado: null, realizadaEm: null, criadoEm: '', criadoPor: '', atualizadoEm: '', atualizadoPor: '' };
  const r = efeitoVisita(v, serie, '2026-11-30');
  assert.equal(r.antes, 9);
  assert.equal(r.depois, 12);
  assert.equal(r.diasDepois, 60);
  assert.equal(r.mediaAntes, 3);
  assert.equal(r.mediaDepois, 6);
  assert.equal(r.efeito, 'aumentou');
  assert.equal(r.parcial, true);
  assert.equal(efeitoVisita({ ...v, inicio: '2026-11-20T14:00:00Z' }, serie, '2026-11-30').efeito, 'aguardando');
  const resumo = porResponsavel([r]);
  assert.equal(resumo[0].taxaEfeito, 100);
  assert.equal(resumo[0].ganhoMensal, 3);
});
