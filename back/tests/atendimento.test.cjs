const { test } = require('node:test');
const assert = require('node:assert/strict');
const { painelAtendimento, agendaFutura, situacao } = require('../src/lib/atendimento.js');

const HOJE = '2026-12-10';
const l = (o) => ({
  data: '2026-12-09', hora: 8 * 60, sala: 1, modalidade: 10, medico: 100, convenio: 7, paciente: 1, cancelado: false, compareceu: true,
  encaixe: false, antecedencia: 3, motivo: null, marcou: 50, exames: 1, examesRealizados: 1, valor: 100, ...o,
});

test('situacao: cancelado, compareceu, falta (dia passado), aguardando (hoje) e futuro', () => {
  assert.equal(situacao(l({ cancelado: true, compareceu: true }), HOJE), 'cancelado');
  assert.equal(situacao(l({}), HOJE), 'compareceu');
  assert.equal(situacao(l({ compareceu: false }), HOJE), 'falta');
  assert.equal(situacao(l({ compareceu: false, data: HOJE }), HOJE), 'aguardando');
  assert.equal(situacao(l({ compareceu: false, data: '2026-12-11' }), HOJE), 'futuro');
});

test('totais: ocupacao sobre vagas e comparecimento so com dias encerrados', () => {
  const linhas = [
    l({}), l({ paciente: 2 }), l({ paciente: 3, compareceu: false, examesRealizados: 0, valor: 0 }),
    l({ data: HOJE, compareceu: false, examesRealizados: 0, valor: 0 }),
    l({ cancelado: true, motivo: 4 }), l({ encaixe: true, paciente: 4 }),
  ];
  const vagas = [{ data: '2026-12-09', sala: 1, modalidade: 10, medico: 100, vagas: 8 }, { data: HOJE, sala: 1, modalidade: 10, medico: 100, vagas: 2 }];
  const p = painelAtendimento(linhas, vagas, HOJE, {});
  assert.equal(p.totais.agendados, 5);
  assert.equal(p.totais.cancelados, 1);
  assert.equal(p.totais.compareceram, 3);
  assert.equal(p.totais.faltas, 1);
  assert.equal(p.totais.aguardando, 1);
  assert.equal(p.totais.encaixes, 1);
  assert.equal(p.totais.vagas, 10);
  assert.equal(p.totais.ocupacao, 40); // (5 agendados - 1 encaixe) / 10 vagas: encaixe nao ocupa vaga
  assert.equal(p.totais.comparecimento, 75);
  assert.equal(p.totais.pacientes, 3);
  assert.equal(p.totais.valor, 300);
  assert.deepEqual(p.motivos, [{ motivo: 4, cancelados: 1 }]);
});

test('filtro de convenio nao calcula ocupacao (vaga nao tem convenio); filtro de sala restringe vagas', () => {
  const linhas = [l({}), l({ sala: 2, convenio: 8 })];
  const vagas = [{ data: '2026-12-09', sala: 1, modalidade: 10, medico: 100, vagas: 4 }, { data: '2026-12-09', sala: 2, modalidade: 10, medico: 100, vagas: 4 }];
  const conv = painelAtendimento(linhas, vagas, HOJE, { convenio: 8 });
  assert.equal(conv.totais.agendados, 1);
  assert.equal(conv.totais.vagas, null);
  assert.equal(conv.totais.ocupacao, null);
  const sala = painelAtendimento(linhas, vagas, HOJE, { sala: 2 });
  assert.equal(sala.totais.vagas, 4);
  assert.equal(sala.totais.ocupacao, 25);
});

test('agenda futura: vagas livres por dia a partir de hoje', () => {
  const linhas = [l({ data: HOJE }), l({ data: '2026-12-11' }), l({ data: '2026-12-11', cancelado: true })];
  const vagas = [{ data: HOJE, sala: 1, modalidade: 10, medico: 100, vagas: 3 }, { data: '2026-12-11', sala: 1, modalidade: 10, medico: 100, vagas: 5 }];
  assert.deepEqual(agendaFutura(linhas, vagas, HOJE, {}).map(d => [d.dia, d.agendados, d.livres]), [[HOJE, 1, 2], ['2026-12-11', 1, 4]]);
});

test('antecedencia: faixas e comparecimento por faixa', () => {
  const p = painelAtendimento([l({ antecedencia: 0 }), l({ antecedencia: 0, compareceu: false }), l({ antecedencia: 40 })], [], HOJE, {});
  const f = Object.fromEntries(p.antecedencia.map(x => [x.id, x]));
  assert.equal(f.mesmo_dia.agendados, 2);
  assert.equal(f.mesmo_dia.comparecimento, 50);
  assert.equal(f.mais_30.agendados, 1);
  assert.equal(p.totais.antecedenciaMedia, 13.3);
});

test('agenda futura: encaixe entra nos agendados mas nao consome vaga livre', () => {
  const linhas = [l({ data: HOJE, compareceu: false }), l({ data: HOJE, compareceu: false, encaixe: true, paciente: 9 })];
  const vagas = [{ data: HOJE, sala: 1, modalidade: 10, medico: 100, vagas: 3 }];
  const [d] = agendaFutura(linhas, vagas, HOJE, {});
  assert.equal(d.agendados, 2);
  assert.equal(d.encaixes, 1);
  assert.equal(d.livres, 2);
  assert.equal(d.ocupacao, 33.3);
});

test('reagendamentos: por dia, semana (segunda), mês, dia da semana, motivo, funcionário e filtros', () => {
  const { painelReagendamentos, inicioSemana } = require('../src/lib/atendimento.js');
  const r = (o) => ({ atendimento: 1, dia: '2026-12-01', sala: 1, modalidade: 5, medico: 7, convenio: 3, motivo: 2, funcionario: 50, ...o });
  const linhas = [
    r({}), r({ dia: '2026-12-03' }), // mesmo atendimento transferido 2 vezes
    r({ atendimento: 2, dia: '2026-12-03', motivo: null, funcionario: 51 }),
    r({ atendimento: 3, dia: '2026-11-30', modalidade: 6 }),
  ];
  assert.equal(inicioSemana('2026-12-03'), '2026-11-30');
  assert.equal(inicioSemana('2026-11-30'), '2026-11-30');
  assert.equal(inicioSemana('2026-12-06'), '2026-11-30'); // domingo fica na semana que começou na segunda
  const p = painelReagendamentos(linhas, {});
  assert.equal(p.total, 4);
  assert.equal(p.atendimentos, 3);
  assert.equal(p.repetidos, 1);
  assert.equal(p.mediaDia, 1.3);
  assert.deepEqual(p.porDia.map(g => [g.chave, g.reagendamentos]), [['2026-11-30', 1], ['2026-12-01', 1], ['2026-12-03', 2]]);
  assert.deepEqual(p.porSemana.map(g => [g.chave, g.reagendamentos]), [['2026-11-30', 4]]);
  assert.deepEqual(p.porMes.map(g => [g.chave, g.reagendamentos]), [['2026-11', 1], ['2026-12', 3]]);
  assert.deepEqual(p.porDiaSemana.map(g => [g.chave, g.reagendamentos]), [[1, 1], [2, 1], [4, 2]]);
  assert.deepEqual(p.porMotivo[0], { chave: 2, reagendamentos: 3 });
  assert.deepEqual(p.porFuncionario[0], { chave: 50, reagendamentos: 3 });
  const f = painelReagendamentos(linhas, { modalidade: 6 });
  assert.equal(f.total, 1);
  assert.equal(f.porDia[0].chave, '2026-11-30');
});
