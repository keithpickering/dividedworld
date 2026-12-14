/**
 * The builder's tests for drawing.ts (the Steel Chair solids plan, Task 3); the acceptance pack holds the whole table.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning --test instances/divided-world/ui/steel-chair/drawing.test.ts
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { drawingOf } from './drawing.ts';

test('forced colors draw nothing, whatever else is so', () => {
  assert.equal(drawingOf({ gpu: 'ready', art: 'ready', forced: true, software: true }), 'none');
});
test('a software renderer draws solids only where a story allows it', () => {
  assert.equal(drawingOf({ gpu: 'software', art: 'ready', forced: false, software: false }), 'pieces');
  assert.equal(drawingOf({ gpu: 'software', art: 'ready', forced: false, software: true }), 'solid');
});
test('a lost context and art still loading fall back to the pieces', () => {
  assert.equal(drawingOf({ gpu: 'lost', art: 'ready', forced: false, software: true }), 'pieces');
  assert.equal(drawingOf({ gpu: 'ready', art: 'loading', forced: false, software: false }), 'pieces');
});
