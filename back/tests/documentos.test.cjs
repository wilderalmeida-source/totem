const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const Fastify = require('fastify');

const dir = path.join(__dirname, '../src');

// Rota real com banco e B2 simulados em memória.
function montar() {
  const docs = new Map(); const versoes = new Map(); const eventos = []; const b2 = new Map(); const apagados = [];
  let proxDoc = 1, proxVersao = 1;
  const doc = id => {
    const d = docs.get(id); if (!d) return null;
    const v = versoes.get(d.versaoAtual);
    return { ...d, vinculos: [...d.vinculos], versaoAtual: v ? { id: v.id, numero: v.numero, nomeArquivo: v.nome, tipo: v.tipo, tamanho: v.tamanho } : null, versoes: [...versoes.values()].filter(x => x.documentoId === id && x.status === 'ok').length };
  };
  const dados = {
    ENTIDADES: ['equipamento', 'chamado'], ENTIDADES_EQUIPAMENTO: ['equipamento', 'chamado'],
    listarCategorias: async () => [{ id: 1, nome: 'Nota fiscal', exigeValidade: false }, { id: 2, nome: 'Contrato', exigeValidade: true }],
    resumo: async () => ({ total: docs.size }),
    listarDocumentos: async f => {
      let l = [...docs.keys()].map(doc).filter(d => !d.excluidoEm === !f.lixeira);
      if (!f.verSigilosos) l = l.filter(d => !d.sigiloso);
      if (f.soEntidades) l = l.filter(d => d.vinculos.some(v => f.soEntidades.includes(v.entidade)));
      return { documentos: l, total: l.length };
    },
    obterDocumento: async id => doc(id),
    nomesVinculos: async () => ({}),
    vinculoExiste: async v => v.ref !== '999',
    listarVersoes: async id => [...versoes.values()].filter(v => v.documentoId === id && v.status === 'ok').map(v => ({ id: v.id, chave: v.chave, nomeArquivo: v.nome, tipo: v.tipo, tamanho: v.tamanho })),
    listarEventos: async () => [],
    registrarEvento: async (documentoId, versaoId, tipo, por) => { eventos.push({ documentoId, versaoId, tipo, por }); },
    reservarEnvio: async (d, por) => { const id = proxVersao++; versoes.set(id, { id, chave: `docs/2026/12/k${id}`, nome: d.nomeArquivo, tipo: d.tipo, tamanho: d.tamanho, status: 'pendente', por }); return { versaoId: id, chave: `docs/2026/12/k${id}` }; },
    obterEnvioPendente: async id => { const v = versoes.get(id); return v && v.status === 'pendente' ? { id, chave: v.chave, nomeArquivo: v.nome, tipo: v.tipo, tamanho: v.tamanho, enviadoPor: v.por } : null; },
    apagarVersaoPendente: async id => { versoes.delete(id); },
    duplicados: async () => [],
    enviosAbandonados: async () => [],
    confirmarEnvio: async (versaoId, alvo) => {
      let id;
      if (alvo.novo) { id = proxDoc++; docs.set(id, { id, ...alvo.novo, excluidoEm: null }); } else id = alvo.documentoId;
      const v = versoes.get(versaoId); v.status = 'ok'; v.documentoId = id; v.numero = 1;
      docs.get(id).versaoAtual = versaoId; return id;
    },
    atualizarDocumento: async (id, d) => { Object.assign(docs.get(id), d); },
    vincular: async (id, v) => { docs.get(id).vinculos.push(v); },
    definirVersaoAtual: async () => true,
    moverParaLixeira: async (id, _por, restaurar) => { docs.get(id).excluidoEm = restaurar ? null : '2026-12-17T10:00:00Z'; return true; },
    apagarDocumento: async id => { docs.delete(id); },
    salvarCategoria: async () => true,
  };
  const stubB2 = {
    configB2: () => ({ ativo: true }), tamanhoMaximo: () => 50 * 1024 * 1024, minutosLink: () => 10,
    podeVerNoNavegador: t => t === 'application/pdf',
    urlEnvio: chave => `https://b2/put/${chave}`,
    urlDownload: (chave, o) => `https://b2/get/${chave}?ver=${o.ver}`,
    infoArquivo: async chave => (b2.has(chave) ? { tamanho: b2.get(chave) } : null),
    apagarArquivo: async chave => { apagados.push(chave); b2.delete(chave); },
    baixarParaMemoria: async () => Buffer.from('x'),
  };
  const stubs = {
    '../lib/b2': stubB2, '../lib/documentos-dados': dados,
    '../lib/ia/cloudflare': { configIA: () => ({ ativa: false }) },
    '../lib/os-ia': { lerOrdemServico: async () => ({ campos: {} }) },
  };
  const file = path.join(dir, 'routes/documentos.js');
  const mod = {}; const real = createRequire(file);
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), { process: { env: {} }, Buffer, Date, JSON, Promise, Map, Set, console, AbortSignal, exports: mod, require: n => stubs[n] ?? real(n) });
  return { mod, docs, versoes, eventos, b2, apagados };
}

const GERIR = { 'x-admin-actor': 'ana', 'x-admin-permissoes': 'DOCUMENTOS_GERIR' };
const EQUIP_GERIR = { 'x-admin-actor': 'beto', 'x-admin-permissoes': 'EQUIPAMENTOS,EQUIPAMENTOS_GERIR' };
const EQUIP_VER = { 'x-admin-actor': 'caio', 'x-admin-permissoes': 'EQUIPAMENTOS' };
const NADA = { 'x-admin-actor': 'dani', 'x-admin-permissoes': 'DASHBOARD' };

async function enviar(app, m, headers, arquivo, ficha) {
  const ini = await app.inject({ method: 'POST', url: '/clinux/documentos/envios', headers, payload: arquivo });
  if (ini.statusCode !== 200) return ini;
  const { envioId } = ini.json();
  m.b2.set(`docs/2026/12/k${envioId}`, arquivo.tamanho); // o navegador fez o PUT
  return app.inject({ method: 'POST', url: `/clinux/documentos/envios/${envioId}/confirmar`, headers, payload: { ficha } });
}

test('documentos: envio em duas etapas, formatos, tamanho e conferência no armazenamento', async () => {
  const m = montar(); const app = Fastify(); await app.register(m.mod.documentosRoutes);
  // Formato proibido, tamanho acima do limite e quem não pode enviar.
  assert.equal((await app.inject({ method: 'POST', url: '/clinux/documentos/envios', headers: GERIR, payload: { nome: 'virus.exe', tipo: 'application/x-msdownload', tamanho: 10 } })).statusCode, 400);
  assert.equal((await app.inject({ method: 'POST', url: '/clinux/documentos/envios', headers: GERIR, payload: { nome: 'a.pdf', tipo: 'application/pdf', tamanho: 60 * 1024 * 1024 } })).statusCode, 413);
  assert.equal((await app.inject({ method: 'POST', url: '/clinux/documentos/envios', headers: EQUIP_VER, payload: { nome: 'a.pdf', tipo: 'application/pdf', tamanho: 10 } })).statusCode, 403);
  // XML de nota sem tipo do navegador: deduz pela extensão.
  const ini = await app.inject({ method: 'POST', url: '/clinux/documentos/envios', headers: GERIR, payload: { nome: 'NFe123.xml', tipo: '', tamanho: 10 } });
  assert.equal(ini.statusCode, 200); assert.equal(ini.json().cabecalhos['Content-Type'], 'application/xml'); assert.match(ini.json().url, /^https:\/\/b2\/put\/docs\//);
  // Confirmar sem o arquivo no B2: 409. Com tamanho diferente: apaga e 409.
  const { envioId } = ini.json();
  const ficha = { titulo: 'NF 123 tomógrafo', categoriaId: 1, vinculos: [{ entidade: 'equipamento', ref: '5' }] };
  assert.equal((await app.inject({ method: 'POST', url: `/clinux/documentos/envios/${envioId}/confirmar`, headers: GERIR, payload: { ficha } })).statusCode, 409);
  m.b2.set(`docs/2026/12/k${envioId}`, 999);
  assert.equal((await app.inject({ method: 'POST', url: `/clinux/documentos/envios/${envioId}/confirmar`, headers: GERIR, payload: { ficha } })).statusCode, 409);
  assert.deepEqual(m.apagados, [`docs/2026/12/k${envioId}`]);
  // Fluxo certo.
  const r = await enviar(app, m, GERIR, { nome: 'NF.pdf', tipo: 'application/pdf', tamanho: 100 }, ficha);
  assert.equal(r.statusCode, 200);
  assert.equal(r.json().documento.titulo, 'NF 123 tomógrafo');
  assert.ok(m.eventos.some(e => e.tipo === 'enviou' && e.por === 'ana'));
  // Contrato exige validade; vínculo inexistente é recusado.
  assert.equal((await enviar(app, m, GERIR, { nome: 'c.pdf', tipo: 'application/pdf', tamanho: 5 }, { titulo: 'Contrato', categoriaId: 2 })).statusCode, 400);
  assert.equal((await enviar(app, m, GERIR, { nome: 'c.pdf', tipo: 'application/pdf', tamanho: 5 }, { titulo: 'X', vinculos: [{ entidade: 'equipamento', ref: '999' }] })).statusCode, 400);
});

test('documentos: escopo por permissão (equipamentos, sigiloso) e histórico de acesso', async () => {
  const m = montar(); const app = Fastify(); await app.register(m.mod.documentosRoutes);
  await enviar(app, m, GERIR, { nome: 'a.pdf', tipo: 'application/pdf', tamanho: 1 }, { titulo: 'Alvará da clínica' });
  await enviar(app, m, GERIR, { nome: 'b.pdf', tipo: 'application/pdf', tamanho: 1 }, { titulo: 'Contrato RM', sigiloso: true, vinculos: [{ entidade: 'equipamento', ref: '1' }] });
  // Quem só gerencia equipamentos: não envia documento solto nem sigiloso; envia ligado a equipamento.
  assert.equal((await enviar(app, m, EQUIP_GERIR, { nome: 'c.pdf', tipo: 'application/pdf', tamanho: 1 }, { titulo: 'Solto' })).statusCode, 400);
  assert.equal((await enviar(app, m, EQUIP_GERIR, { nome: 'c.pdf', tipo: 'application/pdf', tamanho: 1 }, { titulo: 'Sig', sigiloso: true, vinculos: [{ entidade: 'equipamento', ref: '1' }] })).statusCode, 400);
  assert.equal((await enviar(app, m, EQUIP_GERIR, { nome: 'os.pdf', tipo: 'application/pdf', tamanho: 1 }, { titulo: 'OS 55', vinculos: [{ entidade: 'chamado', ref: '7' }] })).statusCode, 200);
  const titulos = async h => (await app.inject({ url: '/clinux/documentos', headers: h })).json().documentos?.map(d => d.titulo).sort();
  assert.deepEqual(await titulos(GERIR), ['Alvará da clínica', 'Contrato RM', 'OS 55']);
  assert.deepEqual(await titulos(EQUIP_VER), ['OS 55']); // sem o solto e sem o sigiloso
  assert.equal((await app.inject({ url: '/clinux/documentos', headers: NADA })).statusCode, 403);
  // Detalhe e link respeitam o mesmo escopo (404 para não revelar que existe).
  assert.equal((await app.inject({ url: '/clinux/documentos/1', headers: EQUIP_VER })).statusCode, 404);
  assert.equal((await app.inject({ url: '/clinux/documentos/2', headers: { ...GERIR, 'x-admin-permissoes': 'DOCUMENTOS' } })).statusCode, 404);
  const link = await app.inject({ method: 'POST', url: '/clinux/documentos/3/link', headers: EQUIP_VER, payload: { modo: 'ver' } });
  assert.equal(link.statusCode, 200); assert.match(link.json().url, /ver=true/); assert.equal(link.json().abreNoNavegador, true);
  assert.ok(m.eventos.some(e => e.tipo === 'visualizou' && e.por === 'caio' && e.documentoId === 3));
  // Só ver equipamentos não edita.
  assert.equal((await app.inject({ method: 'PUT', url: '/clinux/documentos/3', headers: EQUIP_VER, payload: { titulo: 'Novo título', vinculos: [{ entidade: 'chamado', ref: '7' }] } })).statusCode, 404);
});

test('documentos: lixeira e exclusão definitiva (apaga todas as versões do armazenamento)', async () => {
  const m = montar(); const app = Fastify(); await app.register(m.mod.documentosRoutes);
  await enviar(app, m, GERIR, { nome: 'a.pdf', tipo: 'application/pdf', tamanho: 1 }, { titulo: 'Manual' });
  assert.equal((await app.inject({ method: 'DELETE', url: '/clinux/documentos/1/definitivo', headers: GERIR })).statusCode, 409); // fora da lixeira
  assert.equal((await app.inject({ method: 'DELETE', url: '/clinux/documentos/1', headers: GERIR })).statusCode, 200);
  assert.equal((await app.inject({ url: '/clinux/documentos?lixeira=1', headers: GERIR })).json().total, 1);
  assert.equal((await app.inject({ method: 'DELETE', url: '/clinux/documentos/1/definitivo', headers: EQUIP_GERIR })).statusCode, 403);
  assert.equal((await app.inject({ method: 'DELETE', url: '/clinux/documentos/1/definitivo', headers: GERIR })).statusCode, 200);
  assert.deepEqual(m.apagados, ['docs/2026/12/k1']);
  assert.equal(m.docs.size, 0);
});

test('documentos: tipo aceito pelo nome e pelo tipo declarado', () => {
  const { tipoAceito } = montar().mod;
  assert.equal(tipoAceito('nota.PDF', 'application/pdf'), 'application/pdf');
  assert.equal(tipoAceito('planilha.xlsx', 'application/octet-stream'), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  assert.equal(tipoAceito('foto.jpg', 'image/png'), null); // tipo e extensão não batem
  assert.equal(tipoAceito('pagina.html', 'text/html'), null);
  assert.equal(tipoAceito('script.js', ''), null);
});
