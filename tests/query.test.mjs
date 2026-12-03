import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tokenize, normalize, buildQuery, matchesFilters, parseFields, decodeEntities, isVideoId, hasPositiveTerms } from '../src/query.js';

test('tokenize separa por espaço/vírgula e respeita aspas', () => {
  assert.deepEqual(tokenize('gato, "bom dia"  cachorro'), ['gato', 'bom dia', 'cachorro']);
  assert.deepEqual(tokenize(''), []);
});

test('normalize remove acentos e caixa', () => {
  assert.equal(normalize('  AÇÃO   Rápida '), 'acao rapida');
});

test('buildQuery junta termos, frase exata e exclusões', () => {
  const q = buildQuery({ title: 'receita bolo', general: 'Ana Maria', exclude: 'chocolate, -"sem gluten"', exact: 'de cenoura' });
  assert.equal(q, 'receita bolo Ana Maria "de cenoura" -chocolate -"sem gluten"');
});

test('buildQuery ignora campos vazios', () => {
  assert.equal(buildQuery({ exact: '"olá mundo"' }), '"olá mundo"');
  assert.equal(buildQuery({}), '');
});

test('parseFields tira hífens das exclusões', () => {
  assert.deepEqual(parseFields({ exclude: '-a --b c' }).exclude, ['a', 'b', 'c']);
});

const video = { title: 'Receita de Bolo de Cenoura fácil', description: 'Hoje a Ana Maria ensina...', channelTitle: 'Cozinha da Ana' };

test('matchesFilters: tudo certo', () => {
  assert.equal(matchesFilters(video, { title: 'bolo', general: 'ana', exact: 'bolo de cenoura' }).ok, true);
});
test('matchesFilters: termo de título só na descrição não vale', () => {
  assert.equal(matchesFilters(video, { title: 'hoje' }).ok, false);
});
test('matchesFilters: termo geral vale no autor', () => {
  assert.equal(matchesFilters(video, { general: 'cozinha' }).ok, true);
});
test('matchesFilters: termo geral só no título não vale', () => {
  assert.equal(matchesFilters(video, { general: 'receita' }).ok, false);
});
test('matchesFilters: exclusão em qualquer campo derruba', () => {
  assert.equal(matchesFilters(video, { title: 'bolo', exclude: 'facil' }).ok, false);
});
test('decodeEntities', () => {
  assert.equal(decodeEntities('Tom &amp; Jerry &#39;99 &quot;x&quot;'), 'Tom & Jerry \'99 "x"');
});
test('isVideoId', () => {
  assert.equal(isVideoId('jNQXAC9IVRw'), true);
  assert.equal(isVideoId('abc'), false);
  assert.equal(isVideoId('jNQXAC9IVR!'), false);
});
test('hasPositiveTerms', () => {
  assert.equal(hasPositiveTerms({ exclude: 'x' }), false);
  assert.equal(hasPositiveTerms({ exact: 'x' }), true);
});
