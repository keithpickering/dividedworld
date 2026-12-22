import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { register } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

/* `sounds.ts` imports `?url` assets that node does not resolve; a loader hook answers each with the path it names, as the arming test does. */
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
const slotOf = (key: string) => sounds.slots.find((s) => s.key === key) as undefined | { key: string; src: string; bus: string; captionKind: string; gain: number; caption: string };

describe("Divided World's glass cue map", () => {
  test('it names the link cue glass.link, and no variant of it', () => {
    const cues = glassSounds.cues as Record<string, string>;
    assert.equal(cues['link'], 'glass.link');
    assert.deepEqual(Object.keys(cues).filter((k) => k.startsWith('link:')), []);
  });
});

describe("Divided World's link slot", () => {
  test('glass.link is one incidental interface slot at the glass level, captioned Link tap, from link.wav', () => {
    assert.equal(sounds.slots.filter((s) => s.key === 'glass.link').length, 1, 'one slot holds the key');
    const slot = slotOf('glass.link');
    assert.ok(slot, 'the slot exists');
    assert.equal(slot.bus, 'interface');
    assert.equal(slot.captionKind, 'incidental');
    assert.equal(slot.caption, 'Link tap');
    assert.equal(slot.gain, GLASS_LEVEL);
    assert.ok(typeof slot.src === 'string' && slot.src.includes('link.wav'), `src names the file, got ${slot.src}`);
  });
});

describe("make.mjs's files", () => {
  let dir = '';
  before(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'link-sound-'));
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
  const peak = (w: { samples: readonly number[] }) => w.samples.reduce((m, s) => Math.max(m, Math.abs(s)), 0);

  test('it writes link.wav: mono, 32,000 Hz, 16-bit, not silent, under 0.6s', () => {
    const w = wave('link.wav');
    assert.deepEqual({ channels: w.channels, rate: w.rate, bits: w.bits, loud: w.loud }, { channels: 1, rate: 32000, bits: 16, loud: true });
    assert.ok(w.frames / w.rate < 0.6, `link.wav is ${w.frames / w.rate}s`);
  });

  test("link.wav's peak is lower than quiet.wav's, written in the same run", () => {
    const link = peak(wave('link.wav'));
    const quiet = peak(wave('quiet.wav'));
    assert.ok(link < quiet, `link ${link} against quiet ${quiet}`);
  });

  test('[holds] quiet.wav and primary.wav are the committed bytes', () => {
    for (const n of ['quiet.wav', 'primary.wav']) {
      assert.ok(read(n).equals(fs.readFileSync(path.join(here, 'sounds/glass', n))), n);
    }
  });
});
