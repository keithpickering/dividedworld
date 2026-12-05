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
  for (let i = 0; i < 24; i++) urls.push(await t.tintedSheet('rest', wrap(`p${i}`, 'gold')));
  assert.deepEqual(f.revoked, []);
  await t.tintedSheet('rest', wrap('p0', 'gold')); // p0 is now the most recent; p1 the least
  await t.tintedSheet('rest', wrap('p24', 'gold'));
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
