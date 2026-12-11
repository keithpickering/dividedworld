import { describe, expect, it, vi } from 'vitest';
import glassData from './glass.json';
import { hazeMasks } from './haze.ts';
import { hazeMotion } from './haze-motion.ts';
import manifest from './haze-motion/manifest.json';
import { instanceUi } from './index.ts';

/* The instance supplies the field's loops (docs/plans/2026-12-10-haze-motion-plan.md, Task 3): one band for each layer of the field it moves, inside its frame. */
describe('the field in motion', () => {
  const field = instanceUi.glass.smoke.field;
  const cases = [
    ['wide', field.motion?.wide, field.layers],
    ['narrow', field.motion?.narrow, field.narrow ?? []],
  ] as const;
  for (const [name, motion, layers] of cases) {
    it(`supplies the ${name} loop with a band for each of its layers, inside the frame`, () => {
      expect(motion, `${name} loop`).toBeDefined();
      if (!motion) return;
      expect(motion.sources.length).toBeGreaterThan(0);
      for (const source of motion.sources) expect(source.src).toMatch(/\.webm/);
      expect(motion.layers).toHaveLength(layers.length);
      for (const { rect, view } of motion.layers) {
        expect(rect.x + rect.width).toBeLessThanOrEqual(motion.width);
        expect(rect.y + rect.height).toBeLessThanOrEqual(motion.height);
        expect(view.y + view.height).toBeLessThanOrEqual(motion.view.height);
        expect(view.height).toBe(rect.height);
      }
    });
  }
});

/* The loops are the manifest's, as recorded, and the theme carries them beside what glass.json already says of the field. */
describe('the loops as recorded', () => {
  for (const name of ['wide', 'narrow'] as const) {
    it(`gives the ${name} loop the manifest's frame, view and bands, frozen`, () => {
      const m = manifest[name];
      const loop = hazeMotion[name];
      expect(loop.sources).toHaveLength(m.sources.length);
      m.sources.forEach((r, i) => expect(loop.sources[i]!.src).toContain(r.file.replace('.webm', '')));
      expect([loop.seconds, loop.fps, loop.width, loop.height]).toEqual([m.seconds, m.fps, m.width, m.height]);
      expect(loop.view).toEqual(m.view);
      expect(loop.layers).toEqual(m.layers.map((l) => ({ rect: l.rect, view: l.view })));
      expect(Object.isFrozen(loop)).toBe(true);
      expect(Object.isFrozen(loop.view)).toBe(true);
      expect(Object.isFrozen(loop.layers)).toBe(true);
      expect(Object.isFrozen(loop.sources)).toBe(true);
      for (const x of loop.sources) expect(Object.isFrozen(x)).toBe(true);
      for (const l of loop.layers) {
        expect(Object.isFrozen(l)).toBe(true);
        expect(Object.isFrozen(l.rect)).toBe(true);
        expect(Object.isFrozen(l.view)).toBe(true);
      }
    });
  }

  it('is both loops, frozen', () => {
    expect(Object.keys(hazeMotion).sort()).toEqual(['narrow', 'wide']);
    expect(Object.isFrozen(hazeMotion)).toBe(true);
  });

  it('builds one source for each recorded one, in order, with the record\'s codec and a rounded bitrate', async () => {
    vi.resetModules();
    const names = Object.keys(import.meta.glob('./haze-motion/*.webm')).map((f) => f.replace('./haze-motion/', ''));
    const fake = (kind: 'wide' | 'narrow') => ({ ...manifest[kind], seconds: 24, sources: [
      { name: 'av1', codec: 'codec.one', file: names[0]!, bytes: 1000001 },
      { name: 'vp9', codec: 'codec.two', file: names[names.length - 1]!, bytes: 777777 },
    ] });
    vi.doMock('./haze-motion/manifest.json', () => ({ default: { wide: fake('wide'), narrow: fake('narrow') } }));
    try {
      // @ts-expect-error the query suffix gives a fresh module instance; the type checker cannot resolve it
      const { hazeMotion: mocked } = await import('./haze-motion.ts?two');
      for (const kind of ['wide', 'narrow'] as const) {
        const sources = mocked[kind].sources as { src: string; codec: string; bitrate: number }[];
        expect(sources.map((x) => x.codec)).toEqual(['codec.one', 'codec.two']);
        expect(sources.map((x) => x.bitrate)).toEqual([Math.round((1000001 * 8) / 24), Math.round((777777 * 8) / 24)]);
        expect(sources.map((x) => x.bitrate)).toEqual([333334, 259259]);
        expect(sources[0]!.src).toContain(names[0]!.replace('.webm', ''));
        expect(sources[1]!.src).toContain(names[names.length - 1]!.replace('.webm', ''));
      }
    } finally {
      vi.doUnmock('./haze-motion/manifest.json');
      vi.resetModules();
    }
  });

  it('is an error at load when the manifest names a file that is not there', async () => {
    vi.resetModules();
    vi.doMock('./haze-motion/manifest.json', () => ({ default: { wide: { ...manifest.wide, sources: [...manifest.wide.sources.slice(0, 1), { ...manifest.wide.sources[0]!, file: 'gone.webm' }] }, narrow: manifest.narrow } }));
    try {
      // @ts-expect-error the query suffix gives a fresh module instance; the type checker cannot resolve it
      await expect(import('./haze-motion.ts?missing')).rejects.toThrow(/names gone\.webm, which is not in ui\/haze-motion\//);
    } finally {
      vi.doUnmock('./haze-motion/manifest.json');
      vi.resetModules();
    }
  });
});

describe('the theme carries the loops beside the field it already had', () => {
  const smoke = instanceUi.glass.smoke;
  it('keeps glass.json\'s smoke and field, and adds the masks and the loops', () => {
    expect(smoke.field.layers).toEqual(glassData.smoke.field.layers);
    expect(smoke.field.narrow).toEqual(glassData.smoke.field.narrow);
    expect(smoke.field.lights).toEqual(glassData.smoke.field.lights);
    expect(smoke.recipes).toEqual(glassData.smoke.recipes);
    expect(smoke.surfaces).toEqual(glassData.smoke.surfaces);
    expect(smoke.field.masks).toBe(hazeMasks);
    expect(smoke.field.motion).toBe(hazeMotion);
    expect(Object.isFrozen(smoke)).toBe(true);
    expect(Object.isFrozen(smoke.field)).toBe(true);
  });
});
