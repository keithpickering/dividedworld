import test from 'node:test';
import assert from 'node:assert/strict';
import { probe } from './probe.ts';

test('probe answers 42', () => {
  assert.equal(probe(), 42);
});

test('the probe module loads [holds]', () => {
  assert.equal(typeof probe, 'function');
});
