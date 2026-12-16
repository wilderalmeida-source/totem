const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const mod = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname, '../lib/maquinas.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports: mod, Math, Map, Set, Array, String, Number, Object });
const j = v => JSON.parse(JSON.stringify(v));
const h = s => { const [a, b] = s.split(':').map(Number); return a * 60 + b; };

let id = 0;
// ex('08:00', { ficha: '07:50', inicio: '08:05', fim: '08:20' })
function ex(agendado, o = {}) {
  const t = k => (o[k] === undefined || o[k] === null ? null : h(o[k]));
  return {
    id: ++id, data: o.data ?? '2026-12-01', cdSala: o.sala ?? 1, cdModalidade: 10, cdMedico: o.medico ?? 7, cdTecnico: null,
    cdPaciente: o.paciente ?? id, cdProcedimento: o.proc ?? 100,
    agendado: h(agendado), fimAgendado: o.fimAgendado ? h(o.fimAgendado) : h(agendado) + 15,
    entrada: t('entrada'), ficha: t('ficha'), preparo: t('preparo'), inicio: t('inicio'), fim: t('fim'), saida: t('saida'),
  };
}

test('atrasos: da agenda, da clinica (descontando paciente atrasado) e do paciente', () => {
  const noHorario = ex('08:00', { entrada: '07:40', ficha: '07:50', inicio: '08:10', fim: '08:20' });
  assert.equal(mod.atrasoAgenda(noHorario), 10);
  assert.equal(mod.atrasoClinica(noHorario), 10);
  assert.equal(mod.atrasoPaciente(noHorario), 0);
  // Paciente chegou 08:25 (ficha 08:30) e entrou 08:35: a clinica so atrasou 5 min.
  const atrasado = ex('08:00', { entrada: '08:25', ficha: '08:30', inicio: '08:35', fim: '08:50' });
  assert.equal(mod.atrasoAgenda(atrasado), 35);
  assert.equal(mod.atrasoClinica(atrasado), 5);
  assert.equal(mod.atrasoPaciente(atrasado), 25);
  // Comecou antes do horario: atraso da clinica 0.
  assert.equal(mod.atrasoClinica(ex('09:00', { ficha: '08:30', inicio: '08:50', fim: '09:00' })), 0);
  assert.equal(mod.compareceu(ex('10:00')), false);
  assert.equal(mod.duracaoTexto(65), '1h 05min'); assert.equal(mod.hora(h('08:05')), '08:05');
});

test('fora de ordem: o das 8:30 entrou antes do das 8:00 que ja estava pronto = sem justificativa', () => {
  const as8 = ex('08:00', { ficha: '07:50', inicio: '08:40', fim: '08:55' });
  const as830 = ex('08:30', { ficha: '08:20', inicio: '08:25', fim: '08:38' });
  const inv = mod.inversoesDoDia([as8, as830], false);
  assert.equal(inv.length, 1);
  assert.equal(inv[0].furado.id, as8.id);
  assert.deepEqual(j(inv[0].passaram.map(x => x.id)), [as830.id]);
  assert.equal(inv[0].justificada, false);
  assert.equal(inv[0].minutos, 15);
});

test('fora de ordem justificado: o das 8:00 chegou atrasado, adiantar o das 8:30 foi certo', () => {
  const as8 = ex('08:00', { ficha: '08:35', inicio: '08:40', fim: '08:55' });
  const as830 = ex('08:30', { ficha: '08:10', inicio: '08:20', fim: '08:35' });
  const inv = mod.inversoesDoDia([as8, as830], false);
  assert.equal(inv.length, 1); assert.equal(inv[0].justificada, true);
  // Mesmo paciente com dois exames nao e inversao.
  assert.equal(mod.inversoesDoDia([ex('08:00', { paciente: 5, ficha: '07:50', inicio: '08:20', fim: '08:30' }), ex('08:15', { paciente: 5, ficha: '07:50', inicio: '08:00', fim: '08:15' })], false).length, 0);
  // Sala com varios aparelhos: medicos diferentes tem filas separadas.
  const a = ex('08:00', { medico: 1, ficha: '07:50', inicio: '08:40', fim: '08:55' });
  const b = ex('08:30', { medico: 2, ficha: '08:20', inicio: '08:25', fim: '08:38' });
  assert.equal(mod.inversoesDoDia([a, b], true).length, 0);
  assert.equal(mod.inversoesDoDia([a, b], false).length, 1);
});

test('maquina parada: buracos com o motivo provavel', () => {
  const dia = [
    ex('08:00', { ficha: '07:50', inicio: '08:00', fim: '08:15' }),
    // 08:15 -> 08:45 parada com paciente pronto desde 08:10 esperando
    ex('08:30', { ficha: '08:10', inicio: '08:45', fim: '09:00' }),
    // 09:00 -> 09:30: o agendado das 09:00 faltou
    ex('09:00'),
    ex('09:30', { ficha: '09:25', inicio: '09:30', fim: '09:45' }),
    // 09:45 -> 10:30: ninguem agendado
    ex('10:30', { ficha: '10:20', inicio: '10:30', fim: '10:40' }),
    // 10:40 -> 11:10: o das 10:45 chegou atrasado
    ex('10:45', { entrada: '11:05', ficha: '11:08', inicio: '11:10', fim: '11:20' }),
  ];
  const p = mod.paradasDoDia(dia, 10);
  assert.deepEqual(j(p.map(x => [mod.hora(x.inicio), mod.hora(x.fim), x.motivo])), [
    ['08:15', '08:45', 'esperando'], ['09:00', '09:30', 'falta'], ['09:45', '10:30', 'vazia'], ['10:40', '11:10', 'atrasado'],
  ]);
  assert.equal(mod.paradasDoDia(dia, 40).length, 1);
});

test('aparelhos: exames simultaneos na sala, sem inventar aparelho por um dia com erro', () => {
  const s = mod.sessoes([
    ex('08:00', { inicio: '08:00', fim: '08:20' }), ex('08:00', { inicio: '08:05', fim: '08:25' }), ex('08:10', { inicio: '08:10', fim: '08:30' }),
    // mesmo paciente, dois exames sobrepostos = uma sessao
    ex('09:00', { paciente: 99, inicio: '09:00', fim: '09:20' }), ex('09:00', { paciente: 99, inicio: '09:00', fim: '09:25' }),
  ]);
  assert.equal(s.length, 4);
  assert.equal(mod.maxSimultaneos(s), 3);
  assert.equal(mod.aparelhosDaSala([5, 5, 4, 5, 9, 5, 5, 4, 5, 5]), 5);
  assert.equal(mod.aparelhosDaSala([1, 1, 1, 2, 1, 1, 1, 1, 1, 1]), 1);
  assert.equal(mod.aparelhosDaSala([]), 1);
});

test('analise da sala: ocupacao, abertura, no horario, inversoes e duracao x vaga', () => {
  const dia = [
    ex('08:00', { ficha: '07:40', inicio: '08:20', fim: '08:40' }),                 // abertura 20 min atrasada
    ex('08:30', { ficha: '08:20', inicio: '08:40', fim: '09:00' }),
    ex('09:00', { ficha: '08:50', inicio: '09:00', fim: '09:20', proc: 200, fimAgendado: '09:10' }),
  ];
  const a = mod.analisar(dia, { tolerancia: 15, limiarParada: 10 });
  const s = a.salas[0];
  assert.equal(s.aparelhos, 1); assert.equal(s.realizados, 3); assert.equal(s.faltas, 0);
  assert.equal(s.aberturaMedia, 20);
  assert.equal(s.ocupacao, 100);
  assert.equal(s.noHorario, 2); // 20, 10, 0 -> dois dentro de 15 min
  assert.equal(s.inversoes, 0);
  const d = mod.duracaoPorProcedimento(dia, 5);
  assert.deepEqual(j(d.map(x => [x.cdProcedimento, x.exames, x.duracaoMediana, x.vagaMediana, x.pctAcimaVaga])), [[100, 2, 20, 15, 0], [200, 1, 20, 10, 100]]);
  const hs = mod.porHora(dia, 15);
  assert.deepEqual(j(hs.map(x => [x.rotulo, x.exames])), [['08h', 2], ['09h', 1]]);
  const et = mod.etapas([ex('08:00', { entrada: '07:30', ficha: '07:40', preparo: '07:55', inicio: '08:00', fim: '08:20', saida: '08:22' })]);
  assert.deepEqual(j(et.map(x => x.mediana)), [10, 15, 5, 20, 2]);
});

test('grade: capacidade soma medicos ate o limite de aparelhos, ociosidade na abertura e no fechamento', () => {
  const f = (medico, ini, fim, data = '2026-12-01', sala = 1) => ({ data, cdSala: sala, cdMedico: medico, inicio: h(ini), fim: h(fim) });
  assert.equal(mod.minutosUniao([{ inicio: 0, fim: 10 }, { inicio: 5, fim: 20 }, { inicio: 30, fim: 40 }]), 30);
  // Ultrassom: 2 medicos de 07:00 a 12:00 com 2 aparelhos = 600 min.
  assert.equal(mod.capacidadeGrade([f(1, '07:00', '12:00'), f(2, '07:00', '12:00')], 2).minutos, 600);
  // Ressonancia no sabado: 3 medicos na grade, uma maquina = so o horario coberto.
  assert.equal(mod.capacidadeGrade([f(1, '07:30', '12:00'), f(2, '07:30', '12:00'), f(3, '12:00', '16:15')], 1).minutos, 525);
  assert.equal(mod.capacidadeGrade([], 1), null);

  const dia = [
    ex('08:00', { ficha: '07:50', inicio: '08:00', fim: '09:00', fimAgendado: '09:00' }),
    ex('09:00', { ficha: '08:50', inicio: '09:00', fim: '10:00', fimAgendado: '10:00' }),
  ];
  const grade = [f(7, '07:00', '12:00'), f(7, '07:00', '12:00', '2026-12-02')];
  const s = mod.analisar(dia, { tolerancia: 15, limiarParada: 10 }, grade).salas[0];
  assert.equal(s.diasComGrade, 2); assert.equal(s.diasGradeSemExame, 1);
  assert.equal(s.capacidade, 600);              // 2 dias x 300 min
  assert.equal(s.ocupacao, 20);                 // 120 min de exame / 600
  assert.equal(s.preenchimento, 20);            // 120 min agendados / 600
  assert.equal(s.ociosoAbertura, 60);           // grade abre 07:00, primeiro exame 08:00
  assert.equal(s.ociosoFechamento, 120);        // ultimo exame termina 10:00, grade ate 12:00
  // Sem grade: ocupacao pelo primeiro e ultimo exame.
  assert.equal(mod.analisar(dia, { tolerancia: 15, limiarParada: 10 }).salas[0].ocupacao, 100);
});

test('mediana geral vem dos exames válidos e inclui sala com grade vazia na capacidade', () => {
  const exames = [0, 0, 50, 10, 10].map((min, i) => {
    const e = ex(i < 3 ? '08:00' : '09:00');
    return { ...e, inicio: e.agendado + min, fim: e.agendado + min + 5 };
  });
  assert.equal(mod.atrasoMedianoGeral([...exames, ex('08:00')]), 10);
  assert.equal(mod.atrasoMedianoGeral([]), null);
  const grade = [1, 2].map(cdSala => ({ cdSala, data: exames[0].data, inicio: 480, fim: 600, cdMedico: 7 }));
  const salas = mod.analisar(exames.slice(0, 1), { tolerancia: 10, limiarParada: 5 }, grade).salas;
  assert.equal(salas.length, 2);
  assert.equal(salas[1].capacidade, 120);
  assert.equal(salas[1].ocupacao, 0);
  assert.equal(salas[1].diasGradeSemExame, 1);
});
