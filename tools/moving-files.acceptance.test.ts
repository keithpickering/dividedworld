/**
 * Acceptance for Task 1 of docs/plans/2027-01-01-moving-avatars-plan.md: an instance's files include the one that moves
 * beside each still that says it moves (case 9).
 */
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { filesNamed } from './instance-files.mjs';

/** The avatar files filesNamed lists for an export whose profile rows are these. */
async function avatarsOf(t: TestContext, rows: readonly { avatar_square: string | null; avatar_portrait: string | null }[]) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'moving-files-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'public.character_profiles.jsonl'), rows.map((r) => `${JSON.stringify(r)}\n`).join(''));
  const files = await filesNamed(dir);
  return files.filter((f: { bucket: string }) => f.bucket === 'avatars').map((f: { name: string }) => f.name).sort();
}

test('9. a still that moves is listed with its moving file, and any other alone', async (t) => {
  const named = await avatarsOf(t, [
    { avatar_square: 'a.moves.webp', avatar_portrait: 'c.moves.webp' },
    { avatar_square: 'b.webp', avatar_portrait: null },
    { avatar_square: null, avatar_portrait: null },
  ]);
  assert.deepEqual(named, ['a.moves.webp', 'a.moving.webp', 'b.webp', 'c.moves.webp', 'c.moving.webp']);
});
