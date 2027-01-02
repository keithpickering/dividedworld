/**
 * The web app: the composition root where the engine's screens (engine/ui/) and an instance's
 * look and words (instances/<name>/ui/) meet. Its root is web/; the files it imports from the
 * engine and the instance sit above it, so the dev server may read the repository's root.
 *
 * An instance's `ui/public/` is the site's root: Vite's publicDir, copied as it is to the root of
 * web/dist/, so Divided World's favicon.ico and apple-touch-icon.png are served at /favicon.ico and
 * /apple-touch-icon.png (docs/plans/2026-11-02-favicon-design.md §5). The icons' sources sit beside
 * it in `ui/icon/`, which is not served.
 */
import { defineConfig, normalizePath, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { themePreviewPlugin } from '../tools/theme-preview.mjs';
import { pixelArtPlugin } from '../tools/pixel-art.mjs';
import { splashPlugin } from '../tools/splash.mjs';
import { clientMetadataPlugin } from '../tools/client-metadata.mjs';
import { instance } from '../instances/divided-world/index.ts';
import { mailTheme } from '../instances/divided-world/mail/index.ts';
import { fileURLToPath } from 'node:url';
import { SECURITY_HEADERS } from './headers.ts';
import { GLASS } from './src/glass-paths.ts';
import glassData from '../instances/divided-world/ui/glass.json' with { type: 'json' };

const repo = fileURLToPath(new URL('..', import.meta.url));

/**
 * Build options. A sound is never inlined, however small: the mixer fetches it, and the policy's connect-src allows no `data:` URL (e2e/csp.spec.ts holds it).
 * Nor is a baked haze mask (ui/haze/): the engine decodes it from its URL (engine/ui/glass/field.ts), and a mask the bundler inlined would be a `data:` URL the cache cannot share.
 * Nor is Steel Chair's art (steel-chair/art/): solid.ts fetches it, and a file the bundler inlined (meshes.json) is a `data:` URL that connect-src refuses, so the solids would never be drawn.
 * Nor is a moving avatar or its still, and both keep their names (`assetFileNames`): the still's name, `.moves.webp`, is what says there is a `.moving.webp`
 * beside it (engine/rules/moving-avatar.ts), which a hash in the name or a `data:` URL would lose. Only a story ships such a pair.
 * Every other asset keeps the bundler's own limit.
 */
const MOVING_PAIR = /\.(moves|moving)\.webp$/u;
export function buildOptions() {
  const assetFileNames = (asset: { readonly names: readonly string[] }) => (asset.names.some((name) => MOVING_PAIR.test(name)) ? 'assets/[name][extname]' : 'assets/[name]-[hash][extname]');
  return { rolldownOptions: { output: { assetFileNames } }, outDir: 'dist', emptyOutDir: true, assetsInlineLimit: (file: string) => (/\.(mp3|wav|ogg|m4a)$/u.test(file) || MOVING_PAIR.test(file) || /\/ui\/haze\/[^/]+\.webp$/u.test(file) || /\/steel-chair\/art\//u.test(file) ? false : undefined) };
}

/**
 * The staff's ready-made sprites stay out of the browser: only the edge functions draw, and the app imports the whole instance
 * (src/App.tsx), which would send them to every visitor. So the app is given the instance with no `system.drawing`, which an instance
 * may leave out. tools/check-web-bundle.mjs fails a build that holds them, so this cannot stop working in silence.
 */
const DRAWING = normalizePath(fileURLToPath(new URL('../instances/divided-world/system/drawing.ts', import.meta.url)));
export function serverOnlyDrawing(): Plugin {
  return { name: 'server-only-drawing', enforce: 'pre', load: (id) => (id === DRAWING ? 'export const drawing = undefined;' : undefined) };
}

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  publicDir: fileURLToPath(new URL('../instances/divided-world/ui/public', import.meta.url)),
  plugins: [
    serverOnlyDrawing(),
    themePreviewPlugin(),
    pixelArtPlugin(),
    /* The first-load splash's fallback colors are this theme's; the script puts the last-seen ones on top (docs/plans/2026-11-27-first-load-splash-design.md).
       It draws the toolbar on a board path, told from the glass paths the app routes from (src/glass-paths.ts, one map), with this instance's
       throbber strip (ui/index.ts's `throbber`: 10 frames) in its corner (docs/plans/2026-12-06-browser-toolbar-design.md, section 4). */
    splashPlugin({
      fallbackTheme: fileURLToPath(new URL('../instances/divided-world/ui/theme.css', import.meta.url)),
      glassPaths: Object.keys(GLASS),
      /* The desktop outside a windowed board's frame: the glass's ground, the value applyGlass puts on the root for the standard key (glass.json). */
      glassGround: glassData.keys.standard['--kb-glass-ground'].value,
      throbber: { strip: fileURLToPath(new URL('../instances/divided-world/ui/throbber/flip.webp', import.meta.url)), frames: 10 },
    }),
    /* The public file an atproto app is known by, at the instance's own address (the connected accounts plan, Task 8). */
    clientMetadataPlugin({ site: mailTheme.site, name: mailTheme.name, providers: instance.providers }),
    react(),
  ],
  server: { fs: { allow: [repo] } },
  /* `vite preview` answers with the headers the site is served with (headers.ts), so the e2e run is under the real policy. */
  preview: { headers: { ...SECURITY_HEADERS } },
  build: buildOptions(),
});
