/**
 * Acceptance for Task 3 of docs/plans/2027-01-01-picture-descriptions-plan.md: the job. The database, the models and the fetch are fakes; nothing is
 * opened and no model is called.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { runPictures } from './core.ts';
import { TransportError } from '../_shared/rpc.ts';
import type { Db } from '../_shared/rpc.ts';
import type { ChatRequest, Models } from '../../../engine/system/model.ts';
import { testInstance } from '../../../engine/rules/test-instance.ts';

/** A JPEG's header for a picture 16 by 16: a still JPEG is sent as it is. */
const jpeg = (tail = 0): Uint8Array => new Uint8Array([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
  0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x10, 0x00, 0x10, 0x01, 0x01, 0x11, 0x00, 0xff, 0xd9, tail,
]);
const hashOf = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

/** A GIF of `frames` full frames of one color, 100 ms each. Each code stands for a run one longer than the last, so a large frame is a few kilobytes. */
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

type Call = { fn: string; args: Record<string, unknown> };
interface World {
  asks?: { n: number; post: string; by: string; body: string | null }[];
  /** What picture_claim gives, one a call, then null. */
  due?: string[];
  /** What each address answers: a file, or a status. */
  files?: Record<string, Uint8Array | number>;
  /** The addresses picture_same answers true for. */
  seen?: string[];
  /** What the model does, one a call; the last goes on. */
  model?: (() => unknown)[];
  /** The function at which the database stops answering. */
  down?: string;
  settings?: Partial<typeof testInstance.settings>;
  /** The run's clock, where a case moves it. */
  clock?: { now: number };
}

const answer = { description: 'A red hat.', motion: '', words: '' };

async function run(world: World) {
  const calls: Call[] = [];
  const opened: string[] = [];
  const asked: ChatRequest[] = [];
  const due = [...(world.due ?? [])];
  const clock = world.clock ?? { now: 1_000_000 };
  const db: Db = {
    async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
      calls.push({ fn, args });
      if (fn === world.down) throw new TransportError(`${fn}: no answer`);
      if (fn === 'pictures_asked') return (world.asks ?? []) as T;
      if (fn === 'picture_claim') {
        const address = due.shift();
        return (address === undefined ? null : { address }) as T;
      }
      if (fn === 'picture_same') return (world.seen ?? []).includes(args.address as string) as T;
      return null as T;
    },
  };
  const models: Models = {
    async chat(request) {
      asked.push(request);
      const does = world.model?.[Math.min(asked.length - 1, world.model.length - 1)];
      const value = does ? does() : answer;
      return { value, usage: {}, provider: 'fake', model: 'fake', trims: [], retries: 0, costMicrodollars: 0 };
    },
    async complete() { throw new Error('no completion is asked'); },
  };
  const fake = (async (input: unknown) => {
    const address = String(input);
    opened.push(address);
    const file = world.files?.[address] ?? jpeg();
    return typeof file === 'number' ? new Response(null, { status: file }) : new Response(file as unknown as ConstructorParameters<typeof Response>[0], { status: 200 });
  }) as typeof fetch;
  const settings = { ...testInstance.settings, systemEnabled: true, ...world.settings };
  const deps = { db, models, fetch: fake, now: () => clock.now, settings, about: 'Sprites are common here.' };
  let outcome: Awaited<ReturnType<typeof runPictures>> | undefined;
  try {
    outcome = await runPictures(deps);
  } catch (e) {
    if (!world.down) throw e;
  }
  const of = (fn: string) => calls.filter((c) => c.fn === fn).map((c) => c.args);
  return { outcome, calls, of, opened, asked };
}

const a = 'https://i.example.com/a.jpg';
const b = 'https://i.example.com/b.jpg';

test('16. with The System off the run says so and touches nothing', async () => {
  const r = await run({ settings: { systemEnabled: false }, asks: [{ n: 1, post: 'p1', by: 'c1', body: `[img]${a}[/img]` }], due: [a] });
  assert.deepEqual(r.outcome, { status: 'off', read: 0, described: 0, same: 0, failed: 0 });
  assert.equal(r.calls.length + r.opened.length + r.asked.length, 0);
});

test('17. it reads up to 50 asks and gives each post\'s https pictures once, and none for a null body', async () => {
  const body = `[img]${a}[/img] [img]http://i.example.com/plain.jpg[/img] [code][img]https://i.example.com/code.jpg[/img][/code] [quote][img]${b}[/img][/quote] [img]${a}[/img]`;
  const r = await run({ asks: [{ n: 7, post: 'p7', by: 'c1', body }, { n: 6, post: 'p6', by: 'c2', body: null }] });
  assert.deepEqual(r.of('pictures_asked'), [{ most: 50 }]);
  assert.deepEqual(r.of('pictures_read'), [
    { n: 7, post: 'p7', by_character: 'c1', addresses: [a, b] },
    { n: 6, post: 'p6', by_character: 'c2', addresses: [] },
  ]);
});

test('18. a claimed picture is opened, shown to the model and kept', async () => {
  const r = await run({ due: [a], model: [() => ({ description: '  A red   hat. ', words: 'GO' })] });
  assert.deepEqual(r.opened, [a]);
  assert.equal(r.asked.length, 1);
  assert.equal(r.asked[0]!.duty as string, 'picture');
  assert.ok(r.asked[0]!.system.includes('Sprites are common here.'));
  assert.deepEqual((r.asked[0]!.messages[0] as { images?: unknown }).images, [{ type: 'image/jpeg', base64: Buffer.from(jpeg()).toString('base64') }]);
  const kept = r.of('picture_described');
  assert.equal(kept.length, 1);
  const { frames: _frames, ...rest } = kept[0]!;
  assert.deepEqual(rest, { address: a, hash: hashOf(jpeg()), description: 'A red hat.', motion: '', words: 'GO' });
  assert.equal(r.outcome?.described, 1);
  assert.equal(r.outcome?.failed, 0);
  assert.notEqual(r.outcome?.status, 'off');
});

test('18. a moving picture is kept with its count of frames', async () => {
  const r = await run({ due: [a], files: { [a]: gif(16, 8, 3) } });
  assert.equal((r.asked[0]?.messages[0] as { images?: unknown[] } | undefined)?.images?.length, 3);
  assert.equal(r.of('picture_described')[0]?.frames, 3);
});

const six = Array.from({ length: 7 }, (_, i) => `https://i.example.com/${i}.jpg`);

test('18. five are done and no sixth is claimed', async () => {
  const r = await run({ due: six });
  assert.equal(r.of('picture_described').length, 5);
  assert.equal(r.of('picture_claim').length, 5);
});

test('18. after 90 seconds no other is claimed', async () => {
  const clock = { now: 0 };
  const r = await run({ due: six, clock, model: [() => { clock.now += 100_000; return answer; }] });
  assert.equal(r.of('picture_claim').length, 1);
});

test('18. after 30,000,000 decoded pixels no other is claimed', async () => {
  const big = gif(2000, 2000, 8);
  const r = await run({ due: [a, b], files: { [a]: big, [b]: big } });
  assert.equal(r.of('picture_described').length, 1);
  assert.equal(r.of('picture_claim').length, 1);
});

test('19. a file seen before is the same, with no model call', async () => {
  const r = await run({ due: [a, b], seen: [a] });
  assert.deepEqual(r.of('picture_same'), [{ address: a, hash: hashOf(jpeg()) }, { address: b, hash: hashOf(jpeg()) }]);
  assert.equal(r.asked.length, 1);
  assert.deepEqual(r.of('picture_described').map((k) => k.address), [b]);
  assert.equal(r.outcome?.same, 1);
  assert.equal(r.outcome?.described, 1);
});

test('19. one that cannot be opened is failed with why, and whether again', async () => {
  const r = await run({ due: [a, b], files: { [a]: 404, [b]: 500 } });
  assert.deepEqual(r.of('picture_failed'), [{ address: a, why: 'gone', again: false }, { address: b, why: 'network', again: true }]);
  assert.equal(r.asked.length, 0);
  assert.equal(r.outcome?.failed, 2);
});

test('19. a refused answer and a model that throws are failed to be tried again, and the run goes on', async () => {
  const c = 'https://i.example.com/c.jpg';
  const r = await run({ due: [a, b, c], model: [() => ({ description: '' }), () => { throw new Error('the model is down'); }, () => answer] });
  assert.deepEqual(r.of('picture_failed'), [{ address: a, why: 'answer', again: true }, { address: b, why: 'model', again: true }]);
  assert.deepEqual(r.of('picture_described').map((k) => k.address), [c]);
  assert.equal(r.outcome?.failed, 2);
  assert.equal(r.outcome?.described, 1);
});

test('19. a database that cannot be reached ends the run', async () => {
  const r = await run({ due: [a, b], down: 'picture_described' });
  assert.equal(r.of('picture_claim').length, 1);
  assert.equal(r.asked.length, 1);
  assert.equal(r.of('picture_failed').length, 0);
});

test('20. no address and no description is logged', async (t) => {
  const lines: string[] = [];
  const real = { log: console.log, info: console.info, warn: console.warn, error: console.error, debug: console.debug };
  const keep = (...parts: unknown[]) => { lines.push(parts.map((p) => (p instanceof Error ? `${p.message} ${p.stack}` : JSON.stringify(p))).join(' ')); };
  Object.assign(console, { log: keep, info: keep, warn: keep, error: keep, debug: keep });
  t.after(() => Object.assign(console, real));
  const r = await run({
    asks: [{ n: 1, post: 'p1', by: 'c1', body: `[img]${a}[/img]` }],
    due: [a, b, 'https://i.example.com/c.jpg'],
    files: { [b]: 500 },
    model: [() => answer, () => { throw new Error('the model is down'); }],
  });
  Object.assign(console, real);
  assert.equal(r.of('picture_described').length, 1);
  assert.doesNotMatch(lines.join('\n'), /i\.example\.com|A red hat/);
});
