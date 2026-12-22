import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { register } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

/* `sounds.ts` imports `?url` assets that node does not resolve; a loader hook answers each with the path it names, as the pane's test does. */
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
const { glassSounds } = await import('./glass-sounds.ts');
const { sounds, GLASS_LEVEL } = await import('./sounds.ts');

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, 'sounds/glass/make.mjs');
const FLAVORS = ['sweet', 'salty', 'pepperoni'] as const;
const slotOf = (key: string) => sounds.slots.find((s) => s.key === key) as undefined | { key: string; src: string; bus: string; captionKind: string; gain: number; caption: string };

describe("Divided World's glass cue map", () => {
  test('it names each flavor\'s arming, no bare card.arm, and card.disarm as the undo sound', () => {
    const cues = glassSounds.cues as Record<string, string>;
    for (const f of FLAVORS) assert.equal(cues[`card.arm:${f}`], `glass.arm-${f}`);
    assert.equal('card.arm' in cues, false);
    assert.equal(cues['card.disarm'], 'glass.undo');
  });

  test('[holds] react.undo still names the undo sound', () => {
    assert.equal((glassSounds.cues as Record<string, string>)['react.undo'], 'glass.undo');
  });
});

describe("Divided World's arming slots", () => {
  for (const f of FLAVORS) {
    test(`glass.arm-${f} is an incidental interface slot at the glass level`, () => {
      const matching = sounds.slots.filter((s) => s.key === `glass.arm-${f}`);
      assert.equal(matching.length, 1, 'one slot holds the key');
      const slot = slotOf(`glass.arm-${f}`);
      assert.ok(slot, 'the slot exists');
      assert.equal(slot.bus, 'interface');
      assert.equal(slot.captionKind, 'incidental');
      assert.equal(slot.gain, GLASS_LEVEL);
      assert.equal(slot.caption, `${f[0]!.toUpperCase()}${f.slice(1)} card armed`);
      assert.ok(typeof slot.src === 'string' && slot.src.includes(`arm-${f}.wav`), `src names the file, got ${slot.src}`);
    });
  }
});

describe("make.mjs's files", () => {
  let dir = '';
  before(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arm-sounds-'));
    execFileSync(process.execPath, [script, dir], { stdio: 'pipe' });
  });
  after(() => { fs.rmSync(dir, { recursive: true, force: true }); });

  const read = (name: string) => fs.readFileSync(path.join(dir, name));
  /** The header's fields, the data's frame count, whether any sample is not zero, and the samples. */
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
        let loud = false;
        for (let i = 0; i + 1 < data.length; i += 2) { const s = data.readInt16LE(i); samples.push(s); if (s !== 0) loud = true; }
        return { ...fmt, frames: data.length / (fmt.channels * (fmt.bits / 8)), loud, samples };
      }
      at += 8 + size + (size % 2);
    }
    return assert.fail('no data chunk');
  };
  const NAMES = FLAVORS.map((f) => `arm-${f}.wav`);
  /** The size of one frequency in a file, over the whole of it: one Goertzel bin, as a magnitude. */
  const goertzel = (samples: readonly number[], rate: number, hz: number) => {
    const w = (2 * Math.PI * hz) / rate;
    const coeff = 2 * Math.cos(w);
    let s1 = 0;
    let s2 = 0;
    for (const x of samples) { const s0 = x + coeff * s1 - s2; s2 = s1; s1 = s0; }
    return Math.sqrt(s1 * s1 + s2 * s2 - coeff * s1 * s2);
  };

  test('it writes the three arming files, each mono, 32,000 Hz, 16-bit, not silent, over 0.2s and under 1s', () => {
    for (const n of NAMES) {
      const w = wave(n);
      assert.deepEqual({ channels: w.channels, rate: w.rate, bits: w.bits, loud: w.loud }, { channels: 1, rate: 32000, bits: 16, loud: true }, n);
      assert.ok(w.frames / w.rate > 0.2, `${n} is longer than 0.2s`);
      assert.ok(w.frames / w.rate < 1, `${n} is shorter than 1s`);
    }
  });

  test('no two of the arming files are alike', () => {
    const files = NAMES.map((n) => { wave(n); return read(n); });
    assert.equal(files[0]!.equals(files[1]!), false);
    assert.equal(files[0]!.equals(files[2]!), false);
    assert.equal(files[1]!.equals(files[2]!), false);
  });

  test('salty is the lowest: its size at 146.83 Hz is at least four times sweet\'s', () => {
    const salty = wave('arm-salty.wav');
    const sweet = wave('arm-sweet.wav');
    const at = (w: typeof salty) => goertzel(w.samples, w.rate, 146.83);
    assert.ok(at(salty) >= 4 * at(sweet), `salty ${at(salty)} against sweet ${at(sweet)}`);
  });

  test('[holds] primary, undo and the dialog\'s opening are the committed bytes', () => {
    for (const n of ['primary.wav', 'undo.wav', 'dialog-open-smooth.wav']) {
      assert.ok(read(n).equals(fs.readFileSync(path.join(here, 'sounds/glass', n))), n);
    }
  });
});
