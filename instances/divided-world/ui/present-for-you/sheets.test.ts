/**
 * The sheet cache (docs/plans/2026-12-05-present-renders-plan.md, Task 3) with a fake loader and a fake encoder: no canvas, no images.
 * The fake loader records every (sheet, layer) asked; the fake encoder hands out numbered URLs and records what is revoked.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeSheetTinter, type SheetTinterDeps } from './sheets.ts';

const wrap = (paper: string, ribbon: string) => ({ paper, ribbon });
const LAYERS: Record<string, string[]> = { rest: ['paper', 'ribbon', 'shine'], shake: ['paper', 'ribbon', 'shine'], open: ['paper', 'ribbon', 'shine', 'inside'], lid: ['paper', 'ribbon', 'shine', 'inside'] };

function fakes(over: Partial<SheetTinterDeps> = {}) {
  const loads: string[] = [];
  const encoded: number[] = [];
  const revoked: string[] = [];
  let n = 0;
  const deps: SheetTinterDeps = {
    manifest: async () => ({ exposure: 2, sheets: Object.fromEntries(Object.entries(LAYERS).map(([k, layers]) => [k, { layers }])) }),
    load: async (sheet, layer) => { loads.push(`${sheet}-${layer}`); return { width: 1, height: 1, data: new Uint8ClampedArray([128, 128, 128, 255]) }; },
    encode: async (px) => { encoded.push(px.data.length); return `blob:${++n}`; },
    revoke: (url) => { revoked.push(url); },
    ...over,
  };
  return { deps, loads, encoded, revoked };
}

test('tintedSheet answers a URL', async () => {
  const f = fakes();
  const t = makeSheetTinter(f.deps);
  assert.equal(await t.tintedSheet('rest', wrap('cherry', 'gold')), 'blob:1');
});

test('the same pair and sheet asked twice, even at once, loads and tints once', async () => {
  const f = fakes();
  const t = makeSheetTinter(f.deps);
  const [a, b] = await Promise.all([t.tintedSheet('rest', wrap('cherry', 'gold')), t.tintedSheet('rest', wrap('cherry', 'gold'))]);
  const c = await t.tintedSheet('rest', wrap('cherry', 'gold'));
  assert.equal(a, b);
  assert.equal(a, c);
  assert.equal(f.loads.length, 3);
  assert.equal(f.encoded.length, 1);
});

test('two pairs tint twice, and the same pair on another sheet is another entry', async () => {
  const f = fakes();
  const t = makeSheetTinter(f.deps);
  const a = await t.tintedSheet('rest', wrap('cherry', 'gold'));
  const b = await t.tintedSheet('rest', wrap('forest', 'gold'));
  const c = await t.tintedSheet('shake', wrap('cherry', 'gold'));
  assert.equal(new Set([a, b, c]).size, 3);
  assert.equal(f.encoded.length, 3);
});

test('the cache holds at most 24 entries and drops the least recently asked, revoking its URL', async () => {
  const f = fakes();
  const t = makeSheetTinter(f.deps);
  const urls: (string | null)[] = [];
  for (let i = 0; i < 24; i++) { urls.push(await t.tintedSheet('rest', wrap(`p${i}`, 'gold'))); t.releaseSheet('rest', wrap(`p${i}`, 'gold')); }
  assert.deepEqual(f.revoked, []);
  await t.tintedSheet('rest', wrap('p0', 'gold')); t.releaseSheet('rest', wrap('p0', 'gold')); // p0 is now the most recent; p1 the least
  await t.tintedSheet('rest', wrap('p24', 'gold')); t.releaseSheet('rest', wrap('p24', 'gold'));
  assert.deepEqual(f.revoked, [urls[1]]);
  assert.equal(t.size(), 24);
  assert.equal(await t.tintedSheet('rest', wrap('p0', 'gold')), urls[0]); // still cached
  assert.equal(f.encoded.length, 25);
  await t.tintedSheet('rest', wrap('p1', 'gold')); // dropped, so tinted again
  assert.equal(f.encoded.length, 26);
});

test('a load that fails answers null, and is not cached', async () => {
  let fail = true;
  const f = fakes();
  const t = makeSheetTinter({ ...f.deps, load: async (s, l) => { if (fail && l === 'ribbon') throw new Error('404'); return { width: 1, height: 1, data: new Uint8ClampedArray([0, 0, 0, 0]) }; } });
  assert.equal(await t.tintedSheet('rest', wrap('cherry', 'gold')), null);
  assert.equal(t.size(), 0);
  fail = false;
  assert.equal(typeof (await t.tintedSheet('rest', wrap('cherry', 'gold'))), 'string');
});

test('asking rest never loads shake, open or lid; open loads its inside layer', async () => {
  const f = fakes();
  const t = makeSheetTinter(f.deps);
  await t.tintedSheet('rest', wrap('cherry', 'gold'));
  assert.deepEqual([...f.loads].sort(), ['rest-paper', 'rest-ribbon', 'rest-shine']);
  await t.tintedSheet('open', wrap('cherry', 'gold'));
  assert.ok(f.loads.includes('open-inside'));
  assert.ok(!f.loads.some((l) => l.startsWith('shake') || l.startsWith('lid')));
});

test('the layers are of one sheet: a size that disagrees answers null', async () => {
  const f = fakes();
  const t = makeSheetTinter({ ...f.deps, load: async (s, l) => ({ width: l === 'shine' ? 2 : 1, height: 1, data: new Uint8ClampedArray(l === 'shine' ? 8 : 4) }) });
  assert.equal(await t.tintedSheet('rest', wrap('cherry', 'gold')), null);
});

test('a revoke that throws does not wedge the queue: a later ask still answers', async () => {
  let boom = true;
  const f = fakes({ revoke: () => { if (boom) throw new Error('revoke'); } });
  const t = makeSheetTinter(f.deps);
  for (let i = 0; i < 24; i++) { await t.tintedSheet('rest', wrap(`p${i}`, 'gold')); t.releaseSheet('rest', wrap(`p${i}`, 'gold')); }
  await t.tintedSheet('rest', wrap('p24', 'gold')).catch(() => null); // evicts p0, whose revoke throws
  boom = false;
  const again = await Promise.race([t.tintedSheet('rest', wrap('q', 'gold')), new Promise((r) => setTimeout(() => r('wedged'), 500))]);
  assert.equal(typeof again, 'string');
  assert.equal(typeof (await t.tintedSheet('rest', wrap('p24', 'gold'))), 'string'); // and the same key is not stuck in flight
});

test('a held entry is never revoked by eviction; once released it goes when over the limit', async () => {
  const f = fakes();
  const t = makeSheetTinter(f.deps);
  const first = await t.tintedSheet('rest', wrap('p0', 'gold')); // held, never released
  for (let i = 1; i < 24; i++) { await t.tintedSheet('rest', wrap(`p${i}`, 'gold')); t.releaseSheet('rest', wrap(`p${i}`, 'gold')); }
  await t.tintedSheet('rest', wrap('p24', 'gold')); t.releaseSheet('rest', wrap('p24', 'gold'));
  assert.ok(!f.revoked.includes(first!));
  assert.equal(f.revoked.length, 1); // p1, the least recent unheld
  assert.equal(t.size(), 24);
  t.releaseSheet('rest', wrap('p0', 'gold')); // under the limit now: nothing more to drop
  assert.equal(f.revoked.length, 1);
  await t.tintedSheet('rest', wrap('p25', 'gold'));
  assert.ok(f.revoked.includes(first!)); // p0 is the least recent unheld
});

test('a release for an entry not held is a no-op', async () => {
  const f = fakes();
  const t = makeSheetTinter(f.deps);
  t.releaseSheet('rest', wrap('nope', 'gold'));
  const url = await t.tintedSheet('rest', wrap('p', 'gold'));
  t.releaseSheet('rest', wrap('p', 'gold'));
  t.releaseSheet('rest', wrap('p', 'gold'));
  assert.equal(t.size(), 1);
  assert.deepEqual(f.revoked, []);
  assert.equal(await t.tintedSheet('rest', wrap('p', 'gold')), url);
});

test('while every entry is held the cache may exceed 24, and shrinks back as holds are released', async () => {
  const f = fakes();
  const t = makeSheetTinter(f.deps);
  const urls: (string | null)[] = [];
  for (let i = 0; i < 26; i++) urls.push(await t.tintedSheet('rest', wrap(`p${i}`, 'gold')));
  assert.equal(t.size(), 26);
  assert.deepEqual(f.revoked, []);
  t.releaseSheet('rest', wrap('p3', 'gold'));
  assert.deepEqual(f.revoked, [urls[3]]);
  t.releaseSheet('rest', wrap('p1', 'gold'));
  assert.deepEqual(f.revoked, [urls[3], urls[1]]);
  assert.equal(t.size(), 24);
  t.releaseSheet('rest', wrap('p5', 'gold')); // at the limit: kept
  assert.equal(t.size(), 24);
});

test('two holds on one entry need two releases', async () => {
  const f = fakes();
  const t = makeSheetTinter(f.deps);
  for (let i = 0; i < 24; i++) await t.tintedSheet('rest', wrap(`p${i}`, 'gold')); // all held
  await t.tintedSheet('rest', wrap('p0', 'gold')); // p0 held twice
  t.releaseSheet('rest', wrap('p0', 'gold'));
  await t.tintedSheet('rest', wrap('x', 'gold')); // 25 held, over limit
  assert.deepEqual(f.revoked, []);
  t.releaseSheet('rest', wrap('p0', 'gold'));
  assert.equal(f.revoked.length, 1);
});

test('a sheet loads its layers in parallel', async () => {
  let live = 0, peak = 0;
  const f = fakes({ load: async () => { peak = Math.max(peak, ++live); await new Promise((r) => setTimeout(r, 5)); live--; return { width: 1, height: 1, data: new Uint8ClampedArray([1, 1, 1, 255]) }; } });
  const t = makeSheetTinter(f.deps);
  await t.tintedSheet('open', wrap('cherry', 'gold'));
  assert.equal(peak, 4);
});
