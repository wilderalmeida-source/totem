const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const Fastify = require('fastify');

async function setup(t, query) {
  const file = path.join(__dirname, '../src/routes/perfil-pacientes.js');
  const realRequire = createRequire(file); const exports = {}; const sqls = [];
  const { Prisma } = realRequire('../../prisma/app/generated/prisma/client');
  const prisma = { $queryRaw: async (strings, ...values) => { const sql = Prisma.sql(strings, ...values).sql; sqls.push(sql);
    if (sql.includes('AS faixa')) return [{ procedimento: 7, modalidade: 2, sexo: 'F', faixa: 3, exames: 5n, valor: 500 }];
    if (sql.includes('WITH pac')) return [{ idade: 34, sexo: 'F', pacientes: 4n, exames: 5n }];
    if (sql.includes('FROM procedimentos')) return [{ id: 7, nome: 'MAMOGRAFIA BILATERAL' }];
    return []; } };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), { exports, require: n => n === '../../config/prismaAnalitico' ? { prisma } : realRequire(n) });
  const app = Fastify(); t.after(() => app.close()); await app.register(exports.perfilPacientesRoutes);
  const res = await app.inject(`/clinux/dashboard/perfil-pacientes?${query}`);
  return { res, body: res.json(), sqls };
}

test('perfil: só agregados (sem nome de paciente), faixas e idade calculadas no SQL', async t => {
  const { res, body, sqls } = await setup(t, 'inicio=2026-10-01&fim=2026-12-15');
  assert.equal(res.statusCode, 200);
  assert.deepEqual(body.faixas, [0, 12, 18, 30, 40, 50, 60, 70, 80]);
  assert.deepEqual(body.exames[0], { procedimento: 7, modalidade: 2, sexo: 'F', faixa: 3, exames: 5, valor: 500 });
  assert.deepEqual(body.pacientes[0], { idade: 34, sexo: 'F', pacientes: 4, exames: 5 });
  const sql = sqls.find(s => s.includes('AS faixa'));
  assert.match(sql, /WHEN .*>= 80 THEN 8 .*WHEN .*>= 0 THEN 0 ELSE -1 END/s);
  assert.match(sql, /age\(a\.dt_data, p\.dt_nascimento\)/);
  assert.equal(sqls.some(s => /ds_paciente|ds_cpf|ds_telefone/i.test(s)), false);
  assert.equal(JSON.stringify(body).includes('ds_paciente'), false);
  assert.equal(sqls.every(s => /^[\x00-\xff]*$/.test(s)), true); // banco LATIN1
});

test('perfil: período acima de 13 meses é recusado', async t => {
  const { res } = await setup(t, 'inicio=2025-01-01&fim=2026-12-15');
  assert.equal(res.statusCode, 400);
});
