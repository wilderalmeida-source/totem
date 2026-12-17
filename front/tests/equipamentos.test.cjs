const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function carregar(arquivo, modulos = {}) {
  const exports = {};
  const source = ts.transpileModule(fs.readFileSync(path.join(__dirname, '..', arquivo), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  vm.runInNewContext(source, { exports, require: n => modulos[n] ?? (() => ({}))(), Math, Map, Set, Number, String, Array, Object, Date, Intl, Infinity });
  return exports;
}
const j = v => JSON.parse(JSON.stringify(v));
const eq = (id, extra = {}) => ({ id, nome: `Equip ${id}`, tipo: 'tc', ativo: true, situacao: 'ok', chamadosAbertos: [], ...extra });
const ch = (id, equipamentoId, inicio, fim, extra = {}) => ({ id, equipamentoId, tipo: 'falha', status: fim ? 'resolvido' : 'aberto', inicio, fim, indisponivel: true, custo: null, ...extra });

test('uniao: intervalos sobrepostos não contam duas vezes', () => {
  const { uniao } = carregar('lib/equipamentos.ts');
  assert.equal(uniao([[0, 10], [5, 15], [20, 25], [24, 30], [40, 40]]), 25);
  assert.equal(uniao([]), 0);
});

test('disponibilidade: sem chamado = 100%; parada recortada no período; cancelado e "não parou" ficam fora', () => {
  const { disponibilidade } = carregar('lib/equipamentos.ts');
  const agora = Date.parse('2026-12-31T12:00:00-03:00');
  // Período: 01/12 a 10/12 (10 dias = 240 h). Equip 1 parado 24 h (dentro) + 12 h sobrepostas = 24 h; equip 2 sem paradas.
  const chamados = [
    ch(1, 1, '2026-12-03T00:00:00-03:00', '2026-12-04T00:00:00-03:00', { custo: 1500 }),
    ch(2, 1, '2026-12-03T06:00:00-03:00', '2026-12-03T18:00:00-03:00', { tipo: 'manutencao' }),
    ch(3, 2, '2026-12-05T00:00:00-03:00', '2026-12-06T00:00:00-03:00', { status: 'cancelado' }),
    ch(4, 2, '2026-12-06T00:00:00-03:00', '2026-12-07T00:00:00-03:00', { indisponivel: false }),
    // Começou antes do período: só conta a partir de 01/12 00:00 (12 h).
    ch(5, 3, '2026-11-30T12:00:00-03:00', '2026-12-01T12:00:00-03:00'),
  ];
  const r = disponibilidade([eq(1), eq(2), eq(3), eq(9, { ativo: false })], chamados, '2026-12-01', '2026-12-10', agora);
  const por = Object.fromEntries(r.linhas.map(l => [l.equipamento.id, l]));
  assert.equal(r.linhas.length, 3, 'inativo fica fora');
  assert.equal(por[1].paradoMs, 24 * 3_600_000);
  assert.equal(por[1].disponibilidade, 90);
  assert.equal(por[1].chamados, 2);
  assert.equal(por[1].falhas, 1);
  assert.equal(por[1].mttrHoras, 24);
  assert.equal(por[1].custo, 1500);
  assert.equal(por[2].disponibilidade, 100);
  assert.equal(por[2].chamados, 1, 'o que não parou conta como chamado, o cancelado não');
  assert.equal(por[3].paradoMs, 12 * 3_600_000);
  assert.equal(por[3].disponibilidade, 95);
  assert.equal(r.cemPorCento, 1);
  assert.equal(r.geral, 95);
  assert.equal(r.linhas[0].equipamento.id, 1, 'menos disponível primeiro');
});

test('disponibilidade: chamado aberto conta até agora; período que termina hoje vai só até agora', () => {
  const { disponibilidade } = carregar('lib/equipamentos.ts');
  const agora = Date.parse('2026-12-17T12:00:00-03:00');
  const r = disponibilidade([eq(1)], [ch(1, 1, '2026-12-17T06:00:00-03:00', null)], '2026-12-17', '2026-12-17', agora);
  assert.equal(r.periodoMs, 12 * 3_600_000);
  assert.equal(r.linhas[0].paradoMs, 6 * 3_600_000);
  assert.equal(r.linhas[0].disponibilidade, 50);
  assert.equal(r.linhas[0].mttrHoras, null, 'falha ainda aberta não entra no MTTR');
});

test('disponibilidadePorDia e conversões de data do formulário (horário de Brasília)', () => {
  const { disponibilidadePorDia, paraInputLocal, deInputLocal, duracaoTexto, tipoPorModalidade } = carregar('lib/equipamentos.ts');
  const agora = Date.parse('2026-12-31T00:00:00-03:00');
  const dias = j(disponibilidadePorDia([eq(1), eq(2)], [ch(1, 1, '2026-12-02T00:00:00-03:00', '2026-12-02T12:00:00-03:00')], '2026-12-01', '2026-12-03', agora));
  assert.deepEqual(dias.map(d => [d.dia, d.disponibilidade, d.parados]), [['2026-12-01', 100, 0], ['2026-12-02', 75, 1], ['2026-12-03', 100, 0]]);
  assert.equal(paraInputLocal('2026-12-17T13:30:00.000Z'), '2026-12-17T10:30');
  assert.equal(deInputLocal('2026-12-17T10:30'), '2026-12-17T13:30:00.000Z');
  assert.equal(deInputLocal(''), null);
  assert.equal(duracaoTexto(45 * 60_000), '45 min');
  assert.equal(duracaoTexto(200 * 60_000), '3 h 20 min');
  assert.equal(duracaoTexto(52 * 3_600_000), '2 d 4 h');
  assert.equal(tipoPorModalidade('CT'), 'tc');
  assert.equal(tipoPorModalidade('MR'), 'rm');
  assert.equal(tipoPorModalidade('XX'), null);
});

test('menu: só DASHBOARD não vê nada da Direção; DIRECAO e CENTRAL_ACOES abrem as telas; Equipamentos é uma categoria', () => {
  const lucide = new Proxy({}, { get: () => function Icone() {} });
  const m = carregar('lib/admin-sections.ts', { 'lucide-react': lucide });
  assert.deepEqual(j(m.sectionsOfCategoria(['DASHBOARD'], 'direcao')), []);
  assert.deepEqual(j(m.sectionsOfCategoria(['DIRECAO'], 'direcao').map(s => s.href)), ['/laudos', '/maquinas', '/plano-acao/direcao']);
  assert.deepEqual(j(m.sectionsOfCategoria(['CENTRAL_ACOES'], 'direcao').map(s => s.href)), ['/central-acoes']);
  assert.deepEqual(j(m.sectionsOfCategoria(['EQUIPAMENTOS'], 'equipamentos').map(s => s.href)), ['/equipamentos', '/equipamentos/chamados', '/equipamentos/disponibilidade']);
  assert.ok(j(m.ORDEM_CATEGORIAS).includes('equipamentos'));
  assert.equal(m.categoriaOfPath('/equipamentos/chamados'), 'equipamentos');
});
