const test = require('node:test');
const assert = require('node:assert/strict');
const CrmReminders = require('../../src/scripts/reminders.js');

test('valida data, hora opcional e observacao do retorno', () => {
  const valid = CrmReminders.validate({ data: '2026-12-20', hora: '09:30', observacao: '  Ligar para fechar  ' });
  assert.equal(valid.ok, true);
  assert.deepEqual(valid.dados, { data: '2026-12-20', hora: '09:30', observacao: 'Ligar para fechar' });

  const semHora = CrmReminders.validate({ data: '2026-12-20', observacao: '' });
  assert.equal(semHora.ok, true);
  assert.equal(semHora.dados.hora, '');

  assert.equal(CrmReminders.validate({ data: '2026-02-30' }).ok, false);
  assert.equal(CrmReminders.validate({ data: '20/12/2026' }).ok, false);
  assert.equal(CrmReminders.validate({}).ok, false);
  assert.equal(CrmReminders.validate({ data: '2026-12-20', hora: '25:00' }).ok, false);
  assert.equal(CrmReminders.validate({ data: '2026-12-20', hora: '09:70' }).ok, false);
});

test('classifica retornos como atrasado, hoje ou futuro pela data local', () => {
  const hoje = new Date(2026, 11, 20, 18, 0);
  assert.equal(CrmReminders.statusOf({ data: '2026-12-19' }, hoje), 'atrasado');
  assert.equal(CrmReminders.statusOf({ data: '2026-12-20' }, hoje), 'hoje');
  assert.equal(CrmReminders.statusOf({ data: '2026-12-21' }, hoje), 'futuro');
  assert.equal(CrmReminders.statusOf({ data: 'invalida' }, hoje), null);
  assert.equal(CrmReminders.statusOf(undefined, hoje), null);
});

test('resume a quantidade de retornos de hoje e atrasados', () => {
  const hoje = new Date(2026, 11, 20, 8, 0);
  const reminders = {
    a: { data: '2026-12-18' },
    b: { data: '2026-12-20' },
    c: { data: '2026-12-20', hora: '14:00' },
    d: { data: '2026-12-25' },
    invalido: { data: 'x' }
  };

  assert.deepEqual(CrmReminders.summary(reminders, hoje), { hoje: 2, atrasados: 1, futuros: 1 });
  assert.deepEqual(CrmReminders.summary({}, hoje), { hoje: 0, atrasados: 0, futuros: 0 });
});

test('formata a data do retorno em pt-BR com hora quando existir', () => {
  assert.equal(CrmReminders.format({ data: '2026-12-20', hora: '09:30' }), '20/12/2026 às 09:30');
  assert.equal(CrmReminders.format({ data: '2026-12-20' }), '20/12/2026');
  assert.equal(CrmReminders.format(undefined), '');
});

test('descarta retornos invalidos e limita a observacao na leitura do storage', () => {
  const reminders = CrmReminders.normalize({
    valido: { data: '2026-12-20', hora: '10:00', observacao: '  Confirmar  ', criadoEm: '2026-12-01T10:00:00.000Z' },
    semData: { hora: '10:00' },
    dataInvalida: { data: '2026-02-30' },
    horaInvalida: { data: '2026-12-20', hora: '99:99' },
    longa: { data: '2026-12-21', observacao: 'x'.repeat(500) },
    semId: 'lixo'
  });

  assert.deepEqual(Object.keys(reminders).sort(), ['horaInvalida', 'longa', 'valido']);
  assert.equal(reminders.valido.observacao, 'Confirmar');
  assert.equal(reminders.horaInvalida.hora, '');
  assert.equal(reminders.longa.observacao.length, CrmReminders.MAX_OBSERVACAO_LENGTH);
  assert.deepEqual(CrmReminders.normalize(null), {});
});

test('detecta aniversarios recorrentes e valida lembretes de promocao', () => {
  const hoje = new Date(2026, 11, 20, 12, 0);
  assert.equal(CrmReminders.isBirthdayToday('1990-12-20', hoje), true);
  assert.equal(CrmReminders.isBirthdayToday('1990-12-21', hoje), false);
  assert.equal(CrmReminders.isBirthdayToday('1990-02-30', hoje), false);

  assert.deepEqual(CrmReminders.validatePromotion({
    titulo: '  Oferta especial  ',
    data: '2026-12-20',
    observacao: '  Divulgar aos clientes  '
  }), {
    ok: true,
    dados: { titulo: 'Oferta especial', data: '2026-12-20', observacao: 'Divulgar aos clientes' }
  });
  assert.equal(CrmReminders.validatePromotion({ titulo: 'Oferta', data: '2026-02-30' }).ok, false);
  assert.equal(CrmReminders.validatePromotion({ titulo: '  ', data: '2026-12-20' }).ok, false);
  assert.equal(CrmReminders.validatePromotion({ titulo: 'Oferta', data: '2000-01-01' }).ok, false);
  assert.deepEqual(CrmReminders.normalizePromotions([
    { id: 'valid', titulo: 'Oferta', data: '2026-12-20' },
    { id: 'invalid', titulo: 'Oferta', data: '2026-02-30' }
  ]).map(item => item.id), ['valid']);
});
