const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const Fastify = require('fastify');

const dir = path.join(__dirname, '../src');
const calc = require(path.join(dir, 'lib/plano-acao-calculo.js'));

const dias = (inicio, n, f) => Array.from({ length: n }, (_, i) => ({ dia: calc.somaDias(inicio, i), ...f(i) }));

test('janelas: antes de N dias, depois com carência e limitado a ontem', () => {
  const j = calc.janelas('2026-11-01', 30, 7, '2026-11-20');
  assert.deepEqual(j.antes, { inicio: '2026-10-02', fim: '2026-10-31' });
  assert.deepEqual(j.depois, { inicio: '2026-11-08', fim: '2026-11-19' });
  assert.deepEqual(j.carencia, { inicio: '2026-11-01', fim: '2026-11-07' });
  assert.deepEqual(calc.janelas('2026-11-01', 30, 0, '2027-01-01').depois, { inicio: '2026-11-01', fim: '2026-11-30' });
});

test('comparar: espera caiu de ~20 para ~12 min = melhorou, consistente e atingiu a meta', () => {
  const serie = [
    ...dias('2026-10-02', 30, i => ({ num: (20 + (i % 3)) * 10, den: 10 })), // 20 a 22 min
    ...dias('2026-11-01', 30, i => ({ num: (12 + (i % 2)) * 10, den: 10 })), // 12 a 13 min
  ];
  const r = calc.comparar(serie, { inicioAcao: '2026-11-01', janela: 30, carencia: 0, hoje: '2027-01-01', melhor: 'menor', meta: 15 });
  assert.equal(r.efeito, 'melhorou');
  assert.ok(r.consistente);
  assert.ok(r.t < -2);
  assert.equal(r.antes.valor, 21);
  assert.equal(r.depois.valor, 12.5);
  assert.equal(r.variacao, -8.5);
  assert.equal(r.variacaoPct, -40.5);
  assert.deepEqual({ ...r.meta }, { valor: 15, antes: false, depois: true });
  assert.equal(r.antes.dias, 30);
  assert.ok(r.semanas.some(s => s.lado === 'antes') && r.semanas.some(s => s.lado === 'depois'));
});

test('comparar: variação pequena = estável; maior é melhor; sem dados e aguardando', () => {
  const serie = [...dias('2026-10-02', 30, () => ({ num: 100, den: 1 })), ...dias('2026-11-01', 30, () => ({ num: 102, den: 1 }))];
  assert.equal(calc.comparar(serie, { inicioAcao: '2026-11-01', janela: 30, carencia: 0, hoje: '2027-01-01', melhor: 'maior', meta: null }).efeito, 'estavel');
  const piora = [...dias('2026-10-02', 30, () => ({ num: 100, den: 1 })), ...dias('2026-11-01', 30, () => ({ num: 80, den: 1 }))];
  assert.equal(calc.comparar(piora, { inicioAcao: '2026-11-01', janela: 30, carencia: 0, hoje: '2027-01-01', melhor: 'maior', meta: null }).efeito, 'piorou');
  assert.equal(calc.comparar([], { inicioAcao: '2026-11-01', janela: 30, carencia: 0, hoje: '2027-01-01', melhor: 'maior', meta: null }).efeito, 'sem_dados');
  // Ação que começa hoje: ainda não há "depois".
  assert.equal(calc.comparar(serie, { inicioAcao: '2026-11-01', janela: 30, carencia: 0, hoje: '2026-11-01', melhor: 'maior', meta: null }).efeito, 'aguardando');
  assert.equal(calc.welch([1, 1], [2, 2, 2]), null);
  assert.equal(calc.semanaDe('2026-12-16'), '2026-12-14');
});

function montar() {
  const acoes = []; let proximo = 1; const series = [];
  const stubs = {
    '../lib/plano-acao-indicadores': {
      CATEGORIAS: ['recepcao', 'direcao', 'faturamento', 'financeiro'],
      indicador: id => (id === 'espera_meta' ? { id, categoria: 'recepcao', melhor: 'maior', filtros: ['modalidade'], parametro: { nome: 'Tempo', padrao: 15, min: 1, max: 240 },
        serie: async (ini, fim, f) => { series.push({ ini, fim, f }); return [{ dia: '2026-10-10', num: 5000, den: 100 }, { dia: '2026-11-10', num: 8000, den: 100 }]; } }
        : id === 'faturado_dia' ? { id, categoria: 'faturamento', melhor: 'maior', filtros: ['modalidade', 'convenio'], serie: async () => [] } : null),
      catalogo: c => [{ id: c }],
    },
    '../lib/plano-acao-dados': {
      STATUS_ACAO: ['planejada', 'em_andamento', 'concluida', 'cancelada'],
      listarAcoes: async c => acoes.filter(a => a.categoria === c),
      obterAcao: async (c, id) => acoes.find(a => a.categoria === c && a.id === id) ?? null,
      criarAcao: async (c, d, por) => { const a = { id: proximo++, categoria: c, ...d, criadoPor: por }; acoes.push(a); return a; },
      atualizarAcao: async (c, id, d) => { const a = acoes.find(x => x.categoria === c && x.id === id); if (!a) return null; Object.assign(a, d); return a; },
      excluirAcao: async (c, id) => { const i = acoes.findIndex(a => a.categoria === c && a.id === id); if (i < 0) return false; acoes.splice(i, 1); return true; },
      listarAndamento: async () => [], anotar: async () => undefined,
    },
    './comercial': { opcoes: async () => ({ modalidades: [], convenios: [] }) },
  };
  const file = path.join(dir, 'routes/plano-acao.js');
  const mod = {}; const real = createRequire(file);
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), { process: { env: {} }, Intl, Date, JSON, Promise, Map, console, exports: mod,
    require: n => stubs[n] ?? (n === '../lib/plano-acao-calculo' ? calc : n === '../lib/cache-analitico' ? real(path.join(dir, 'lib/cache-analitico.js')) : real(n)) });
  return { mod, acoes, series };
}

test('rotas: cria, valida o indicador da categoria, isola as categorias e calcula o resultado', async () => {
  const m = montar();
  const app = Fastify(); await app.register(m.mod.planoAcaoRoutes);
  const corpo = { titulo: 'Segundo guichê no pico da manhã', indicador: 'espera_meta', inicio: '2026-11-01', janela: 30, meta: 70, modalidade: 3, convenio: 9, responsavel: 'ana' };
  const r = await app.inject({ method: 'POST', url: '/clinux/plano-acao/recepcao', payload: corpo, headers: { 'x-admin-actor': 'ana' } });
  assert.equal(r.statusCode, 200);
  const a = r.json().acao;
  assert.deepEqual(a.filtros, { modalidade: 3, parametro: 15 }); // convênio não vale para este indicador
  assert.equal(a.criadoPor, 'ana');
  // Indicador de outra categoria: 400. Categoria inexistente: 404.
  assert.equal((await app.inject({ method: 'POST', url: '/clinux/plano-acao/recepcao', payload: { ...corpo, indicador: 'faturado_dia' } })).statusCode, 400);
  assert.equal((await app.inject({ method: 'POST', url: '/clinux/plano-acao/xpto', payload: corpo })).statusCode, 404);
  assert.equal((await app.inject({ method: 'POST', url: '/clinux/plano-acao/recepcao', payload: { ...corpo, parametro: 999 } })).statusCode, 400);
  assert.equal((await app.inject({ method: 'POST', url: '/clinux/plano-acao/recepcao', payload: { ...corpo, prazo: '2026-10-01' } })).statusCode, 400);
  // A mesma ação não é vista nem alterada pela rota de outra categoria.
  assert.equal((await app.inject(`/clinux/plano-acao/faturamento/${a.id}/resultado`)).statusCode, 404);
  assert.equal((await app.inject({ method: 'DELETE', url: `/clinux/plano-acao/faturamento/${a.id}` })).statusCode, 404);
  assert.equal((await app.inject('/clinux/plano-acao/faturamento')).json().acoes.length, 0);
  // Comercial não tem plano de ação (usa o Efeito das visitas).
  assert.equal((await app.inject('/clinux/plano-acao/comercial')).statusCode, 404);
  // Resultado: série pedida do início do "antes" ao fim do "depois", com os filtros guardados.
  const res = (await app.inject(`/clinux/plano-acao/recepcao/${a.id}/resultado`)).json();
  assert.equal(res.antes.valor, 50);
  assert.equal(res.depois.valor, 80);
  assert.equal(res.efeito, 'melhorou');
  assert.deepEqual(res.meta, { valor: 70, antes: false, depois: true });
  assert.equal(m.series[0].ini, '2026-10-02');
  assert.deepEqual({ ...m.series[0].f }, { modalidade: 3, parametro: 15 });
  // Prévia antes de salvar.
  const sim = await app.inject('/clinux/plano-acao/recepcao/simular?indicador=espera_meta&inicio=2026-11-01&janela=30');
  assert.equal(sim.statusCode, 200);
  assert.equal((await app.inject(`/clinux/plano-acao/recepcao/${a.id}`)).statusCode, 404); // não há GET por id
  assert.equal((await app.inject({ method: 'DELETE', url: `/clinux/plano-acao/recepcao/${a.id}` })).statusCode, 200);
});
