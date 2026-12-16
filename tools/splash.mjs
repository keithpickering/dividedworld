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
 * The composition root also gives it two things only it knows (docs/plans/2026-12-06-browser-toolbar-design.md, section 4): the glass
 * paths (`glassPaths`, the one map the app routes from), written into the script as a JSON array so it can tell a board path from
 * a glass one; and the instance's throbber strip (`throbber`: the file and its frame count), emitted as an asset and named in the
 * stylesheet as --kb-splash-throbber and --kb-splash-throbber-frames. With no strip the markup draws the engine's own globe. The glass's
 * ground (`glassGround`, the instance's glass.json) is the third: the desktop a windowed board stands on (design, section 8). The plugin
 * names no instance: all come in as options.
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
/** Not colors and not saved by the script: the plain values the splash's text and meter take from the theme, keyed by the splash's own custom property (its value is the theme token it reads). */
const PLAIN = { '--kb-splash-font': '--kb-font-body', '--kb-splash-chrome-font': '--kb-font-chrome', '--kb-splash-size': '--kb-size-small', '--kb-splash-radius': '--kb-radius', '--kb-splash-radius-inner': '--kb-radius-inner' };
const TOKENS_CSS = path.join(repoRoot, 'engine/ui/tokens.css');
const SCROLLBAR_CSS = path.join(repoRoot, 'engine/ui/frame/scrollbar.css');
/** The saved token no theme sets: the glass's ground, which the app's stylesheet gets from the instance's glass.json (applyGlass writes it on the root), so the plugin takes it as an option. */
const GLASS_GROUND = '--kb-glass-ground';
/** The engine's own pictures of the window's scrollbar (scrollbar.css's `--kb-sb-*`), the splash's empty bar's checker and gray arrows. */
const SCROLLBAR_PICTURES = ['checker', 'up-off', 'down-off'];
/** @type {import('esbuild').BuildOptions} */
const ESBUILD = { bundle: true, write: false, metafile: true, logLevel: 'silent' };

/**
 * The value of custom property `name` as a stylesheet's text declares it, whole: comments are not read, and a `;` inside a quote or a
 * parenthesis (a data URI) does not end it. It throws where the name is not declared or its value reads another property, which the
 * splash cannot resolve.
 * @param {string} text the stylesheet
 * @param {string} name the custom property, with its `--`
 * @param {string} file the file's path, for the message
 * @returns {string}
 */
export function declaredIn(text, name, file) {
  const bare = text.replace(/\/\*[\s\S]*?\*\//gu, '');
  const at = new RegExp(`(?:^|[;{}\\s])${name}\\s*:`, 'u').exec(bare);
  if (!at) throw new Error(`${file}: ${name} is not declared`);
  let quote = '';
  let depth = 0;
  let value = '';
  for (let i = at.index + at[0].length; i < bare.length; i++) {
    const c = bare[i];
    if (quote) { if (c === quote) quote = ''; }
    else if (c === '"' || c === "'") quote = c;
    else if (c === '(') depth++;
    else if (c === ')') depth--;
    else if ((c === ';' || c === '}') && depth <= 0) break;
    value += c;
  }
  value = value.trim();
  if (value === '') throw new Error(`${file}: ${name} is empty`);
  if (value.includes('var(')) throw new Error(`${file}: ${name} reads another property (${value}); the splash cannot resolve it`);
  return value;
}

/** A scrollbar picture (`--kb-sb-<name>`) from scrollbar.css's text: a url(), or it throws. */
export function pictureIn(text, name, file) {
  const value = declaredIn(text, `--kb-sb-${name}`, file);
  if (!value.startsWith('url(')) throw new Error(`${file}: --kb-sb-${name} is not a url() (${value})`);
  return value;
}

/** An engine token on :root (a block `themeBlocks` read), or it throws where it is missing or reads another property. */
export function fixedValue(root, name, file) {
  const value = root.get(name);
  if (!value) throw new Error(`${file}: ${name} is not set on :root`);
  if (value.includes('var(')) throw new Error(`${file}: ${name} reads another property (${value}); the splash cannot resolve it`);
  return value;
}

/** The files an esbuild result read, as absolute paths (its metafile's inputs are relative to the working directory; the stdin entry is no file). */
function inputsOf(result) {
  return Object.keys(result.metafile.inputs).map((f) => path.resolve(f)).filter((f) => fs.existsSync(f));
}

/**
 * The splash's page script, as an IIFE: boot.ts with the load limit, the glass paths and the real globals.
 * @param {readonly string[]} glassPaths the paths that are glass pages
 * @returns {Promise<{ text: string, files: string[] }>} the script and the source files it was bundled from
 */
async function scriptSource(glassPaths) {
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
  glassPaths: ${JSON.stringify([...glassPaths])},
});`,
      resolveDir: SPLASH_DIR,
      sourcefile: 'splash-entry.ts',
    },
    ...ESBUILD, format: 'iife', platform: 'browser', target: 'es2020', minify: true,
  });
  return { text: r.outputFiles[0].text, files: inputsOf(r) };
}

/**
 * The markup and the saved tokens' names, from the TypeScript sources.
 * @param {boolean} [globe] whether the throbber corner draws the engine's own globe (an instance with no strip)
 * @returns {Promise<{ html: string, tokens: string[], isPlainColor: (v: unknown) => boolean, files: string[] }>} with the source files they were read from
 */
async function markupAndTokens(globe = true) {
  const r = await build({
    stdin: {
      contents: "export { splashHtml } from './markup.ts'; export { SPLASH_TOKENS, isPlainColor } from './stored.ts';",
      resolveDir: SPLASH_DIR,
      sourcefile: 'splash-parts.ts',
    },
    ...ESBUILD, format: 'esm', platform: 'node',
  });
  const mod = await import(`data:text/javascript;base64,${Buffer.from(r.outputFiles[0].text).toString('base64')}`);
  return { html: mod.splashHtml(globe), tokens: mod.SPLASH_TOKENS, isPlainColor: mod.isPlainColor, files: inputsOf(r) };
}

/**
 * The stylesheet: the fallback block(s), then splash.css. A fault in the theme throws.
 * @param {string} fallbackTheme the path of the theme whose colors are the fallback
 * @param {{ url: string, frames: number } | null} strip the throbber strip's URL and frame count, or null for none
 * @param {string} glassGround the glass's ground color, which the desktop outside the window is drawn in
 * @returns {Promise<{ text: string, files: string[] }>} the stylesheet and the files it was read from
 */
async function styleSource(fallbackTheme, strip, glassGround) {
  const { tokens: saved, isPlainColor, files } = await markupAndTokens();
  /* The ground is written into the stylesheet as it is: only a plain color, by the rule the saved tokens are held to. */
  if (!isPlainColor(glassGround)) throw new Error(`splashPlugin: glassGround ${JSON.stringify(glassGround)} is not a plain color`);
  /* The theme holds every saved token but the glass's ground. */
  const tokens = saved.filter((t) => t !== GLASS_GROUND);
  const asked = [...tokens, ...Object.values(PLAIN)];
  const text = fs.readFileSync(fallbackTheme, 'utf8');
  const preview = previewOf(text, undefined, asked);
  /* The engine's own dark meter colors sit in tokens.css's dark blocks, which previewOf's defaults (its :root) leave out: a theme
     that does not set them would draw the light meter on a dark page. So the dark mode is read again over the engine's dark defaults. */
  const engine = themeBlocks(fs.readFileSync(TOKENS_CSS, 'utf8'));
  const darkPreview = previewOf(text, new Map([...engine.root, ...engine.dark]), asked);
  if (preview.dark && darkPreview.dark) preview.dark = darkPreview.dark;
  if (preview.faults.length) throw new Error(`${fallbackTheme}: ${preview.faults.join('; ')}`);
  /* A theme with one mode holds that mode's values on :root; one with both has light on :root and dark under the device's choice. */
  const base = preview.light ?? preview.dark;
  const lines = (values, names) => names.map((t) => `  --kb-splash-${t.slice('--kb-'.length)}: ${values[t]};`).join('\n');
  let css = `:root {\n${lines(base, tokens)}\n${Object.entries(PLAIN).map(([own, theme]) => `  ${own}: ${base[theme]};`).join('\n')}\n}\n`;
  if (preview.light && preview.dark) css += `@media (prefers-color-scheme: dark) {\n  :root {\n${lines(preview.dark, tokens).replace(/^/gmu, '  ')}\n  }\n}\n`;
  /* Not themed and not saved: the throbber's box takes the engine's own color (--kb-tb-throbber-bg, black in every theme), and its picture is the instance's. */
  const throbber = strip ? `url(${JSON.stringify(strip.url)})` : 'none';
  const throbberBg = engine.root.get('--kb-tb-throbber-bg');
  if (!throbberBg) throw new Error(`${TOKENS_CSS}: --kb-tb-throbber-bg is not set on :root`);
  /* The title bar's default pair, Windows' own navy and light blue in every theme: the colors the splash draws until a record gives the player's. */
  const [titlebarFrom, titlebarTo] = ['--kb-titlebar-default-from', '--kb-titlebar-default-to'].map((t) => {
    const v = engine.root.get(t);
    if (!v) throw new Error(`${TOKENS_CSS}: ${t} is not set on :root`);
    return v;
  });
  /* Nor are the toolbar's words and Address well: Windows Classic's black and white in every theme (design, section 2). */
  const [tbWhite, tbBlack] = ['--kb-tb-white', '--kb-tb-black'].map((t) => {
    const v = engine.root.get(t);
    if (!v) throw new Error(`${TOKENS_CSS}: ${t} is not set on :root`);
    return v;
  });
  /* The window's frame and the desktop (design, section 8): the engine's fixed Windows colors, the window's size, the scrollbar's pictures, and the glass's ground. */
  const fixed = (t) => fixedValue(engine.root, t, TOKENS_CSS);
  const scrollbar = fs.readFileSync(SCROLLBAR_CSS, 'utf8');
  const picture = (name) => pictureIn(scrollbar, name, SCROLLBAR_CSS);
  css += `:root {\n  --kb-splash-glass-ground: ${glassGround};\n  --kb-splash-window-max: ${fixed('--kb-window-max')};\n  --kb-splash-window-edge: ${fixed('--kb-window-edge')};\n${['face', 'light', 'shadow', 'dark'].map((n) => `  --kb-splash-win-${n}: ${fixed(`--kb-win-${n}`)};`).join('\n')}\n${SCROLLBAR_PICTURES.map((n) => `  --kb-splash-sb-${n}: ${picture(n)};`).join('\n')}\n}\n`;
  css += `:root {\n  --kb-splash-titlebar-from: ${titlebarFrom};\n  --kb-splash-titlebar-to: ${titlebarTo};\n  --kb-splash-tb-paper: ${tbWhite};\n  --kb-splash-tb-ink: ${tbBlack};\n  --kb-splash-throbber-bg: ${throbberBg};\n  --kb-splash-throbber: ${throbber};\n  --kb-splash-throbber-frames: ${strip ? strip.frames : 1};\n}\n`;
  return { text: css + '\n' + fs.readFileSync(CSS_FILE, 'utf8'), files: [...files, fallbackTheme, TOKENS_CSS, SCROLLBAR_CSS, CSS_FILE] };
}

/**
 * The plugin. A fault in the fallback theme throws at `vite build`'s start and at the dev server's start.
 * @param {{ fallbackTheme: string, glassPaths?: readonly string[], throbber?: { strip: string, frames: number }, glassGround?: string }} options the path of
 *   the theme whose colors are the fallback; the paths that are glass pages; the throbber strip's file with its frame count; and the glass's ground
 *   color (the instance's glass.json), which a window wider than the board's stands on and which no theme sets; black, the glass tokens' own default, where none is given
 * @returns {import('vite').Plugin}
 */
export function splashPlugin({ fallbackTheme, glassPaths = [], throbber, glassGround = '#000' }) {
  let config;
  const emitted = {};
  /* The strip as the page names it: its hashed asset in a build, the dev server's own path otherwise. */
  const strip = () => (throbber ? { url: emitted.strip ?? '/@kayfabb/throbber.webp', frames: throbber.frames } : null);
  return {
    name: 'kayfabb-splash',
    configResolved(c) { config = c; },
    async buildStart() {
      const build = config.command === 'build';
      /* The strip is emitted first, so the stylesheet can name it by its hashed name. */
      if (throbber && build) {
        const name = path.basename(throbber.strip);
        emitted.strip = config.base + this.getFileName(this.emitFile({ type: 'asset', name, source: fs.readFileSync(throbber.strip) }));
      }
      /* Both are made here in either mode, so a fault throws at startup; every file they read is watched. */
      const style = await styleSource(fallbackTheme, strip(), glassGround);
      const script = await scriptSource(glassPaths);
      for (const f of new Set([...style.files, ...script.files, ...(throbber ? [throbber.strip] : [])])) this.addWatchFile(f);
      if (!build) return;
      /* Assets with their source in hand have their hashed names at once, so the page can name them. */
      emitted.css = this.getFileName(this.emitFile({ type: 'asset', name: 'splash.css', source: style.text }));
      emitted.js = this.getFileName(this.emitFile({ type: 'asset', name: 'splash.js', source: script.text }));
    },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = (req.url ?? '').split('?')[0];
        if (throbber && url === '/@kayfabb/throbber.webp') {
          res.setHeader('Content-Type', 'image/webp');
          res.setHeader('Cache-Control', 'no-cache');
          res.end(fs.readFileSync(throbber.strip));
          return;
        }
        if (url !== '/@kayfabb/splash.css' && url !== '/@kayfabb/splash.js') return next();
        try {
          const css = url.endsWith('.css');
          const { text } = css ? await styleSource(fallbackTheme, strip(), glassGround) : await scriptSource(glassPaths);
          res.setHeader('Content-Type', css ? 'text/css; charset=utf-8' : 'text/javascript; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache');
          res.end(text);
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
        const { html: markup } = await markupAndTokens(!throbber);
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
