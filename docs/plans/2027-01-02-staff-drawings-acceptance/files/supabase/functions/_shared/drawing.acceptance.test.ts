/** Acceptance for Task 6 of docs/plans/2027-01-02-staff-drawings-plan.md: draw, look, fix, describe. The database, the models and the storage are fakes. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dropDrawing, drawPicture, type DrawingJob } from './drawing.ts';
import { DatabaseError } from './rpc.ts';
import { LedgerWriteFailed } from './models/index.ts';
import { decodePng } from './pictures/png.ts';
import { canvasGuide, paint, type Sprites } from '../../../engine/system/canvas.ts';
import { drawingTail } from '../../../engine/system/drawing.ts';

const sprites: Sprites = {
  ready: [
    { name: 'ball', colors: { a: '#0000ff' }, rows: ['a'], about: 'a blue ball', credit: 'Ball by Bo' },
    { name: 'cube', colors: { a: '#000000' }, rows: ['a'], about: 'a cube', credit: 'Ball by Bo' },
    { name: 'plain', colors: { a: '#000000' }, rows: ['a'], about: 'a plain one' },
    { name: 'idle', colors: { a: '#000000' }, rows: ['a'], about: 'an unused one', credit: 'Idle by Ida' },
  ],
  own: [{ name: 'hat', colors: { a: '#ff0000' }, rows: ['a'] }, { name: 'shoe', colors: { a: '#ff0000' }, rows: ['a'] }],
};
const FIRST = 'bg #0f0\nrect 10 10 20 20 #f00\nwobble 1 2 3\nput ball 40 40 4';
const SECOND = 'bg #00f\nput hat 5 5 8\nput ball 50 50 8\nput cube 70 70 8\nput plain 90 90 8\nsplat';
const ASK = { shows: 'A hat on a hill.', caption: 'My best hat' };
const SEEN = 'A red square on blue.';
const described = { description: SEEN, motion: 'Still.', words: 'None.' };

type Chat = { duty: string; tier: string; staff?: string; system: string; messages: { role: string; content: string }[]; schema: { properties?: Record<string, unknown> } };
type Image = { type: string; base64: string };
const imagesOf = (c: Chat) => c.messages.flatMap((m) => (m as { images?: readonly Image[] }).images ?? []);
const textOf = (c: Chat) => [c.system, ...c.messages.map((m) => m.content)].join('\n');

interface World {
  claim?: string | null;
  /** What each chat call answers, in order: a value, or an Error to throw. */
  answers?: unknown[];
  putFails?: boolean;
  keepRefused?: boolean;
  removeFails?: boolean;
  words?: string;
  ask?: { shows: string; caption: string };
}

function world(w: World = {}) {
  const log: string[] = [];
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const chats: Chat[] = [];
  const puts: { name: string; bytes: Uint8Array; type: string }[] = [];
  const removed: string[] = [];
  const answers = [...(w.answers ?? [{ drawing: FIRST }, { drawing: SECOND }, described])];
  const job: DrawingJob = {
    db: {
      async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
        log.push(fn);
        calls.push({ fn, args });
        if (fn === 'claim_drawing') return (w.claim === undefined ? 'd1' : w.claim) as T;
        if (fn === 'keep_drawing') {
          if (w.keepRefused) throw new DatabaseError('keep_drawing: no', '23514', 400, 'no');
          return null as T;
        }
        if (fn === 'fail_drawing') return null as T;
        throw new Error(`the fake database has no ${fn}`);
      },
    },
    models: {
      async chat(r: any) {
        log.push('chat');
        chats.push(r);
        assert.ok(answers.length > 0, 'a chat call too many');
        const value = answers.shift();
        if (value instanceof Error) throw value;
        return { value, usage: {}, provider: 'fake', model: 'fake', trims: [], retries: 0, costMicrodollars: 0 } as any;
      },
      async complete() { throw new Error('a drawing is never a completion'); },
    },
    studio: {
      storage: {
        async put(name, bytes, type) {
          log.push('put');
          if (w.putFails) throw new Error('storage is down');
          puts.push({ name, bytes, type });
        },
        async remove(names) {
          log.push('remove');
          if (w.removeFails) throw new Error('storage is down');
          removed.push(...names);
        },
      },
      file: () => 'new-1.png',
    },
    persona: { key: 'inkwell', name: 'Inkwell Imp', draws: 'wax crayon maps of sewers' },
    sprites,
    ask: w.ask ?? ASK,
    words: w.words ?? 'I made this for the thread.',
  };
  return { job, log, calls, chats, puts, removed, of: (fn: string) => calls.filter((c) => c.fn === fn).map((c) => c.args) };
}

/** The PNG is this drawing, each of its pixels a square of `by`. */
async function isDrawing(png: Uint8Array, source: string, by: number): Promise<void> {
  const picture = await decodePng(png);
  assert.ok(picture, 'not a PNG');
  assert.deepEqual([picture.width, picture.height], [256 * by, 224 * by]);
  const { rgba } = paint(source, sprites);
  for (let y = 0; y < picture.height; y++) {
    for (let x = 0; x < picture.width; x++) {
      const from = (Math.floor(y / by) * 256 + Math.floor(x / by)) * 4;
      const at = (y * picture.width + x) * 4;
      for (let c = 0; c < 3; c++) if (picture.rgba[at + c] !== rgba[from + c]) assert.fail(`the picture differs at ${x},${y}`);
    }
  }
}
const decoded = (i: Image) => new Uint8Array(Buffer.from(i.base64, 'base64'));

test('3. the place is claimed first, and with none nothing else happens', async () => {
  const w = world({ claim: null });
  const out = await drawPicture(w.job);
  assert.equal(out.drew, false);
  assert.deepEqual(w.calls, [{ fn: 'claim_drawing', args: { staff_key: 'inkwell' } }]);
  assert.deepEqual(w.log, ['claim_drawing']);
});

test('4. three chat calls for the persona with duty drawing, two light and one steady', async () => {
  const w = world();
  await drawPicture(w.job);
  assert.equal(w.log[0], 'claim_drawing');
  assert.deepEqual(w.chats.map((c) => [c.duty, c.tier, c.staff]), [['drawing', 'light', 'inkwell'], ['drawing', 'light', 'inkwell'], ['drawing', 'steady', 'inkwell']]);
  for (const c of w.chats.slice(0, 2)) assert.ok(c.schema.properties?.['drawing'], 'the answer is { drawing }');
});

test('5. the first call has the persona, the ask, the words and the guide, and no image', async () => {
  const w = world();
  await drawPicture(w.job);
  const first = w.chats[0]!;
  for (const part of ['Inkwell Imp', 'wax crayon maps of sewers', ASK.shows, ASK.caption, 'I made this for the thread.', canvasGuide(sprites)]) assert.ok(textOf(first).includes(part), part);
  assert.deepEqual(imagesOf(first), []);
});

test('5. the second call sees the first drawing at twice its size, its commands and every skipped line', async () => {
  const w = world({ answers: [{ drawing: `${FIRST}\nsquiggle 9` }, { drawing: SECOND }, described] });
  await drawPicture(w.job);
  const second = w.chats[1]!;
  const images = imagesOf(second);
  assert.deepEqual(images.map((i) => i.type), ['image/png']);
  await isDrawing(decoded(images[0]!), `${FIRST}\nsquiggle 9`, 2);
  for (const line of ['rect 10 10 20 20 #f00', 'put ball 40 40 4', 'wobble 1 2 3', 'squiggle 9']) assert.ok(textOf(second).includes(line), line);
});

test('5, 6. the third call sees the finished picture, which is the second drawing', async () => {
  const w = world();
  await drawPicture(w.job);
  const images = imagesOf(w.chats[2]!);
  assert.equal(images.length, 1);
  await isDrawing(decoded(images[0]!), SECOND, 2);
});

const keepsFirst: [string, unknown][] = [
  ['the second call throws', new Error('the model is down')], ['the second answer holds no drawing', {}], ['the second drawing is not text', { drawing: 7 }],
  ['the second paints nothing', { drawing: 'bg #f00\nnonsense' }],
];
for (const [what, second] of keepsFirst) {
  test(`6. where ${what}, the finished picture is the first`, async () => {
    const w = world({ answers: [{ drawing: FIRST }, second, described] });
    const out = await drawPicture(w.job);
    assert.equal(out.drew, true);
    await isDrawing(w.puts[0]!.bytes, FIRST, 2);
    assert.equal(w.of('keep_drawing')[0]!['source'], FIRST);
    await isDrawing(decoded(imagesOf(w.chats[2]!)[0]!), FIRST, 2);
  });
}

const noFirst: [string, unknown][] = [
  ['the first call throws', new Error('the model is down')], ['the first drawing paints nothing', { drawing: 'bg #f00\nnonsense' }], ['the first answer holds no drawing', {}],
];
for (const [what, first] of noFirst) {
  test(`7. where ${what}, the drawing is failed and nothing else is made`, async () => {
    const w = world({ answers: [first] });
    const out = await drawPicture(w.job);
    assert.ok(!out.drew && out.why.trim() !== '');
    assert.deepEqual(w.of('fail_drawing'), [{ drawing: 'd1', why: out.why }]);
    assert.equal(w.chats.length, 1);
    assert.deepEqual(w.log, ['claim_drawing', 'chat', 'fail_drawing']);
  });
}

const noWords: [string, unknown][] = [['throws', new Error('the model is down')], ['gives none', {}], ['gives a blank one', { description: '  ', motion: '', words: '' }]];
for (const [what, third] of noWords) {
  test(`8. where the third call ${what}, what it shows is what was asked`, async () => {
    const w = world({ answers: [{ drawing: FIRST }, { drawing: SECOND }, third] });
    const out = await drawPicture(w.job);
    assert.ok(out.drew);
    assert.equal(w.of('keep_drawing')[0]!['shows'], ASK.shows);
    assert.ok(out.tail.startsWith(`[img=${ASK.shows}]drawing:new-1.png[/img]`), out.tail);
  });
}

test('9. the finished picture is stored once as a PNG, then kept', async () => {
  const w = world();
  await drawPicture(w.job);
  assert.deepEqual(w.puts.map((p) => [p.name, p.type]), [['new-1.png', 'image/png']]);
  await isDrawing(w.puts[0]!.bytes, SECOND, 2);
  assert.ok(w.log.indexOf('put') < w.log.indexOf('keep_drawing'), w.log.join());
  const [kept] = w.of('keep_drawing');
  assert.deepEqual(Object.keys(kept!).sort(), ['drawing', 'file', 'shows', 'skipped', 'source', 'sprites']);
  assert.deepEqual([kept!['drawing'], kept!['file'], kept!['shows'], kept!['source'], kept!['skipped']], ['d1', 'new-1.png', SEEN, SECOND, 1]);
  assert.deepEqual((kept!['sprites'] as { name: string }[]).map((s) => s.name), ['hat']);
});

test('9. the source is cut to 20,000 characters', async () => {
  const long = Array<string>(150).fill(`rect 1 1 5 5 #f00${' '.repeat(200)}x`).concat('rect 1 1 5 5 #f00').join('\n');
  const w = world({ answers: [{ drawing: FIRST }, { drawing: `rect 2 2 9 9 #000\n${long}` }, described] });
  await drawPicture(w.job);
  const source = String(w.of('keep_drawing')[0]?.['source']);
  assert.ok(source.length <= 20_000 && source.length > 19_000 && source.startsWith('rect 2 2 9 9 #000\n'), `${source.length}`);
});

test('10. where storing throws, the drawing is failed and not kept', async () => {
  const w = world({ putFails: true });
  const out = await drawPicture(w.job);
  assert.equal(out.drew, false);
  assert.equal(w.of('fail_drawing')[0]?.['drawing'], 'd1');
  assert.deepEqual(w.of('keep_drawing'), []);
});

test('10. where keeping is refused, the file is removed too', async () => {
  const w = world({ keepRefused: true });
  const out = await drawPicture(w.job);
  assert.equal(out.drew, false);
  assert.equal(w.of('fail_drawing')[0]?.['drawing'], 'd1');
  assert.deepEqual(w.removed, ['new-1.png']);
});

test('11. the tail is the file, what it shows, the caption and the credits of the ready-made sprites placed', async () => {
  const w = world();
  const out = await drawPicture(w.job);
  assert.ok(out.drew);
  assert.deepEqual([out.id, out.file], ['d1', 'new-1.png']);
  assert.equal(out.tail, drawingTail({ file: 'new-1.png', shows: SEEN, caption: ASK.caption, credits: ['Ball by Bo'] }));
});

for (const call of [1, 2, 3]) {
  test(`12. a call ${call} whose ledger row cannot be written throws on`, async () => {
    const answers: unknown[] = [{ drawing: FIRST }, { drawing: SECOND }, described];
    answers[call - 1] = new LedgerWriteFailed('the ledger is down');
    const w = world({ answers });
    await assert.rejects(drawPicture(w.job), LedgerWriteFailed);
    assert.equal(w.chats.length, call);
  });
}

test('13. dropping a drawing fails it, then removes its file', async () => {
  const w = world();
  await dropDrawing(w.job, { id: 'd7', file: 'gone.png' }, 'the post was not written');
  assert.deepEqual(w.of('fail_drawing'), [{ drawing: 'd7', why: 'the post was not written' }]);
  assert.deepEqual(w.removed, ['gone.png']);
  assert.deepEqual(w.log, ['fail_drawing', 'remove']);
});

test('13. a storage that fails does not make dropping throw', async () => {
  const w = world({ removeFails: true });
  await dropDrawing(w.job, { id: 'd7', file: 'gone.png' }, 'why');
  assert.equal(w.of('fail_drawing').length, 1);
});
