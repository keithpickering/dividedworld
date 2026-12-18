import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WHERE, whereOf } from './where.ts';

test('whereOf is dev only in the dev server, the tests and the e2e build', () => {
  assert.equal(whereOf({ PROD: false, MODE: 'development' }), 'dev');
  assert.equal(whereOf({ PROD: false, MODE: 'test' }), 'dev');
  assert.equal(whereOf({ PROD: true, MODE: 'e2e' }), 'dev');
});

test('a production-mode build is deployed whatever NODE_ENV made of PROD (#1930)', () => {
  assert.equal(whereOf({ PROD: true, MODE: 'production' }), 'deployed');
  assert.equal(whereOf({ PROD: false, MODE: 'production' }), 'deployed');
});

test('an env that names no dev mode is deployed, so an unknown build is dark', () => {
  assert.equal(whereOf({}), 'deployed');
  assert.equal(whereOf({ MODE: 'staging' }), 'deployed');
  assert.equal(whereOf({ MODE: 'DEVELOPMENT' }), 'deployed');
});

test('whereOf with no env at all is dev', () => {
  assert.equal(whereOf(undefined), 'dev');
});

test('WHERE loads under Node, where there is no import.meta.env, as dev', () => {
  assert.equal(WHERE, 'dev');
});
