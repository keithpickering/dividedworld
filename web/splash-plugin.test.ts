/**
 * @vitest-environment node
 *
 * The splash plugin (tools/splash.mjs), driven through a real `vite build` of a temp root: the built page carries the
 * splash as external files (the page's policy blocks inline script and style), ahead of the app, with the fallback
 * colors of the theme it is given. It runs under node, not jsdom: esbuild refuses jsdom's TextEncoder.
 */
import { describe, expect, test, afterAll } from 'vitest';
import { build } from 'vite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { splashPlugin, declaredIn, pictureIn, fixedValue } from '../tools/splash.mjs';
import { themeBlocks } from '../tools/check-theme.mjs';

const made: string[] = [];
afterAll(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });

const LIGHT = `
:root { --kb-page-bg: #aa0001; --kb-fg: #aa0002; --kb-meter-face: #aa0003; --kb-meter-lo: #aa0004; --kb-meter-hi: #aa0005; --kb-meter-dark: #aa0006; --kb-meter-fill: #aa0007; --kb-radius: 3px; }
`;
const DARK = `
@media (prefers-color-scheme: dark) { :root:not([data-kb-mode="light"]) { --kb-page-bg: #bb0001; --kb-fg: #bb0002; --kb-meter-face: #bb0003; --kb-meter-lo: #bb0004; --kb-meter-hi: #bb0005; --kb-meter-dark: #bb0006; --kb-meter-fill: #bb0007; } }
:root[data-kb-mode="dark"] { --kb-page-bg: #bb0001; --kb-fg: #bb0002; --kb-meter-face: #bb0003; --kb-meter-lo: #bb0004; --kb-meter-hi: #bb0005; --kb-meter-dark: #bb0006; --kb-meter-fill: #bb0007; }
`;

type Options = { base?: string; glassPaths?: string[]; throbber?: boolean; glassGround?: string };

async function viteBuild(theme: string, { base, glassPaths, throbber, glassGround }: Options = {}): Promise<string> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'splash-plugin-'));
  made.push(dir);
  fs.writeFileSync(path.join(dir, 'theme.css'), theme);
  fs.writeFileSync(path.join(dir, 'strip.webp'), 'RIFFnotreallyawebp');
  fs.writeFileSync(path.join(dir, 'main.js'), 'document.getElementById("root").textContent = "app";\n');
  fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html><html><head><meta charset="utf-8"><title>t</title></head><body><div id="root"></div><script type="module" src="/main.js"></script></body></html>');
  await build({
    root: dir,
    configFile: false,
    logLevel: 'silent',
    ...(base ? { base } : {}),
    plugins: [splashPlugin({
      fallbackTheme: path.join(dir, 'theme.css'),
      ...(glassPaths ? { glassPaths } : {}),
      ...(glassGround !== undefined ? { glassGround } : {}),
      ...(throbber ? { throbber: { strip: path.join(dir, 'strip.webp'), frames: 10 } } : {}),
    })],
    build: { outDir: path.join(dir, 'dist'), emptyOutDir: true },
  });
  return dir;
}

async function built(theme: string, options: Options = {}): Promise<{ html: string; css: string; js: string; dir: string }> {
  const { base } = options;
  const dir = await viteBuild(theme, options);
  const html = fs.readFileSync(path.join(dir, 'dist/index.html'), 'utf8');
  const href = /<link[^>]*rel="stylesheet"[^>]*href="([^"]+)"/u.exec(html)?.[1] ?? '';
  const css = href ? fs.readFileSync(path.join(dir, 'dist', href.slice((base ?? '/').length)), 'utf8') : '';
  const src = /<script\b[^>]*\ssrc="([^"]+)"/u.exec(html)?.[1] ?? '';
  const js = src ? fs.readFileSync(path.join(dir, 'dist', src.slice((base ?? '/').length)), 'utf8') : '';
  return { html, css, js, dir };
}

describe('what the plugin copies from the engine fails loudly', () => {
  test('a declaration is read whole: a quoted data URI with a semicolon inside is not cut, and a commented one is not matched', () => {
    const css = `/* --kb-sb-x: url("commented"); */\n:root { --kb-sb-x: url("data:image/svg+xml,a;b"); }`;
    expect(declaredIn(css, '--kb-sb-x', 'f.css')).toBe('url("data:image/svg+xml,a;b")');
  });
  test('a name that is not declared, or only in a comment, throws', () => {
    expect(() => declaredIn('/* --kb-sb-x: 1; */', '--kb-sb-x', 'f.css')).toThrow(/--kb-sb-x/u);
  });
  test('a value that reads another property (var()) throws, since the splash cannot resolve it', () => {
    expect(() => declaredIn(':root { --kb-sb-x: var(--other); }', '--kb-sb-x', 'f.css')).toThrow(/var\(/u);
    expect(() => fixedValue(new Map([['--kb-win-face', 'var(--x)']]), '--kb-win-face', 't.css')).toThrow(/var\(/u);
    expect(() => fixedValue(new Map(), '--kb-win-face', 't.css')).toThrow(/not set/u);
  });
  test('a scrollbar picture that is not a url() throws', () => {
    expect(() => pictureIn(':root { --kb-sb-checker: #fff; }', 'checker', 'f.css')).toThrow(/url\(/u);
    expect(pictureIn(':root { --kb-sb-checker: url("x"); }', 'checker', 'f.css')).toBe('url("x")');
  });
  test('a glass ground that is not a plain color fails the build', async () => {
    for (const bad of ['url(x)', 'var(--x)', 'red;}', '']) await expect(built(LIGHT, { glassGround: bad }), bad).rejects.toThrow(/glassGround/u);
  });
});

describe('splashPlugin', () => {
  test('a two-mode theme: external files, ahead of the app, with light on :root and dark under the media query', async () => {
    const { html, css, dir } = await built(LIGHT + DARK);
    expect(html).not.toMatch(/<style/iu);
    expect(html).not.toMatch(/<script(?![^>]*\ssrc=)[^>]*>/iu);
    const head = /<head>([\s\S]*?)<\/head>/u.exec(html)?.[1] ?? '';
    expect(html.indexOf('<meta charset')).toBeGreaterThan(-1);
    expect(html.indexOf('<meta charset')).toBeLessThan(1024);
    const first = /<script\b[^>]*>/u.exec(head)?.[0] ?? '';
    expect(first).toMatch(/\ssrc="[^"]+"/u);
    expect(first).not.toMatch(/type="module"|\sdefer|\sasync/u);
    expect(html.indexOf('id="kb-splash"')).toBeGreaterThan(html.indexOf('<body'));
    expect(html.indexOf('id="kb-splash"')).toBeLessThan(html.indexOf('id="root"'));
    const js = fs.readFileSync(path.join(dir, 'dist', (/<script\b[^>]*\ssrc="([^"]+)"/u.exec(head)?.[1] ?? '')), 'utf8');
    expect(js).toContain('kb-splash');
    expect(js).not.toMatch(/\bimport\s*\(|^export\s/mu);
    const dark = css.indexOf('@media (prefers-color-scheme: dark)');
    expect(dark).toBeGreaterThan(0);
    const lightPart = css.slice(0, dark);
    expect(lightPart).toMatch(/:root\s*\{[^}]*--kb-splash-page-bg:\s*#aa0001/u);
    expect(lightPart).toMatch(/--kb-splash-meter-fill:\s*#aa0007/u);
    expect(lightPart).toMatch(/--kb-splash-radius:\s*3px/u);
    expect(lightPart).toMatch(/--kb-splash-font:/u);
    expect(lightPart).toMatch(/--kb-splash-size:/u);
    expect(lightPart).toMatch(/--kb-splash-radius-inner:/u);
    const darkPart = css.slice(dark, css.indexOf('.kb-splash'));
    expect(darkPart).toMatch(/--kb-splash-page-bg:\s*#bb0001/u);
    expect(darkPart).toMatch(/--kb-splash-meter-fill:\s*#bb0007/u);
    expect(css).toContain('.kb-splash-meter');
  });

  test("the desktop's ground is the option's, the instance's glass ground, in the stylesheet's fallback", async () => {
    const { css } = await built(LIGHT, { glassGround: '#123456' });
    expect(css).toContain('--kb-splash-glass-ground: #123456;');
  });

  test('a build with no glass ground still draws the desktop in black, the glass tokens\' own default', async () => {
    const { css } = await built(LIGHT);
    expect(css).toContain('--kb-splash-glass-ground: #000;');
  });

  test("the window's sizes and the scrollbar's pictures are the engine's, read from tokens.css and scrollbar.css", async () => {
    const { css } = await built(LIGHT);
    const tokens = themeBlocks(fs.readFileSync(path.join(__dirname, '../engine/ui/tokens.css'), 'utf8')).root;
    for (const [own, theirs] of [['win-face', '--kb-win-face'], ['win-light', '--kb-win-light'], ['win-shadow', '--kb-win-shadow'], ['win-dark', '--kb-win-dark']] as const) {
      expect(css).toContain(`--kb-splash-${own}: ${tokens.get(theirs)};`);
    }
    const sb = fs.readFileSync(path.join(__dirname, '../engine/ui/frame/scrollbar.css'), 'utf8');
    for (const name of ['checker', 'up-off', 'down-off']) {
      const want = new RegExp(`--kb-sb-${name}:\\s*([^;]+);`, 'u').exec(sb)?.[1];
      expect(want, name).toBeTruthy();
      expect(css).toContain(`--kb-splash-sb-${name}: ${want};`);
    }
  });

  test("the throbber box's color is the engine's --kb-tb-throbber-bg, not a literal of the plugin's", async () => {
    const tokens = fs.readFileSync(path.join(__dirname, '../engine/ui/tokens.css'), 'utf8');
    const want = themeBlocks(tokens).root.get('--kb-tb-throbber-bg');
    expect(want).toBeTruthy();
    const { css } = await built(LIGHT);
    expect(css).toContain(`--kb-splash-throbber-bg: ${want};`);
  });

  test('a light-only theme writes no dark block', async () => {
    const { css } = await built(LIGHT);
    expect(css).toMatch(/--kb-splash-page-bg:\s*#aa0001/u);
    expect(css).not.toContain('prefers-color-scheme: dark');
    expect(css).not.toMatch(/#bb00/u);
  });

  test("a dark block that sets only the page and text colors takes the engine's meter colors, which are Windows Classic's in dark as in light", async () => {
    const engine = themeBlocks(fs.readFileSync(path.join(__dirname, '../engine/ui/tokens.css'), 'utf8'));
    const engineDark = new Map([...engine.root, ...engine.dark]);
    const light = `:root[data-kb-mode="light"] { --kb-page-bg: #aa0001; --kb-fg: #aa0002; --kb-meter-face: #aa0003; --kb-meter-lo: #aa0004; --kb-meter-hi: #aa0005; --kb-meter-dark: #aa0006; --kb-meter-fill: #aa0007; }\n`;
    const dark = `:root[data-kb-mode="dark"] { --kb-page-bg: #bb0001; --kb-fg: #bb0002; }\n@media (prefers-color-scheme: dark) { :root:not([data-kb-mode="light"]) { --kb-page-bg: #bb0001; --kb-fg: #bb0002; } }\n`;
    const { css } = await built(light + dark);
    const darkPart = css.slice(css.indexOf('@media (prefers-color-scheme: dark)'), css.indexOf('.kb-splash'));
    expect(darkPart).toMatch(/--kb-splash-page-bg:\s*#bb0001/u);
    for (const t of ['face', 'lo', 'hi', 'dark', 'fill']) {
      const want = engineDark.get(`--kb-meter-${t}`) ?? '';
      expect(want).not.toBe('');
      expect(darkPart).toContain(`--kb-splash-meter-${t}: ${want};`);
    }
  });

  test("the toolbar's words and Address well are the engine's --kb-tb-black and --kb-tb-white in both modes, whatever the theme sets", async () => {
    const tokens = fs.readFileSync(path.join(__dirname, '../engine/ui/tokens.css'), 'utf8');
    const root = themeBlocks(tokens).root;
    const { css } = await built(LIGHT + DARK);
    expect(root.get('--kb-tb-white')).toBeTruthy();
    expect(root.get('--kb-tb-black')).toBeTruthy();
    expect(css).toContain(`--kb-splash-tb-paper: ${root.get('--kb-tb-white')};`);
    expect(css).toContain(`--kb-splash-tb-ink: ${root.get('--kb-tb-black')};`);
    /* Set once, outside the dark block: a dark mode does not change them. */
    expect(/@media \(prefers-color-scheme: dark\) \{[\s\S]*?\n\}\n/u.exec(css)?.[0]).not.toContain('--kb-splash-tb-');
  });

  test('a fallback theme with a var() that resolves to nothing fails the build', async () => {
    await expect(viteBuild(LIGHT + ':root { --kb-meter-fill: var(--kb-no-such-token); }\n')).rejects.toThrow(/resolves to nothing/u);
  });

  test("under a sub-path base the page names the assets under it", async () => {
    const { html } = await built(LIGHT, { base: '/sub/' });
    expect(/<script\b[^>]*\ssrc="([^"]+)"/u.exec(html)?.[1]).toMatch(/^\/sub\/assets\//u);
    expect(/<link[^>]*rel="stylesheet"[^>]*href="([^"]+)"/u.exec(html)?.[1]).toMatch(/^\/sub\/assets\//u);
  });

  test('the glass paths are written into the splash script as the list it is given', async () => {
    const { js } = await built(LIGHT, { glassPaths: ['/settings', '/sign-in'] });
    expect(js).toContain('"/settings"');
    expect(js).toContain('"/sign-in"');
    expect(js).toMatch(/glassPaths:\[\s*"\/settings",\s*"\/sign-in"\s*\]/u);
  });

  test('a build with no glass paths hands the script an empty list', async () => {
    const { js } = await built(LIGHT);
    expect(js).toMatch(/glassPaths:\[\]/u);
  });

  test("the instance's strip is emitted as an asset and its URL and frame count are written into the stylesheet", async () => {
    const { html, css, dir } = await built(LIGHT, { throbber: true });
    const url = /--kb-splash-throbber:\s*url\("([^"]+)"\)/u.exec(css)?.[1] ?? '';
    expect(url).toMatch(/^\/assets\/strip-[\w-]+\.webp$/u);
    expect(fs.existsSync(path.join(dir, 'dist', url.slice(1)))).toBe(true);
    expect(css).toMatch(/--kb-splash-throbber-frames:\s*10\b/u);
    expect(html).not.toMatch(/kb-splash-globe/u);
  });

  test('a build with no throbber writes the default globe as an inline SVG and no strip', async () => {
    const { html, css } = await built(LIGHT);
    expect(html).toMatch(/<svg[^>]*kb-splash-globe/u);
    expect(css).toMatch(/--kb-splash-throbber:\s*none/u);
    expect(html).not.toMatch(/\sstyle\s*=/iu);
  });

  test('the strip is served under the sub-path base', async () => {
    const { css } = await built(LIGHT, { base: '/sub/', throbber: true });
    expect(/--kb-splash-throbber:\s*url\("([^"]+)"\)/u.exec(css)?.[1]).toMatch(/^\/sub\/assets\/strip-/u);
  });
});
