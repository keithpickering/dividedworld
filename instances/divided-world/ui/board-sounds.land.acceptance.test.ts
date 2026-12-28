import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { register } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

/* `sounds.ts` imports `?url` assets that node does not resolve; a loader hook answers each with the path it names. */
register(
  'data:text/javascript,' +
    encodeURIComponent(`
export async function resolve(specifier, context, next) {
  if (/\\?url$/.test(specifier)) return { url: 'data:text/javascript,' + encodeURIComponent('export default ' + JSON.stringify(specifier.slice(0, -4))), shortCircuit: true };
  if (/\\.json$/.test(specifier) && !specifier.includes('sounds.json')) return { url: 'data:application/json,%7B%7D', format: 'json', importAttributes: { type: 'json' }, shortCircuit: true };
  if (/\\.tsx$/.test(specifier)) return { url: 'data:text/javascript,' + encodeURIComponent('export const ConfigForm = null;'), shortCircuit: true };
  return next(specifier, context);
}`),
  import.meta.url,
);
const loaded = await import('./sounds.ts');
const { sounds, BOARD_LEVEL } = loaded;
/* LAND_LEVEL does not exist on the base: it is read through a cast, and the test holds what it is once it does. */
const LAND_LEVEL = (loaded as unknown as { LAND_LEVEL: number }).LAND_LEVEL;

const here = path.dirname(fileURLToPath(import.meta.url));
const boardDir = path.join(here, 'sounds/board');
const slotOf = (key: string) => sounds.slots.find((s) => s.key === key) as undefined | { key: string; src: string; bus: string; captionKind: string; gain: number; caption: string };

describe("Divided World's landing slots", () => {
  test('LAND_LEVEL is above 0 and at most 1', () => {
    assert.equal(typeof LAND_LEVEL, 'number');
    assert.ok(LAND_LEVEL > 0 && LAND_LEVEL <= 1, `LAND_LEVEL is ${LAND_LEVEL}`);
  });

  for (const [key, file] of [['board.land', 'board-land.wav'], ['board.land-still', 'board-land-still.wav']] as const) {
    test(`${key} is one incidental interface slot at the landing level, captioned Post lands, from ${file}`, () => {
      assert.equal(sounds.slots.filter((s) => s.key === key).length, 1, 'one slot holds the key');
      const slot = slotOf(key);
      assert.ok(slot, 'the slot exists');
      assert.equal(slot.bus, 'interface');
      assert.equal(slot.captionKind, 'incidental');
      assert.equal(slot.caption, 'Post lands');
      assert.equal(slot.gain, LAND_LEVEL);
      assert.ok(typeof slot.src === 'string' && slot.src.includes(file), `src names ${file}, got ${slot.src}`);
    });
  }

  test('[holds] board.navigate is as on main', () => {
    const slot = slotOf('board.navigate');
    assert.ok(slot);
    assert.equal(slot.bus, 'interface');
    assert.equal(slot.caption, 'Page click');
    assert.equal(slot.captionKind, 'incidental');
    assert.equal(slot.gain, BOARD_LEVEL);
    assert.ok(slot.src.includes('board-navigate.wav'));
  });
});

describe("board's make.mjs files", () => {
  let dir = '';
  before(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'land-sounds-'));
    execFileSync(process.execPath, [path.join(boardDir, 'make.mjs'), dir], { stdio: 'pipe' });
  });
  after(() => { fs.rmSync(dir, { recursive: true, force: true }); });

  const read = (name: string) => fs.readFileSync(path.join(dir, name));
  const wave = (name: string) => {
    assert.ok(fs.existsSync(path.join(dir, name)), `${name} is written`);
    const b = read(name);
    assert.equal(b.toString('latin1', 0, 4), 'RIFF');
    assert.equal(b.toString('latin1', 8, 12), 'WAVE');
    let at = 12;
    let fmt: { channels: number; rate: number; bits: number } | null = null;
    while (at + 8 <= b.length) {
      const id = b.toString('latin1', at, at + 4);
      const size = b.readUInt32LE(at + 4);
      if (id === 'fmt ') fmt = { channels: b.readUInt16LE(at + 10), rate: b.readUInt32LE(at + 12), bits: b.readUInt16LE(at + 22) };
      if (id === 'data') {
        assert.ok(fmt, 'fmt precedes data');
        const data = b.subarray(at + 8, at + 8 + size);
        const samples: number[] = [];
        for (let i = 0; i + 1 < data.length; i += 2) samples.push(data.readInt16LE(i));
        return { ...fmt, frames: data.length / (fmt.channels * (fmt.bits / 8)), loud: samples.some((s) => s !== 0), samples };
      }
      at += 8 + size + (size % 2);
    }
    return assert.fail('no data chunk');
  };
  const peakOf = (samples: readonly number[], from = 0, to = samples.length - 1) => {
    let m = 0;
    for (let i = from; i <= to; i++) m = Math.max(m, Math.abs(samples[i]!));
    return m / 32767;
  };

  test('[holds] board-navigate.wav is the committed bytes', () => {
    assert.ok(read('board-navigate.wav').equals(fs.readFileSync(path.join(boardDir, 'board-navigate.wav'))));
  });

  for (const [name, frames] of [['board-land.wav', 27783], ['board-land-still.wav', 15435]] as const) {
    test(`${name} is ${frames} frames of mono 16-bit PCM at 44,100 Hz, not silent`, () => {
      const w = wave(name);
      assert.deepEqual({ channels: w.channels, rate: w.rate, bits: w.bits, frames: w.frames, loud: w.loud }, { channels: 1, rate: 44100, bits: 16, frames, loud: true });
    });

    test(`${name}'s every sample is a whole n/127 of full scale, and each even-numbered sample is held for the next`, () => {
      const s = wave(name).samples;
      assert.ok(s.length > 0, 'the file has samples');
      s.forEach((v, i) => {
        const n = Math.round((v / 32767) * 127);
        assert.equal(v, Math.round((n / 127) * 32767), `sample ${i} (${v}) is not n/127 of full scale`);
      });
      for (let i = 0; i + 1 < s.length; i += 2) assert.equal(s[i], s[i + 1], `samples ${i} and ${i + 1} differ`);
    });

    test(`${name}'s peak is within 0.05 of -2.6 dB of full scale`, () => {
      const p = peakOf(wave(name).samples);
      const want = 10 ** (-2.6 / 20);
      assert.ok(Math.abs(p - want) <= 0.05, `peak ${p} against ${want}`);
    });
  }

  test("the still file's peak is within 0.05 of the full file's", () => {
    const full = peakOf(wave('board-land.wav').samples);
    const still = peakOf(wave('board-land-still.wav').samples);
    assert.ok(Math.abs(still - full) <= 0.05, `still ${still} against full ${full}`);
  });

  test("the full file's air is under its stamp: its first 0.15s peak below half the peak of the 0.1s from 0.224s", () => {
    const s = wave('board-land.wav').samples;
    const air = peakOf(s, 0, 6614);
    const stamp = peakOf(s, 9878, 14288);
    assert.ok(air < stamp / 2, `air ${air} against stamp ${stamp}`);
    assert.equal(stamp, peakOf(s), 'the file\'s peak falls in the stamp');
  });
});
