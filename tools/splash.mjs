/**
 * The first-load splash's build plugin: a lone copy of the banner's loading meter, shown on the empty page while the
 * bundle loads (docs/plans/2026-11-27-first-load-splash-design.md). It puts, before the app and as files of their own
 * (the page's policy allows no inline script or style):
 *   - a stylesheet: the fallback colors of one theme (`fallbackTheme`) as `--kb-splash-*` custom properties, then
 *     engine/ui/frame/splash/splash.css. The fallback is read by theme-preview.mjs's `previewOf`, the same walk (theme
 *     blocks, then engine/ui/tokens.css) the theme picker's miniature uses, so a color is written once. Colors the
 *     player last saw are set on the root's inline style by the script, which wins over both.
 *   - a classic script, first in <head>: engine/ui/frame/splash/boot.ts bundled to one IIFE with the real globals.
 *   - the markup, first in <body>, before #root.
 * The sources are TypeScript and this is a plain .mjs run under `vite build`, Vitest and the dev server alike, so they are
 * read by esbuild (Vite's own dependency), never imported directly. Build emits both files as hashed assets; the dev server
 * answers /@kayfabb/splash.css and /@kayfabb/splash.js, rebuilding each from its sources on every request.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { previewOf } from './theme-preview.mjs';
import { themeBlocks } from './check-theme.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SPLASH_DIR = path.join(repoRoot, 'engine/ui/frame/splash');
const CSS_FILE = path.join(SPLASH_DIR, 'splash.css');
const WATCHED = [CSS_FILE, path.join(SPLASH_DIR, 'boot.ts'), path.join(SPLASH_DIR, 'stored.ts'), path.join(SPLASH_DIR, 'markup.ts'), path.join(SPLASH_DIR, '../address.ts'), path.join(repoRoot, 'engine/ui/ahead.ts'), path.join(repoRoot, 'engine/ui/tokens.css')];
/** Not colors and not saved by the script: the plain values the splash's text and meter take from the theme, by their theme token. */
const PLAIN = { '--kb-splash-font': '--kb-font-body', '--kb-splash-size': '--kb-size-small', '--kb-splash-radius': '--kb-radius', '--kb-splash-radius-inner': '--kb-radius-inner' };

/** The splash's page script, as an IIFE: boot.ts with the load limit and the real globals. */
async function scriptSource() {
  const r = await build({
    stdin: {
      contents: `import { bootSplash } from './boot.ts';
import { LOAD_LIMIT_MS } from '../../ahead.ts';
bootSplash({
  doc: document,
  storage: (() => { try { return window.localStorage; } catch { return null; } })(),
  dark: (() => { try { return window.matchMedia('(prefers-color-scheme: dark)').matches; } catch { return false; } })(),
  now: () => performance.now(),
  setTimeout: (fn, ms) => window.setTimeout(fn, ms),
  limitMs: LOAD_LIMIT_MS,
});`,
      resolveDir: SPLASH_DIR,
      sourcefile: 'splash-entry.ts',
    },
    bundle: true, write: false, format: 'iife', platform: 'browser', target: 'es2020', minify: true, logLevel: 'silent',
  });
  return r.outputFiles[0].text;
}

/** The markup and the saved tokens' names, from the TypeScript sources. */
async function markupAndTokens() {
  const r = await build({
    stdin: {
      contents: "export { SPLASH_HTML } from './markup.ts'; export { SPLASH_TOKENS } from './stored.ts';",
      resolveDir: SPLASH_DIR,
      sourcefile: 'splash-parts.ts',
    },
    bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'silent',
  });
  const mod = await import(`data:text/javascript;base64,${Buffer.from(r.outputFiles[0].text).toString('base64')}`);
  return { html: mod.SPLASH_HTML, tokens: mod.SPLASH_TOKENS };
}

/** The stylesheet: the fallback block(s), then splash.css. */
async function styleSource(fallbackTheme) {
  const { tokens } = await markupAndTokens();
  const asked = [...tokens, ...Object.values(PLAIN)];
  const text = fs.readFileSync(fallbackTheme, 'utf8');
  const preview = previewOf(text, undefined, asked);
  /* The engine's own dark meter colors sit in tokens.css's dark blocks, which previewOf's defaults (its :root) leave out: a theme
     that does not set them would draw the light meter on a dark page. So the dark mode is read again over the engine's dark defaults. */
  const engine = themeBlocks(fs.readFileSync(path.join(repoRoot, 'engine/ui/tokens.css'), 'utf8'));
  const darkPreview = previewOf(text, new Map([...engine.root, ...engine.dark]), asked);
  if (preview.dark && darkPreview.dark) preview.dark = darkPreview.dark;
  if (preview.faults.length) throw new Error(`${fallbackTheme}: ${preview.faults.join('; ')}`);
  /* A theme with one mode holds that mode's values on :root; one with both has light on :root and dark under the device's choice. */
  const base = preview.light ?? preview.dark;
  const lines = (values, names) => names.map((t) => `  --kb-splash-${t.slice('--kb-'.length)}: ${values[t]};`).join('\n');
  let css = `:root {\n${lines(base, tokens)}\n${Object.entries(PLAIN).map(([own, theme]) => `  ${own}: ${base[theme]};`).join('\n')}\n}\n`;
  if (preview.light && preview.dark) css += `@media (prefers-color-scheme: dark) {\n  :root {\n${lines(preview.dark, tokens).replace(/^/gmu, '  ')}\n  }\n}\n`;
  return css + '\n' + fs.readFileSync(CSS_FILE, 'utf8');
}

/**
 * @param {{ fallbackTheme: string }} options the path of the theme whose colors are the fallback
 */
export function splashPlugin({ fallbackTheme }) {
  let config;
  const emitted = {};
  return {
    name: 'kayfabb-splash',
    configResolved(c) { config = c; },
    async buildStart() {
      for (const f of [...WATCHED, fallbackTheme]) this.addWatchFile(f);
      if (config.command !== 'build') return;
      /* Assets with their source in hand have their hashed names at once, so the page can name them. */
      emitted.css = this.getFileName(this.emitFile({ type: 'asset', name: 'splash.css', source: await styleSource(fallbackTheme) }));
      emitted.js = this.getFileName(this.emitFile({ type: 'asset', name: 'splash.js', source: await scriptSource() }));
    },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = (req.url ?? '').split('?')[0];
        if (url !== '/@kayfabb/splash.css' && url !== '/@kayfabb/splash.js') return next();
        try {
          const css = url.endsWith('.css');
          res.setHeader('Content-Type', css ? 'text/css' : 'text/javascript');
          res.setHeader('Cache-Control', 'no-cache');
          res.end(css ? await styleSource(fallbackTheme) : await scriptSource());
        } catch (e) { next(e); }
      });
    },
    transformIndexHtml: {
      order: 'post',
      async handler(html) {
        const dev = config.command !== 'build';
        const base = dev ? '/@kayfabb/' : config.base;
        const css = dev ? `${base}splash.css` : base + emitted.css;
        const js = dev ? `${base}splash.js` : base + emitted.js;
        const { html: markup } = await markupAndTokens();
        return {
          html: html.replace(/<body[^>]*>/u, (m) => `${m}\n${markup}`),
          tags: [
            { tag: 'script', attrs: { src: js }, injectTo: 'head-prepend' },
            { tag: 'link', attrs: { rel: 'stylesheet', href: css }, injectTo: 'head-prepend' },
          ],
        };
      },
    },
  };
}
