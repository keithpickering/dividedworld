/**
 * Acceptance, Task 2: Divided World's art carries its copies and its record, and the guard passes over the repository
 * (docs/plans/2026-12-19-art-copies-plan.md). Written from the spec alone.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import * as cardArt from './check-card-art.mjs';

const REPO = fileURLToPath(new URL('..', import.meta.url));
const UI = path.join(REPO, 'instances/divided-world/ui');
const RECORD = path.join(UI, 'art-copies.json');

test('[holds] cardArtFaults over the repository is empty', () => {
  assert.deepEqual(cardArt.cardArtFaults(REPO), []);
});

test('instances/divided-world/ui/art-copies.json has an entry for every card folder holding an art.webp, both packs and the card back, and no other', () => {
  assert.ok(fs.existsSync(RECORD), 'instances/divided-world/ui/art-copies.json is missing');
  const record = JSON.parse(fs.readFileSync(RECORD, 'utf8'));
  const cards = fs.readdirSync(path.join(UI, 'cards'), { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(UI, 'cards', d.name, 'art.webp')))
    .map((d) => `cards/${d.name}`);
  assert.ok(cards.length > 0, 'no card folder holds an art.webp');
  const expected = [...cards, 'packs/booster', 'packs/starter', 'card-back'].sort();
  assert.deepEqual(Object.keys(record).sort(), expected);
});
