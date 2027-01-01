/**
 * Acceptance for Task 1 of docs/plans/2027-01-01-moving-avatars-plan.md: the avatar function takes the files that move,
 * stores each beside its still, and removes them with it (cases 3 to 8).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readWebp, runAvatar, type AvatarRequest } from './core.ts';
import { DatabaseError, TransportError, type Db } from '../_shared/rpc.ts';
import type { Storage } from '../_shared/storage.ts';

/* ---- WebP files, built byte by byte ---- */
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const u24 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255];
const u32 = (n: number) => [...u24(n), (n >>> 24) & 255];
const chunk = (fourcc: string, data: number[]) => [...ascii(fourcc), ...u32(data.length), ...data, ...(data.length % 2 ? [0] : [])];
const riff = (chunks: number[][]) => {
  const body = [...ascii('WEBP'), ...chunks.flat()];
  return new Uint8Array([...ascii('RIFF'), ...u32(body.length), ...body]);
};
/** A lossless picture chunk with `body` bytes after its 5 of header. */
const vp8l = (w: number, h: number, body = 1) => chunk('VP8L', [0x2f, ...u32((w - 1) | ((h - 1) << 14)), ...Array<number>(body).fill(0)]);
const still = (w: number, h: number) => riff([vp8l(w, h)]);
const anmf = (w: number, h: number, body: number) => chunk('ANMF', [...u24(0), ...u24(0), ...u24(w - 1), ...u24(h - 1), ...u24(100), 0x02, ...vp8l(w, h, body)]);
const movingFile = (w: number, h: number, body = 1) => riff([chunk('VP8X', [0x02, 0, 0, 0, ...u24(w - 1), ...u24(h - 1)]), chunk('ANIM', [0, 0, 0, 0, 0, 0]), anmf(w, h, 1), anmf(w, h, body)]);
/** A moving file of exactly `bytes` bytes (an even number). */
const movingOfBytes = (w: number, h: number, bytes: number) => {
  const file = movingFile(w, h, 1 + bytes - movingFile(w, h).length);
  assert.equal(file.length, bytes);
  return file;
};

/* ---- the function ---- */
const me = '11111111-1111-4111-8111-111111111111';
const character = '22222222-2222-4222-8222-222222222222';
const frames = { square: { x: 0, y: 0, w: 1, h: 0.5 }, portrait: { x: 0, y: 0, w: 0.5, h: 1 } };

function world(written: unknown = { profile: { saved: true }, replaced: [] }) {
  const log: string[] = [];
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const stored = new Map<string, { bytes: Uint8Array; type: string }>();
  const removed: string[] = [];
  const db: Db = {
    rpc: async <T>(fn: string, args: Record<string, unknown>) => {
      log.push(fn);
      calls.push({ fn, args });
      if (fn === 'whoami') return me as T;
      if (written instanceof Error) throw written;
      return written as T;
    },
  };
  const storage: Storage = {
    put: async (name, bytes, type) => { log.push(`put ${name}`); stored.set(name, { bytes, type }); },
    remove: async (names) => { removed.push(...names); },
  };
  let named = 0;
  const newName = () => `k${++named}.webp`;
  const send = (request: AvatarRequest) => runAvatar({ player: db, service: db }, storage, request, newName);
  return { send, log, calls, stored, removed, named: () => named, written: () => calls.find((c) => c.fn === 'set_avatar')!.args };
}

const square = still(256, 256);
const portrait = still(256, 384);
const movingSquare = movingFile(192, 192);
const movingPortrait = movingFile(256, 384);
const request = (over: Partial<AvatarRequest> = {}): AvatarRequest => ({ character, frames, square, portrait, moving: { square: movingSquare, portrait: movingPortrait }, ...over });
const recrop = (over: Partial<AvatarRequest> = {}): AvatarRequest => request({ frames: { square: frames.square, portrait: null }, portrait: null, moving: { square: movingSquare, portrait: null }, ...over });
const TODAY = ['who', 'through', 'square', 'portrait', 'square_frame', 'portrait_frame', 'portrait_tallness'].sort();

test('3. readWebp still refuses an animated file [holds]', () => {
  assert.deepEqual(readWebp(movingSquare), { ok: false, why: 'is animated' });
});

test('4. with no moving files, absent or null, the avatar is today\'s, with today\'s names and calls [holds]', async () => {
  for (const moving of [undefined, null]) {
    const w = world();
    const out = await w.send({ character, frames, square, portrait, ...(moving === null ? { moving } : {}) });
    assert.equal(out.status, 200);
    assert.deepEqual(w.log, ['whoami', 'put k1.webp', 'put k2.webp', 'set_avatar']);
    assert.deepEqual([w.written()['square'], w.written()['portrait']], ['k1.webp', 'k2.webp']);
    assert.deepEqual(Object.keys(w.written()).sort(), TODAY);
  }
});

test('5. a new portrait stores both pairs, each under one name, before set_avatar, which is given the stills\' names alone', async () => {
  const w = world();
  const out = await w.send(request());
  assert.deepEqual(out, { status: 200, body: { saved: true } });
  assert.deepEqual([...w.stored.keys()].sort(), ['k1.moves.webp', 'k1.moving.webp', 'k2.moves.webp', 'k2.moving.webp']);
  assert.deepEqual(w.stored.get('k1.moves.webp'), { bytes: square, type: 'image/webp' });
  assert.deepEqual(w.stored.get('k1.moving.webp'), { bytes: movingSquare, type: 'image/webp' });
  assert.deepEqual(w.stored.get('k2.moves.webp'), { bytes: portrait, type: 'image/webp' });
  assert.deepEqual(w.stored.get('k2.moving.webp'), { bytes: movingPortrait, type: 'image/webp' });
  assert.equal(w.named(), 2, 'newName is called once for each pair');
  assert.equal(w.log.at(-1), 'set_avatar', 'every file is stored first');
  assert.deepEqual([w.written()['square'], w.written()['portrait']], ['k1.moves.webp', 'k2.moves.webp']);
  assert.deepEqual(Object.keys(w.written()).sort(), TODAY, 'no new argument');
  assert.deepEqual(w.removed, []);
});

test('6. a recrop stores the moving square alone beside the still', async () => {
  const w = world();
  assert.equal((await w.send(recrop())).status, 200);
  assert.deepEqual([...w.stored.keys()].sort(), ['k1.moves.webp', 'k1.moving.webp']);
  assert.deepEqual(w.stored.get('k1.moving.webp')!.bytes, movingSquare);
  assert.deepEqual([w.written()['square'], w.written()['portrait']], ['k1.moves.webp', null]);
});

const both = (sq: Uint8Array, po: Uint8Array | null) => ({ square: sq, portrait: po });
/** [what, the request, the field the refusal names]. */
const REFUSED: readonly (readonly [string, AvatarRequest, 'movingSquare' | 'movingPortrait'])[] = [
  ['a moving square readMoving refuses', request({ moving: both(still(192, 192), movingPortrait) }), 'movingSquare'],
  ['a moving portrait readMoving refuses', request({ moving: both(movingSquare, still(256, 384)) }), 'movingPortrait'],
  ['a square 190 wide', request({ moving: both(movingFile(190, 192), movingPortrait) }), 'movingSquare'],
  ['a square 194 tall', request({ moving: both(movingFile(192, 194), movingPortrait) }), 'movingSquare'],
  ['a square over 200,000 bytes', request({ moving: both(movingOfBytes(192, 192, 200_002), movingPortrait) }), 'movingSquare'],
  ['a portrait 254 wide', request({ moving: both(movingSquare, movingFile(254, 381)) }), 'movingPortrait'],
  ['a portrait 322 wide', request({ moving: both(movingSquare, movingFile(322, 483)) }), 'movingPortrait'],
  /* The still is the nearest shape the bounds allow, within 0.01, so only the bound refuses. */
  ['a portrait wider than tall', request({ portrait: still(256, 256), moving: both(movingSquare, movingFile(256, 254)) }), 'movingPortrait'],
  ['a portrait over twice as tall', request({ portrait: still(256, 512), moving: both(movingSquare, movingFile(256, 514)) }), 'movingPortrait'],
  ['a portrait over 400,000 bytes', request({ moving: both(movingSquare, movingOfBytes(256, 384, 400_002)) }), 'movingPortrait'],
  ['a portrait of another shape than the still', request({ moving: both(movingSquare, movingFile(256, 390)) }), 'movingPortrait'],
  ['a new portrait with no moving portrait', request({ moving: both(movingSquare, null) }), 'movingPortrait'],
  ['a new portrait with no moving square', request({ moving: { portrait: movingPortrait } as never }), 'movingSquare'],
  ['a recrop with a moving portrait', recrop({ moving: both(movingSquare, movingPortrait) }), 'movingPortrait'],
];

test('7. a moving file that will not do is a 400 naming it, with nothing stored and nobody asked who they are', async () => {
  /* The bounds themselves are taken. */
  for (const [what, good] of [
    ['both at their byte limits', request({ moving: both(movingOfBytes(192, 192, 200_000), movingOfBytes(256, 384, 400_000)) })],
    ['a portrait 320 wide', request({ moving: both(movingSquare, movingFile(320, 480)) })],
    ['a portrait as tall as wide', request({ portrait: still(256, 256), moving: both(movingSquare, movingFile(256, 256)) })],
    ['a portrait twice as tall', request({ portrait: still(256, 512), moving: both(movingSquare, movingFile(256, 512)) })],
    ['a shape within 0.01 of the still\'s', request({ moving: both(movingSquare, movingFile(256, 386)) })],
  ] as const) {
    const w = world();
    assert.equal((await w.send(good)).status, 200, what);
    assert.equal(w.stored.size, 4, what);
  }
  for (const [what, bad, field] of REFUSED) {
    const w = world();
    const out = await w.send(bad);
    assert.equal(out.status, 400, what);
    assert.equal((out.body as { field: string }).field, field, what);
    assert.deepEqual(w.log, [], `${what}: nothing stored, no whoami`);
  }
});

test('8. what set_avatar replaced is removed with the file beside it', async () => {
  const w = world({ profile: {}, replaced: ['a.moves.webp', 'b.webp'] });
  assert.equal((await w.send(request())).status, 200);
  assert.deepEqual([...w.removed].sort(), ['a.moves.webp', 'a.moving.webp', 'b.webp']);
});

const FOUR = ['k1.moves.webp', 'k1.moving.webp', 'k2.moves.webp', 'k2.moving.webp'];

test('8. a refusal by set_avatar removes every file just stored, and a lost answer removes none', async () => {
  const refusal = world(new DatabaseError('set_avatar: no', 'P0001', 400, 'no', 'kayfabb.refusal'));
  assert.equal((await refusal.send(request())).status, 400);
  assert.deepEqual([...refusal.removed].sort(), FOUR);

  const lost = world(new TransportError('set_avatar: no answer'));
  assert.equal((await lost.send(request())).status, 503);
  assert.deepEqual([...lost.stored.keys()].sort(), FOUR);
  assert.deepEqual(lost.removed, []);
});
