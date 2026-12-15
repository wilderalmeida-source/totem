const { test } = require('node:test');
const assert = require('node:assert/strict');
const P = require('../src/lib/ajuda-dados/parametros.js');
const { probEspera, simularHora, minimoAtendentes } = require('../src/lib/ajuda-dados/erlang.js');
const { detectar, pode } = require('../src/lib/ajuda-dados/intencoes.js');

const HOJE = '2026-12-11'; // sexta-feira
const MEDICOS = [{ id: 1, nome: 'ADRIANA RODRIGUES LEMES' }, { id: 2, nome: 'VIRGILIO COSTA FRANCO' }, { id: 3, nome: 'EDUARDO JOSE RIBEIRO FRANCO' }, { id: 4, nome: 'JOAO PINHEIRO BRAGA FILHO' }];
const MODALIDADES = [{ id: 10, nome: 'ULTRASSONOGRAFIA' }, { id: 11, nome: 'RESSONANCIA MAGNETICA' }, { id: 12, nome: 'RAIO-X' }, { id: 13, nome: 'TOMOGRAFIA COMPUTADORIZADA' }, { id: 14, nome: 'MAMOGRAFIA' }];
const listas = { medicos: MEDICOS, modalidades: MODALIDADES };

test('periodo: hoje, semana (desde segunda), mes, ano, mes passado, ultimos N dias e nome do mes', () => {
  assert.deepEqual(P.extrairPeriodo('quantos exames hoje?', HOJE), { id: 'hoje', rotulo: 'hoje', inicio: HOJE, fim: HOJE });
  assert.equal(P.extrairPeriodo('essa semana', HOJE).inicio, '2026-12-07');
  assert.equal(P.extrairPeriodo('neste mês', HOJE).inicio, '2026-12-01');
  assert.equal(P.extrairPeriodo('este ano', HOJE).inicio, '2026-01-01');
  assert.deepEqual([P.extrairPeriodo('mês passado', HOJE).inicio, P.extrairPeriodo('mês passado', HOJE).fim], ['2026-11-01', '2026-11-30']);
  assert.equal(P.extrairPeriodo('últimos 30 dias', HOJE).inicio, '2026-11-12');
  assert.equal(P.extrairPeriodo('em novembro', HOJE).fim, '2026-11-30');
  assert.equal(P.extrairPeriodo('qual medico fez mais', HOJE), null);
});

test('dia da semana, turno e quantidade de pessoas', () => {
  assert.equal(P.extrairDiaSemana('consigo atender no sábado?'), 6);
  assert.equal(P.extrairDiaSemana('segunda-feira à tarde'), 1);
  assert.equal(P.extrairTurno('fechar sábado à tarde'), 'tarde');
  assert.equal(P.extrairTurno('fechar o dia todo'), 'dia');
  assert.equal(P.extrairQuantidade('com 3 atendentes'), 3);
  assert.equal(P.extrairQuantidade('com tres colaboradores'), 3);
  assert.equal(P.extrairQuantidade('quantos exames hoje'), null);
});

test('modalidade por apelido e medico por nome (ambiguo quando o nome bate em mais de um)', () => {
  assert.equal(P.extrairModalidade('exames de US no sabado', MODALIDADES).id, 10);
  assert.equal(P.extrairModalidade('ressonância', MODALIDADES).id, 11);
  assert.equal(P.extrairModalidade('quantos rx', MODALIDADES).id, 12);
  assert.deepEqual(P.extrairMedicos('quanto a dra Adriana vai receber', MEDICOS).map(m => m.id), [1]);
  assert.deepEqual(P.extrairMedicos('exames do dr franco', MEDICOS).map(m => m.id).sort(), [2, 3]);
  assert.deepEqual(P.extrairMedicos('exames do dr virgilio franco', MEDICOS).map(m => m.id), [2]);
  assert.deepEqual(P.extrairMedicos('quantos exames hoje', MEDICOS), []);
});

test('erlang C: valores conhecidos, sobrecarga e equipe minima', () => {
  // 2 atendentes, trafego 1 erlang: P(espera) = 1/3.
  assert.ok(Math.abs(probEspera(2, 1) - 1 / 3) < 1e-9);
  // 20 chegadas/h, 6 min cada = 2 erlangs: com 2 atendentes a fila nao para de crescer.
  assert.equal(simularHora(8, 20, 6, 2).sobrecarga, true);
  const r = simularHora(8, 20, 6, 3);
  assert.equal(r.sobrecarga, false);
  assert.ok(r.esperaMedia > 2 && r.esperaMedia < 3); // P=4/9; Wq = 4/9*6/(3-2) = 2,67 min
  assert.equal(minimoAtendentes(20, 6, 15), 3);
});

test('catalogo: cada pergunta do usuario cai na resposta certa', () => {
  const id = q => detectar(q, listas)?.id ?? null;
  assert.equal(id('quantos exames cada medico fez hoje?'), 'exames_medico');
  assert.equal(id('quantos exames a Adriana fez esse mes'), 'exames_medico');
  assert.equal(id('quanto cada um vai receber tirando os vales'), 'repasse');
  assert.equal(id('qual dia da semana tem mais exames de ressonância'), 'dia_semana');
  assert.equal(id('qual horário tem mais pacientes de US'), 'horario');
  assert.equal(id('consigo atender sábado com 3 colaboradores?'), 'equipe');
  assert.equal(id('se eu fechar a clínica sábado à tarde quanto eu perco'), 'perda');
  assert.equal(id('quantos laudos o dr virgilio assinou hoje por modalidade'), 'laudos');
  assert.equal(id('quantos pacientes tenho hoje'), 'movimento');
  assert.equal(id('o que é glosa'), null);
  assert.equal(id('onde troco minha senha'), null);
});

test('permissao: cada pergunta exige uma das permissoes (ou *)', () => {
  assert.equal(pode(['*'], ['REPASSE']), true);
  assert.equal(pode(['COMERCIAL'], ['REPASSE']), false);
  assert.equal(pode(['DASHBOARD', 'NPS'], ['DASHBOARD', 'DIRETORIA']), true);
});
