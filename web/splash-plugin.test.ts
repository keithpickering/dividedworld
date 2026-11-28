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
import { splashPlugin } from '../tools/splash.mjs';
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

async function viteBuild(theme: string, base?: string): Promise<string> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'splash-plugin-'));
  made.push(dir);
  fs.writeFileSync(path.join(dir, 'theme.css'), theme);
  fs.writeFileSync(path.join(dir, 'main.js'), 'document.getElementById("root").textContent = "app";\n');
  fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html><html><head><meta charset="utf-8"><title>t</title></head><body><div id="root"></div><script type="module" src="/main.js"></script></body></html>');
  await build({
    root: dir,
    configFile: false,
    logLevel: 'silent',
    ...(base ? { base } : {}),
    plugins: [splashPlugin({ fallbackTheme: path.join(dir, 'theme.css') })],
    build: { outDir: path.join(dir, 'dist'), emptyOutDir: true },
  });
  return dir;
}

async function built(theme: string, base?: string): Promise<{ html: string; css: string; dir: string }> {
  const dir = await viteBuild(theme, base);
  const html = fs.readFileSync(path.join(dir, 'dist/index.html'), 'utf8');
  const href = /<link[^>]*rel="stylesheet"[^>]*href="([^"]+)"/u.exec(html)?.[1] ?? '';
  const css = href ? fs.readFileSync(path.join(dir, 'dist', href.slice((base ?? '/').length)), 'utf8') : '';
  return { html, css, dir };
}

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

  test('a light-only theme writes no dark block', async () => {
    const { css } = await built(LIGHT);
    expect(css).toMatch(/--kb-splash-page-bg:\s*#aa0001/u);
    expect(css).not.toContain('prefers-color-scheme: dark');
    expect(css).not.toMatch(/#bb00/u);
  });

  test("a dark block that sets only the page and text colors takes the engine's dark meter colors", async () => {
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

  test('a fallback theme with a var() that resolves to nothing fails the build', async () => {
    await expect(viteBuild(LIGHT + ':root { --kb-meter-fill: var(--kb-no-such-token); }\n')).rejects.toThrow(/resolves to nothing/u);
  });

  test("under a sub-path base the page names the assets under it", async () => {
    const { html } = await built(LIGHT, '/sub/');
    expect(/<script\b[^>]*\ssrc="([^"]+)"/u.exec(html)?.[1]).toMatch(/^\/sub\/assets\//u);
    expect(/<link[^>]*rel="stylesheet"[^>]*href="([^"]+)"/u.exec(html)?.[1]).toMatch(/^\/sub\/assets\//u);
  });
});
