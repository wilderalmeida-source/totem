const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const source = ts.transpileModule(fs.readFileSync(require.resolve('../src/lib/audit-retention.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
function setup(value, ler) {
  const calls = [], events = [];
  const context = { exports: {}, process: { env: { AUDIT_RETENTION_DAYS: value } }, console,
    setInterval: () => ({ unref() {} }), clearInterval() {},
    require: name => name === './privacidade' ? { consultarPrivacidade: ler ?? (async () => ({ logsRetencaoDias: Number(value ?? 15) })) } : name.includes('prismalog') ? { PrismaLog: { $executeRaw: async (...args) => { calls.push(args); return 2; } } } : { recordAudit: event => events.push(event) },
  };
  vm.runInNewContext(source, context);
  return { ...context.exports, calls, events };
}
test('sem prazo ou erro de configuração não apaga registros', async () => {
  for (const ler of [async () => ({ logsRetencaoDias: 0 }), async () => { throw Error('offline') }]) {
    const api = setup('15', ler);
    api.startAuditRetention();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(api.calls.length, 0);
  }
});
test('cleanup is bounded and records count without copying removed data', async () => {
  const api = setup('90');
  api.startAuditRetention();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(api.calls.length, 1);
  assert.match(api.calls[0][0].join(''), /LIMIT 1000 FOR UPDATE SKIP LOCKED/);
  assert.equal(api.events[0].metadata.removed, 2);
  assert.equal(api.events[0].metadata.days, 90);
});

test('default cleans existing logs older than 15 days on startup', async () => {
  const api = setup(undefined);
  const before = Date.now();
  api.startAuditRetention();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(api.calls.length, 1);
  assert.equal(api.events[0].metadata.days, 15);
  const cutoff = new Date(api.events[0].metadata.cutoff).getTime();
  assert.ok(cutoff >= before - 15 * 86400000 && cutoff <= Date.now() - 15 * 86400000);
  assert.match(api.calls[0][0].join(''), /"createdAt" </);
});
