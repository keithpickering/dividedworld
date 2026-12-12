/**
 * Acceptance (the glass primary button plan, Task 1): border-contrast.ts resolves a two-color `color-mix`, reads a ring's three
 * stops in place of a border, and holds a label's `color` against the two fill stops it stands on.
 */
import { describe, expect, test } from 'vitest';
import { borderContrast, labelContrast, resolveColor } from './border-contrast.ts';

type Rgba = { r: number; g: number; b: number; a: number };

/* WCAG 2.x relative luminance and contrast, written here so the test holds the module to the formula, not to itself. */
const channel = (v: number) => {
  const s = v / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const luminance = ([r, g, b]: readonly number[]) => 0.2126 * channel(r!) + 0.7152 * channel(g!) + 0.0722 * channel(b!);
const contrast = (a: readonly number[], b: readonly number[]) => {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};
const gray = (v: number) => [v, v, v] as const;

const expectColor = (actual: Rgba, expected: Rgba) => {
  expect(actual.r).toBeCloseTo(expected.r, 9);
  expect(actual.g).toBeCloseTo(expected.g, 9);
  expect(actual.b).toBeCloseTo(expected.b, 9);
  expect(actual.a).toBeCloseTo(expected.a, 9);
};

const AB = { '--a': '#ffffff', '--b': '#000000' };
const SEL = /\.x/u;
/** The border contrast of `.x`'s body over a pixel of luminance 0 (black). */
const border = (body: string) => borderContrast(`.x {${body}}`, SEL, AB, 0);
const label = (body: string) => labelContrast(`.x {${body}}`, SEL, AB);

describe('resolveColor mixes two opaque colors', () => {
  test('white 50% into black is the gray halfway', () => {
    expectColor(resolveColor('color-mix(in srgb, #ffffff 50%, #000000)', AB), { r: 127.5, g: 127.5, b: 127.5, a: 1 });
  });

  test('var()s on both sides are resolved before mixing', () => {
    expectColor(resolveColor('color-mix(in srgb, var(--a) 25%, var(--b))', AB), { r: 63.75, g: 63.75, b: 63.75, a: 1 });
  });

  test('the percentage is the first color\'s share, whichever is lighter', () => {
    expectColor(resolveColor('color-mix(in srgb, var(--b) 40%, var(--a))', AB), { r: 153, g: 153, b: 153, a: 1 });
  });

  test('a decimal percentage, and no spaces after the commas', () => {
    expectColor(resolveColor('color-mix(in srgb,#ffffff 12.5%,#000000)', AB), { r: 31.875, g: 31.875, b: 31.875, a: 1 });
  });

  test('each channel is mixed on its own', () => {
    expectColor(resolveColor('color-mix(in srgb, #ff0000 50%, #0000ff)', AB), { r: 127.5, g: 0, b: 127.5, a: 1 });
  });

  test('[holds] a mix into transparent is the first color at a fraction of its alpha', () => {
    expectColor(resolveColor('color-mix(in srgb, #ffffff 50%, transparent)', AB), { r: 255, g: 255, b: 255, a: 0.5 });
  });

  test('[holds] a second color with alpha under 1 cannot be resolved', () => {
    expect(() => resolveColor('color-mix(in srgb, #ffffff 50%, rgb(0 0 0 / 0.5))', AB)).toThrow(/cannot resolve/u);
  });

  test('[holds] a first color with alpha under 1, mixed into an opaque one, cannot be resolved', () => {
    expect(() => resolveColor('color-mix(in srgb, rgb(255 255 255 / 0.5) 50%, #000000)', AB)).toThrow(/cannot resolve/u);
  });
});

describe('borderContrast reads a ring\'s three stops in place of a border', () => {
  test('three white stops over black are 21, whatever the border-color says', () => {
    expect(border('--kb-ring-top: #ffffff; --kb-ring-mid: #ffffff; --kb-ring-foot: #ffffff; border-color: transparent;')).toBeCloseTo(21, 5);
  });

  test('a black middle stop is the lowest', () => {
    expect(border('--kb-ring-top: #ffffff; --kb-ring-mid: #000000; --kb-ring-foot: #ffffff;')).toBeCloseTo(1, 5);
  });

  test('a black top stop is the lowest', () => {
    expect(border('--kb-ring-top: #000000; --kb-ring-mid: #ffffff; --kb-ring-foot: #ffffff;')).toBeCloseTo(1, 5);
  });

  test('a black foot stop is the lowest', () => {
    expect(border('--kb-ring-top: #ffffff; --kb-ring-mid: #ffffff; --kb-ring-foot: #000000;')).toBeCloseTo(1, 5);
  });

  test('the ring is read in place of a border-color declared before it', () => {
    expect(border('border-color: #000000; --kb-ring-top: #fff; --kb-ring-mid: #fff; --kb-ring-foot: #fff;')).toBeCloseTo(21, 5);
  });

  test('a stop is resolved like any color, so a two-color mix is a stop', () => {
    const got = border('--kb-ring-top: color-mix(in srgb, #ffffff 50%, #000000); --kb-ring-mid: #ffffff; --kb-ring-foot: #ffffff;');
    expect(got).toBeCloseTo(contrast(gray(127.5), gray(0)), 5);
    expect(got).toBeGreaterThan(1);
    expect(got).toBeLessThan(21);
  });

  test('a ring missing a stop says so', () => {
    expect(() => border('--kb-ring-top: #ffffff; --kb-ring-mid: #ffffff;')).toThrow(/ring/u);
  });

  test('[holds] a property whose name only contains a stop\'s name is not a stop', () => {
    expect(border('--kb-ring-top-x: #000000; border: #ffffff;')).toBeCloseTo(21, 5);
    expect(border('--x-kb-ring-top: #000000; border: #ffffff;')).toBeCloseTo(21, 5);
  });

  test('[holds] with no stop, the border is read as before', () => {
    expect(border('border: 1px solid #ffffff;')).toBeCloseTo(21, 5);
  });
});

describe('labelContrast holds a label against both fill stops', () => {
  test('white on two black fills is 21', () => {
    expect(label('color: #ffffff; --kb-fill-top: #000000; --kb-fill-foot: #000000;')).toBeCloseTo(21, 5);
  });

  test('a white foot fill is the lower', () => {
    expect(label('color: #ffffff; --kb-fill-top: #000000; --kb-fill-foot: #ffffff;')).toBeCloseTo(1, 5);
  });

  test('a white top fill is the lower', () => {
    expect(label('color: #ffffff; --kb-fill-top: #ffffff; --kb-fill-foot: #000000;')).toBeCloseTo(1, 5);
  });

  test('the label and the fills are resolved, var()s and two-color mixes alike', () => {
    const got = label('color: var(--a); --kb-fill-top: color-mix(in srgb, var(--a) 10%, var(--b)); --kb-fill-foot: var(--b);');
    expect(got).toBeCloseTo(contrast(gray(255), gray(25.5)), 5);
  });

  test('a rule that is not there says so', () => {
    expect(() => labelContrast('.y {color: #ffffff; --kb-fill-top: #000000; --kb-fill-foot: #000000;}', SEL, AB)).toThrow(/no rule/u);
  });

  test('background-color is not the label\'s color', () => {
    expect(() => label('background-color: #ffffff; --kb-fill-top: #000000; --kb-fill-foot: #000000;')).toThrow(/no color/u);
  });

  test('border-color is not the label\'s color', () => {
    expect(() => label('border-color: #ffffff; --kb-fill-top: #000000; --kb-fill-foot: #000000;')).toThrow(/no color/u);
  });

  test('a custom property ending in color is not the label\'s color', () => {
    expect(() => label('--x-color: #ffffff; --kb-fill-top: #000000; --kb-fill-foot: #000000;')).toThrow(/no color/u);
  });

  test('a missing fill stop says so', () => {
    expect(() => label('color: #ffffff; --kb-fill-top: #000000;')).toThrow(/fill/u);
  });

  test('a fill with alpha under 1 is refused', () => {
    expect(() => label('color: #ffffff; --kb-fill-top: color-mix(in srgb, #000000 50%, transparent); --kb-fill-foot: #000000;')).toThrow(/opaque/u);
  });

  test('a label with alpha under 1 is refused', () => {
    expect(() => label('color: color-mix(in srgb, #ffffff 50%, transparent); --kb-fill-top: #000000; --kb-fill-foot: #000000;')).toThrow(/opaque/u);
  });
});
