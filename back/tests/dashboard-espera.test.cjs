const { test } = require('node:test');
const assert = require('node:assert/strict');
const { calcularEspera, percentil, picosPorSetor } = require('../src/lib/dashboard-espera.js');

const reg = (data, hora, minutos, extra = {}) => ({ data, horaSenha: hora, minutos, modalidade: 'RAIO X', preferencial: false, senha: 'NR-1', cdPaciente: 101, ...extra });

test('percentil interpola entre posições', () => {
  assert.equal(percentil([], 0.5), 0);
  assert.equal(percentil([10], 0.9), 10);
  assert.equal(percentil([0, 10], 0.5), 5);
});

test('resumo, meta e comparação com o período anterior', () => {
  const atual = [reg('2026-11-02', '08:10:00', 4), reg('2026-11-02', '08:40:00', 20), reg('2026-11-03', '09:05:00', 12, { modalidade: 'TOMOGRAFIA', preferencial: true })];
  const anterior = [reg('2026-10-31', '08:00:00', 24)];
  const r = calcularEspera(atual, anterior, { inicio: '2026-11-02', fim: '2026-11-04', metaMinutos: 15 });

  assert.equal(r.resumo.total, 3);
  assert.equal(r.resumo.media, 12);
  assert.equal(r.resumo.mediana, 12);
  assert.equal(r.resumo.dentroMeta, 2);
  assert.equal(r.resumo.percentualMeta, 66.7);
  assert.equal(r.variacao.media, -50);

  // Dias sem dados aparecem zerados para o gráfico não "pular" datas.
  assert.deepEqual(r.porDia.map(d => d.total), [2, 1, 0]);
  assert.deepEqual(r.porHora.map(h => h.hora), ['08h', '09h']);
  assert.equal(r.porModalidade[0].modalidade, 'RAIO X');
  assert.equal(r.distribuicao.find(f => f.faixa === '15–30 min').total, 1);
  assert.equal(r.porTipo.find(t => t.tipo === 'Preferencial').total, 1);
  assert.equal(r.maioresEsperas[0].minutos, 20);
  assert.equal(r.maioresEsperas[0].cdPaciente, 101);
  assert.equal(r.mapaCalor[0].indice, 1);
  assert.deepEqual(r.mapaCalor.map(l => l.dia), ['Seg', 'Ter']);
});

test('período vazio não quebra e não gera variação', () => {
  const r = calcularEspera([], [], { inicio: '2026-11-01', fim: '2026-11-01', metaMinutos: 15 });
  assert.equal(r.resumo.total, 0);
  assert.equal(r.variacao.media, null);
  assert.deepEqual(r.porHora, []);
  assert.deepEqual(r.mapaCalor, []);
});

test('média de pacientes por dia: por hora e no mapa de calor por dia da semana', () => {
  // 2026-11-02 e 2026-11-09 são segundas; 2026-11-03 é terça.
  const atual = [
    reg('2026-11-02', '08:10:00', 5), reg('2026-11-02', '08:20:00', 5), reg('2026-11-02', '08:30:00', 5),
    reg('2026-11-09', '08:10:00', 5),
    reg('2026-11-03', '09:00:00', 5),
  ];
  const r = calcularEspera(atual, [], { inicio: '2026-11-01', fim: '2026-11-10', metaMinutos: 15 });
  assert.equal(r.diasComMovimento, 3);
  const h8 = r.porHora.find(h => h.hora === '08h');
  assert.equal(h8.total, 4);
  assert.equal(h8.mediaDia, 1.3); // 4 pacientes / 3 dias com movimento
  const seg = r.mapaCalor.find(l => l.indice === 1);
  assert.equal(seg.dias, 2);
  assert.equal(seg.celulas.find(c => c.hora === 8).mediaDia, 2); // 4 / 2 segundas
  const ter = r.mapaCalor.find(l => l.indice === 2);
  assert.equal(ter.celulas.find(c => c.hora === 9).mediaDia, 1);
});

test('picos por setor: média na mesma base de dias, top 3 e filtro por dia da semana', () => {
  const linhas = [
    { servico: 'atendimento', data: '2026-11-02', hora: 7, total: 10 },
    { servico: 'atendimento', data: '2026-11-02', hora: 9, total: 20 },
    { servico: 'agendamento', data: '2026-11-02', hora: 9, total: 4 },
    { servico: 'atendimento', data: '2026-11-07', hora: 8, total: 6 }, // sábado
    { servico: 'entrega', data: '2026-11-07', hora: 8, total: 2 },
  ];
  const todos = picosPorSetor(linhas);
  assert.equal(todos.dias, 2);
  assert.deepEqual(todos.horas.map(h => h.hora), ['07h', '08h', '09h']);
  assert.deepEqual(todos.horas[2], { hora: '09h', atendimento: 10, agendamento: 2, entrega: 0 });
  const atend = todos.setores.find(s => s.servico === 'atendimento');
  assert.equal(atend.total, 36);
  assert.equal(atend.mediaDia, 18);
  assert.deepEqual(atend.picos.map(p => p.hora), ['09h', '07h', '08h']);
  assert.deepEqual(todos.setores.find(s => s.servico === 'entrega').picos, [{ hora: '08h', mediaDia: 1 }]);

  const sabado = picosPorSetor(linhas, 6);
  assert.equal(sabado.dias, 1);
  assert.deepEqual(sabado.horas, [{ hora: '08h', atendimento: 6, agendamento: 0, entrega: 2 }]);
  assert.deepEqual(picosPorSetor([], 3), { dias: 0, horas: [], setores: [
    { servico: 'atendimento', total: 0, mediaDia: 0, picos: [] },
    { servico: 'agendamento', total: 0, mediaDia: 0, picos: [] },
    { servico: 'entrega', total: 0, mediaDia: 0, picos: [] },
  ] });
});

test('um único dia conserva a mediana por hora', () => {
  const dia = '2026-11-02';
  const d = calcularEspera([1,2,30].map(v => reg(dia, '08:05:00', v)), [], { inicio: dia, fim: dia, metaMinutos: 15 });
  assert.equal(d.porHora[0].mediana, 2);
  assert.equal(d.porHora[0].media, 11);
});
