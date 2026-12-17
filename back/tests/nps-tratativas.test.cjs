const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const Fastify = require('fastify');

const dir = path.join(__dirname, '../src');
const TOKEN = 'x'.repeat(40);
const ENV_OK = { NPS_URL: 'http://nps.local:3000', NPS_API_TOKEN: TOKEN, GOOGLE_CLIENT_ID: 'cid', GOOGLE_CLIENT_SECRET: 'sec', GOOGLE_REFRESH_TOKEN: 'rt', GOOGLE_ACCOUNT_ID: '111', GOOGLE_LOCATION_ID: '222' };

function carregarLib(file, env, fetchFake) {
  const mod = {}; const real = createRequire(file);
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), { process: { env }, fetch: fetchFake, URL, URLSearchParams, AbortSignal, Date, JSON, Promise, Buffer, exports: mod, require: real });
  return mod;
}

function montar({ env = ENV_OK, fetchFake = async () => ({ ok: true, status: 200, json: async () => ({}) }), ia = true } = {}) {
  const gravadas = []; const respostas = []; const chamadasIA = []; let esquecidas = 0;
  const google = carregarLib(path.join(dir, 'lib/google-reviews.js'), env, fetchFake);
  const stubs = {
    '../lib/google-reviews': {
      ...google,
      googleConfigurado: () => true,
      responderAvaliacao: async (id, texto) => ({ resposta: texto, respondidaEm: '2026-12-16T10:00:00Z' }),
      apagarResposta: async () => undefined,
    },
    '../lib/nps-tratativas': {
      FONTES: ['pesquisa', 'google', 'forms'], STATUS: ['pendente', 'em_andamento', 'resolvida', 'sem_retorno', 'sem_acao'], STATUS_FINAIS: ['resolvida', 'sem_retorno', 'sem_acao'],
      lerTratativas: async () => ({ 'pesquisa:2': { status: 'em_andamento', responsavel: 'ana', atualizadoEm: 'x', atualizadoPor: 'ana' } }),
      lerHistorico: async () => [],
      salvarTratativa: async (d, por) => { gravadas.push({ ...d, por }); return { tratativa: { status: d.status, responsavel: d.responsavel, atualizadoEm: 'x', atualizadoPor: por }, mudouStatus: true }; },
      registrarRespostaGoogle: async (ref, dia, texto, por) => { respostas.push({ ref, dia, texto, por }); return { status: 'resolvida' }; },
    },
    '../lib/ia/cloudflare': {
      configIA: () => ({ ativa: ia }),
      textoCloudflare: async (mensagens) => { chamadasIA.push(mensagens); return '"Agradecemos o seu retorno."'; },
    },
    './nps': { esquecerLeituras: () => { esquecidas++; } },
  };
  const file = path.join(dir, 'routes/nps-tratativas.js');
  const mod = {}; const real = createRequire(file);
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
    process: { env }, fetch: fetchFake, URL, URLSearchParams, AbortSignal, Date, JSON, Promise, Buffer, console, exports: mod,
    require: n => stubs[n] ?? (n === '../lib/ia/anonimizar' ? real(path.join(dir, 'lib/ia/anonimizar.js')) : real(n)),
  });
  return { mod, gravadas, respostas, chamadasIA, esquecidas: () => esquecidas };
}

async function app(m) {
  const a = Fastify();
  await a.register(m.mod.npsTratativasRoutes);
  return a;
}

const TRATAR = { 'x-nps-tratar': '1', 'x-admin-actor': 'ana' };
const RESPONDER = { 'x-nps-responder': '1', 'x-admin-actor': 'bia' };

test('tratativa: exige permissão, grava e marca resolvido no sistema de NPS', async () => {
  const pedidos = [];
  const m = montar({ fetchFake: async (url, init) => { pedidos.push({ url: String(url), init }); return { ok: true, status: 200, json: async () => ({}) }; } });
  const a = await app(m);
  const corpo = { fonte: 'pesquisa', ref: '2', dia: '2026-12-10', status: 'resolvida', responsavel: 'ana', anotacao: 'Liguei e pedi desculpas.' };
  assert.equal((await a.inject({ method: 'PUT', url: '/clinux/nps/tratativas', payload: corpo })).statusCode, 403);
  const r = await a.inject({ method: 'PUT', url: '/clinux/nps/tratativas', payload: corpo, headers: TRATAR });
  assert.equal(r.statusCode, 200);
  assert.equal(r.json().aviso, null);
  assert.equal(m.gravadas[0].por, 'ana');
  assert.equal(m.gravadas[0].anotacao, 'Liguei e pedi desculpas.');
  assert.equal(pedidos.length, 1);
  assert.equal(pedidos[0].url, 'http://nps.local:3000/api/integracao/respostas/2/resolvido');
  assert.equal(pedidos[0].init.method, 'PATCH');
  assert.deepEqual(JSON.parse(pedidos[0].init.body), { resolved: true });
  assert.equal(pedidos[0].init.headers.Authorization, `Bearer ${TOKEN}`);
  assert.equal(m.esquecidas(), 1);
  // Reaberta: desmarca. Status inválido: 400.
  await a.inject({ method: 'PUT', url: '/clinux/nps/tratativas', payload: { ...corpo, status: 'em_andamento', anotacao: '' }, headers: TRATAR });
  assert.deepEqual(JSON.parse(pedidos[1].init.body), { resolved: false });
  assert.equal(m.gravadas[1].anotacao, null);
  assert.equal((await a.inject({ method: 'PUT', url: '/clinux/nps/tratativas', payload: { ...corpo, status: 'xpto' }, headers: TRATAR })).statusCode, 400);
});

test('tratativa: sistema de NPS fora do ar vira aviso, sem perder a tratativa', async () => {
  const m = montar({ fetchFake: async () => { throw new Error('ECONNREFUSED'); } });
  const a = await app(m);
  const r = await a.inject({ method: 'PUT', url: '/clinux/nps/tratativas', payload: { fonte: 'pesquisa', ref: '2', dia: '2026-12-10', status: 'sem_acao' }, headers: TRATAR });
  assert.equal(r.statusCode, 200);
  assert.match(r.json().aviso, /fora do ar/);
  assert.equal(m.gravadas.length, 1);
  // Forms e Google não falam com o sistema de NPS.
  const r2 = await a.inject({ method: 'PUT', url: '/clinux/nps/tratativas', payload: { fonte: 'forms', ref: 'ACYDBN', dia: '2026-12-10', status: 'resolvida' }, headers: TRATAR });
  assert.equal(r2.json().aviso, null);
});

test('leitura das tratativas informa o que o usuário pode fazer', async () => {
  const a = await app(montar());
  const j = (await a.inject({ url: '/clinux/nps/tratativas?inicio=2026-12-01&fim=2026-12-31', headers: RESPONDER })).json();
  assert.deepEqual(j.pode, { tratar: false, responder: true });
  assert.equal(j.tratativas['pesquisa:2'].status, 'em_andamento');
  assert.equal((await a.inject('/clinux/nps/tratativas?inicio=x&fim=y')).statusCode, 400);
});

test('resposta no Google: exige NPS_RESPONDER, publica e registra quem respondeu', async () => {
  const m = montar();
  const a = await app(m);
  const corpo = { id: 'AbFvOqn123', dia: '2026-12-10', texto: '  Agradecemos o retorno.  ' };
  assert.equal((await a.inject({ method: 'PUT', url: '/clinux/nps/google/resposta', payload: corpo, headers: TRATAR })).statusCode, 403);
  const r = await a.inject({ method: 'PUT', url: '/clinux/nps/google/resposta', payload: corpo, headers: RESPONDER });
  assert.equal(r.statusCode, 200);
  assert.equal(r.json().resposta, 'Agradecemos o retorno.');
  assert.deepEqual(m.respostas[0], { ref: 'AbFvOqn123', dia: '2026-12-10', texto: 'Agradecemos o retorno.', por: 'bia' });
  assert.equal((await a.inject({ method: 'PUT', url: '/clinux/nps/google/resposta', payload: { ...corpo, id: '../x' }, headers: RESPONDER })).statusCode, 400);
  assert.equal((await a.inject({ method: 'PUT', url: '/clinux/nps/google/resposta', payload: { ...corpo, texto: 'a'.repeat(4097) }, headers: RESPONDER })).statusCode, 400);
  const d = await a.inject({ method: 'DELETE', url: '/clinux/nps/google/resposta?id=AbFvOqn123&dia=2026-12-10', headers: RESPONDER });
  assert.equal(d.statusCode, 200);
  assert.equal(m.respostas[1].texto, null);
});

test('rascunho da IA: não envia o nome do autor e mascara contatos', async () => {
  const m = montar();
  const a = await app(m);
  const r = await a.inject({ method: 'POST', url: '/clinux/nps/google/rascunho', payload: { estrelas: 2, comentario: 'Demorou demais, liguei no 11 99999-0000' }, headers: RESPONDER });
  assert.equal(r.statusCode, 200);
  assert.equal(r.json().texto, 'Agradecemos o seu retorno.');
  const enviado = JSON.stringify(m.chamadasIA[0]);
  assert.doesNotMatch(enviado, /99999-0000/);
  assert.match(enviado, /\[telefone\]/);
  assert.match(enviado, /Nunca confirme/);
  const semIA = await app(montar({ ia: false }));
  assert.equal((await semIA.inject({ method: 'POST', url: '/clinux/nps/google/rascunho', payload: { estrelas: 5 }, headers: RESPONDER })).statusCode, 503);
});

test('google-reviews: publica a resposta na URL da API e trata os erros', async () => {
  const pedidos = [];
  const fetchFake = async (url, init) => {
    pedidos.push({ url: String(url), init });
    if (String(url).includes('oauth2')) return { ok: true, status: 200, json: async () => ({ access_token: 'tok', expires_in: 3600 }) };
    if (init.method === 'PUT') return { ok: true, status: 200, json: async () => ({ comment: 'Obrigado!', updateTime: '2026-12-16T10:00:00Z' }) };
    return { ok: false, status: 404, json: async () => ({}) };
  };
  const g = carregarLib(path.join(dir, 'lib/google-reviews.js'), ENV_OK, fetchFake);
  const r = await g.responderAvaliacao('AbFvOqn123', ' Obrigado! ', ENV_OK, fetchFake);
  assert.deepEqual({ ...r }, { resposta: 'Obrigado!', respondidaEm: '2026-12-16T10:00:00Z' });
  const put = pedidos.find(p => p.init.method === 'PUT');
  assert.equal(put.url, 'https://mybusiness.googleapis.com/v4/accounts/111/locations/222/reviews/AbFvOqn123/reply');
  assert.deepEqual(JSON.parse(put.init.body), { comment: 'Obrigado!' });
  assert.equal(put.init.headers.Authorization, 'Bearer tok');
  await assert.rejects(g.apagarResposta('AbFvOqn123', ENV_OK, fetchFake), /não encontrada/);
  await assert.rejects(g.responderAvaliacao('a/b/c', 'x', ENV_OK, fetchFake), /inválida/);
  await assert.rejects(g.responderAvaliacao('AbFvOqn123', '', ENV_OK, fetchFake), /1 a 4096/);
  await assert.rejects(g.responderAvaliacao('AbFvOqn123', 'x', { GOOGLE_PLACES_API_KEY: 'k' }, fetchFake), /acesso completo/);
  // Sem reviewId, o id vem do final do "name".
  assert.equal(g.converterAvaliacao({ name: 'accounts/1/locations/2/reviews/XyZ_123', starRating: 'FOUR', createTime: '2026-01-01T00:00:00Z' }).id, 'XyZ_123');
});
