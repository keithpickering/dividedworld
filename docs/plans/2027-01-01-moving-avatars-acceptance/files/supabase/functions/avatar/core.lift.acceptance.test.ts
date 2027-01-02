/**
 * Acceptance for Task 3 of docs/plans/2027-01-01-moving-avatars-plan.md: the flag is gone and the avatar function takes
 * a moving avatar (case 21).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runAvatar } from './core.ts';
import { engineFlags } from '../../../engine/flags.ts';
import type { Db } from '../_shared/rpc.ts';
import type { Storage } from '../_shared/storage.ts';

const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const u24 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255];
const u32 = (n: number) => [...u24(n), (n >>> 24) & 255];
const chunk = (fourcc: string, data: number[]) => [...ascii(fourcc), ...u32(data.length), ...data, ...(data.length % 2 ? [0] : [])];
const riff = (chunks: number[][]) => {
  const body = [...ascii('WEBP'), ...chunks.flat()];
  return new Uint8Array([...ascii('RIFF'), ...u32(body.length), ...body]);
};
const vp8l = (w: number, h: number) => chunk('VP8L', [0x2f, ...u32((w - 1) | ((h - 1) << 14)), 0]);
const still = (w: number, h: number) => riff([vp8l(w, h)]);
const anmf = (w: number, h: number) => chunk('ANMF', [...u24(0), ...u24(0), ...u24(w - 1), ...u24(h - 1), ...u24(100), 0x02, ...vp8l(w, h)]);
const moving = (w: number, h: number) => riff([chunk('VP8X', [0x02, 0, 0, 0, ...u24(w - 1), ...u24(h - 1)]), chunk('ANIM', [0, 0, 0, 0, 0, 0]), anmf(w, h), anmf(w, h)]);

test('21. the flag is gone, and the avatar function takes a moving avatar', async () => {
  assert.equal((engineFlags.names as readonly string[]).includes('moving-avatars'), false);

  const stored: string[] = [];
  const db: Db = { rpc: async <T>(fn: string) => (fn === 'whoami' ? '11111111-1111-4111-8111-111111111111' : { profile: {}, replaced: [] }) as T };
  const storage: Storage = { put: async (name) => { stored.push(name); }, remove: async () => {} };
  let named = 0;
  const out = await runAvatar({ player: db, service: db }, storage, {
    character: '22222222-2222-4222-8222-222222222222',
    frames: { square: { x: 0, y: 0, w: 1, h: 0.5 }, portrait: { x: 0, y: 0, w: 0.5, h: 1 } },
    square: still(256, 256),
    portrait: still(256, 384),
    moving: { square: moving(192, 192), portrait: moving(256, 384) },
  }, () => `k${++named}.webp`);
  assert.equal(out.status, 200);
  assert.deepEqual(stored.sort(), ['k1.moves.webp', 'k1.moving.webp', 'k2.moves.webp', 'k2.moving.webp']);
});
