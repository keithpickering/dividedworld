/**
 * Tests for Divided World's sound levels (docs/plans/2026-11-12-laugh-track-band-plan.md, Task 2): the gain worked out
 * from the manifest, and the manifest and the slots naming the same files.
 *
 * `sounds.ts` imports each file as `?url`, which Vite resolves and Node does not; a loader hook registered here
 * answers those imports with the file's name, as Vite would answer with its URL.
 */
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { test } from 'node:test';
import manifest from './sounds/sounds.json' with { type: 'json' };

register(
  'data:text/javascript,' +
    encodeURIComponent(`
export async function resolve(specifier, context, next) {
  if (specifier.endsWith('.mp3?url') || specifier.endsWith('.wav?url')) return { url: 'data:text/javascript,' + encodeURIComponent('export default ' + JSON.stringify(specifier.slice(0, -4))), shortCircuit: true };
  return next(specifier, context);
}`),
  import.meta.url,
);
const { gainOf, sounds } = await import('./sounds.ts');

const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
/** The slots that are files: Tune It Out's are made in the page (`bytes`) and have neither a file nor a manifest entry. A file is named in the manifest by its path below sounds/ (the chip crowd's are in chip/). */
const filed = sounds.slots.filter((s) => s.bytes === undefined);
const fileOf = (src: string) => src.replace(/^\.\/sounds\//, '');

test('gainOf: up or down to -18 LUFS', () => {
  assert.ok(near(gainOf({ lufs: -38, peak: -24 }), 10));
  assert.ok(near(gainOf({ lufs: -12, peak: -1 }), 10 ** (-6 / 20)));
});

test('gainOf: never so far up that the peak passes -1 dBFS', () => {
  const g = gainOf({ lufs: -30, peak: -4 });
  assert.ok(near(g, 10 ** (3 / 20)), String(g));
  assert.ok(g > 1.41 && g < 1.42);
});

test('every slot has a finite gain above 0, and every file in the manifest is a slot\'s', () => {
  for (const s of sounds.slots) assert.ok(Number.isFinite(s.gain) && (s.gain as number) > 0, `${s.key} has no usable gain`);
  /* A file may carry two slots, each with its own caption and level (Autocorrect's loops, docs/plans/2026-11-30-autocorrect-sounds-design.md, section 2.1), so the slots' files are compared as a set. */
  const slotFiles = [...new Set(filed.map((s) => fileOf(s.src)))].sort();
  assert.deepEqual(slotFiles, manifest.map((e) => e.file).sort());
});

/* A slot's level (the design's mix, index.test.tsx's table) only takes a sound down, so its peak never passes the ceiling gainOf holds. */
test('every slot\'s gain is the gain of its own file\'s manifest entry, or that times a level below 1', () => {
  for (const s of filed) {
    const file = fileOf(s.src);
    const entry = manifest.find((e) => e.file === file);
    assert.ok(entry, `${s.key} names ${file}, which the manifest lacks`);
    const level = (s.gain as number) / gainOf(entry);
    assert.ok(level > 0 && (level < 1 || near(level, 1)), `${s.key} has gain ${s.gain}, above the gain of ${file}`);
  }
});

test('laugh-3 is loud and near full scale: brought down for loudness, and its peak ends under -1 dBFS', () => {
  const entry = manifest.find((e) => e.file === 'laugh-3.mp3');
  assert.ok(entry);
  assert.deepEqual([entry.lufs, entry.peak], [-11.7, -0.9]);
  const slot = sounds.slots.find((s) => s.key === 'laugh-track.laugh-3');
  assert.ok(slot && near(slot.gain as number, 10 ** (-6.3 / 20)), String(slot?.gain));
  assert.ok(20 * Math.log10(slot.gain as number) + entry.peak <= -1);
});

test('the chip crowd: one murmur loop and a laugh, a cheer and a boo, on the game bus, each captioned, and they are in the manifest', () => {
  const chips = sounds.slots.filter((s) => s.key.startsWith('laugh-track.chip-'));
  assert.deepEqual(chips.map((s) => s.key), ['laugh-track.chip-murmur', 'laugh-track.chip-laugh', 'laugh-track.chip-cheer', 'laugh-track.chip-boo']);
  assert.deepEqual(chips.map((s) => s.loop === true), [true, false, false, false]);
  assert.deepEqual(chips.map((s) => s.caption), ['The audience murmurs', 'The audience laughs', 'The audience cheers', 'The audience boos']);
  for (const s of chips) {
    assert.equal(s.bus, 'game');
    /* A gain above 1 is right where a file is quieter than the target (laugh-track.chip-laugh is -21.6 LUFS against -18): gainOf lifts it to the target and holds its peak under the ceiling. */
    assert.ok(Number.isFinite(s.gain) && (s.gain as number) > 0, `${s.key} gain ${s.gain}`);
    assert.ok(/^\.\/sounds\/chip\/chip-(murmur|laugh|cheer|boo)\.wav$/.test(s.src), s.src);
  }
});

test('the autocorrect tape: eleven slots on the game bus, captioned as the design says, loops where it says, and the loops share their two files', () => {
  const tape = sounds.slots.filter((s) => s.key.startsWith('autocorrect.'));
  assert.deepEqual(tape.map((s) => s.key), [
    'autocorrect.peek-start', 'autocorrect.peek-fast-1', 'autocorrect.peek-fast-2', 'autocorrect.peek',
    'autocorrect.settle', 'autocorrect.corner', 'autocorrect.pick', 'autocorrect.peel', 'autocorrect.unroll', 'autocorrect.tear', 'autocorrect.pop',
  ]);
  assert.deepEqual(tape.map((s) => s.bus), Array(11).fill('game'));
  assert.deepEqual(tape.map((s) => s.caption), [
    'Tape lifts', 'Tape lifts', 'Tape lifts', 'Tape lifts',
    'Tape sticks back down', 'Corner lifts', 'Corner lifts', 'Tape peels away', 'Tape presses back down', 'Tape tears', 'Tape pops off',
  ]);
  assert.deepEqual(tape.map((s) => s.loop === true), [false, false, false, true, true, true, false, true, true, false, false]);
  const file = (key: string) => fileOf(tape.find((s) => s.key === key)?.src ?? '');
  assert.equal(file('autocorrect.settle'), file('autocorrect.peek'));
  assert.equal(file('autocorrect.corner'), file('autocorrect.peek'));
  /* A tear is an early pop (the owner's, 2026-11-30): the recorded tear was too massive. */
  assert.equal(file('autocorrect.tear'), 'autocorrect-pop.mp3');
  assert.equal(file('autocorrect.unroll'), file('autocorrect.peel'));
  assert.equal(file('autocorrect.peek'), 'autocorrect-peek-slow-loop.mp3');
  assert.equal(file('autocorrect.peel'), 'autocorrect-roll-loop.mp3');
  assert.equal(file('autocorrect.peek-start'), 'autocorrect-peek-start.mp3');
});

test('the banner toy: a jump, a bump, a rise, a coin, a bounce and a game over, on the interface bus (the owner, 2026-12-07), captioned', () => {
  const toy = sounds.slots.filter((s) => s.key.startsWith('banner-toy.'));
  assert.deepEqual(toy.map((s) => s.key), ['banner-toy.jump', 'banner-toy.bump', 'banner-toy.rise', 'banner-toy.coin', 'banner-toy.bounce', 'banner-toy.over']);
  for (const s of toy) {
    assert.equal(s.bus, 'interface', s.key);
    assert.ok(s.caption.length > 0, s.key);
    assert.equal(s.loop, undefined, `${s.key} ends`);
  }
  assert.equal(sounds.preview?.interface, 'banner-toy.coin', 'the interface volume previews the coin');
  const over = toy.find((s) => s.key === 'banner-toy.over')!;
  const boo = sounds.slots.find((s) => s.key === 'laugh-track.chip-boo')!;
  assert.equal(over.src, boo.src, 'the game over is Laugh Track\'s chip boo (the owner, until a sound of its own)');
  assert.equal(boo.bus, 'game', 'Laugh Track\'s own stays on the game bus');
});
