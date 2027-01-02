/** The job's bounds and failures the acceptance tests leave out. The database, the models and the fetch are fakes. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RUN, runPictures } from './core.ts';
import type { PicturesDeps } from './core.ts';
import { DatabaseError } from '../_shared/rpc.ts';
import type { Db } from '../_shared/rpc.ts';
import { LedgerWriteFailed, NotSent } from '../_shared/models/index.ts';
import { SENT } from '../_shared/pictures/look.ts';
import type { ChatRequest, Models } from '../../../engine/system/model.ts';
import { testInstance } from '../../../engine/rules/test-instance.ts';

const jpeg = (size = 0): Uint8Array => {
  const head = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x10, 0x00, 0x10, 0x01, 0x01, 0x11, 0x00, 0xff, 0xd9];
  const bytes = new Uint8Array(Math.max(head.length, size));
  bytes.set(head);
  return bytes;
};

/** A GIF of `frames` full frames of one color, 100 ms each (as the acceptance test builds it). */
function gif(width: number, height: number, frames: number): Uint8Array {
  const data: number[] = [];
  let held = 0;
  let bits = 0;
  let wide = 3;
  let next = 6;
  const put = (code: number) => {
    held |= code << bits;
    bits += wide;
    while (bits >= 8) { data.push(held & 255); held >>= 8; bits -= 8; }
  };
  put(4);
  for (let left = width * height, run = 1; left > 0; run++) {
    const length = Math.min(run, left);
    put(length === 1 ? 0 : length + 4);
    left -= length;
    if (run > 1) next++;
    if (next === 1 << wide && wide < 12) wide++;
  }
  put(5);
  if (bits) data.push(held & 255);
  const image: number[] = [0x21, 0xf9, 4, 4, 10, 0, 0, 0, 0x2c, 0, 0, 0, 0, width & 255, width >> 8, height & 255, height >> 8, 0, 2];
  for (let at = 0; at < data.length; at += 255) {
    const block = data.slice(at, at + 255);
    image.push(block.length, ...block);
  }
  image.push(0);
  const head = Buffer.from([...Buffer.from('GIF89a'), width & 255, width >> 8, height & 255, height >> 8, 0x80, 0, 0, 255, 0, 0, 0, 0, 255]);
  const one = Buffer.from(image);
  return new Uint8Array(Buffer.concat([head, ...Array.from({ length: frames }, () => one), Buffer.from([0x3b])]));
}

const a = 'https://i.example.com/a';
const b = 'https://i.example.com/b';

function world(o: { files?: Record<string, Uint8Array>; model?: () => never; refuse?: string; room?: () => boolean; due?: string[] } = {}) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const asked: ChatRequest[] = [];
  const due = [...(o.due ?? [a, b])];
  const db: Db = {
    async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
      calls.push({ fn, args });
      if (fn === o.refuse) throw new DatabaseError(`${fn}: refused`, '22P05', 400);
      if (fn === 'pictures_asked') return [{ n: 1, post: 'p', by: 'c', body: `[img]${a}[/img]` }] as T;
      if (fn === 'picture_claim') { const address = due.shift(); return (address === undefined ? null : { address }) as T; }
      return (fn === 'picture_same' ? false : null) as T;
    },
  };
  const models: Models = {
    async chat(request) {
      asked.push(request);
      o.model?.();
      return { value: { description: 'A hat.', motion: '', words: '' }, usage: {}, provider: 'fake', model: 'fake', trims: [], retries: 0, costMicrodollars: 0 };
    },
    async complete() { throw new Error('no completion is asked'); },
  };
  const deps: PicturesDeps = {
    db, models, room: o.room, now: () => 0, about: undefined, settings: { ...testInstance.settings, systemEnabled: true },
    fetch: (async (input: unknown) => new Response((o.files?.[String(input)] ?? jpeg()) as unknown as ConstructorParameters<typeof Response>[0])) as typeof fetch,
  };
  const of = (fn: string) => calls.filter((c) => c.fn === fn).map((c) => c.args);
  return { deps, of, asked };
}

test('a run never decodes more than LOOK.decoded in all: the next picture is given what is left', async () => {
  assert.deepEqual(RUN, { asks: 50, pictures: 5, work: 10_000_000, ms: 90_000 });
  // 4 frames of a million pixels is some 8 million of work, under RUN.work; the next is given the 42 million left, not 50: 10 of its frames.
  const w = world({ files: { [a]: gif(1000, 1000, 4), [b]: gif(2000, 2000, 15) } });
  await runPictures(w.deps);
  assert.equal(w.asked.length, 2);
  assert.match(w.asked[1]!.messages[0]!.content, /1\.0 seconds/);
});

test('pictures of more than SENT bytes in all are not sent: failed for their size, never to be tried again', async () => {
  const w = world({ files: { [a]: jpeg(SENT + 1) }, due: [a] });
  const out = await runPictures(w.deps);
  assert.equal(w.asked.length, 0);
  assert.deepEqual(w.of('picture_failed'), [{ address: a, why: 'size', again: false }]);
  assert.equal(out.failed, 1);
});

test('the bytes sent count toward a run\'s work too, so it never holds five of the largest files', async () => {
  const files = Object.fromEntries([a, b].map((at) => [at, jpeg(6_000_000)]));
  const w = world({ files, due: [a, b, 'https://i.example.com/c'] });
  await runPictures(w.deps);
  assert.equal(w.asked.length, 2);
  assert.equal(w.of('picture_claim').length, 2);
});

test('the bytes opened count too, where little of them is sent: a large file costs its reading', async () => {
  const c = 'https://i.example.com/c';
  // A moving picture of two small frames, and six million bytes after its end.
  const padded = new Uint8Array(6_000_000);
  padded.set(gif(300, 300, 2));
  const w = world({ files: { [a]: padded, [b]: padded, [c]: padded }, due: [a, b, c] });
  await runPictures(w.deps);
  assert.ok(w.asked[0]!.messages[0]!.images!.every((p) => p.type === 'image/png'));
  assert.equal(w.asked.length, 2);
});

test('a model call there is no time to make is no failure: the picture waits and the run ends', async () => {
  const w = world({ model: () => { throw new NotSent(); } });
  const out = await runPictures(w.deps);
  assert.equal(w.of('picture_failed').length, 0);
  assert.equal(w.of('picture_claim').length, 1);
  assert.equal(out.failed, 0);
});

test('with no room for a model call nothing is claimed, and the asks are still read', async () => {
  const w = world({ room: () => false });
  await runPictures(w.deps);
  assert.equal(w.of('picture_claim').length, 0);
  assert.equal(w.of('pictures_read').length, 1);
});

test('a ledger that cannot be written ends the run, and so does a database that refuses', async () => {
  const ledger = world({ model: () => { throw new LedgerWriteFailed('no row'); } });
  await assert.rejects(runPictures(ledger.deps), LedgerWriteFailed);
  assert.equal(ledger.of('picture_failed').length, 0);
  assert.equal(ledger.of('picture_claim').length, 1);
  const refused = world({ refuse: 'picture_described' });
  await assert.rejects(runPictures(refused.deps), DatabaseError);
  assert.equal(refused.of('picture_claim').length, 1);
});

test('a picture with a side too long for the provider is failed once for its size, and nothing is asked', async () => {
  const high = jpeg();
  high.set([0x23, 0x28], 25);
  const w = world({ files: { [a]: high }, due: [a] });
  const out = await runPictures(w.deps);
  assert.equal(w.asked.length, 0);
  assert.deepEqual(w.of('picture_failed'), [{ address: a, why: 'size', again: false }]);
  assert.equal(out.failed, 1);
});
