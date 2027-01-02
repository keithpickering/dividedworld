/**
 * @vitest-environment node
 *
 * The web app's Vite config: what the build is told about which assets to inline (web/vite.config.ts). The csp spec (e2e/csp.spec.ts) holds that the
 * built site has no `data:` sound; this holds the rule itself, file by file.
 */
import { describe, expect, test } from 'vitest';
import { fileURLToPath } from 'node:url';
import { normalizePath } from 'vite';
import config, { buildOptions, serverOnlyDrawing } from './vite.config.ts';

type Limit = (file: string) => boolean | undefined;
const built = () => buildOptions() as { assetsInlineLimit: Limit; outDir: string; emptyOutDir: boolean };
const limit: Limit = (file) => built().assetsInlineLimit(file);

describe('assetsInlineLimit', () => {
  test('a sound is never inlined, whatever its format', () => {
    for (const ext of ['mp3', 'wav', 'ogg', 'm4a']) expect(limit(`/repo/ui/sounds/ding.${ext}`), ext).toBe(false);
  });
  test('only a file that ends in a sound extension counts as a sound', () => {
    expect(limit('/repo/ui/ding.mp3.png')).toBeUndefined();
    expect(limit('/repo/ui/mp3')).toBeUndefined();
    expect(limit('/repo/ui/ding.mp3x')).toBeUndefined();
    expect(limit('/repo/ui/ding.flac')).toBeUndefined();
  });
  test('a baked haze mask is never inlined, but another webp or another haze file is left to the bundler', () => {
    expect(limit('/repo/instances/divided-world/ui/haze/mask.webp')).toBe(false);
    expect(limit('/repo/instances/divided-world/ui/other/mask.webp')).toBeUndefined();
    expect(limit('/repo/instances/divided-world/ui/haze/mask.png')).toBeUndefined();
    expect(limit('/repo/instances/divided-world/ui/haze/deeper/mask.webp')).toBeUndefined();
    expect(limit('/repo/instances/divided-world/ui/haze/mask.webp.png')).toBeUndefined();
    expect(limit('/repo/instances/divided-world/ui/hazy/mask.webp')).toBeUndefined();
  });
  test('Steel Chair\'s art is never inlined, whatever its type or depth', () => {
    for (const f of ['meshes.json', 'meshes.bin', 'matcaps.webp', 'wear-chair.webp']) expect(limit(`/repo/instances/divided-world/ui/steel-chair/art/${f}`), f).toBe(false);
    expect(limit('/repo/instances/divided-world/ui/steel-chair/art/sub/x.json')).toBe(false);
    expect(limit('/repo/instances/divided-world/ui/steel-chair/chair.png')).toBeUndefined();
    expect(limit('/repo/instances/divided-world/ui/steel-chair-art/x.json')).toBeUndefined();
  });
  test('any other asset keeps the bundler\'s own limit', () => {
    expect(limit('/repo/instances/divided-world/ui/icon.svg')).toBeUndefined();
    expect(limit('/repo/web/logo.png')).toBeUndefined();
  });
});

describe('the build', () => {
  test('goes to dist, emptied first', () => {
    expect(built().outDir).toBe('dist');
    expect(built().emptyOutDir).toBe(true);
  });
});

describe('a moving avatar and its still', () => {
  const named = (...names: string[]) => (built() as unknown as { rolldownOptions: { output: { assetFileNames: (a: { names: string[] }) => string } } }).rolldownOptions.output.assetFileNames({ names });
  test('are never inlined, since a data: URL has no name to pair them by', () => {
    for (const f of ['a.moves.webp', 'a.moving.webp']) expect(limit(`/repo/engine/ui/postbit/${f}`), f).toBe(false);
    expect(limit('/repo/engine/ui/postbit/a.webp')).toBeUndefined();
  });
  test('keep their names, and every other asset is hashed', () => {
    for (const f of ['a.moves.webp', 'a.moving.webp']) expect(named(f), f).toBe('assets/[name][extname]');
    expect(named('a.webp')).toBe('assets/[name]-[hash][extname]');
    /* One file the bundler met under two names is one asset. */
    expect(named('copy.webp', 'a.moves.webp')).toBe('assets/[name][extname]');
    expect(named('a.moving.png')).toBe('assets/[name]-[hash][extname]');
  });
});

describe('what the browser is not sent', () => {
  type Loads = { readonly name?: string; readonly load?: (id: string) => string | undefined };
  const drawing = normalizePath(fileURLToPath(new URL('../instances/divided-world/system/drawing.ts', import.meta.url)));
  const load = (id: string) => (serverOnlyDrawing() as Loads).load?.(id);
  test('the app is built with the plugin', () => {
    expect(serverOnlyDrawing().name).toBe('server-only-drawing');
    expect((config.plugins as readonly Loads[]).filter((p) => p.name === 'server-only-drawing')).toHaveLength(1);
  });
  test('the staff\'s ready-made sprites are an empty module in the web app', () => {
    expect(load(drawing)).toBe('export const drawing = undefined;');
  });
  test('every other file is left to the bundler', () => {
    for (const other of [drawing.replace('drawing.ts', 'index.ts'), `${drawing}x`, drawing.replace('divided-world', 'another')]) expect(load(other), other).toBeUndefined();
  });
});
