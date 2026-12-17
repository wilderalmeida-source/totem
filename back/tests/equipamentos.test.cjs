const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const Fastify = require('fastify');

const echo = require('../src/lib/dicom-echo.js');
const tags = require('../src/lib/dicom-tags.js');
const os = require('../src/lib/os-ia.js');

// ---------- C-ECHO contra um SCP falso ----------

/** SCP mínimo: aceita a associação (ou recusa) e responde ao C-ECHO com o status pedido. */
function scpFalso({ recusar = false, status = 0 } = {}) {
  const recebidos = [];
  const server = net.createServer(sock => {
    let buf = Buffer.alloc(0);
    sock.on('error', () => {});
    sock.on('data', d => {
      buf = Buffer.concat([buf, d]);
      while (buf.length >= 6 && buf.length >= 6 + buf.readUInt32BE(2)) {
        const pdu = buf.subarray(0, 6 + buf.readUInt32BE(2)); buf = buf.subarray(pdu.length);
        recebidos.push(pdu);
        const tipo = pdu[0];
        if (tipo === 0x01 && recusar) sock.write(Buffer.from([0x03, 0, 0, 0, 0, 4, 0, 1, 1, 7]));
        else if (tipo === 0x01) {
          // A-ASSOCIATE-AC: cabeçalho fixo + item de contexto 0x21 com resultado 0.
          const fixo = Buffer.concat([Buffer.from([0, 1, 0, 0]), pdu.subarray(10, 42), Buffer.alloc(32)]);
          const pc = Buffer.from([0x21, 0, 0, 4 + 21, 1, 0, 0, 0, 0x40, 0, 0, 17, ...Buffer.from('1.2.840.10008.1.2')]);
          const corpo = Buffer.concat([fixo, pc]);
          const h = Buffer.alloc(6); h[0] = 0x02; h.writeUInt32BE(corpo.length, 2);
          sock.write(Buffer.concat([h, corpo]));
        } else if (tipo === 0x04) {
          const el = (g, e, v) => { const b = Buffer.alloc(8); b.writeUInt16LE(g, 0); b.writeUInt16LE(e, 2); b.writeUInt32LE(v.length, 4); return Buffer.concat([b, v]); };
          const us = n => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
          const cmd = Buffer.concat([el(0, 0x0100, us(0x8030)), el(0, 0x0120, us(1)), el(0, 0x0800, us(0x0101)), el(0, 0x0900, us(status))]);
          const pdv = Buffer.alloc(6); pdv.writeUInt32BE(cmd.length + 2, 0); pdv[4] = 1; pdv[5] = 3;
          const h = Buffer.alloc(6); h[0] = 0x04; h.writeUInt32BE(pdv.length + cmd.length, 2);
          sock.write(Buffer.concat([h, pdv, cmd]));
        } else if (tipo === 0x05) { sock.write(Buffer.from([0x06, 0, 0, 0, 0, 4, 0, 0, 0, 0])); sock.end(); }
      }
    });
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r({ server, porta: server.address().port, recebidos })));
}

test('C-ECHO: associação com os AE Titles, comando 0x0030 e status 0000 = ok', async t => {
  const { server, porta, recebidos } = await scpFalso();
  t.after(() => server.close());
  const r = await echo.cEcho('127.0.0.1', porta, 'CT_SALA2', 'TOTEM');
  assert.equal(r.ok, true);
  assert.equal(r.status, 0);
  assert.equal(r.etapa, 'concluido');
  const rq = recebidos[0];
  assert.equal(rq.toString('ascii', 10, 26), 'CT_SALA2'.padEnd(16));
  assert.equal(rq.toString('ascii', 26, 42), 'TOTEM'.padEnd(16));
  assert.ok(rq.includes(Buffer.from('1.2.840.10008.1.1')), 'pede Verification');
  assert.ok(recebidos.some(p => p[0] === 0x05), 'libera a associação no fim');
});

test('C-ECHO: recusa do AE Title e status diferente de 0 viram mensagem clara', async t => {
  const a = await scpFalso({ recusar: true }); t.after(() => a.server.close());
  const r1 = await echo.cEcho('127.0.0.1', a.porta, 'ERRADO', 'TOTEM');
  assert.equal(r1.ok, false);
  assert.match(r1.erro, /AE Title de destino não reconhecido/);
  const b = await scpFalso({ status: 0x0110 }); t.after(() => b.server.close());
  const r2 = await echo.cEcho('127.0.0.1', b.porta, 'CT', 'TOTEM');
  assert.equal(r2.ok, false);
  assert.match(r2.erro, /0x0110/);
});

test('teste completo: porta fechada não tenta C-ECHO; host e AE Title validados', async () => {
  const srv = net.createServer(); await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const porta = srv.address().port; await new Promise(r => srv.close(r));
  const t = await echo.testarEquipamento('127.0.0.1', porta, 'CT');
  assert.equal(t.tcp.ok, false);
  assert.equal(t.echo.ok, false);
  assert.equal(t.echo.etapa, 'conexao');
  assert.equal(echo.hostValido('192.168.0.10'), true);
  assert.equal(echo.hostValido('-c 5 x'), false);
  assert.equal(echo.hostValido('rm.clinica.local'), true);
  assert.equal(echo.aeValido('CT_SALA2'), true);
  assert.equal(echo.aeValido('NOME_MUITO_GRANDE_DEMAIS'), false);
  assert.equal(echo.aeValido('A\\B'), false);
});

// ---------- Leitura do arquivo DICOM ----------

function dicomExplicito(campos, sequencia = true) {
  const el = (g, e, vr, valor) => {
    let v = Buffer.from(valor, 'latin1'); if (v.length % 2) v = Buffer.concat([v, Buffer.from(' ')]);
    const h = Buffer.alloc(8); h.writeUInt16LE(g, 0); h.writeUInt16LE(e, 2); h.write(vr, 4, 'latin1'); h.writeUInt16LE(v.length, 6);
    return Buffer.concat([h, v]);
  };
  const meta = Buffer.concat([el(0x0002, 0x0010, 'UI', '1.2.840.10008.1.2.1'), el(0x0002, 0x0016, 'AE', 'CT_ORIGEM')]);
  // Sequência de tamanho indefinido (deve ser pulada) antes dos dados do aparelho.
  const sq = Buffer.concat([
    Buffer.from([0x08, 0x00, 0x32, 0x10]), Buffer.from('SQ'), Buffer.alloc(2), Buffer.from([0xff, 0xff, 0xff, 0xff]),
    Buffer.from([0xfe, 0xff, 0x00, 0xe0, 0xff, 0xff, 0xff, 0xff]), el(0x0008, 0x0100, 'SH', 'X1'), el(0x0008, 0x0070, 'LO', 'NAO_E_O_FABRICANTE'),
    Buffer.from([0xfe, 0xff, 0x0d, 0xe0, 0, 0, 0, 0]), Buffer.from([0xfe, 0xff, 0xdd, 0xe0, 0, 0, 0, 0]),
  ]);
  const corpo = Buffer.concat([
    el(0x0008, 0x0060, 'CS', campos.modalidade), el(0x0008, 0x0070, 'LO', campos.fabricante), el(0x0008, 0x1010, 'SH', 'TC_SALA2'),
    sequencia ? sq : Buffer.alloc(0), el(0x0008, 0x1090, 'LO', 'Revolution EVO'),
    el(0x0010, 0x0010, 'PN', 'PACIENTE^SIGILOSO'), el(0x0018, 0x1000, 'LO', 'SN-123'), el(0x0018, 0x1020, 'LO', 'v1\\rev2'),
  ]);
  return Buffer.concat([Buffer.alloc(128), Buffer.from('DICM'), meta, corpo]);
}

test('DICOM: lê os dados do aparelho, pula sequências e não devolve nada do paciente', () => {
  const d = tags.lerDadosDicom(dicomExplicito({ modalidade: 'CT', fabricante: 'GE MEDICAL SYSTEMS' }));
  assert.deepEqual({ ...d }, {
    modalidade: 'CT', fabricante: 'GE MEDICAL SYSTEMS', modelo: 'Revolution EVO', numeroSerie: 'SN-123', estacao: 'TC_SALA2',
    software: 'v1 / rev2', instituicao: null, departamento: null, aeOrigem: 'CT_ORIGEM',
  });
  assert.ok(!JSON.stringify(d).includes('SIGILOSO'));
  assert.throws(() => tags.lerDadosDicom(Buffer.from('não é dicom, é texto qualquer')), /DICM/);
});

// ---------- OS com IA: normalização da resposta ----------

test('OS: JSON cercado de texto, datas, custo em formato brasileiro e tipo inválido', () => {
  const o = os.extrairJson('Aqui está:\n```json\n{"numeroOs":"OS-778","tipo":"preventiva","custo":"R$ 1.250,50","inicio":"2026-12-10T08:15","fim":"2026-12-09","descricao":"  Tubo com arco  ","equipamento":{"numeroSerie":"SN-123"}}\n```');
  const c = os.normalizarCampos(o);
  assert.equal(c.numeroOs, 'OS-778');
  assert.equal(c.tipo, null);
  assert.equal(c.custo, 1250.5);
  assert.equal(c.inicio, '2026-12-09T00:00', 'fim antes do início: troca');
  assert.equal(c.fim, '2026-12-10T08:15');
  assert.equal(c.descricao, 'Tubo com arco');
  assert.equal(c.equipamento.numeroSerie, 'SN-123');
  assert.equal(os.extrairJson('sem json aqui'), null);
  assert.equal(os.normalizarCampos({ tipo: 'falha', custo: -5, inicio: 'ontem' }).custo, null);
  assert.equal(os.normalizarCampos({ inicio: 'ontem' }).inicio, null);
});

// ---------- Rotas: regras do chamado e validações ----------

async function rotas(t) {
  const file = path.join(__dirname, '../src/routes/equipamentos.js');
  const realRequire = createRequire(file); const exports = {};
  const gravados = [];
  const dados = {
    STATUS_CHAMADO: ['aberto', 'em_atendimento', 'resolvido', 'cancelado'], TIPOS_CHAMADO: ['falha', 'manutencao'],
    TIPOS_EQUIPAMENTO: ['rm', 'tc', 'rx', 'us', 'mg', 'do', 'cr', 'pet', 'ecg', 'injetora', 'impressora', 'estacao', 'outro'],
    obterEquipamento: async id => (id === 1 ? { id: 1, ip: '127.0.0.1', aeTitle: 'CT', porta: 1 } : null),
    criarChamado: async (d, por) => { gravados.push({ d, por }); return { id: 9, ...d }; },
    criarEquipamento: async d => ({ id: 2, ...d }),
  };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
    exports, Buffer, process, console, setTimeout, clearTimeout, Date, AbortSignal,
    require: n => (n === '../lib/equipamentos-dados' ? dados : n === '../lib/ia/cloudflare' ? { configIA: () => ({ ativa: false }) } : realRequire(n)),
  });
  const app = Fastify(); t.after(() => app.close()); await app.register(exports.equipamentosRoutes);
  return { app, gravados, exports };
}

test('chamado: data sem fuso = Brasília; resolvido sem fim recebe agora; fim antes do início é recusado', async t => {
  const { app, gravados, exports } = await rotas(t);
  const base = { equipamentoId: 1, tipo: 'falha', status: 'aberto', inicio: '2026-12-10T08:00', indisponivel: true };
  let r = await app.inject({ method: 'POST', url: '/clinux/equipamentos/chamados', payload: base, headers: { 'x-admin-actor': 'maria' } });
  assert.equal(r.statusCode, 200);
  assert.equal(gravados[0].d.inicio, '2026-12-10T11:00:00.000Z');
  assert.equal(gravados[0].por, 'maria');
  r = await app.inject({ method: 'POST', url: '/clinux/equipamentos/chamados', payload: { ...base, fim: '2026-12-10T07:00' } });
  assert.equal(r.statusCode, 400);
  assert.match(r.json().error, /antes do início/);
  r = await app.inject({ method: 'POST', url: '/clinux/equipamentos/chamados', payload: { ...base, equipamentoId: 7 } });
  assert.equal(r.statusCode, 400);
  const p = exports.prepararChamado({ ...base, status: 'resolvido', fim: null, origem: 'manual', custo: null }, new Date('2026-12-11T00:00:00Z'));
  assert.equal(p.dados.fim, '2026-12-11T00:00:00.000Z');
  assert.equal(exports.comFuso('2026-12-10T08:00:00Z').toISOString(), '2026-12-10T08:00:00.000Z');
});

test('equipamento: AE Title, IP e tipo validados; leitura de OS sem IA configurada responde 503', async t => {
  const { app } = await rotas(t);
  const ok = { nome: 'Tomógrafo sala 2', tipo: 'tc', ip: '192.168.0.50', aeTitle: 'CT_SALA2', porta: 104 };
  assert.equal((await app.inject({ method: 'POST', url: '/clinux/equipamentos', payload: ok })).statusCode, 200);
  assert.equal((await app.inject({ method: 'POST', url: '/clinux/equipamentos', payload: { ...ok, aeTitle: 'AE_TITLE_GRANDE_DEMAIS' } })).statusCode, 400);
  assert.equal((await app.inject({ method: 'POST', url: '/clinux/equipamentos', payload: { ...ok, ip: '-c 9 host' } })).statusCode, 400);
  assert.equal((await app.inject({ method: 'POST', url: '/clinux/equipamentos', payload: { ...ok, tipo: 'nave' } })).statusCode, 400);
  const r = await app.inject({ method: 'POST', url: '/clinux/equipamentos/chamados/ler-os', payload: { nome: 'os.pdf', tipo: 'application/pdf', conteudo: 'AAAA' } });
  assert.equal(r.statusCode, 503);
});

test('tabelas: consultas simultâneas na primeira vez criam as tabelas uma vez só (sem erro 23505)', async () => {
  const file = path.join(__dirname, '../src/lib/equipamentos-dados.js');
  const realRequire = createRequire(file); const exports = {};
  let creates = 0, emAndamento = 0, maxParalelo = 0;
  const PrismaLog = {
    $executeRawUnsafe: async sql => {
      if (/CREATE TABLE/.test(sql)) { creates++; emAndamento++; maxParalelo = Math.max(maxParalelo, emAndamento); await new Promise(r => setTimeout(r, 5)); emAndamento--; }
      return 0;
    },
    $queryRawUnsafe: async () => [],
  };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), { exports, setTimeout, Promise, require: n => (n === '../../config/prismalog' ? { PrismaLog } : realRequire(n)) });
  await Promise.all([exports.listarEquipamentos(), exports.listarChamados({ inicio: '2026-12-01', fim: '2026-12-17' }), exports.listarEquipamentos()]);
  assert.equal(creates, 2, 'duas tabelas, cada uma criada uma vez');
  assert.equal(maxParalelo, 1);
  await exports.listarEquipamentos();
  assert.equal(creates, 2, 'depois de criadas, não tenta de novo');
});
