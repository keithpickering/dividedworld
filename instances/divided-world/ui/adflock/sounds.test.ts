/** The alerts a window arrives with (sounds.ts `drawAlert`, `drawAlerts`): a placeholder ad's is drawn, a toy ad keeps its own. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ADS, alertOf, type Ad } from './ads.ts';
import { ALERTS, drawAlert, drawAlerts } from './sounds.ts';
import { seeded } from '../seeded.ts';

const placeholder = ADS.filter((a) => !a.toy);
const toys = ADS.filter((a) => a.toy);
const many = (n: number): Ad[] => Array.from({ length: n }, (_, i) => placeholder[i % placeholder.length]!);

test('a placeholder ad\'s alert is one of the four', () => {
  for (const a of drawAlerts(many(200), seeded('a'))) assert.ok(ALERTS.includes(a), a);
});

test('no two placeholder alerts in a row are equal, nor the first and the one played before it', () => {
  const got = drawAlerts(many(400), seeded('b'), 'ding');
  assert.notEqual(got[0], 'ding');
  for (let i = 1; i < got.length; i++) assert.notEqual(got[i], got[i - 1], `at ${i}`);
});

test('a toy ad gets its own alert, and the next window avoids it', () => {
  assert.ok(toys.length > 0);
  for (const t of toys) assert.equal(drawAlert(t, seeded('c'), 'chord'), alertOf(t));
  const got = drawAlerts([toys[0]!, ...many(50)], seeded('d'));
  assert.equal(got[0], alertOf(toys[0]!));
  assert.notEqual(got[1], got[0]);
});

test('the same seed gives the same alerts', () => {
  assert.deepEqual(drawAlerts(many(30), seeded('e')), drawAlerts(many(30), seeded('e')));
});

test('over many draws all four appear', () => {
  assert.deepEqual(new Set(drawAlerts(many(200), seeded('f'))), new Set(ALERTS));
});

test('a draw consumes one random for a placeholder and none for a toy', () => {
  let n = 0;
  const r = () => { n++; return 0.3; };
  drawAlerts([...many(3), toys[0]!], r);
  assert.equal(n, 3);
});

test('a random at the very top of its range still draws an alert: the last one on the list, never none', () => {
  const ad = placeholder[0]!;
  assert.equal(drawAlert(ad, () => 1), 'error');
  assert.equal(drawAlert(ad, () => 1, 'error'), 'chimes');
  assert.equal(drawAlert(ad, () => 0), 'chord');
  assert.equal(drawAlert(ad, () => 0, 'chord'), 'ding');
});
