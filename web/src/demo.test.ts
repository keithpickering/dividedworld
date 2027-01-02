// @vitest-environment jsdom
import { expect, test, vi } from 'vitest';
import type { Fake } from '../../engine/ui/data/fake.ts';
import { recordAvatarUploads } from './demo.ts';

test('the recorded uploads keep the moving files as bytes, and null where there are none', async () => {
  const fake = { setAvatar: vi.fn(() => Promise.resolve({ ok: true })) } as unknown as Fake;
  recordAvatarUploads(fake);
  const blob = (n: number) => new Blob([Uint8Array.from([n])]);
  const upload = { character: 'c', square: blob(1), portrait: blob(2), squareFrame: { x: 0, y: 0, w: 1, h: 1 }, portraitFrame: null };
  await fake.setAvatar({ ...upload, moving: { square: blob(3), portrait: blob(4) } });
  await fake.setAvatar(upload);
  const kept = (globalThis as unknown as { __kbAvatars: { moving: unknown }[] }).__kbAvatars;
  expect(kept.map((k) => k.moving)).toEqual([{ square: [3], portrait: [4] }, null]);
});
