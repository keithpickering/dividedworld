import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { barProblems } from '../../../engine/rules/bar-face.ts';
import { groups } from '../groups.ts';
import { instanceUi } from './index.ts';

/*
 * Divided World's bars (docs/plans/2026-12-13-group-bars-design.md): the pictures and office colors it hands the engine through
 * `InstanceUi.bars`, and the themes, which leave the bar alone. Each check is a function, run on the instance and on a poisoned copy.
 */

const bytes = (file: string) => readFileSync(join(process.cwd(), file));
const all = [...groups.ladder, ...groups.conferred];
const keys = new Set(all.map((g) => g.key));

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
/** A PNG's size from its header (the IHDR chunk's width and height at bytes 16 and 20), or null for a file that is no PNG. */
function pngSize(bytes: Buffer): { width: number; height: number } | null {
  if (bytes.length < 24 || !bytes.subarray(0, 8).equals(PNG_SIGNATURE) || bytes.toString('latin1', 12, 16) !== 'IHDR') return null;
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

/**
 * Problems with the pictures: a key no group has, a file that is not a 72 by 11 PNG. Under vitest a `?url` import is the file's path from
 * the repository's root, so each picture is read from the URL the instance hands the engine, and no second list names the files.
 */
function artProblems(art: Readonly<Record<string, string>>, bytesOf: (file: string) => Buffer): string[] {
  const out: string[] = [];
  for (const [key, url] of Object.entries(art)) {
    if (!keys.has(key)) out.push(`${key} is no group's key`);
    const size = pngSize(bytesOf(url));
    if (!size || size.width !== 72 || size.height !== 11) out.push(`${key}: ${url} is ${size ? `${size.width} by ${size.height}` : 'no PNG'}, not 72 by 11`);
  }
  return out;
}

/* The bar is a game piece whole (the design's section 5): no theme sets its tokens. */
const BAR_TOKEN = /--kb-(?:group-bar-[\w-]+|font-bar|office-bar-color)\s*:/u;
/** The theme sheets that set a bar token. */
const themeProblems = (sheets: readonly [string, string][]): string[] =>
  sheets.filter(([, css]) => BAR_TOKEN.test(css.replace(/\/\*[\s\S]*?\*\//gu, ''))).map(([file]) => file);

function themeSheets(): [string, string][] {
  const dir = 'instances/divided-world/ui/themes';
  const files = ['instances/divided-world/ui/theme.css'];
  for (const e of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (e.isFile() && e.name.endsWith('.css')) files.push(join(e.parentPath, e.name));
  }
  return files.map((f) => [f, bytes(f).toString('utf8')]);
}

describe("Divided World's group bars", () => {
  test('every key the bars name a picture for is a group, and each picture is a PNG of 72 by 11', () => {
    const art = instanceUi.bars?.art ?? {};
    expect(Object.keys(art)).toEqual(['personalityCores']);
    expect(art.personalityCores).toBe('/instances/divided-world/ui/group-bars/personality-cores.png');
    expect(artProblems(art, bytes)).toEqual([]);
  });

  test('poisoned: a key no group has, the old 88 by 15 picture, a 90 by 11 one, and a file that is no PNG are each a problem', () => {
    const url = instanceUi.bars!.art!.personalityCores!;
    expect(artProblems({ personalityCorez: url }, bytes)).toEqual(["personalityCorez is no group's key"]);
    const old = Buffer.from(bytes(url));
    old.writeUInt32BE(88, 16);
    old.writeUInt32BE(15, 20);
    expect(artProblems({ personalityCores: url }, () => old)).toEqual([`personalityCores: ${url} is 88 by 15, not 72 by 11`]);
    const wide = Buffer.from(bytes(url));
    wide.writeUInt32BE(90, 16);
    expect(artProblems({ personalityCores: url }, () => wide)).toEqual([`personalityCores: ${url} is 90 by 11, not 72 by 11`]);
    expect(artProblems({ personalityCores: url }, () => Buffer.from('GIF89a, not a png at all'))).toEqual([`personalityCores: ${url} is no PNG, not 72 by 11`]);
  });

  test('each office color is #rrggbb', () => {
    const offices = instanceUi.bars?.offices ?? {};
    expect(Object.keys(offices).sort()).toEqual(['boss', 'mod']);
    for (const [office, color] of Object.entries(offices)) expect(color, office).toMatch(/^#[0-9a-f]{6}$/u);
  });

  test('no theme, the house theme or a tribute, sets a bar token', () => {
    const sheets = themeSheets();
    expect(sheets.length).toBeGreaterThan(5);
    expect(themeProblems(sheets)).toEqual([]);
  });

  test('poisoned: a theme sheet that sets --kb-group-bar-ink is a problem', () => {
    const [first, ...rest] = themeSheets();
    expect(themeProblems([[first![0], `${first![1]}\n:root { --kb-group-bar-ink: #fff; }`], ...rest])).toEqual([first![0]]);
  });

  test("every group's bar words fit the bar", () => {
    for (const g of all) expect(barProblems(g.badge ?? g.name), g.key).toEqual([]);
    expect(barProblems('Personality Cores!!!')).not.toEqual([]);
  });
});
