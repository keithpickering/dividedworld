import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { register } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

/* `sounds.ts` imports `?url` assets that node does not resolve; a loader hook answers each with the path it names, as the caption-levels test does. */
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
const FEELS = ['smooth', 'snappy', 'still'] as const;
const slotOf = (key: string) => sounds.slots.find((s) => s.key === key) as undefined | { key: string; src: string; bus: string; captionKind: string; gain: number; caption: string };

describe("Divided World's glass cue map", () => {
  test('it names the pane\'s opening and closing for each feel, and no bare name', () => {
    const cues = glassSounds.cues as Record<string, string>;
    for (const f of FEELS) {
      assert.equal(cues[`pane.open:${f}`], `glass.pane-open-${f}`);
      assert.equal(cues[`pane.close:${f}`], `glass.pane-close-${f}`);
    }
    assert.equal('pane.open' in cues, false);
    assert.equal('pane.close' in cues, false);
  });

  test('[holds] it still names the dialog\'s and the picker\'s sounds', () => {
    const cues = glassSounds.cues as Record<string, string>;
    for (const f of FEELS) {
      assert.equal(cues[`dialog.open:${f}`], `glass.dialog-open-${f}`);
      assert.equal(cues[`dialog.close:${f}`], `glass.dialog-close-${f}`);
    }
    assert.equal(cues['picker.open'], 'glass.picker-open');
  });
});

describe("Divided World's pane slots", () => {
  for (const kind of ['open', 'close'] as const) {
    for (const f of FEELS) {
      test(`glass.pane-${kind}-${f} is an incidental interface slot at the glass level`, () => {
        const slot = slotOf(`glass.pane-${kind}-${f}`);
        assert.ok(slot, 'the slot exists');
        assert.equal(slot.bus, 'interface');
        assert.equal(slot.captionKind, 'incidental');
        assert.equal(slot.gain, GLASS_LEVEL);
        assert.equal(slot.caption, kind === 'open' ? 'Pane opens' : 'Pane closes');
        assert.ok(typeof slot.src === 'string' && slot.src.includes(`pane-${kind}-${f}.wav`), `src names the file, got ${slot.src}`);
      });
    }
  }
});

describe("make.mjs's files", () => {
  let dir = '';
  before(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pane-sounds-'));
    execFileSync(process.execPath, [script, dir], { stdio: 'pipe' });
  });
  after(() => { fs.rmSync(dir, { recursive: true, force: true }); });

  const read = (name: string) => fs.readFileSync(path.join(dir, name));
  /** The header's fields; the data's frame count and whether any sample is not zero. */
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
        let loud = false;
        for (let i = 0; i + 1 < data.length; i += 2) if (data.readInt16LE(i) !== 0) { loud = true; break; }
        return { ...fmt, frames: data.length / (fmt.channels * (fmt.bits / 8)), loud };
      }
      at += 8 + size + (size % 2);
    }
    return assert.fail('no data chunk');
  };
  const NAMES = FEELS.flatMap((f) => [`pane-open-${f}.wav`, `pane-close-${f}.wav`]);

  test('it writes the six pane files, each mono, 32,000 Hz, 16-bit and not silent', () => {
    for (const n of NAMES) {
      assert.ok(fs.existsSync(path.join(dir, n)), `${n} is written`);
      const w = wave(n);
      assert.deepEqual({ channels: w.channels, rate: w.rate, bits: w.bits, loud: w.loud }, { channels: 1, rate: 32000, bits: 16, loud: true }, n);
    }
  });

  test('the snappy opening and closing are shorter than the smooth ones', () => {
    assert.ok(wave('pane-open-snappy.wav').frames < wave('pane-open-smooth.wav').frames);
    assert.ok(wave('pane-close-snappy.wav').frames < wave('pane-close-smooth.wav').frames);
  });

  test('[holds] the dialog\'s opening and the primary button are the committed bytes', () => {
    for (const n of ['dialog-open-smooth.wav', 'primary.wav']) {
      assert.ok(read(n).equals(fs.readFileSync(path.join(here, 'sounds/glass', n))), n);
    }
  });
});
