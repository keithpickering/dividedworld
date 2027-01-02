/**
 * The colors of Deplatformer's tower (docs/plans/2027-01-01-deplatformer-plan.md, Task 7): the sky, floor, trim and gears are the
 * reader's own board's, worked out from its theme's properties, so that every theme, light or dark, has a tower of its own.
 * Pure but for `themeOf`, which reads them from an element.
 */
export interface Skin {
  readonly dark: boolean;
  readonly sky: readonly [string, string];
  readonly trim: string; readonly deep: string; readonly floor: string; readonly gear: string; readonly ink: string; readonly paper: string;
  /** How bright the lamps are. */
  readonly light: number;
}

type Rgb = readonly [number, number, number];
const WHITE: Rgb = [255, 255, 255], BLACK: Rgb = [0, 0, 0];

/** The first opaque color written in a value (a color, or a gradient's), or null. */
export function colorIn(value: string): Rgb | null {
  for (const m of value.matchAll(/#([0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b|rgba?\(([^)]*)\)/gi)) {
    if (m[1] !== undefined) {
      const h = m[1].length < 6 ? [...m[1]].map((d) => d + d).join('') : m[1];
      if (h.length === 8 && parseInt(h.slice(6), 16) < 128) continue;
      return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
    }
    const [r, g, b, a = '1'] = m[2]!.split(/[\s,/]+/).filter(Boolean);
    if (Number(a.replace('%', '')) * (a.endsWith('%') ? 0.01 : 1) < 0.5) continue;
    return [Number(r), Number(g), Number(b)];
  }
  return null;
}

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [0, 1, 2].map((i) => Math.round(a[i]! + (b[i]! - a[i]!) * t)) as unknown as Rgb;
const hex = (c: Rgb) => `#${c.map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('')}`;
/** How light a color looks, 0 to 1. */
export const lightness = (c: Rgb): number => (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;

/** `read` gives a property's value, `''` where it has none. */
export function skinOf(read: (name: string) => string): Skin {
  const first = (...names: string[]): Rgb | null => {
    for (const name of names) {
      const c = colorIn(read(name));
      if (c) return c;
    }
    return null;
  };
  const bg = first('--kb-bg') ?? [228, 235, 244];
  const dark = lightness(bg) < 0.25;
  const framed = first('--kb-frame', '--kb-rule') ?? [44, 85, 144];
  /* A frame too near black to be seen on the night sky gives way to the board's bar, and one too pale for the day sky is deepened. */
  let trim = framed;
  if (lightness(trim) < 0.12) trim = first('--kb-bar-bg', '--kb-head-bg', '--kb-link') ?? trim;
  /* On a night sky, a near-black bar is lifted until the platforms' sides and the column can be told from it. */
  if (dark && lightness(trim) < 0.22) trim = mix(trim, WHITE, (0.22 - lightness(trim)) / (1 - lightness(trim)) + 0.005);
  if (!dark && lightness(trim) > 0.62) trim = mix(trim, BLACK, 0.35);
  const banner = first('--kb-banner-bg', '--kb-head-bg') ?? trim;
  const top = dark ? mix(BLACK, trim, 0.06) : mix(lightness(banner) > 0.75 ? trim : banner, WHITE, 0.15);
  const bottom = dark ? mix(BLACK, trim, 0.55) : mix(top, WHITE, 0.72);
  const gold = first('--kb-link');
  return {
    dark,
    sky: [hex(top), hex(bottom)],
    trim: hex(trim),
    deep: hex(mix(trim, BLACK, dark ? 0.62 : 0.4)),
    floor: hex(dark ? mix(trim, BLACK, 0.6) : mix(trim, WHITE, 0.62)),
    gear: hex(mix(trim, bottom, dark ? 0.45 : 0.4)),
    ink: hex(dark && gold ? gold : WHITE),
    paper: hex(first('--kb-row-1', '--kb-bg') ?? [247, 250, 253]),
    light: dark ? 1 : 1.15,
  };
}

/** The theme's properties as the element has them. */
export function themeOf(el: Element): Skin {
  const style = getComputedStyle(el);
  return skinOf((name) => style.getPropertyValue(name).trim());
}
