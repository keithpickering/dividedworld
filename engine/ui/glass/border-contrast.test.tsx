/**
 * border-contrast.ts (the glass screens plan, Task 1): the border a rule draws, read from the stylesheet's text. The reader is held to
 * every shape of declaration the glass's sheets write, and to none a rule does not write: a property that merely ends in `border`, or a
 * value that is cut short, is not a border.
 */
import { describe, expect, test } from 'vitest';
import { borderContrast } from './border-contrast.ts';

const SEL = /\.x/u;
const VARS = { '--kb-glass-neon': '#ffffff', '--kb-glass-dark': '#000000' };
/** The contrast of `body`'s border over a pixel of luminance 0 (black): white on it is 21, black on it is 1. */
const of = (body: string, vars = VARS) => borderContrast(`.x {${body}}`, SEL, vars, 0);

describe('borderContrast reads a rule\'s border', () => {
  test('from `border` and from `border-color`, a width and a style before the color or none', () => {
    expect(of('border: #ffffff;')).toBeCloseTo(21, 5);
    expect(of('border-color: #ffffff;')).toBeCloseTo(21, 5);
    expect(of('border: 1px solid #ffffff;')).toBeCloseTo(21, 5);
    expect(of('border: 12px dashed #ffffff;')).toBeCloseTo(21, 5);
    expect(of('border: 1px  solid  #ffffff;')).toBeCloseTo(21, 5);
    expect(of('border:#ffffff;')).toBeCloseTo(21, 5);
  });

  test('a line token may stand in the width', () => {
    const vars = { ...VARS };
    expect(of('border: var(--kb-glass-line-thin) solid #ffffff;', vars)).toBeCloseTo(21, 5);
    expect(of('border: var(--kb-glass-line-x2) solid var(--kb-glass-neon);', vars)).toBeCloseTo(21, 5);
    expect(of('border: var(--kb-glass-line-thin)  dotted  #ffffff;', vars)).toBeCloseTo(21, 5);
  });

  test('a value is the whole of it, not its first character, and a variable is resolved', () => {
    expect(of('border: 1px solid var(--kb-glass-neon);')).toBeCloseTo(21, 5);
    expect(of('border: 1px solid var(--kb-glass-dark);')).toBeCloseTo(1, 5);
  });

  test('the declaration may start the rule, follow a semicolon, or follow white space', () => {
    expect(borderContrast('.x {border: #ffffff;}', SEL, VARS, 0)).toBeCloseTo(21, 5);
    expect(of('color: red;border: #ffffff;')).toBeCloseTo(21, 5);
    expect(of('color: red; border: #ffffff;')).toBeCloseTo(21, 5);
    expect(of('\n  color: red;\n  border: #ffffff;\n')).toBeCloseTo(21, 5);
  });

  test('a property that only ends in `border`, or only begins with it, is not the border', () => {
    expect(of('outline-border: #000000; border: #ffffff;')).toBeCloseTo(21, 5);
    expect(() => of('box-border: #ffffff;')).toThrow(/no border/u);
    expect(() => of('border-width: #ffffff;')).toThrow(/no border/u);
    expect(() => of('border-colors: #ffffff;')).toThrow(/no border/u);
  });

  test('a width that is not in pixels or a line token is not skipped over, and a declaration with no end is not a border', () => {
    expect(() => of('border: 1em solid #ffffff;')).toThrow();
    expect(() => of('border: #ffffff')).toThrow(/no border/u);
  });

  test('a rule that is not there, or has no border, says so', () => {
    expect(() => borderContrast('.y {border: #fff;}', SEL, VARS, 0)).toThrow(/no rule/u);
    expect(() => of('color: red;')).toThrow(/no border/u);
  });

  test('a color with alpha is mixed over the pixel', () => {
    /* Half-white over black is 50% gray, which is 0.5 of white's span against black's. */
    const half = of('border: color-mix(in srgb, var(--kb-glass-neon) 50%, transparent);');
    expect(half).toBeGreaterThan(1);
    expect(half).toBeLessThan(21);
  });
});
