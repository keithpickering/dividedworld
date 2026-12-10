import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { ZONE_GLOBE_INNER as g } from './zone-globe.ts';

const count = (re: RegExp) => [...g.matchAll(re)].length;

describe('the zone globe\'s drawing', () => {
  test('is a balanced fragment: defs, two linear and two radial gradients, one mask, a sea disc and a land path', () => {
    assert.equal(count(/<defs>/gu), 1);
    assert.equal(count(/<\/defs>/gu), 1);
    assert.equal(count(/<linearGradient /gu), 2);
    assert.equal(count(/<\/linearGradient>/gu), 2);
    assert.equal(count(/<radialGradient /gu), 2);
    assert.equal(count(/<mask /gu), 1);
    assert.equal(count(/<\/mask>/gu), 1);
    assert.equal(count(/<ellipse /gu), 2);
    assert.equal(count(/<stop /gu), 4);
    assert.equal(count(/<path /gu), 1);
  });
  test('has a land path of three pieces, and every id it points at is defined, each once, with the kb-zg- prefix', () => {
    const d = /\sd="([^"]+)"/u.exec(g)?.[1] ?? '';
    assert.equal([...d.matchAll(/[zZ]/gu)].length, 3);
    assert.ok(d.length > 400);
    const ids = [...g.matchAll(/\sid="([^"]+)"/gu)].map((m) => m[1]!);
    assert.equal(new Set(ids).size, ids.length);
    assert.ok(ids.length === 5 && ids.every((i) => i.startsWith('kb-zg-')));
    const refs = [...g.matchAll(/(?:url\(#|href="#)([^")]+)/gu)].map((m) => m[1]!);
    assert.equal(refs.length, 5);
    for (const r of refs) assert.ok(ids.includes(r), `${r} is not defined`);
  });
  test('outlines the sea in the black token and keeps the land inside the disc by the mask', () => {
    assert.match(g, /stroke="var\(--kb-tb-black, #000\)"/u);
    assert.match(g, /<path [^>]*mask="url\(#kb-zg-clip\)"/u);
  });
});
