/**
 * The field's haze in motion (docs/plans/2026-12-10-haze-motion-design.md): the Calm loops tools/make-haze-motion.mjs wrote to `ui/haze-motion/`, as the
 * engine takes them (`GlassTheme.smoke.field.motion`). The manifest gives each loop's frame and each layer's band; the bundler gives each file the URL it is
 * served at (hashed, so it is cached for good), and a file the manifest names that is not there is an error at load, as a mask is (haze.ts).
 */
import type { FieldMotion } from '../../../engine/ui/types.ts';
import manifest from './haze-motion/manifest.json';

const FILES = import.meta.glob<string>('./haze-motion/*.webm', { query: '?url', import: 'default', eager: true });

type Recorded = {
  readonly sources: readonly { readonly codec: string; readonly file: string; readonly bytes: number }[];
  readonly seconds: number;
  readonly fps: number;
  readonly width: number;
  readonly height: number;
  readonly view: { readonly width: number; readonly height: number };
  readonly layers: readonly { readonly rect: FieldMotion['layers'][number]['rect']; readonly view: FieldMotion['layers'][number]['view'] }[];
};

const loop = (r: Recorded): FieldMotion => {
  const sources = r.sources.map((s) => {
    const src = FILES[`./haze-motion/${s.file}`];
    if (!src) throw new Error(`haze-motion/manifest.json names ${s.file}, which is not in ui/haze-motion/; node tools/make-haze-motion.mjs makes it`);
    return Object.freeze({ src, codec: s.codec, bitrate: Math.round((s.bytes * 8) / r.seconds) });
  });
  return Object.freeze({
    sources: Object.freeze(sources),
    seconds: r.seconds,
    fps: r.fps,
    width: r.width,
    height: r.height,
    view: Object.freeze({ ...r.view }),
    layers: Object.freeze(r.layers.map((l) => Object.freeze({ rect: Object.freeze({ ...l.rect }), view: Object.freeze({ ...l.view }) }))),
  });
};

export const hazeMotion: { readonly wide: FieldMotion; readonly narrow: FieldMotion } = Object.freeze({
  wide: loop(manifest.wide),
  narrow: loop(manifest.narrow),
});
