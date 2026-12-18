/**
 * Divided World's event band map (event-band.ts): every key it names is a slot of sounds.ts, each of the five cues has one and a hit with no class (the debut) takes `event.hit-debut`, and each of the instance's classes has a hit of its own.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classes } from '../classes/index.ts';
import './url-loader-stub.ts';
const { sounds } = await import('./sounds.ts');
const { eventBand } = await import('./event-band.ts');

const slots = new Set(sounds.slots.map((s) => s.key));

test('every key the map names is a slot, and the five cues are all named, with the debut hit', () => {
  assert.deepEqual(Object.keys(eventBand.cues).sort(), ['arrive', 'blade', 'empty', 'hit', 'latch', 'open']);
  assert.equal(eventBand.cues.hit, 'event.hit-debut');
  for (const key of [...Object.values(eventBand.cues), ...Object.values(eventBand.hits ?? {})]) assert.ok(slots.has(key), `${key} is not a slot`);
});

test('each class has a hit of its own', () => {
  const hits = Object.values(eventBand.hits ?? {});
  assert.equal(new Set(hits).size, hits.length);
  for (const c of classes) assert.ok(eventBand.hits?.[c.key] !== undefined, `${c.key} has no hit`);
});

test('each of the move band\'s six stories has a hit of its own, a slot of sounds.ts', () => {
  const hits = Object.entries(eventBand.moveHits ?? {});
  assert.deepEqual(hits.map(([story]) => story).sort(), ['drain', 'handover', 'land', 'met', 'short', 'struck']);
  for (const [story, key] of hits) {
    assert.equal(key, `event.hit-move-${story}`);
    assert.ok(slots.has(key), `${key} is not a slot`);
  }
});
