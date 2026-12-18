import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WHERE, whereOf } from './where.ts';

test('whereOf is deployed only for a production build that is not the e2e build', () => {
  assert.equal(whereOf({ PROD: true, MODE: 'production' }), 'deployed');
  assert.equal(whereOf({ PROD: true, MODE: 'e2e' }), 'dev');
  assert.equal(whereOf({ PROD: false, MODE: 'development' }), 'dev');
  assert.equal(whereOf({ PROD: 'yes' as unknown as boolean }), 'dev');
});

test('WHERE loads under Node, where there is no import.meta.env, as dev', () => {
  assert.equal(WHERE, 'dev');
});

test('whereOf with no env at all is dev', () => {
  assert.equal(whereOf(undefined), 'dev');
});
