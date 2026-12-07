const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const mod = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname, '../lib/reduzir-imagem.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports: mod });

test('reduz para caber em 1920x1080 mantendo a proporcao e nunca amplia', () => {
  const r = (w, h) => JSON.stringify(mod.dimensoesReduzidas(w, h));
  assert.equal(r(6000, 4000), JSON.stringify({ largura: 1620, altura: 1080, reduzir: true }));
  assert.equal(r(4000, 4000), JSON.stringify({ largura: 1080, altura: 1080, reduzir: true }));
  assert.equal(r(3000, 9000), JSON.stringify({ largura: 360, altura: 1080, reduzir: true }));
  assert.equal(r(7680, 2160), JSON.stringify({ largura: 1920, altura: 540, reduzir: true }));
  assert.equal(r(1920, 1080), JSON.stringify({ largura: 1920, altura: 1080, reduzir: false }));
  assert.equal(r(800, 600), JSON.stringify({ largura: 800, altura: 600, reduzir: false }));
});
