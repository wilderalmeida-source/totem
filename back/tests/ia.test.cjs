const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Anonimizador, mascararContatos } = require('../src/lib/ia/anonimizar.js');
const { chamadaNoTexto } = require('../src/lib/ia/cloudflare.js');
const { interpretarArgs, periodoDoTexto, ferramentasDoUsuario } = require('../src/lib/ia/ferramentas.js');
const { dentroDoEscopo, reservarUso, responderComIA, FORA_DO_ESCOPO } = require('../src/lib/ia/orquestrador.js');

const listas = {
  medicos: [{ id: 1, nome: 'CARLOS FRANCO PEREIRA' }, { id: 2, nome: 'ADRIANA MOURA' }],
  modalidades: [{ id: 5, nome: 'RESSONANCIA MAGNETICA' }, { id: 6, nome: 'ULTRASSONOGRAFIA' }],
  colaboradores: [{ id: 9, nome: 'JULIANA ROCHA' }],
};

test('pergunta: médico, colaborador, paciente, nomes próprios e contatos viram códigos', () => {
  const a = new Anonimizador();
  const q = 'Quantos exames o Dr. Franco fez hoje e quanto a paciente Maria Aparecida esperou? A Juliana atendeu? Falei com Roberto Nunes. CPF 123.456.789-00, tel (27) 99999-8888, x@y.com, carteirinha 0012345678';
  const m = a.mascararPergunta(q, listas);
  for (const proibido of ['Franco', 'Maria', 'Aparecida', 'Juliana', 'Roberto', 'Nunes', '123.456', '99999', 'x@y.com', '0012345678']) assert.ok(!m.includes(proibido), `${proibido} vazou: ${m}`);
  assert.match(m, /\[Médico 1\]/);
  assert.match(m, /\[Paciente 1\]/);
  assert.match(m, /\[Colaborador 1\]/);
  assert.match(m, /\[Pessoa 1\]/);
  assert.ok(m.includes('Quantos exames') && m.includes('hoje'));
  assert.equal(a.real('[Médico 1]'), 'Franco');
  assert.equal(a.real('[Paciente 1]'), 'Maria Aparecida');
  assert.equal(a.revelar('O [Médico 1] e Paciente 1 e [Colaborador 9]'), 'O Franco e Maria Aparecida e [Colaborador 9]');
});

test('pergunta sem nomes fica igual; termos da clínica não são mascarados', () => {
  const a = new Anonimizador();
  const q = 'Qual dia da semana tem mais exames de Ressonância em Novembro?';
  assert.equal(a.mascararPergunta(q, { ...listas, medicos: [...listas.medicos, { id: 3, nome: 'CLINICA IMAGEM SAUDE' }] }), q);
  assert.equal(a.usados, 0);
});

test('resultados das ferramentas: nomes completos viram códigos e voltam depois', () => {
  const a = new Anonimizador();
  const nomes = [{ nome: 'CARLOS FRANCO PEREIRA', tipo: 'medico' }, { nome: 'JULIANA ROCHA', tipo: 'colaborador' }];
  const o = a.mascararNomes({ resumo: 'CARLOS FRANCO PEREIRA: 10 exames', tabela: { linhas: [['CARLOS FRANCO PEREIRA', 10], ['JULIANA ROCHA', 3]] } }, nomes);
  assert.equal(o.resumo, '[Médico 1]: 10 exames');
  assert.deepEqual(o.tabela.linhas, [['[Médico 1]', 10], ['[Colaborador 1]', 3]]);
  assert.equal(a.revelar('Quem mais fez foi [Médico 1].'), 'Quem mais fez foi CARLOS FRANCO PEREIRA.');
  assert.equal(mascararContatos('ligar 27 3333-4444'), 'ligar [telefone]');
});

test('filtro de assunto local', () => {
  assert.equal(dentroDoEscopo('quantos pacientes tenho hoje?'), true);
  assert.equal(dentroDoEscopo('como melhorar a ocupação da ressonância no sábado'), true);
  assert.equal(dentroDoEscopo('onde fica a tela de glosas'), true);
  assert.equal(dentroDoEscopo('escreva um poema sobre o mar'), false);
  assert.equal(dentroDoEscopo('qual a capital da França?'), false);
});

test('argumentos das ferramentas: período, código do médico, modalidade e erros', () => {
  const anon = new Anonimizador();
  anon.mascararPergunta('exames do dr franco', listas);
  const { p, erros } = interpretarArgs({ periodo: '2026-11-01 a 2026-11-30', medico: '[Médico 1]', modalidade: 'ressonância', dia_semana: 'sábado', quantidade: 3 }, { hoje: '2026-12-14', anon, listas });
  assert.deepEqual(erros, []);
  assert.deepEqual([p.periodo.inicio, p.periodo.fim], ['2026-11-01', '2026-11-30']);
  assert.deepEqual(p.medicos.map(m => m.id), [1]);
  assert.equal(p.modalidade.id, 5);
  assert.equal(p.dia, 6);
  assert.equal(p.qtd, 3);
  assert.equal(periodoDoTexto('mês passado', '2026-12-14').inicio, '2026-11-01');
  assert.equal(periodoDoTexto('2024-01-01 a 2026-01-01', '2026-12-14'), null);
  const ruim = interpretarArgs({ periodo: 'qualquer coisa', medico: 'Fulano', dia_semana: 'xyz' }, { hoje: '2026-12-14', anon, listas });
  assert.equal(ruim.erros.length, 3);
});

test('ferramentas filtradas pela permissão do usuário', () => {
  const nomes = p => ferramentasDoUsuario(p).map(f => f.nome);
  assert.deepEqual(nomes([]), ['buscar_ajuda']);
  assert.ok(nomes(['REPASSE']).includes('repasse_medicos'));
  assert.ok(!nomes(['DASHBOARD']).includes('repasse_medicos'));
  assert.ok(nomes(['DASHBOARD']).includes('picos_por_setor'));
  assert.equal(nomes(['*']).length, 10);
});

test('chamada de ferramenta escrita como JSON no texto', () => {
  assert.deepEqual(chamadaNoTexto('{"name":"movimento_periodo","parameters":{"periodo":"hoje"}}', ['movimento_periodo'])[0].function,
    { name: 'movimento_periodo', arguments: '{"periodo":"hoje"}' });
  assert.deepEqual(chamadaNoTexto('{"name":"apagar_tudo","parameters":{}}', ['movimento_periodo']), []);
  assert.deepEqual(chamadaNoTexto('Olá, tudo bem?', ['movimento_periodo']), []);
});

test('limites de uso por usuário e por dia', () => {
  process.env.CF_AI_LIMITE_USUARIO_HORA = '2';
  process.env.CF_AI_LIMITE_DIA = '3';
  assert.equal(reservarUso('u1', '2026-12-14', 1000), null);
  assert.equal(reservarUso('u1', '2026-12-14', 2000), null);
  assert.match(reservarUso('u1', '2026-12-14', 3000), /última hora/);
  assert.equal(reservarUso('u2', '2026-12-14', 3000), null);
  assert.match(reservarUso('u3', '2026-12-14', 3000), /limite diário/);
  assert.equal(reservarUso('u3', '2026-12-15', 3000), null);
  delete process.env.CF_AI_LIMITE_USUARIO_HORA; delete process.env.CF_AI_LIMITE_DIA;
});

test('orquestrador: fora do escopo não chama a IA; nomes não saem; ferramenta sem permissão é negada', async () => {
  let chamadas = 0;
  const fora = await responderComIA({ pergunta: 'escreva um poema sobre o mar', hoje: '2026-12-14', permissoes: ['*'] }, { chat: async () => { chamadas++; return { texto: 'x', chamadas: [] }; }, listas });
  assert.equal(fora.texto, FORA_DO_ESCOPO);
  assert.equal(chamadas, 0);

  const enviadas = [];
  const chat = async (mensagens, ferramentas) => {
    enviadas.push({ mensagens: JSON.parse(JSON.stringify(mensagens)), ferramentas: ferramentas.map(f => f.function.name) });
    if (enviadas.length === 1) return { texto: null, chamadas: [{ id: 'c1', type: 'function', function: { name: 'repasse_medicos', arguments: '{"medico":"[Médico 1]"}' } }] };
    return { texto: 'Não tenho acesso ao repasse do [Médico 1].', chamadas: [] };
  };
  const r = await responderComIA({ pergunta: 'quanto o Dr Franco vai receber este mês?', hoje: '2026-12-14', permissoes: ['DASHBOARD'] }, { chat, listas });
  assert.equal(r.texto, 'Não tenho acesso ao repasse do Franco.');
  const tudo = JSON.stringify(enviadas);
  assert.ok(!/franco/i.test(tudo), 'o nome do médico foi enviado à IA');
  assert.ok(!enviadas[0].ferramentas.includes('repasse_medicos'));
  assert.match(enviadas[1].mensagens.at(-1).content, /não disponível/);
  assert.deepEqual(r.ferramentas, []);
});

test('orquestrador: falha da IA vira aviso, sem quebrar', async () => {
  const r = await responderComIA({ pergunta: 'quantos exames hoje?', hoje: '2026-12-14', permissoes: ['*'] }, { chat: async () => { throw new Error('HTTP 500'); }, listas });
  assert.equal(r.texto, '');
  assert.match(r.aviso, /HTTP 500/);
});

test('orquestrador: área sem permissão responde "sem acesso" sem chamar a IA; instruções listam as áreas bloqueadas', async () => {
  let chamadas = 0;
  const chat = async () => { chamadas++; return { texto: 'ok', chamadas: [] }; };
  const r = await responderComIA({ pergunta: 'quanto faturamos este mês e qual a glosa?', hoje: '2026-12-14', permissoes: ['DASHBOARD'] }, { chat, listas });
  assert.equal(chamadas, 0);
  assert.equal(r.semAcesso, 'Faturamento');
  assert.match(r.texto, /não tem acesso a Faturamento/);

  const enviadas = [];
  const r2 = await responderComIA({ pergunta: 'quantos exames fizemos hoje?', hoje: '2026-12-14', permissoes: ['DASHBOARD'] }, { chat: async m => { enviadas.push(m[0].content); return { texto: 'ok', chamadas: [] }; }, listas });
  assert.equal(r2.texto, 'ok');
  assert.match(enviadas[0], /NÃO tem acesso a: Faturamento, Financeiro/);

  // Quem tem acesso pergunta normalmente.
  const r3 = await responderComIA({ pergunta: 'quanto faturamos este mês?', hoje: '2026-12-14', permissoes: ['FATURAMENTO'] }, { chat: async () => ({ texto: 'ok', chamadas: [] }), listas });
  assert.equal(r3.texto, 'ok');
});

test('mensagens para a Cloudflare: content nunca é null (assistente que só chamou ferramenta)', () => {
  const { paraCloudflare } = require('../src/lib/ia/cloudflare.js');
  const m = paraCloudflare([
    { role: 'system', content: 'regras' },
    { role: 'user', content: 'quantos exames hoje?' },
    { role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'movimento_periodo', arguments: '' } }] },
    { role: 'tool', tool_call_id: 'c1', content: '{"total":10}' },
  ]);
  assert.ok(m.every(x => typeof x.content === 'string'));
  assert.equal(m[2].content, '');
  assert.equal(m[2].tool_calls[0].function.arguments, '{}');
  assert.equal(m[3].tool_call_id, 'c1');
});
