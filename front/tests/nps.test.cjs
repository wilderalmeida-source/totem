const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const mod = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname, '../lib/nps.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports: mod, Date, Math, Map, Set, Array, String, Number });
const j = v => JSON.parse(JSON.stringify(v));

test('classificacao padrao do NPS e estimativa do Google', () => {
  assert.deepEqual(j([0, 6, 7, 8, 9, 10].map(mod.classeNota)), ['detrator', 'detrator', 'neutro', 'neutro', 'promotor', 'promotor']);
  assert.deepEqual(j([1, 2, 3, 4, 5].map(mod.classeEstrelas)), ['detrator', 'detrator', 'detrator', 'neutro', 'promotor']);
});

test('NPS = % promotores - % detratores, arredondado; vazio = null', () => {
  const c = mod.contar(['promotor', 'promotor', 'promotor', 'neutro', 'detrator']);
  assert.equal(c.nps, 40); assert.equal(c.total, 5); assert.equal(c.neutros, 1);
  assert.equal(mod.contar([]).nps, null);
  assert.equal(mod.contar(['detrator']).nps, -100);
  assert.equal(mod.textoNps(40), '+40'); assert.equal(mod.textoNps(-12), '−12'); assert.equal(mod.textoNps(null), '—');
  assert.equal(mod.zonaNps(80).nome, 'Zona de excelência'); assert.equal(mod.zonaNps(-1).nome, 'Zona crítica'); assert.equal(mod.zonaNps(0).nome, 'Zona de aperfeiçoamento');
  assert.equal(mod.variacaoPontos(40, 25), 15); assert.equal(mod.variacaoPontos(40, null), null);
});

test('serie com intervalos vazios e granularidade automatica', () => {
  assert.equal(mod.granularidade('2026-11-01', '2026-11-14'), 'dia');
  assert.equal(mod.granularidade('2026-11-01', '2026-11-30'), 'semana');
  assert.equal(mod.granularidade('2026-09-01', '2026-11-30'), 'semana');
  assert.equal(mod.granularidade('2026-01-01', '2026-11-30'), 'mes');
  assert.equal(mod.inicioSemana('2026-11-26'), '2026-11-23');
  assert.equal(mod.inicioSemana('2026-11-23'), '2026-11-23');
  const s = mod.serie([{ dia: '2026-11-02', classe: 'promotor' }, { dia: '2026-11-02', classe: 'detrator' }], [{ dia: '2026-11-03', classe: 'promotor' }], '2026-11-01', '2026-11-03');
  assert.deepEqual(j(s.map(p => p.rotulo)), ['01/11', '02/11', '03/11']);
  assert.equal(s[0].interno.nps, null); assert.equal(s[1].interno.nps, 0); assert.equal(s[2].google.nps, 100);
  const m = mod.serie([{ dia: '2026-02-10', classe: 'promotor' }], [], '2026-01-15', '2026-03-02', 'mes');
  assert.deepEqual(j(m.map(p => p.rotulo)), ['jan/26', 'fev/26', 'mar/26']);
});

test('por setor com variacao contra o periodo anterior', () => {
  const g = mod.porSetor([{ nota: 10, setor: 'A' }, { nota: 3, setor: 'A' }, { nota: 9, setor: 'B' }], [{ nota: 3, setor: 'A' }]);
  assert.deepEqual(j(g.map(x => [x.setor, x.total, x.nps, x.anterior, x.variacao, x.media])), [['A', 2, 0, -100, 100, 6.5], ['B', 1, 100, null, null, 9]]);
});

test('distribuicoes e CSV com protecao contra formula', () => {
  assert.equal(mod.distribuicaoNotas([{ nota: 10 }, { nota: 10 }, { nota: 0 }])[10].total, 2);
  assert.deepEqual(j(mod.distribuicaoEstrelas([{ estrelas: 5 }, { estrelas: 1 }]).map(x => x.total)), [1, 0, 0, 0, 1]);
  const csv = mod.csvRespostas([{ id: 1, protocolo: 'NPS-261120-0001', nota: 2, setor: 'Sala', comentario: '=HYPERLINK("x")', resolvido: false, data: '2026-11-20T13:00:00Z', dia: '2026-11-20', contato: { nome: 'Maria', telefone: '119' } }]);
  assert.ok(csv.startsWith('﻿"Protocolo";"Data";"Nota"'));
  assert.ok(csv.includes('"NPS-261120-0001";'));
  assert.ok(csv.includes('"\'=HYPERLINK(""x"")"'));
  assert.ok(csv.includes('"Maria";"119"'));
  assert.ok(!mod.csvRespostas([{ id: 1, nota: 9, setor: 'S', comentario: '', resolvido: false, data: '2026-11-20T13:00:00Z', dia: '2026-11-20' }]).includes('Telefone'));
});

test('ranking geral junta pesquisa e Forms pelo nome do setor e deixa setores pequenos sem posicao', () => {
  const p = (nota, setor) => ({ nota, setor });
  const f = (classe, setor) => ({ classe, setor });
  const pesquisa = [p(10, 'Raio-X'), p(10, 'Raio-X'), p(9, 'Raio-X'), p(3, 'Tomografia'), p(10, 'Tomografia'), p(8, 'Tomografia'), p(10, 'Recepção')];
  const forms = [f('promotor', 'raio-x '), f('neutro', 'RAIO-X'), f('detrator', 'Tomografia'), f('promotor', 'Tomografia'), f('promotor', 'Sem setor'), f('promotor', 'Sem setor'), f('promotor', 'Sem setor'), f('promotor', 'Sem setor'), f('promotor', 'Sem setor')];
  const r = mod.rankingSetores(pesquisa, forms, [p(0, 'Raio-X')], []);
  assert.deepEqual(j(r.map(l => [l.posicao, l.setor, l.geral.total, l.geral.nps, l.pesquisa.total, l.forms.total])), [
    [1, 'Raio-X', 5, 80, 3, 2],
    [2, 'Tomografia', 5, 0, 3, 2],
    [null, 'Sem setor', 5, 100, 0, 5],
    [null, 'Recepção', 1, 100, 1, 0],
  ]);
  assert.equal(r[0].anterior, -100); assert.equal(r[0].variacao, 180);
  assert.equal(mod.chaveSetor(' Recepção  Central '), 'recepcao central');
});

test('comentarios por recorte: fonte, classe, setor, nota, estrelas e periodo', () => {
  const pesquisa = [
    { id: 1, nota: 10, setor: 'Raio-X', comentario: 'Ótimo', resolvido: false, data: '2026-11-03T13:00:00Z', dia: '2026-11-03' },
    { id: 2, nota: 2, setor: 'Tomografia', comentario: 'Demorou', resolvido: false, data: '2026-11-20T13:00:00Z', dia: '2026-11-20' },
  ];
  const google = [{ id: 'a', autor: 'A', estrelas: 1, comentario: 'Ruim', criadaEm: '2026-11-21T10:00:00Z', atualizadaEm: '', resposta: null, respondidaEm: null, dia: '2026-11-21' }];
  const forms = [{ id: 'x', nota: 3, classe: 'detrator', setor: 'tomografia', comentario: 'Fila', data: '2026-11-04T10:00:00Z', dia: '2026-11-04' }];
  const todos = mod.misturar(pesquisa, google, forms);
  assert.deepEqual(j(todos.map(i => i.id)), ['ga', 'p2', 'fx', 'p1']);
  const ids = foco => j(mod.filtrarFoco(todos, { titulo: '', ...foco }).map(i => i.id));
  assert.deepEqual(ids({ classe: 'detrator' }), ['ga', 'p2', 'fx']);
  assert.deepEqual(ids({ setor: 'Tomografia' }), ['p2', 'fx']);
  assert.deepEqual(ids({ fontes: ['pesquisa'], classe: 'detrator' }), ['p2']);
  assert.deepEqual(ids({ nota: 10 }), ['p1']);
  assert.deepEqual(ids({ estrelas: 1 }), ['ga']);
  assert.deepEqual(ids({ periodo: { chave: mod.chavePeriodo('2026-11-05', 'semana'), g: 'semana' } }), ['fx', 'p1']);
});
