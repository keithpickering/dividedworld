import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { barProblems } from '../../../engine/rules/bar-face.ts';
import { smoothProblems } from '../../../engine/rules/bar-smooth.ts';
import type { BarStyle } from '../../../engine/ui/types.ts';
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
const BAR_TOKEN = /--kb-(?:group-bar-[\w-]+|font-bar(?:-smooth)?|office-bar-color)\s*:/u;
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

/** An SVG picture's text from the URL the instance hands the engine: the bundler inlines a small SVG as a `data:image/svg+xml,` URL (Vite's asset limit; under vitest too), and a larger one is a path from the repository's root. */
const svgText = (url: string): string => (url.startsWith('data:image/svg+xml,') ? decodeURIComponent(url.slice('data:image/svg+xml,'.length)) : bytes(url).toString('utf8'));

/** Problems with the smooth pictures: a key no group has, a file that is no SVG of viewBox "0 0 144 19", or one that loads anything (an href, an @import, a url( but a fragment of its own, an image, a script, a foreignObject). */
function smoothArtProblems(smooth: Readonly<Record<string, string>>, textOf: (file: string) => string): string[] {
  const out: string[] = [];
  for (const [key, url] of Object.entries(smooth)) {
    if (!keys.has(key)) out.push(`${key} is no group's key`);
    const svg = textOf(url);
    if (!/^\s*<svg\b[^>]*\sviewBox=["']0 0 144 19["']/u.test(svg)) out.push(`${key}: ${url} is no SVG with viewBox "0 0 144 19"`);
    if (/href\s*=/iu.test(svg)) out.push(`${key}: ${url} holds an href`);
    if (/@import\b/iu.test(svg)) out.push(`${key}: ${url} holds an @import`);
    if (/url\(\s*(?!['"]?#)/iu.test(svg)) out.push(`${key}: ${url} holds a url( that is not a fragment of its own`);
    for (const tag of ['image', 'script', 'foreignObject']) if (new RegExp(`<${tag}\\b`, 'iu').test(svg)) out.push(`${key}: ${url} holds <${tag}>`);
  }
  return out;
}

const BAR_STYLES: Readonly<Record<string, BarStyle | undefined>> = { house: undefined, 'blue-steel': 'pixel', midnight: undefined, 'hot-rod': undefined, 'fan-site': 'pixel', 'minimal-green': 'flat' };
const withoutComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//gu, '');
/** Problems with the themes' bar styles: each theme's, against the list, and the pixel bar's themes lettering their buttons in Silkscreen and no other theme doing so. */
function themeBarProblems(themes: readonly { key: string; bars?: BarStyle; sheet: string }[]): string[] {
  const out: string[] = [];
  for (const t of themes) {
    if (t.bars !== BAR_STYLES[t.key]) out.push(`${t.key}: bars is ${t.bars ?? 'none'}, not ${BAR_STYLES[t.key] ?? 'none'}`);
    const fonts = [...withoutComments(t.sheet).matchAll(/--kb-button-font\s*:\s*([^;}]+)/gu)].map((m) => m[1]!.trim());
    const pixel = fonts.length > 0 && fonts.every((f) => /^"?Silkscreen\b/u.test(f));
    const anyPixel = fonts.some((f) => /^"?Silkscreen\b/u.test(f));
    if (t.bars === 'pixel' && !pixel) out.push(`${t.key}: a pixel bar's theme must set --kb-button-font to a stack starting with Silkscreen`);
    if (t.bars !== 'pixel' && anyPixel) out.push(`${t.key}: only a pixel bar's theme letters its buttons in Silkscreen`);
  }
  return out;
}
const themeEntries = () => instanceUi.themes.map((t) => ({ key: t.key, bars: t.bars, sheet: bytes(t.href).toString('utf8') }));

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

  test('the themes\' bar styles: Blue Steel and Fan Site pixel, Minimal Green flat, House, Midnight and Hot Debate none, and the pixel ones letter their buttons in Silkscreen', () => {
    expect(instanceUi.themes.map((t) => [t.key, t.bars])).toEqual([['house', undefined], ['blue-steel', 'pixel'], ['midnight', undefined], ['hot-rod', undefined], ['fan-site', 'pixel'], ['minimal-green', 'flat']]);
    expect(themeBarProblems(themeEntries())).toEqual([]);
  });

  test('poisoned: a wrong style, a pixel theme with no Silkscreen buttons and a gel theme with them are each a problem', () => {
    const themes = themeEntries();
    const house = themes.find((t) => t.key === 'house')!;
    const blue = themes.find((t) => t.key === 'blue-steel')!;
    expect(themeBarProblems(themes.map((t) => (t === house ? { ...t, bars: 'pixel' as const } : t)))).toContain('house: bars is pixel, not none');
    const stripped = blue.sheet.replace(/^.*--kb-button-font.*$/gmu, '');
    expect(themeBarProblems(themes.map((t) => (t === blue ? { ...t, sheet: stripped } : t)))).toEqual(["blue-steel: a pixel bar's theme must set --kb-button-font to a stack starting with Silkscreen"]);
    expect(themeBarProblems(themes.map((t) => (t === house ? { ...t, sheet: `${t.sheet}\n:root { --kb-button-font: Silkscreen, monospace; }` } : t)))).toEqual(["house: only a pixel bar's theme letters its buttons in Silkscreen"]);
  });

  test('every key the bars name a smooth picture for is a group, and each picture is an SVG of viewBox "0 0 144 19" that loads nothing', () => {
    const smooth = instanceUi.bars?.smooth ?? {};
    expect(Object.keys(smooth)).toEqual(['personalityCores']);
    expect(smoothArtProblems(smooth, svgText)).toEqual([]);
  });

  test('poisoned: a key no group has, a viewBox of 148 by 19 and an image that loads a URL are each a problem', () => {
    const url = instanceUi.bars!.smooth!.personalityCores!;
    const svg = svgText(url);
    expect(svg).toMatch(/viewBox=["']0 0 144 19["']/u);
    expect(smoothArtProblems({ personalityCorez: url }, () => svg)).toEqual(["personalityCorez is no group's key"]);
    expect(smoothArtProblems({ personalityCores: url }, () => svg.replace(/viewBox=(["'])0 0 144 19\1/u, (_m: string, q: string) => `viewBox=${q}0 0 148 19${q}`))).toEqual([`personalityCores: ${url} is no SVG with viewBox "0 0 144 19"`]);
    expect(smoothArtProblems({ personalityCores: url }, () => svg.replace('</svg>', '<image href="https://example.com/x.png"/></svg>'))).toEqual([`personalityCores: ${url} holds an href`, `personalityCores: ${url} holds <image>`]);
    expect(smoothArtProblems({ personalityCores: url }, () => svg.replace('</svg>', '<rect style="fill:url(https://example.com/x)"/><script/><foreignObject/></svg>'))).toEqual([`personalityCores: ${url} holds a url( that is not a fragment of its own`, `personalityCores: ${url} holds <script>`, `personalityCores: ${url} holds <foreignObject>`]);
    expect(smoothArtProblems({ personalityCores: url }, () => svg.replace('</svg>', '<style>@import "https://example.com/x.css";</style></svg>'))).toEqual([`personalityCores: ${url} holds an @import`]);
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

  test('poisoned: a theme sheet that sets --kb-group-bar-ink or --kb-font-bar-smooth is a problem', () => {
    const [first, ...rest] = themeSheets();
    expect(themeProblems([[first![0], `${first![1]}\n:root { --kb-group-bar-ink: #fff; }`], ...rest])).toEqual([first![0]]);
    expect(themeProblems([[first![0], `${first![1]}\n:root { --kb-font-bar-smooth: Georgia; }`], ...rest])).toEqual([first![0]]);
  });

  test("every group's bar words fit the bar", () => {
    for (const g of all) expect(barProblems(g.badge ?? g.name), g.key).toEqual([]);
    for (const g of all) expect(smoothProblems(g.badge ?? g.name), g.key).toEqual([]);
    expect(barProblems('Personality Cores!!!')).not.toEqual([]);
  });
});
