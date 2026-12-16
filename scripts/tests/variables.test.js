const test = require('node:test');
const assert = require('node:assert/strict');
const CrmVariables = require('../../src/scripts/variables.js');

test('substitui {nome} pelo nome do cliente selecionado', () => {
  assert.equal(
    CrmVariables.applyName('Olá {nome}, tudo bem?', 'Maria'),
    'Olá Maria, tudo bem?'
  );
  assert.equal(
    CrmVariables.applyName('{nome}, sua proposta está pronta. Abraços, {nome}.', 'João'),
    'João, sua proposta está pronta. Abraços, João.'
  );
});

test('mantém {nome} intacto quando nao ha cliente selecionado', () => {
  assert.equal(CrmVariables.applyName('Oi {nome}, retorno amanhã.', ''), 'Oi {nome}, retorno amanhã.');
  assert.equal(CrmVariables.applyName('Oi {nome}, retorno amanhã.', '   '), 'Oi {nome}, retorno amanhã.');
  assert.equal(CrmVariables.applyName('Oi {nome}, retorno amanhã.', undefined), 'Oi {nome}, retorno amanhã.');
  assert.equal(CrmVariables.applyName('Oi {nome}, retorno amanhã.', null), 'Oi {nome}, retorno amanhã.');
});

test('nao altera textos sem a variavel e ignora valores invalidos', () => {
  assert.equal(CrmVariables.applyName('Mensagem fixa', 'Maria'), 'Mensagem fixa');
  assert.equal(CrmVariables.applyName('Sem variavel {NOME} maiuscula', 'Maria'), 'Sem variavel {NOME} maiuscula');
  assert.equal(CrmVariables.applyName(undefined, 'Maria'), '');
  assert.equal(CrmVariables.applyName(null, 'Maria'), '');
  assert.equal(CrmVariables.applyName(123, 'Maria'), '');
});

test('remove espacos extras do nome antes de substituir', () => {
  assert.equal(CrmVariables.applyName('Bom dia, {nome}!', '  Ana Paula  '), 'Bom dia, Ana Paula!');
});
