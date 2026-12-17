const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const mod = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname, '../lib/nps-tratativas.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports: mod, require: () => ({}), Date, Math, Set, Array, String });
const j = v => JSON.parse(JSON.stringify(v));

const p = (id, nota, data, extra = {}) => ({ fonte: 'pesquisa', id: `p${id}`, classe: nota <= 6 ? 'detrator' : nota <= 8 ? 'neutro' : 'promotor', data, dia: data.slice(0, 10), setor: 'X', comentario: '', r: { id, nota, resolvido: false, ...extra } });
const g = (id, estrelas, data, resposta = null) => ({ fonte: 'google', id: `g${id}`, classe: estrelas >= 5 ? 'promotor' : estrelas === 4 ? 'neutro' : 'detrator', data, dia: data.slice(0, 10), setor: null, comentario: '', r: { id, estrelas, resposta } });

test('situação: registro do Totem vence; sem registro usa o resolvido da pesquisa e a resposta do Google', () => {
  assert.equal(mod.statusDoItem(p(1, 3, '2026-12-01T10:00:00Z'), {}), 'pendente');
  assert.equal(mod.statusDoItem(p(1, 3, '2026-12-01T10:00:00Z', { resolvido: true }), {}), 'resolvida');
  assert.equal(mod.statusDoItem(g('A', 2, '2026-12-01T10:00:00Z', 'Obrigado'), {}), 'resolvida');
  assert.equal(mod.statusDoItem(p(1, 3, '2026-12-01T10:00:00Z', { resolvido: true }), { 'pesquisa:1': { status: 'em_andamento' } }), 'em_andamento');
  assert.deepEqual(j(mod.refDoItem(p(7, 2, '2026-12-03T10:00:00Z'))), { fonte: 'pesquisa', ref: '7', dia: '2026-12-03' });
});

test('fila: detratores e Google sem resposta, sem os encerrados, detratores e mais antigos primeiro', () => {
  const itens = [
    p(1, 10, '2026-12-01T10:00:00Z'),            // promotor: fora
    p(2, 5, '2026-12-05T10:00:00Z'),             // detrator pendente
    p(3, 4, '2026-12-02T10:00:00Z'),             // detrator, mas resolvido no Totem: fora
    g('A', 5, '2026-11-30T10:00:00Z'),           // 5 estrelas sem resposta: entra, depois dos detratores
    g('B', 1, '2026-12-04T10:00:00Z'),           // detrator Google
    g('C', 4, '2026-12-01T10:00:00Z', 'Valeu'),  // respondida: fora
  ];
  const fila = mod.filaPendentes(itens, { 'pesquisa:3': { status: 'sem_acao' } });
  assert.deepEqual(fila.map(i => i.id), ['gB', 'p2', 'gA']);
  assert.equal(mod.diasEsperando('2026-12-01T10:00:00Z', Date.parse('2026-12-04T11:00:00Z')), 3);
});

test('alerta de sigilo e modelos de resposta', () => {
  assert.deepEqual(j(mod.termosSensiveis('Obrigado pela avaliação! Seguimos à disposição.')), []);
  const t = j(mod.termosSensiveis('Sentimos pelo atraso no seu exame de ressonância com o Dr. Paulo no dia 10/12.'));
  for (const termo of ['exame', 'tipo de exame', 'médico', 'data', 'confirma o atendimento']) assert.ok(t.includes(termo), termo);
  const modelos = mod.modelosResposta('WhatsApp (11) 4000-0000');
  assert.match(modelos.find(m => m.id === 'desculpas').texto, /WhatsApp/);
  for (const m of modelos) assert.deepEqual(j(mod.termosSensiveis(m.texto)), [], m.id);
  assert.match(mod.modelosResposta(null)[1].texto, /canais oficiais/);
  assert.equal(mod.modeloSugerido(2), 'desculpas'); assert.equal(mod.modeloSugerido(4), 'neutra'); assert.equal(mod.modeloSugerido(5), 'agradecimento');
});
