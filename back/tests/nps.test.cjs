const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const Fastify = require('fastify');

const TOKEN = 'x'.repeat(40);
const ENV_OK = { NPS_URL: 'http://nps.local:3000', NPS_API_TOKEN: TOKEN, GOOGLE_CLIENT_ID: 'cid', GOOGLE_CLIENT_SECRET: 'sec', GOOGLE_REFRESH_TOKEN: 'rt', GOOGLE_ACCOUNT_ID: '111', GOOGLE_LOCATION_ID: '222' };

function carregar(env, fetchFake) {
  const dir = path.join(__dirname, '../src');
  const ctx = { process: { env }, fetch: fetchFake, URL, URLSearchParams, AbortSignal, Intl, Date, Math, JSON, Promise, Map, Buffer, Number, console };
  const libs = {};
  const load = (file) => {
    const mod = {}; const real = createRequire(file);
    const lib = n => (libs[n] ??= load(path.join(dir, `lib/${n}.js`)));
    vm.runInNewContext(fs.readFileSync(file, 'utf8'), { ...ctx, exports: mod, require: n => n.startsWith('../lib/') ? lib(n.slice(7)) : real(n) });
    return mod;
  };
  const rota = load(path.join(dir, 'routes/nps.js'));
  return { rota, google: libs['google-reviews'], forms: libs['google-forms'] };
}

const respostasNps = [
  { id: 1, score: 10, sector: 'Sala de Ultrassom', comment: 'Ótimo', contactName: '', contactPhone: '', resolved: false, createdAt: '2026-11-20T13:00:00.000Z' },
  { id: 2, score: 3, sector: 'Entrega de Exames', comment: 'Demorou', contactName: 'Maria', contactPhone: '11999990000', resolved: false, createdAt: '2026-11-21T02:30:00.000Z' },
];
const reviews = [
  { reviewId: 'r1', reviewer: { displayName: 'João' }, starRating: 'FIVE', comment: 'Great (Translated by Google)\n\n(Original)\nÓtimo atendimento', createTime: '2026-11-22T10:00:00Z', updateTime: '2026-11-22T10:00:00Z', reviewReply: { comment: 'Obrigado!', updateTime: '2026-11-22T12:00:00Z' } },
  { reviewId: 'r2', reviewer: { isAnonymous: true }, starRating: 'TWO', comment: 'Demora', createTime: '2026-10-20T10:00:00Z', updateTime: '2026-10-20T10:00:00Z' },
  { reviewId: 'r3', reviewer: { displayName: 'Velho' }, starRating: 'ONE', createTime: '2025-01-01T10:00:00Z', updateTime: '2025-01-01T10:00:00Z' },
];

function fetchFake(chamadas, { npsStatus = 200 } = {}) {
  return async (url, init) => {
    const u = String(url); chamadas.push({ u, init });
    const json = (b, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json' } });
    if (u.startsWith('https://oauth2.googleapis.com/token')) return json({ access_token: 'at', expires_in: 3600 });
    if (u.startsWith('https://mybusiness.googleapis.com/v4/accounts/111/locations/222/reviews')) return json({ reviews, averageRating: 4.6, totalReviewCount: 321 });
    if (u.startsWith('http://nps.local:3000/api/integracao/respostas')) {
      if (npsStatus !== 200) return json({ error: 'x' }, npsStatus);
      const qs = new URL(u).searchParams;
      return json({ respostas: qs.get('inicio') === '2026-11-01' ? respostasNps : [{ id: 9, score: 8, sector: 'Sala de Raio-X', createdAt: '2026-10-15T12:00:00Z' }] });
    }
    if (u.startsWith('https://places.googleapis.com/v1/places/')) {
      if (init.headers['X-Goog-Api-Key'] !== 'AIzaFake') return json({ error: { message: 'API key not valid' } }, 403);
      return json({ rating: 4.7, userRatingCount: 512, googleMapsUri: 'https://maps.google.com/?cid=1', reviews: [
        { name: 'places/P/reviews/1', rating: 5, text: { text: 'Great' }, originalText: { text: 'Ótimo' }, authorAttribution: { displayName: 'Ana' }, publishTime: '2024-03-01T10:00:00Z' },
        { name: 'places/P/reviews/2', rating: 2, text: { text: 'Demora' }, authorAttribution: { displayName: 'Bia' }, publishTime: '2026-11-25T10:00:00Z' },
      ] });
    }
    if (u === `https://forms.googleapis.com/v1/forms/${FORM_ID}`) return json(formApi);
    if (u.startsWith(`https://forms.googleapis.com/v1/forms/${FORM_ID}/responses`)) {
      assert.equal(new URL(u).searchParams.get('filter'), 'timestamp >= 2026-10-02T03:00:00Z');
      return json({ responses: respostasForms });
    }
    return json({}, 404);
  };
}

const j = v => JSON.parse(JSON.stringify(v));
const FORM_ID = '1FAIpQLSdExemploDeFormularioAbc123';
const formApi = { info: { title: 'Pesquisa pós-exame' }, items: [
  { title: 'Qual setor você visitou?', questionItem: { question: { questionId: 'q1', choiceQuestion: { type: 'RADIO' } } } },
  { title: 'De 0 a 10, quanto recomendaria a clínica?', questionItem: { question: { questionId: 'q2', scaleQuestion: { low: 0, high: 10 } } } },
  { title: 'Seu nome', questionItem: { question: { questionId: 'q3', textQuestion: {} } } },
  { title: 'Deixe um comentário', questionItem: { question: { questionId: 'q4', textQuestion: { paragraph: true } } } },
] };
const resp = (id, t, nota, setor, comentario) => ({ responseId: id, createTime: t, answers: {
  ...(nota !== null ? { q2: { textAnswers: { answers: [{ value: String(nota) }] } } } : {}),
  ...(setor ? { q1: { textAnswers: { answers: [{ value: setor }] } } } : {}),
  ...(comentario ? { q4: { textAnswers: { answers: [{ value: comentario }] } } } : {}),
} });
const respostasForms = [
  resp('f1', '2026-11-10T15:00:00Z', 10, 'Tomografia', 'Excelente'),
  resp('f2', '2026-11-12T01:00:00Z', 4, null, ''),                     // 22h do dia 11 em SP, sem setor
  resp('f3', '2026-10-20T12:00:00Z', 8, 'Tomografia', ''),             // periodo anterior
  resp('f4', '2026-11-13T12:00:00Z', null, 'Tomografia', 'sem nota'),  // ignorada
];
const { privateKey } = require('node:crypto').generateKeyPairSync('rsa', { modulusLength: 2048 });
// No .env a chave vem com "\n" escrito (barra + n): o teste usa o mesmo formato.
const ENV_FORMS = { GOOGLE_SA_EMAIL: 'totem@projeto.iam.gserviceaccount.com', GOOGLE_SA_PRIVATE_KEY: `"${privateKey.export({ type: 'pkcs8', format: 'pem' }).split('\n').join('\\n')}"`, GOOGLE_FORM_ID: FORM_ID };

async function pedir(t, env, headers = {}, opts) {
  const chamadas = [];
  const { rota } = carregar(env, fetchFake(chamadas, opts));
  const app = Fastify(); t.after(() => app.close()); await app.register(rota.npsRoutes);
  const res = await app.inject({ url: '/clinux/nps/resumo?inicio=2026-11-01&fim=2026-11-30', headers });
  return { res, body: res.json(), chamadas };
}

test('junta NPS interno e Google, com periodo anterior e dia no fuso de Sao Paulo', async t => {
  const { res, body, chamadas } = await pedir(t, ENV_OK);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(body.anterior, { inicio: '2026-10-02', fim: '2026-10-31' });
  assert.equal(body.nps.respostas.length, 2);
  assert.equal(body.nps.respostas[1].dia, '2026-11-20'); // 02:30 UTC do dia 21 = 23:30 do dia 20 em SP
  assert.equal(body.nps.respostas[0].contato, undefined); // sem permissao, sem contato
  assert.equal(body.contatos, false);
  assert.deepEqual(body.nps.anterior, [{ nota: 8, setor: 'Sala de Raio-X', dia: '2026-10-15' }]);
  assert.equal(body.google.media, 4.6); assert.equal(body.google.total, 321);
  assert.equal(body.google.avaliacoes.length, 1);
  assert.equal(body.google.avaliacoes[0].comentario, 'Ótimo atendimento');
  assert.equal(body.google.avaliacoes[0].resposta, 'Obrigado!');
  assert.deepEqual(body.google.anterior, [{ estrelas: 2, dia: '2026-10-20' }]);
  const nps = chamadas.find(c => c.u.startsWith('http://nps.local'));
  assert.equal(nps.init.headers.Authorization, `Bearer ${TOKEN}`);
  assert.ok(!chamadas.some(c => c.u.includes('pageToken')));
});

test('contato dos detratores so com o cabecalho do proxy', async t => {
  const { body } = await pedir(t, ENV_OK, { 'x-nps-contatos': '1' });
  assert.equal(body.contatos, true);
  assert.deepEqual(body.nps.respostas[1].contato, { nome: 'Maria', telefone: '11999990000' });
});

test('sem configuracao: fontes desligadas sem chamar nada', async t => {
  const { body, chamadas } = await pedir(t, {});
  assert.equal(body.nps.configurado, false); assert.equal(body.google.configurado, false);
  assert.equal(chamadas.length, 0);
});

test('erro em uma fonte nao derruba a outra', async t => {
  const { res, body } = await pedir(t, ENV_OK, {}, { npsStatus: 401 });
  assert.equal(res.statusCode, 200);
  assert.match(body.nps.erro, /token/);
  assert.equal(body.google.erro, null);
  assert.equal(body.google.avaliacoes.length, 1);
});

test('periodo invalido e maior que 1 ano', async t => {
  const { rota } = carregar(ENV_OK, fetchFake([]));
  const app = Fastify(); t.after(() => app.close()); await app.register(rota.npsRoutes);
  assert.equal((await app.inject('/clinux/nps/resumo?inicio=2026-11-30&fim=2026-11-01')).statusCode, 400);
  assert.equal((await app.inject('/clinux/nps/resumo?inicio=2025-01-01&fim=2026-11-01')).statusCode, 400);
});

test('google: texto original, anonimo, estrela invalida', () => {
  const { google } = carregar({}, async () => null);
  assert.equal(google.textoOriginal('Nice (Translated by Google)\nBom'), 'Nice');
  assert.equal(google.textoOriginal('Bom demais'), 'Bom demais');
  assert.equal(google.converterAvaliacao({ starRating: 'STAR_RATING_UNSPECIFIED', createTime: '2026-01-01T00:00:00Z' }), null);
  assert.equal(google.converterAvaliacao({ reviewId: 'a', reviewer: { isAnonymous: true, displayName: 'X' }, starRating: 'FOUR', createTime: '2026-01-01T00:00:00Z' }).autor, 'Anônimo');
  assert.equal(google.googleConfigurado({ ...ENV_OK, GOOGLE_LOCATION_ID: 'locations/222' }), false);
});

test('protocolo da pesquisa vem no resumo', async t => {
  const base = fetchFake([]);
  const { rota } = carregar(ENV_OK, async (u, i) => String(u).startsWith('http://nps.local') && String(u).includes('inicio=2026-11-01')
    ? new Response(JSON.stringify({ respostas: [{ ...respostasNps[0], protocol: 'NPS-261120-0001' }] }), { status: 200 }) : base(u, i));
  const app = Fastify(); t.after(() => app.close()); await app.register(rota.npsRoutes);
  const body = (await app.inject('/clinux/nps/resumo?inicio=2026-11-01&fim=2026-11-30')).json();
  assert.equal(body.nps.respostas[0].protocolo, 'NPS-261120-0001');
});

test('google so com chave de API (Places): nota, total e as 5 mais relevantes sem recorte de periodo', async t => {
  const { body, chamadas } = await pedir(t, { GOOGLE_PLACES_API_KEY: 'AIzaFake', GOOGLE_PLACE_ID: 'ChIJN1t_tDeuEmsRUsoyG83frY4' });
  assert.equal(body.google.configurado, true); assert.equal(body.google.modo, 'places');
  assert.equal(body.google.media, 4.7); assert.equal(body.google.total, 512);
  assert.equal(body.google.link, 'https://maps.google.com/?cid=1');
  assert.equal(body.google.avaliacoes.length, 2);
  assert.equal(body.google.avaliacoes[0].comentario, 'Ótimo');
  assert.equal(body.google.avaliacoes[0].resposta, null);
  assert.deepEqual(body.google.anterior, []);
  const c = chamadas.find(x => x.u.startsWith('https://places'));
  assert.equal(c.init.headers['X-Goog-FieldMask'], 'rating,userRatingCount,googleMapsUri,reviews');
  assert.ok(!chamadas.some(x => x.u.includes('oauth2')));
});

test('places: chave recusada vira mensagem clara; OAuth tem prioridade sobre a chave', async t => {
  const { body } = await pedir(t, { GOOGLE_PLACES_API_KEY: 'errada', GOOGLE_PLACE_ID: 'ChIJN1t_tDeuEmsRUsoyG83frY4' });
  assert.match(body.google.erro, /Places API \(New\)/);
  const r = await pedir(t, { ...ENV_OK, GOOGLE_PLACES_API_KEY: 'AIzaFake', GOOGLE_PLACE_ID: 'ChIJN1t_tDeuEmsRUsoyG83frY4' });
  assert.equal(r.body.google.modo, 'completo');
  assert.ok(!r.chamadas.some(x => x.u.startsWith('https://places')));
});

test('google forms: conta de servico assina o JWT, acha as perguntas e separa periodo atual e anterior', async t => {
  const { body, chamadas } = await pedir(t, ENV_FORMS);
  assert.equal(body.forms.erro, null);
  assert.equal(body.forms.configurado, true);
  assert.equal(body.forms.titulo, 'Pesquisa pós-exame');
  assert.deepEqual(body.forms.escala, { min: 0, max: 10 });
  assert.deepEqual(body.forms.respostas.map(r => [r.id, r.nota, r.classe, r.setor, r.comentario, r.dia]), [
    ['f1', 10, 'promotor', 'Tomografia', 'Excelente', '2026-11-10'],
    ['f2', 4, 'detrator', 'Sem setor', '', '2026-11-11'],
  ]);
  assert.deepEqual(body.forms.anterior, [{ classe: 'neutro', setor: 'Tomografia', dia: '2026-10-20' }]);
  const tok = chamadas.find(c => c.u === 'https://oauth2.googleapis.com/token');
  const corpo = new URLSearchParams(String(tok.init.body));
  assert.equal(corpo.get('grant_type'), 'urn:ietf:params:oauth:grant-type:jwt-bearer');
  const [h, p, sig] = corpo.get('assertion').split('.');
  const claims = JSON.parse(Buffer.from(p, 'base64url').toString());
  assert.equal(claims.iss, ENV_FORMS.GOOGLE_SA_EMAIL);
  assert.match(claims.scope, /forms\.responses\.readonly/);
  const crypto = require('node:crypto');
  assert.ok(crypto.verify('RSA-SHA256', Buffer.from(`${h}.${p}`), crypto.createPublicKey(privateKey), Buffer.from(sig, 'base64url')));
});

test('google forms: classificacao por escala e perguntas por titulo', () => {
  const { forms } = carregar({}, async () => null);
  assert.equal(forms.classificar(9, 1, 10), 'promotor');
  assert.equal(forms.classificar(8, 0, 10), 'neutro');
  assert.equal(forms.classificar(5, 1, 5), 'promotor');
  assert.equal(forms.classificar(4, 1, 5), 'neutro');
  assert.equal(forms.classificar(3, 1, 5), 'detrator');
  assert.equal(forms.classificar(7, 1, 7), 'promotor');
  const items = [
    { title: 'Nota para a recepção', questionItem: { question: { questionId: 'a', scaleQuestion: { low: 1, high: 5 } } } },
    { title: 'Nota geral', questionItem: { question: { questionId: 'b', ratingQuestion: { ratingScaleLevel: 5 } } } },
    { title: 'Unidade', questionItem: { question: { questionId: 'c', choiceQuestion: {} } } },
  ];
  const auto = forms.mapearPerguntas(items, {});
  assert.equal(auto.nota.id, 'a'); assert.equal(auto.setor, 'c'); assert.equal(auto.comentario, null);
  const porNome = forms.mapearPerguntas(items, { GOOGLE_FORM_PERGUNTA_NOTA: 'nota GERAL' });
  assert.deepEqual(j(porNome.nota), { id: 'b', titulo: 'Nota geral', min: 1, max: 5 });
  assert.equal(forms.mapearPerguntas([], {}).nota, null);
  // Formulário real: "classificação" de 1 a 10 estrelas, com "setor" no título da própria pergunta de nota.
  const real = forms.mapearPerguntas([
    { title: 'Qual setor você está avaliando?', questionItem: { question: { questionId: 's', choiceQuestion: { type: 'DROP_DOWN' } } } },
    { title: 'Para o setor que está avaliando, qual é a sua nota de 1 a 10?', questionItem: { question: { questionId: 'n', ratingQuestion: { ratingScaleLevel: 10, iconType: 'STAR' } } } },
  ], {});
  assert.deepEqual(j(real.nota), { id: 'n', titulo: 'Para o setor que está avaliando, qual é a sua nota de 1 a 10?', min: 1, max: 10 });
  assert.equal(real.setor, 's');
  assert.deepEqual(j([10, 9, 8, 7, 6, 1].map(n => forms.classificar(n, 1, 10))), ['promotor', 'promotor', 'neutro', 'neutro', 'detrator', 'detrator']);
});

test('google forms: sem acesso ao formulario e chave invalida viram mensagem clara', async t => {
  const base = fetchFake([]);
  const { rota } = carregar(ENV_FORMS, async (u, i) => String(u).startsWith('https://forms') ? new Response('{}', { status: 403 }) : base(u, i));
  const app = Fastify(); t.after(() => app.close()); await app.register(rota.npsRoutes);
  const body = (await app.inject('/clinux/nps/resumo?inicio=2026-11-01&fim=2026-11-30')).json();
  assert.match(body.forms.erro, /compartilhe-o com o e-mail da conta de servi/);
  const r = await pedir(t, { ...ENV_FORMS, GOOGLE_SA_PRIVATE_KEY: 'nao-e-uma-chave' });
  assert.match(r.body.forms.erro, /GOOGLE_SA_PRIVATE_KEY inválida/);
});

test('google forms: sem conta de servico, usa o OAuth das avaliacoes (sem chave para baixar)', async t => {
  const { body, chamadas } = await pedir(t, { ...ENV_OK, GOOGLE_FORM_ID: FORM_ID });
  assert.equal(body.forms.configurado, true);
  assert.equal(body.forms.erro, null);
  assert.equal(body.forms.respostas.length, 2);
  assert.equal(body.google.erro, null);
  const toks = chamadas.filter(c => c.u === 'https://oauth2.googleapis.com/token').map(c => new URLSearchParams(String(c.init.body)));
  assert.ok(toks.length >= 1 && toks.every(c => c.get('grant_type') === 'refresh_token' && c.get('refresh_token') === 'rt'));
  // GOOGLE_FORMS_REFRESH_TOKEN separado tem preferencia
  const r = await pedir(t, { ...ENV_OK, GOOGLE_FORM_ID: FORM_ID, GOOGLE_FORMS_REFRESH_TOKEN: 'rt-forms' });
  const usados = r.chamadas.filter(c => c.u === 'https://oauth2.googleapis.com/token').map(c => new URLSearchParams(String(c.init.body)).get('refresh_token'));
  assert.ok(usados.includes('rt-forms') && usados.includes('rt'));
  // sem FORM_ID, o Forms continua desligado mesmo com o OAuth
  assert.equal((await pedir(t, ENV_OK)).body.forms.configurado, false);
});

test('google forms: token OAuth sem o escopo do Forms vira mensagem clara', async t => {
  const base = fetchFake([]);
  const { rota } = carregar({ ...ENV_OK, GOOGLE_FORM_ID: FORM_ID }, async (u, i) => String(u).startsWith('https://forms')
    ? new Response(JSON.stringify({ error: { code: 403, message: 'Request had insufficient authentication scopes.', status: 'PERMISSION_DENIED' } }), { status: 403 })
    : base(u, i));
  const app = Fastify(); t.after(() => app.close()); await app.register(rota.npsRoutes);
  const body = (await app.inject('/clinux/nps/resumo?inicio=2026-11-01&fim=2026-11-30')).json();
  assert.match(body.forms.erro, /não tem permissão do Forms/);
  assert.equal(body.google.erro, null);
});

test('google: formato real da API (original antes da traducao, avaliacao editada, ids longos)', () => {
  const { google } = carregar({}, async () => null);
  assert.equal(google.textoOriginal('Ótima clínica\n\n(Translated by Google)\nGreat clinic'), 'Ótima clínica');
  const a = google.converterAvaliacao({ reviewId: 'x', reviewer: { displayName: 'M' }, starRating: 'FIVE', comment: 'Bom\n\n(Translated by Google)\nGood',
    createTime: '2026-03-17T18:51:03.465051Z', updateTime: '2026-10-21T10:59:52.462051Z', reviewReply: { comment: 'Obrigado', updateTime: '2026-03-18T10:42:01Z', reviewReplyState: 'APPROVED' } });
  assert.equal(a.criadaEm, '2026-03-17T18:51:03.465051Z'); // conta no dia em que foi criada, nao no da edicao
  assert.equal(a.comentario, 'Bom'); assert.equal(a.resposta, 'Obrigado');
  assert.equal(google.converterAvaliacao({ reviewId: 'y', starRating: 'FIVE', createTime: '2026-11-30T20:03:00Z' }).comentario, ''); // so a nota
  assert.equal(google.googleConfigurado({ ...ENV_OK, GOOGLE_ACCOUNT_ID: '116410855817132264025', GOOGLE_LOCATION_ID: '5175926628443557271' }), true);
});
