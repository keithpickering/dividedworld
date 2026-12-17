import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runTrophyArt } from './core.ts';
import type { Db } from '../_shared/rpc.ts';
import type { Storage } from '../_shared/storage.ts';

const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const u32 = (n: number) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >>> 24) & 0xff];
const chunk = (fourcc: string, data: number[]) => [...ascii(fourcc), ...u32(data.length), ...data, ...(data.length % 2 ? [0] : [])];
const riff = (chunks: number[][]) => {
  const body = [...ascii('WEBP'), ...chunks.flat()];
  return new Uint8Array([...ascii('RIFF'), ...u32(body.length), ...body]);
};
const webp = (w: number, h: number, pad = 20) => riff([chunk('VP8L', [0x2f, ...u32((w - 1) | ((h - 1) << 14)), ...Array(pad).fill(0)])]);

function world() {
  const stored = new Map<string, number>();
  const player: Db = { rpc: async <T>(fn: string) => (fn === 'is_admin' ? true : undefined) as T };
  const storage: Storage = { put: async (name, bytes) => { stored.set(name, bytes.length); }, remove: async () => {} };
  return { dbs: { player }, storage, stored, name: () => 'art1.webp' };
}

test('[holds] an admin\'s 48 by 48 WebP is stored and answers status 200 and its key', async () => {
  const w = world();
  const out = await runTrophyArt(w.dbs, w.storage, { file: async () => webp(48, 48) }, w.name);
  assert.equal(out.status, 200);
  assert.equal((out.body as { key: string }).key, 'art1.webp');
  assert.deepEqual([...w.stored.keys()], ['art1.webp']);
});

test('a 48 by 48 WebP answers its key and its size', async () => {
  const w = world();
  assert.deepEqual(await runTrophyArt(w.dbs, w.storage, { file: async () => webp(48, 48) }, w.name), { status: 200, body: { key: 'art1.webp', width: 48, height: 48 } });
});

test('a 16 by 14 lossless WebP answers its key and its size', async () => {
  const w = world();
  assert.deepEqual(await runTrophyArt(w.dbs, w.storage, { file: async () => webp(16, 14) }, w.name), { status: 200, body: { key: 'art1.webp', width: 16, height: 14 } });
});

test('[holds] a 49 by 10 WebP is refused, and nothing is stored', async () => {
  const w = world();
  assert.deepEqual(await runTrophyArt(w.dbs, w.storage, { file: async () => webp(49, 10) }, w.name), { status: 400, body: { field: 'file', error: 'the file is at most 48 by 48' } });
  assert.equal(w.stored.size, 0);
});
