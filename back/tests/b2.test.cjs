const { test } = require('node:test');
const assert = require('node:assert/strict');
const b2 = require('../src/lib/b2.js');

test('assinatura V4: exemplo oficial da AWS (presigned GET)', () => {
  const u = b2.urlAssinada({
    metodo: 'GET', host: 'examplebucket.s3.amazonaws.com', caminho: '/test.txt', regiao: 'us-east-1',
    chaveId: 'AKIAIOSFODNN7EXAMPLE', chave: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY', expiraSeg: 86400, agora: new Date('2013-05-24T00:00:00Z'),
  });
  assert.match(u, /X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404$/);
  assert.match(u, /^https:\/\/examplebucket\.s3\.amazonaws\.com\/test\.txt\?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=AKIAIOSFODNN7EXAMPLE%2F20130524%2Fus-east-1%2Fs3%2Faws4_request/);
});

test('config do B2: região tirada do endpoint; desligado sem chave', () => {
  const antes = { ...process.env };
  Object.assign(process.env, { B2_ENDPOINT: 'https://s3.us-west-004.backblazeb2.com/', B2_BUCKET: 'cdi-documentos', B2_KEY_ID: '0041234567890abc', B2_APP_KEY: 'K004abcdefghijklmnopqrstuvwxyz' });
  const c = b2.configB2();
  assert.equal(c.ativo, true); assert.equal(c.regiao, 'us-west-004'); assert.equal(c.host, 's3.us-west-004.backblazeb2.com');
  const u = b2.urlDownload('docs/2026/12/abc', { nome: 'Nota fiscal nº 10.pdf', tipo: 'application/pdf', ver: true, expiraSeg: 600 });
  assert.match(u, /^https:\/\/s3\.us-west-004\.backblazeb2\.com\/cdi-documentos\/docs\/2026\/12\/abc\?/);
  assert.match(decodeURIComponent(u), /response-content-disposition=inline; filename="Nota fiscal n_ 10\.pdf"; filename\*=UTF-8''Nota%20fiscal%20n%C2%BA%2010\.pdf/);
  // HTML nunca abre na aba; chave com .. é recusada.
  assert.match(decodeURIComponent(b2.urlDownload('docs/x', { nome: 'a.html', tipo: 'text/html', ver: true })), /attachment;/);
  assert.throws(() => b2.urlEnvio('docs/../x'), /inválida/);
  process.env.B2_APP_KEY = '';
  assert.equal(b2.configB2().ativo, false);
  process.env = antes;
});
