/**
 * The field's baked haze (#1510): the masks tools/make-haze-assets.mjs wrote to `ui/haze/`, as the engine takes them (`GlassTheme.smoke.field.masks`). The
 * manifest names each class's files, in the field's order; the bundler gives each file the URL it is served at (hashed, so it is cached for good), and a file
 * the manifest names that is not there is an error at load, as a font the glass names is (index.ts).
 */
import type { FieldMasks } from '../../../engine/ui/types.ts';
import manifest from './haze/manifest.json';

const FILES = import.meta.glob<string>('./haze/*.webp', { query: '?url', import: 'default', eager: true });

type Recorded = { readonly width: number; readonly height: number; readonly density: number; readonly layers: readonly { readonly file: string }[] };

const classes = (recorded: readonly Recorded[]) =>
  Object.freeze(
    recorded.map((c) =>
      Object.freeze({
        width: c.width,
        height: c.height,
        density: c.density,
        urls: Object.freeze(
          c.layers.map(({ file }) => {
            const url = FILES[`./haze/${file}`];
            if (!url) throw new Error(`haze/manifest.json names ${file}, which is not in ui/haze/; node tools/make-haze-assets.mjs makes it`);
            return url;
          }),
        ),
      }),
    ),
  );

export const hazeMasks: FieldMasks = Object.freeze({
  wide: classes(manifest.classes.wide),
  narrow: classes(manifest.classes.narrow),
});
