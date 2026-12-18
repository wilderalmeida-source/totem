const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const mod = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname, '../lib/documentos.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports: mod, Number, Math, Intl, Date, Set, Object, String });

test('tamanho, título do arquivo e extensões aceitas', () => {
  assert.equal(mod.formatarBytes(0), '0 B');
  assert.match(mod.formatarBytes(1536), /1,5 KB/);
  assert.match(mod.formatarBytes(5 * 1024 * 1024), /5 MB/);
  assert.equal(mod.tituloDoArquivo('NF_1234_tomografo.pdf'), 'NF 1234 tomografo');
  assert.equal(mod.tituloDoArquivo('contrato.final.docx'), 'contrato.final');
  assert.equal(mod.extensoesAceitas({ 'application/pdf': ['pdf'], 'image/jpeg': ['jpg', 'jpeg'], x: ['pdf'] }), '.pdf,.jpg,.jpeg');
});

test('situação da validade e datas', () => {
  assert.equal(mod.situacaoValidade(null, '2026-12-17'), null);
  assert.equal(mod.situacaoValidade('2026-12-16', '2026-12-17'), 'vencido');
  assert.equal(mod.situacaoValidade('2026-12-17', '2026-12-17'), 'vencendo');
  assert.equal(mod.situacaoValidade('2027-01-10', '2026-12-17'), 'vencendo');
  assert.equal(mod.situacaoValidade('2027-03-01', '2026-12-17'), 'ok');
  assert.equal(mod.dataBr('2026-12-17'), '17/12/2026');
  assert.equal(mod.dataBr(null), '—');
});

test('ficha a partir do documento e vínculos', () => {
  assert.equal(mod.chaveVinculo({ entidade: 'chamado', ref: '7' }), 'chamado:7');
  const f = mod.fichaVazia([{ entidade: 'equipamento', ref: '3' }]);
  assert.equal(f.titulo, '');
  assert.deepEqual(f.vinculos, [{ entidade: 'equipamento', ref: '3' }]);
});
