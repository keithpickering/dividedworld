/**
 * Acceptance, Task 1: the make tool writes each raster art's two smaller copies and the instance's record of them, and the
 * guards hold the copies and the record (docs/plans/2026-12-19-art-copies-plan.md). Written from the spec alone.
 *
 * Every root is a scratch folder in os.tmpdir() holding one instance, `kit`, built from the repository's own art: a card
 * folder (front-row's), a pack folder (the starter pack's) and a card back. The tool runs once into a template root,
 * and each poison is laid on a fresh copy of it. The modules are imported as namespaces so the file loads before the
 * tool exists and each case fails on its own.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import * as make from './make-art-copies.mjs';
import * as cardArt from './check-card-art.mjs';
import * as licenses from './check-licenses.mjs';

const REPO = fileURLToPath(new URL('..', import.meta.url));
const DW = path.join(REPO, 'instances/divided-world/ui');
const LONG = { timeout: 600_000 };

const UI = 'instances/kit/ui';
const CARD = `${UI}/cards/front-row`;
const PACK = `${UI}/packs/starter`;
const BACK = `${UI}/card-back`;
const SVG_CARD = `${UI}/cards/plain`;
const RECORD = `${UI}/art-copies.json`;
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 540 840"><rect width="540" height="840" fill="#223344"/></svg>\n';

const scratch: string[] = [];
after(() => { for (const d of scratch) fs.rmSync(d, { recursive: true, force: true }); });
const tmp = (): string => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'art-copies-acc-'));
  scratch.push(d);
  return d;
};

const sha = (b: Buffer): string => createHash('sha256').update(b).digest('hex');
const copyFiles = (from: string, to: string, names: readonly string[]) => {
  fs.mkdirSync(to, { recursive: true });
  for (const n of names) fs.copyFileSync(path.join(from, n), path.join(to, n));
};

/** A root holding instance `kit`: a raster card, a raster pack, a raster card back, and (with `svgCard`) a card drawn as SVG. */
function sourceRoot(svgCard = true): string {
  const root = tmp();
  copyFiles(path.join(DW, 'cards/front-row'), path.join(root, CARD), ['art.webp', 'mark.svg', 'art.json']);
  copyFiles(path.join(DW, 'packs/starter'), path.join(root, PACK), ['art.webp', 'mark.svg', 'art.json', 'relief.webp']);
  copyFiles(path.join(DW, 'card-back'), path.join(root, BACK), ['art.webp', 'art.json']);
  if (svgCard) {
    copyFiles(path.join(DW, 'cards/front-row'), path.join(root, SVG_CARD), ['mark.svg', 'art.json']);
    fs.writeFileSync(path.join(root, SVG_CARD, 'art.svg'), SVG);
  }
  return root;
}

/** The template root, made once: the sources, then the tool run over them. Each test awaits it, so a failure is the test's own. */
let template: Promise<{ root: string; written: readonly string[] }> | null = null;
const made = () => {
  template ??= (async () => {
    const root = sourceRoot();
    const { written } = await make.makeArtCopies(root);
    return { root, written };
  })();
  return template;
};
/** A fresh copy of the template root, for a poison. */
async function cleanCopy(): Promise<string> {
  const { root } = await made();
  const dir = tmp();
  fs.cpSync(root, dir, { recursive: true });
  return dir;
}

/** A WebP's size and whether it is animated, read from its RIFF header alone (VP8, VP8L or VP8X); null when it is not a WebP. */
function webp(b: Buffer): { width: number; height: number; animated: boolean } | null {
  if (b.length < 30 || b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WEBP') return null;
  const chunk = b.toString('ascii', 12, 16);
  if (chunk === 'VP8 ') {
    if (b[23] !== 0x9d || b[24] !== 0x01 || b[25] !== 0x2a) return null;
    return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff, animated: false };
  }
  if (chunk === 'VP8L') {
    if (b[20] !== 0x2f) return null;
    const bits = b.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1, animated: false };
  }
  if (chunk === 'VP8X') {
    const w = b.readUIntLE(24, 3) + 1;
    const h = b.readUIntLE(27, 3) + 1;
    return { width: w, height: h, animated: (b[20]! & 0x02) !== 0 };
  }
  return null;
}

const read = (root: string, rel: string) => fs.readFileSync(path.join(root, rel));
const linesNaming = (faults: readonly string[], rel: string) => faults.filter((l) => l.includes(rel));
function assertNamed(faults: readonly string[], rel: string, also: (line: string) => boolean = () => true, what = '') {
  const lines = linesNaming(faults, rel);
  assert.ok(lines.some(also), `expected a fault line naming ${rel}${what ? ` and ${what}` : ''}; the faults were:\n${faults.join('\n') || '(none)'}`);
}

describe('makeArtCopies over an instance with a card, a pack and a card back', () => {
  test('writes a still 324 by 504 art-324.webp and a still 648 by 1008 art-648.webp beside each art.webp', LONG, async () => {
    const { root } = await made();
    for (const dir of [CARD, PACK, BACK]) {
      const small = webp(read(root, `${dir}/art-324.webp`));
      const mid = webp(read(root, `${dir}/art-648.webp`));
      assert.deepEqual(small, { width: 324, height: 504, animated: false }, `${dir}/art-324.webp`);
      assert.deepEqual(mid, { width: 648, height: 1008, animated: false }, `${dir}/art-648.webp`);
    }
  });

  test('writes the instance\'s ui/art-copies.json: one entry per raster folder, each the SHA-256 of its source and its two copies', LONG, async () => {
    const { root } = await made();
    const record = JSON.parse(read(root, RECORD).toString('utf8'));
    const folders: Record<string, string> = { 'cards/front-row': CARD, 'packs/starter': PACK, 'card-back': BACK };
    assert.deepEqual(Object.keys(record).sort(), Object.keys(folders).sort());
    for (const [key, dir] of Object.entries(folders)) {
      assert.deepEqual(record[key], {
        source: sha(read(root, `${dir}/art.webp`)),
        324: sha(read(root, `${dir}/art-324.webp`)),
        648: sha(read(root, `${dir}/art-648.webp`)),
      }, key);
    }
  });

  test('resolves to the six copies and the record it wrote, repository-relative and sorted', LONG, async () => {
    const { written } = await made();
    const expected = [RECORD, ...[CARD, PACK, BACK].flatMap((d) => [`${d}/art-324.webp`, `${d}/art-648.webp`])].sort();
    assert.deepEqual([...written], expected);
  });

  test('a card folder whose canvas is art.svg gets no copies and no entry', LONG, async () => {
    const { root } = await made();
    assert.equal(fs.existsSync(path.join(root, SVG_CARD, 'art-324.webp')), false);
    assert.equal(fs.existsSync(path.join(root, SVG_CARD, 'art-648.webp')), false);
    const record = JSON.parse(read(root, RECORD).toString('utf8'));
    assert.equal(Object.hasOwn(record, 'cards/plain'), false);
  });

  test('after it, cardArtFaults is empty', LONG, async () => {
    const { root } = await made();
    assert.deepEqual(cardArt.cardArtFaults(root), []);
  });

  test('run twice over unchanged sources, every file it writes is the same bytes', LONG, async () => {
    const root = sourceRoot();
    const first = await make.makeArtCopies(root);
    const files = [...first.written];
    assert.ok(files.length > 0, 'the first run wrote nothing');
    const before = new Map(files.map((f) => [f, read(root, f)]));
    await make.makeArtCopies(root);
    for (const f of files) assert.ok(read(root, f).equals(before.get(f)!), `${f} changed on the second run`);
  });
});

describe('cardArtFaults names each poisoned file', () => {
  test('art-324.webp removed from a card folder', LONG, async () => {
    const root = await cleanCopy();
    fs.rmSync(path.join(root, CARD, 'art-324.webp'));
    assertNamed(cardArt.cardArtFaults(root), `${CARD}/art-324.webp`);
  });

  test('art-648.webp removed from the card-back folder', LONG, async () => {
    const root = await cleanCopy();
    fs.rmSync(path.join(root, BACK, 'art-648.webp'));
    assertNamed(cardArt.cardArtFaults(root), `${BACK}/art-648.webp`);
  });

  test('art-324.webp replaced by a 648 by 1008 WebP names the file and its size', LONG, async () => {
    const root = await cleanCopy();
    fs.copyFileSync(path.join(root, CARD, 'art-648.webp'), path.join(root, CARD, 'art-324.webp'));
    assertNamed(cardArt.cardArtFaults(root), `${CARD}/art-324.webp`, (l) => /648\D+1008/.test(l), 'its size, 648 by 1008');
  });

  test('art-324.webp over 60 KB names the file and the cap', LONG, async () => {
    const root = await cleanCopy();
    const p = path.join(root, CARD, 'art-324.webp');
    fs.writeFileSync(p, Buffer.concat([fs.readFileSync(p), Buffer.alloc(61 * 1024)]));
    assertNamed(cardArt.cardArtFaults(root), `${CARD}/art-324.webp`, (l) => /(?<!\d)60 ?KB/.test(l), 'the cap, 60 KB');
  });

  test('art-648.webp over 160 KB names the file and the cap', LONG, async () => {
    const root = await cleanCopy();
    const p = path.join(root, CARD, 'art-648.webp');
    fs.writeFileSync(p, Buffer.concat([fs.readFileSync(p), Buffer.alloc(161 * 1024)]));
    assertNamed(cardArt.cardArtFaults(root), `${CARD}/art-648.webp`, (l) => /(?<!\d)160 ?KB/.test(l), 'the cap, 160 KB');
  });

  test('art-324.webp that is not a WebP', LONG, async () => {
    const root = await cleanCopy();
    fs.writeFileSync(path.join(root, CARD, 'art-324.webp'), 'this is not a picture\n');
    assertNamed(cardArt.cardArtFaults(root), `${CARD}/art-324.webp`);
  });

  test('art-324.webp beside an art.svg, with no art.webp', LONG, async () => {
    const root = await cleanCopy();
    fs.copyFileSync(path.join(root, CARD, 'art-324.webp'), path.join(root, SVG_CARD, 'art-324.webp'));
    assertNamed(cardArt.cardArtFaults(root), `${SVG_CARD}/art-324.webp`);
  });

  test('the record removed names the instance\'s ui/art-copies.json', LONG, async () => {
    const root = await cleanCopy();
    fs.rmSync(path.join(root, RECORD));
    assertNamed(cardArt.cardArtFaults(root), RECORD);
  });

  test('the record not JSON names the record', LONG, async () => {
    const root = await cleanCopy();
    fs.writeFileSync(path.join(root, RECORD), '{ "cards/front-row": ');
    assertNamed(cardArt.cardArtFaults(root), RECORD);
  });

  test('art.webp changed after the copies were made names it and the tool to run', LONG, async () => {
    const root = await cleanCopy();
    fs.copyFileSync(path.join(DW, 'cards/adflock/art.webp'), path.join(root, CARD, 'art.webp'));
    assertNamed(cardArt.cardArtFaults(root), `${CARD}/art.webp`, (l) => l.includes('node tools/make-art-copies.mjs'), 'the words node tools/make-art-copies.mjs');
  });

  test('a copy whose bytes changed (one byte flipped after its header) names that copy', LONG, async () => {
    const root = await cleanCopy();
    const p = path.join(root, CARD, 'art-648.webp');
    const b = fs.readFileSync(p);
    const at = Math.min(200, b.length - 1);
    b[at] = b[at]! ^ 0xff;
    fs.writeFileSync(p, b);
    assert.deepEqual(webp(b), { width: 648, height: 1008, animated: false }, 'the flip must leave the header whole');
    assertNamed(cardArt.cardArtFaults(root), `${CARD}/art-648.webp`);
  });

  test('an entry for a folder that holds no art.webp names the record and the folder\'s key', LONG, async () => {
    const root = await cleanCopy();
    const record = JSON.parse(read(root, RECORD).toString('utf8'));
    record['cards/ghost'] = record['cards/front-row'];
    fs.writeFileSync(path.join(root, RECORD), JSON.stringify(record, null, 2));
    assertNamed(cardArt.cardArtFaults(root), RECORD, (l) => l.includes('cards/ghost'), 'the key cards/ghost');
  });
});

describe('cardArtFaults where there is nothing raster', () => {
  test('[holds] a root with no instance has no fault', () => {
    assert.deepEqual(cardArt.cardArtFaults(tmp()), []);
  });

  test('[holds] a root with only SVG art has no fault', () => {
    const root = tmp();
    copyFiles(path.join(DW, 'cards/front-row'), path.join(root, SVG_CARD), ['mark.svg', 'art.json']);
    fs.writeFileSync(path.join(root, SVG_CARD, 'art.svg'), SVG);
    assert.deepEqual(cardArt.cardArtFaults(root), []);
  });
});

describe('licenseFaults and the copies', () => {
  const files = (withManifest: boolean): Record<string, Buffer> => ({
    [`${CARD}/art.webp`]: Buffer.alloc(0),
    [`${CARD}/art-324.webp`]: Buffer.alloc(0),
    [`${CARD}/art-648.webp`]: Buffer.alloc(0),
    [`${CARD}/mark.svg`]: Buffer.alloc(0),
    ...(withManifest ? { [`${CARD}/art.json`]: Buffer.from(JSON.stringify({ credit: 'Someone', license: 'CC BY 4.0' })) } : {}),
  });

  test('a card folder\'s art.json declares its art.webp, both copies and its mark', () => {
    assert.deepEqual(licenses.licenseFaults(files(true) as never), []);
  });

  test('[holds] with no art.json, both copies are named', () => {
    const faults: string[] = licenses.licenseFaults(files(false) as never);
    assertNamed(faults, `${CARD}/art-324.webp`);
    assertNamed(faults, `${CARD}/art-648.webp`);
  });
});
