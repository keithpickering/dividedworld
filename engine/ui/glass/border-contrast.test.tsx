/**
 * border-contrast.ts (the glass screens plan, Task 1): the border a rule draws, read from the stylesheet's text. The reader is held to
 * every shape of declaration the glass's sheets write, and to none a rule does not write: a property that merely ends in `border`, or a
 * value that is cut short, is not a border.
 */
import { describe, expect, test } from 'vitest';
import { FIELD_RULES, notTextFields, PRIMARY_RULES, borderContrast, fieldSelectors, labelContrast, resolveColor, ruleOf, styleRules, withoutForced } from './border-contrast.ts';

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

  test('a width that is not in pixels or a line token is not skipped over, and a last declaration with no semicolon is read', () => {
    expect(() => of('border: 1em solid #ffffff;')).toThrow();
    expect(of('border: #ffffff')).toBeCloseTo(21, 5);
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

const RING = '--kb-ring-top: #ffffff; --kb-ring-mid: #ffffff; --kb-ring-foot: #ffffff;';
const label = (body: string, vars = VARS) => labelContrast(`.x {${body}}`, SEL, vars);
const FILL = '--kb-fill-top: #000000; --kb-fill-foot: #000000;';

describe('resolveColor reads a two-color mix and no other shape of it', () => {
  test('each channel is N% of A plus the rest of B, whatever the spacing', () => {
    expect(resolveColor('color-mix(in srgb, #ffffff 50%, #000000)', VARS)).toEqual({ r: 127.5, g: 127.5, b: 127.5, a: 1 });
    expect(resolveColor('color-mix(in srgb,#ffffff 12.5%,#000000)', VARS).r).toBeCloseTo(31.875, 9);
    expect(resolveColor('color-mix(in srgb,  #ffffff  25% ,  #000000 )', VARS).r).toBeCloseTo(63.75, 9);
    expect(resolveColor('color-mix(in srgb, rgb(255 0 0) 100%, #0000ff)', VARS)).toEqual({ r: 255, g: 0, b: 0, a: 1 });
    expect(resolveColor('color-mix(in srgb, #ffffff 0%, #000000)', VARS).r).toBe(0);
  });

  test('a variable with no value is named as it was written', () => {
    expect(() => resolveColor('var(--nope)', VARS)).toThrow('cannot resolve var(--nope)');
    expect(() => resolveColor('color-mix(in srgb, var(--nope) 50%, #000000)', VARS)).toThrow('cannot resolve color-mix(in srgb, var(--nope) 50%, #000000)');
  });

  test('a value is read whole: white space around it is not part of it, and nothing may stand before or after the mix', () => {
    expect(resolveColor('  color-mix(in srgb, #ffffff 50%, #000000)  ', VARS)).toEqual({ r: 127.5, g: 127.5, b: 127.5, a: 1 });
    expect(() => resolveColor('x color-mix(in srgb, #ffffff 50%, #000000)', VARS)).toThrow('cannot resolve x color-mix');
    expect(() => resolveColor('color-mix(in srgb, #ffffff 50%, #000000) x', VARS)).toThrow('cannot resolve color-mix(in srgb, #ffffff 50%, #000000) x');
  });

  test('a mix into transparent is still the color with its alpha scaled', () => {
    expect(resolveColor('color-mix(in srgb, #ffffff 50%, transparent)', VARS)).toEqual({ r: 255, g: 255, b: 255, a: 0.5 });
  });

  test('a color with alpha, on either side, is not mixed', () => {
    expect(() => resolveColor('color-mix(in srgb, #ffffff 50%, rgb(0 0 0 / 0.5))', VARS)).toThrow(/cannot resolve/u);
    expect(() => resolveColor('color-mix(in srgb, rgb(255 255 255 / 0.5) 50%, #000000)', VARS)).toThrow(/cannot resolve/u);
  });

  test.each([
    'color-mix(in oklab, #ffffff 50%, #000000)',
    'color-mix(in srgb, #ffffff 50%, #000000 50%)',
    'color-mix(in srgb, #ffffff, #000000)',
    'color-mix(in srgb, #ffffff 50%, )',
    'color-mix(in srgb, #ffffff 150%, #000000)',
    'color-mix(in srgb, #ffffff 1.2.3%, #000000)',
    'color-mix(in srgb, #ffffff50%, #000000)',
    'color-mix(in srgb, rgb(255, 255, 255) 50%, #000000)',
    'color-mix(in srgb, #ffffff 50%, rgb(0, 0, 0))',
    'color-mix(in srgb, color-mix(in srgb, #ffffff 50%, #000000) 50%, #000000)',
    'color-mix(in srgb, #ffffff 50%, color-mix(in srgb, #ffffff 50%, #000000))',
    'color-mix(in srgb, rgb(255, 255, 255) 50%, transparent)',
    'color-mix(in srgb, color-mix(in srgb, #ffffff 50%, #000000) 50%, transparent)',
    'currentColor',
    'inherit',
    '',
  ])('%j throws an error that names it', (value) => {
    expect(() => resolveColor(value, VARS)).toThrow(/cannot resolve|not read/u);
    if (value.trim()) expect(() => resolveColor(value, VARS)).toThrow(value);
  });
});

describe('a var that names a var, and a border-color beside a border', () => {
  test('a chain of vars resolves eight deep, and no deeper', () => {
    const chain = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`--v${i}`, i === n - 1 ? '#ffffff' : `var(--v${i + 1})`]));
    expect(resolveColor('var(--v0)', chain(8))).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(() => resolveColor('var(--v0)', chain(9))).toThrow(/cannot resolve var\(--v8\)/u);
  });

  test('a var that names itself is not resolved', () => {
    expect(() => resolveColor('var(--a)', { '--a': 'var(--a)' })).toThrow('cannot resolve var(--a)');
  });

  test('a border-color is read over a border, and a custom property that only ends in border-color is not it', () => {
    expect(of('border: 1px solid #000000; border-color: #ffffff;')).toBeCloseTo(21, 5);
    expect(of('--x-border-color: #000000; border-color: #ffffff;')).toBeCloseTo(21, 5);
    expect(of('--x-border-color: #000000; border: 1px solid #ffffff;')).toBeCloseTo(21, 5);
    /* With no space after the colon, or several, the value is the color whole. */
    expect(of('border-color:#ffffff;')).toBeCloseTo(21, 5);
    expect(of('border-color:   #000000;')).toBeCloseTo(1, 5);
  });
});

describe('borderContrast reads a ring of three stops', () => {
  test('the lowest of the three, each over the pixel, in place of the border', () => {
    expect(of(`${RING} border-color: transparent;`)).toBeCloseTo(21, 5);
    expect(of(`border-color: #000000; ${RING}`)).toBeCloseTo(21, 5);
    for (const [t, m, f] of [['#fff', '#000', '#fff'], ['#000', '#fff', '#fff'], ['#fff', '#fff', '#000']]) {
      expect(of(`--kb-ring-top: ${t}; --kb-ring-mid: ${m}; --kb-ring-foot: ${f};`)).toBeCloseTo(1, 5);
    }
  });

  test('a stop with alpha is mixed over the pixel, as a border is', () => {
    const half = of(`--kb-ring-top: color-mix(in srgb, #ffffff 50%, transparent); --kb-ring-mid: #ffffff; --kb-ring-foot: #ffffff;`);
    expect(half).toBeGreaterThan(1);
    expect(half).toBeLessThan(21);
    const mixed = of('--kb-ring-top: color-mix(in srgb, #ffffff 50%, #000000); --kb-ring-mid: #ffffff; --kb-ring-foot: #ffffff;');
    expect(mixed).toBeGreaterThan(1);
    expect(mixed).toBeLessThan(21);
  });

  test('a stop with alpha is mixed over a gray pixel, the pixel showing through the rest', () => {
    /* Half white over a 0.214-luminance gray (127.5) is 191.25: 2.17 against the gray. */
    const ring = '--kb-ring-top: color-mix(in srgb, #ffffff 50%, transparent); --kb-ring-mid: #ffffff; --kb-ring-foot: #ffffff;';
    expect(borderContrast(`.x {${ring}}`, SEL, VARS, 0.214)).toBeCloseTo(2.1685, 3);
    /* An opaque 50% gray over black is 5.28. */
    expect(of('--kb-ring-top: color-mix(in srgb, #ffffff 50%, #000000); --kb-ring-mid: #ffffff; --kb-ring-foot: #ffffff;')).toBeCloseTo(5.2808, 3);
  });

  test('the rule is found by its own selector, not one that ends in it', () => {
    expect(borderContrast(`.a.x {${RING.replaceAll('#ffffff', '#000000')}}\n.x {${RING}}`, SEL, VARS, 0)).toBeCloseTo(21, 5);
  });

  test('a stop is resolved from the variables', () => {
    expect(of('--kb-ring-top: var(--kb-glass-dark); --kb-ring-mid: var(--kb-glass-neon); --kb-ring-foot: var(--kb-glass-neon);')).toBeCloseTo(1, 5);
  });

  test('all three are needed once one is declared', () => {
    expect(() => of('--kb-ring-top: #ffffff; --kb-ring-mid: #ffffff;')).toThrow(/ring/u);
    expect(() => of('--kb-ring-mid: #ffffff; --kb-ring-foot: #ffffff;')).toThrow(/ring/u);
    expect(() => of('--kb-ring-top: #ffffff; --kb-ring-foot: #ffffff;')).toThrow(/ring/u);
    expect(() => of('--kb-ring-foot: #ffffff; border: #ffffff;')).toThrow(/ring/u);
  });

  test('a name that only contains a stop name is not a stop', () => {
    expect(of('--kb-ring-top-x: #000000; border: #ffffff;')).toBeCloseTo(21, 5);
    expect(of('--x-kb-ring-top: #000000; border: #ffffff;')).toBeCloseTo(21, 5);
    expect(of(`--kb-ring-top-x: #000000; ${RING}`)).toBeCloseTo(21, 5);
  });

  test('the stops may follow a semicolon, white space or the start of the rule', () => {
    expect(of('--kb-ring-top: #fff;--kb-ring-mid: #fff;\n--kb-ring-foot: #fff;')).toBeCloseTo(21, 5);
  });

  test('a shape of declaration it does not read throws, naming the declaration', () => {
    expect(() => of('--kb-ring-top: #000000 !important; --kb-ring-mid: #fff; --kb-ring-foot: #fff;')).toThrow(/--kb-ring-top: #000000 !important/u);
    expect(() => of('--kb-ring-top: #000000 !IMPORTANT; --kb-ring-mid: #fff; --kb-ring-foot: #fff;')).toThrow(/--kb-ring-top: #000000 !IMPORTANT is not read/u);
    expect(() => of('--KB-RING-TOP: #000000; --kb-ring-mid: #fff; --kb-ring-foot: #fff;')).toThrow(/--KB-RING-TOP is not read: write --kb-ring-top in lower case/u);
    expect(() => of('--kb-ring-top: #fff; --kb-ring-top: #000; --kb-ring-mid: #fff; --kb-ring-foot: #fff;')).toThrow(/--kb-ring-top.*more than once/u);
    expect(() => of('  --kb-ring-top: #fff; --kb-ring-top: #000; --kb-ring-mid: #fff; --kb-ring-foot: #fff;  ')).toThrow('--kb-ring-top is declared more than once in --kb-ring-top: #fff; --kb-ring-top: #000; --kb-ring-mid: #fff; --kb-ring-foot: #fff;');
    expect(() => of('--kb-ring-top: #000000 !important ; --kb-ring-mid: #fff; --kb-ring-foot: #fff;')).toThrow('--kb-ring-top: #000000 !important is not read');
    expect(() => of('--kb-ring-top: ; --kb-ring-mid: #fff; --kb-ring-foot: #fff;')).toThrow(/--kb-ring-top.*empty/u);
    expect(() => of('--kb-ring-top: currentColor; --kb-ring-mid: #fff; --kb-ring-foot: #fff;')).toThrow(/currentColor/u);
    expect(() => of('--kb-ring-top: inherit; --kb-ring-mid: #fff; --kb-ring-foot: #fff;')).toThrow(/inherit/u);
  });
});

describe('labelContrast holds a rule\'s color against both ends of its fill', () => {
  test('the lower of the two', () => {
    expect(label(`color: #ffffff; ${FILL}`)).toBeCloseTo(21, 5);
    expect(label('color: #ffffff; --kb-fill-top: #000000; --kb-fill-foot: #ffffff;')).toBeCloseTo(1, 5);
    expect(label('color: #ffffff; --kb-fill-top: #ffffff; --kb-fill-foot: #000000;')).toBeCloseTo(1, 5);
  });

  test('a variable and a two-color mix are resolved', () => {
    const c = label('color: var(--kb-glass-neon); --kb-fill-top: color-mix(in srgb, var(--kb-glass-neon) 10%, var(--kb-glass-dark)); --kb-fill-foot: var(--kb-glass-dark);');
    /* White on 25.5 gray, whose luminance is 0.1 of the way up the curve, about 0.01: 1.05 / 0.06. */
    expect(c).toBeCloseTo(17.5, 0);
    expect(c).toBeLessThan(21);
  });

  test('only a property named exactly `color` is the label', () => {
    expect(() => label(`background-color: #ffffff; ${FILL}`)).toThrow(/no color/u);
    expect(() => label(`--x-color: #ffffff; ${FILL}`)).toThrow(/no color/u);
    expect(() => label(`border-color: #ffffff; ${FILL}`)).toThrow(/no color/u);
    expect(label(`background-color: #000000; color: #ffffff; ${FILL}`)).toBeCloseTo(21, 5);
    expect(label(`\n  color: #ffffff;${FILL}`)).toBeCloseTo(21, 5);
  });

  test('a rule or a fill that is not there says so', () => {
    expect(() => labelContrast('.y {color: #fff;}', SEL, VARS)).toThrow(/no rule/u);
    expect(() => label('color: #ffffff; --kb-fill-top: #000000;')).toThrow(/fill/u);
    expect(() => label('color: #ffffff; --kb-fill-foot: #000000;')).toThrow(/fill/u);
    expect(() => label('color: #ffffff;')).toThrow(/fill/u);
  });

  test('a label or a fill with alpha is not read', () => {
    expect(() => label('color: #ffffff; --kb-fill-top: color-mix(in srgb, #000000 50%, transparent); --kb-fill-foot: #000000;')).toThrow(/opaque/u);
    expect(() => label('color: #ffffff; --kb-fill-top: #000000; --kb-fill-foot: color-mix(in srgb, #000000 50%, transparent);')).toThrow(/opaque/u);
    expect(() => label(`color: color-mix(in srgb, #ffffff 50%, transparent); ${FILL}`)).toThrow(/opaque/u);
    expect(() => label(`color: color-mix(in srgb, #ffffff 50%, transparent) ; ${FILL}`)).toThrow('color-mix(in srgb, #ffffff 50%, transparent) is not opaque');
  });

  test('a shape of declaration it does not read throws, naming the declaration', () => {
    expect(() => label(`color: #ffffff !important; ${FILL}`)).toThrow(/color: #ffffff !important/u);
    expect(() => label(`COLOR: #ffffff; ${FILL}`)).toThrow(/COLOR/u);
    expect(() => label(`color: #ffffff; color: #000000; ${FILL}`)).toThrow(/color.*more than once/u);
    expect(() => label(`color: ; ${FILL}`)).toThrow(/color.*empty/u);
    expect(() => label(`color: currentColor; ${FILL}`)).toThrow(/currentColor/u);
    expect(() => label(`color: #ffffff; --kb-fill-top: inherit; --kb-fill-foot: #000000;`)).toThrow(/inherit/u);
    expect(() => label('color: #ffffff; --kb-fill-top: #000000; --kb-fill-top: #000000; --kb-fill-foot: #000000;')).toThrow(/--kb-fill-top.*more than once/u);
  });
});

describe('fieldSelectors finds the rules that draw a text field\'s edge', () => {
  const glass = (css: string) => `/* world: glass */\n${css}`;
  test('an input, a textarea, a select and a class named for a field, with a border or a border-color', () => {
    expect(fieldSelectors(glass('.kb-x-input { border: 1px solid #fff; } .kb-y-field { border-color: #fff; } input { border: 1px solid #fff; } .a textarea { border: 1px solid #fff; } .b select.kb-z { border: 1px solid #fff; } .kb-w-select { border: 1px solid #fff; } .kb-v-textarea { border: 1px solid #fff; }')))
      .toEqual(['.kb-x-input', '.kb-y-field', 'input', '.a textarea', '.b select.kb-z', '.kb-w-select', '.kb-v-textarea']);
  });
  test('a selector list is split, whitespace is squashed, and an invalid state is a rule of its own', () => {
    expect(fieldSelectors(glass(".kb-a-input,\n  .kb-b-input  .kb-c-input[aria-invalid='true'] { border-color: red; }"))).toEqual(['.kb-a-input', ".kb-b-input .kb-c-input[aria-invalid='true']"]);
  });
  test('a rule with no border, a border of 0 or none, or a color and no edge is not a field\'s edge', () => {
    expect(fieldSelectors(glass('.kb-a-input { color: #fff; } .kb-b-input { border: 0; } .kb-c-input { border: none; } .kb-d-input { border-radius: 4px; } .kb-e-input { outline: 1px solid #fff; }'))).toEqual([]);
  });
  test('a checkbox, a color or range input, a hover, a focus, a pseudo-element and a :has() are not a field\'s resting edge', () => {
    expect(fieldSelectors(glass(".a input[type='checkbox'] { border: 1px solid #fff; } .a input[type=\"color\"] { border: 1px solid #fff; } .a input[type='range'] { border: 1px solid #fff; } .kb-a-input:hover { border: 1px solid #fff; } .kb-a-input:focus-visible { border: 1px solid #fff; } .kb-a-input::placeholder { border: 1px solid #fff; } .kb-t:has(> input:checked) { border: 1px solid #fff; } .a input:checked { border: 1px solid #fff; }"))).toEqual([]);
  });
  test('forced colors\' system colors are not read, and a rule after the block is', () => {
    expect(fieldSelectors(glass('@media (forced-colors: active) { .kb-a-input { border-color: CanvasText; } @media (min-width: 1px) { .kb-b-input { border-color: CanvasText; } } } .kb-c-input { border: 1px solid #fff; }'))).toEqual(['.kb-c-input']);
  });
  test('only the glass\'s sections are read in a sheet that declares its worlds, and the whole of a sheet that does not', () => {
    const css = '.kb-top-input { border: 1px solid #fff; }\n/* world: board */\n.kb-board-input { border: 1px solid #fff; }\n/* world: glass */\n.kb-glass-input { border: 1px solid #fff; }';
    expect(fieldSelectors(css)).toEqual(['.kb-glass-input']);
    expect(fieldSelectors('/* a comment */\n.kb-a-input { border: 1px solid #fff; }', false)).toEqual(['.kb-a-input']);
    expect(fieldSelectors('/* world: glass */\n/* .kb-in-a-comment-input { border: 1px solid #fff; } */', true)).toEqual([]);
  });
  test('a name that only ends in -input or -field inside a longer word is not one', () => {
    expect(fieldSelectors(glass('.kb-a-inputs { border: 1px solid #fff; } .kb-a-field-name { border: 1px solid #fff; } .kb-a-fieldset { border: 1px solid #fff; }'))).toEqual([]);
  });
});

describe('ruleOf reads a selector as written', () => {
  test('a selector with attributes, spaces and dots finds its own rule and no other', () => {
    const css = ".a .b[x='1'] { border: 1px solid #ffffff; }\n.a .b[x='2'] { border: 1px solid #000000; }\n.kb-x { border: 1px solid #000000; }";
    expect(borderContrast(css, ruleOf(".a .b[x='1']"), VARS, 0)).toBeCloseTo(21, 5);
    expect(borderContrast(css, ruleOf(".a  .b[x='2']"), VARS, 0)).toBeCloseTo(1, 5);
    expect(() => borderContrast(css, ruleOf('.kb'), VARS, 0)).toThrow(/no rule/u);
    expect(() => borderContrast(css, ruleOf('.a .b'), VARS, 0)).toThrow(/no rule/u);
  });
});

describe('the lists name what they say', () => {
  test('the primary has three tones, each its own rule, in the neon, gold and Salty pink', () => {
    expect(PRIMARY_RULES.map(([tone]) => tone)).toEqual(['neon', 'ready', 'salty']);
    const parts = `.kb-glass-button[data-kb-kind='primary'] { border-color: var(--kb-glass-neon); }
.kb-glass-button[data-kb-kind='primary'][data-kb-tone='ready']:where(:not(:disabled, [aria-disabled='true']), [data-kb-wait-held]) { border-color: #ffffff; }
.kb-glass-button[data-kb-kind='primary'][data-kb-tone='salty']:where(:not(:disabled, [aria-disabled='true']), [data-kb-wait-held]) { border-color: #000000; }`;
    const read = PRIMARY_RULES.map(([, sel]) => borderContrast(parts, sel, VARS, 0));
    expect(read[0]).toBeCloseTo(21, 5);
    expect(read[1]).toBeCloseTo(21, 5);
    expect(read[2]).toBeCloseTo(1, 5);
  });
  test('a field is a stylesheet under engine/ui and a selector', () => {
    for (const [file, selector] of FIELD_RULES) {
      expect(file).toMatch(/^engine\/ui\/.*\.css$/u);
      expect(selector).toMatch(/^[.:]/u);
    }
    for (const reason of Object.values(notTextFields())) expect(reason.length).toBeGreaterThan(10);
  });
});

describe('the readers of a sheet, each branch of them', () => {
  const g = (css: string) => `/* world: glass */\n${css}`;
  const only = (css: string) => fieldSelectors(g(css));

  test('withoutForced takes each forced-colors block out whole, nested braces and all, and leaves the rest as it was', () => {
    expect(withoutForced('.a{x:1}@media (forced-colors: active){.b{y:2}}.c{z:3}')).toBe('.a{x:1}.c{z:3}');
    expect(withoutForced('@media (forced-colors: active){.b{y:2}}.c{z:3}')).toBe('.c{z:3}');
    expect(withoutForced('.a{x:1}@media (forced-colors: active){@media (min-width:1px){.b{y:2}}.d{w:1}}.c{z:3}@media (forced-colors: active){.e{v:1}}.f{u:1}')).toBe('.a{x:1}.c{z:3}.f{u:1}');
    expect(withoutForced('.a{x:1}')).toBe('.a{x:1}');
  });
  test('a forced-colors block that is never closed takes the rest of the sheet, and the reader ends', () => {
    expect(withoutForced('.a{x:1}@media (forced-colors: active){.b{y:2}')).toBe('.a{x:1}');
  });

  test('a world marker is read with no space inside it, one space or several', () => {
    for (const marker of ['/*world:glass*/', '/* world: glass */', '/*  world:   glass  */']) {
      expect(fieldSelectors(`${marker}\n.kb-a-input { border: 1px solid #fff; }`), marker).toEqual(['.kb-a-input']);
    }
    expect(fieldSelectors('/* world: board */\n.kb-a-input { border: 1px solid #fff; }')).toEqual([]);
    expect(fieldSelectors('/*world:board*/\n.kb-a-input { border: 1px solid #fff; }\n/*world:glass*/\n.kb-b-input { border: 1px solid #fff; }')).toEqual(['.kb-b-input']);
  });

  test('a selector names a field by its element or by a class ending in the field\'s name, and by nothing that only contains one', () => {
    for (const sel of ["input[type='text']", 'input.kb-x', 'input', '.a > input', '.a>input', '.a + select', '.a ~ textarea', '.kb-x-field', '.dw-x-input', '.a-select', '.b-textarea']) expect(only(`${sel} { border: 1px solid #fff; }`), sel).toEqual([sel]);
    for (const sel of ['inputs', 'myinput', '.input', '.kb-x-inputs', '.kb-x-fields', '.kb-x-input-label', '.Kb-X-input', 'a input-box']) expect(only(`${sel} { border: 1px solid #fff; }`), sel).toEqual([]);
  });

  test('each state that is no resting edge is left out, and a plain selector beside it is kept', () => {
    for (const state of [':checked', ':hover', ':focus', ':focus-visible', ':active', ':disabled', ':has(> b)', ':empty', ':placeholder-shown', '::placeholder', '::after', "[type='color']", '[type="range"]', '[type=file]', "[type='checkbox']", '[type=radio]']) {
      expect(only(`.kb-a-input${state} { border: 1px solid #fff; }`), state).toEqual([]);
    }
    expect(only('.kb-a-input:not(.x) { border: 1px solid #fff; }')).toEqual(['.kb-a-input:not(.x)']);
  });

  test('a border is read after a semicolon, at the start, after a line break, and not inside a longer property name', () => {
    expect(only('.kb-a-input { color: red;border: 1px solid #fff; }')).toEqual(['.kb-a-input']);
    expect(only('.kb-a-input {border:1px solid #fff;}')).toEqual(['.kb-a-input']);
    expect(only('.kb-a-input {\n  color: red;\n  border-color:\n    #fff;\n}')).toEqual(['.kb-a-input']);
    expect(only('.kb-a-input { --x-border: 1px solid #fff; }')).toEqual([]);
    expect(only('.kb-a-input { box-border: 1px solid #fff; border-width: 1px; }')).toEqual([]);
    expect(only('.kb-a-input { border: 1px solid #fff }')).toEqual(['.kb-a-input']);
  });

  test('a border of 0 or none is no edge, and 0.5px or 0px or nonexistent is', () => {
    for (const none of ['0', 'none', '0 none', 'none !important', '0;']) expect(only(`.kb-a-input { border: ${none}; }`), none).toEqual([]);
    for (const some of ['0.5px solid #fff', '0px solid #fff', 'nonexistent', '0-x', '1px solid none', 'thin 0', '2px dotted 0']) expect(only(`.kb-a-input { border: ${some}; }`), some).toEqual(['.kb-a-input']);
  });

  test('a selector list splits at its commas, and not at a comma inside a function', () => {
    expect(only('.kb-a-input, .kb-b-field , .c { border: 1px solid #fff; }')).toEqual(['.kb-a-input', '.kb-b-field']);
    expect(only('.x:is(.y, .z) input { border: 1px solid #fff; }')).toEqual(['.x:is(.y, .z) input']);
  });

  test('ruleOf takes a selector\'s outer space off, and a rule it names is the only one found', () => {
    expect(borderContrast('.a .b { border: 1px solid #ffffff; }', ruleOf('  .a   .b  '), VARS, 0)).toBeCloseTo(21, 5);
    expect(ruleOf('.a .b').test('.a\n.b')).toBe(true);
    expect(ruleOf(' .a').source.startsWith('\\.a')).toBe(true);
    expect(ruleOf('.a ').source.endsWith('a')).toBe(true);
  });
});

describe('borderContrast reads every rule that names the selector, and the dimmest wins', () => {
  const css = (...rules: string[]) => rules.join('\n');
  test('a later rule that dims the edge is measured: the first rule alone passed it', () => {
    const r = borderContrast(css('.x { border: 1px solid #ffffff; }', '.x { border-color: #101010; }'), SEL, VARS, 0);
    expect(r).toBeLessThan(3);
  });
  test('a dimming override inside a media block is measured too', () => {
    const r = borderContrast(css('.x { border: 1px solid #ffffff; }', '@media (min-width: 1px) {', '  .x { border-color: #101010; }', '}'), SEL, VARS, 0);
    expect(r).toBeLessThan(3);
  });
  test('a later rule that brightens, or says nothing about the edge, leaves the dimmest as it was', () => {
    expect(borderContrast(css('.x { border: 1px solid #101010; }', '.x { border-color: #ffffff; }'), SEL, VARS, 0)).toBeLessThan(3);
    expect(borderContrast(css('.x { border: 1px solid #ffffff; }', '.x { color: red; padding: 0; }'), SEL, VARS, 0)).toBeCloseTo(21, 5);
  });
  test('a rule in forced colors is the system\'s and is not read; one rule of a list that only ends in the selector is not the selector\'s', () => {
    expect(borderContrast(css('.x { border: 1px solid #ffffff; }', '@media (forced-colors: active) {', '  .y, .x { border-color: CanvasText; }', '}'), SEL, VARS, 0)).toBeCloseTo(21, 5);
    expect(borderContrast(css('.x { border: 1px solid #ffffff; }', '.y .x { border-color: #101010; }'), SEL, VARS, 0)).toBeCloseTo(21, 5);
  });
  test('with no rule that sets an edge it still says so, and with no rule at all it says that', () => {
    expect(() => borderContrast('.x { color: red; }\n.x { padding: 0; }', SEL, VARS, 0)).toThrow(/no border/u);
    expect(() => borderContrast('.y { border: 1px solid #fff; }', SEL, VARS, 0)).toThrow(/no rule/u);
  });
});

describe('fieldSelectors, the gaps it closes (the glass screens plan, Task 11)', () => {
  const only = (css: string) => fieldSelectors(`/* world: glass */\n${css}`);

  test(':not() is no state of the field: a field that is only styled while enabled is found, and a field in :disabled still is not', () => {
    expect(only('.kb-a-input:where(:not(:disabled)) { border: 1px solid #fff; }')).toEqual(['.kb-a-input:where(:not(:disabled))']);
    expect(only('.kb-a-input:not(:hover):not(:focus-visible) { border: 1px solid #fff; }')).toEqual(['.kb-a-input:not(:hover):not(:focus-visible)']);
    expect(only('.kb-a-input:not([data-x=":a(b)"]):hover { border: 1px solid #fff; }')).toEqual([]);
    expect(only('.kb-a-input:where(:disabled) { border: 1px solid #fff; }')).toEqual([]);
    expect(only('.kb-a-input:is(:not(.x), :hover) { border: 1px solid #fff; }')).toEqual([]);
  });

  test('a side\'s border is an edge: top, bottom, left, right, block and inline, with their start and end and their colors', () => {
    for (const prop of ['border-top', 'border-right', 'border-bottom', 'border-left', 'border-block', 'border-inline', 'border-block-start', 'border-inline-end', 'border-bottom-color', 'border-inline-start-color']) {
      expect(only(`.kb-a-input { ${prop}: 1px solid #fff; }`), prop).toEqual(['.kb-a-input']);
    }
    for (const prop of ['border-top-width', 'border-bottom-style', 'border-radius', 'border-spacing', 'border-image', 'border-top-left-radius']) {
      expect(only(`.kb-a-input { ${prop}: 1px; }`), prop).toEqual([]);
    }
    expect(only('.kb-a-input { border-bottom: 0; }')).toEqual([]);
    expect(only('.kb-a-input { border-bottom: none; }')).toEqual([]);
  });

  test('a field named for what it is: -search, -entry and -box end a field\'s class too', () => {
    for (const name of ['.kb-a-search', '.kb-a-entry', '.kb-a-box']) expect(only(`${name} { border: 1px solid #fff; }`), name).toEqual([name]);
    expect(only('.kb-a-searches { border: 1px solid #fff; } .kb-a-boxes { border: 1px solid #fff; }')).toEqual([]);
  });

  test('a nested rule is refused by name, not read as the selector it would be written with', () => {
    expect(() => only('.kb-a { & .kb-a-input { border: 1px solid #fff; } }')).toThrow(/nested rule.*& \.kb-a-input/u);
    expect(() => only('.kb-a { .kb-a-input { border: 1px solid #fff; } }')).toThrow(/nested rule/u);
    expect(only('@media (min-width: 1px) { .kb-a-input { border: 1px solid #fff; } }')).toEqual(['.kb-a-input']);
    expect(only('@supports (a: b) { @media (min-width: 1px) { .kb-a-input { border: 1px solid #fff; } } }')).toEqual(['.kb-a-input']);
  });

  test('borderContrast reads a side\'s edge, and the dimmest of the sides and the whole', () => {
    expect(borderContrast('.x { border-bottom: 1px solid #ffffff; }', SEL, VARS, 0)).toBeCloseTo(21, 5);
    expect(borderContrast('.x { border: 1px solid #ffffff; border-bottom: 1px solid #101010; }', SEL, VARS, 0)).toBeLessThan(3);
    expect(borderContrast('.x { border-color: #ffffff; border-inline-start-color: #101010; }', SEL, VARS, 0)).toBeLessThan(3);
    expect(borderContrast('.x { border-top: 1px solid #ffffff; border-width: 1px; }', SEL, VARS, 0)).toBeCloseTo(21, 5);
    expect(borderContrast('.x { border: 0; border-bottom: 1px solid #ffffff; }', SEL, VARS, 0)).toBeCloseTo(21, 5);
    expect(borderContrast('.x { border: none; border-bottom: 1px solid #101010; }', SEL, VARS, 0)).toBeLessThan(3);
    expect(() => borderContrast('.x { border: 0; }', SEL, VARS, 0)).toThrow(/no border/u);
  });
});

describe('the mutants of round two: styleRules, the :not() pass and the side readers', () => {
  const only = (css: string) => fieldSelectors(`/* world: glass */\n${css}`);

  test('styleRules gives each style rule its trimmed selector and its own body, reads an at-rule\'s block through, and gives the at-rule no rule of its own', () => {
    expect(styleRules('\n  .a ,\n .b  { x: 1; }\n@media (min-width: 1px) {\n  .c { y: 2; }\n}\n@supports (a: b) { @media (c: d) { .e { z: 3; } } }')).toEqual([
      { selector: '.a ,\n .b', body: ' x: 1; ' },
      { selector: '.c', body: ' y: 2; ' },
      { selector: '.e', body: ' z: 3; ' },
    ]);
    expect(styleRules('')).toEqual([]);
  });
  test('a stray closing brace is tolerated, and costs nothing', () => {
    expect(styleRules('} .a { x: 1; }')).toEqual([{ selector: '.a', body: ' x: 1; ' }]);
    expect(only('} } .kb-a-input { border: 1px solid #fff; }')).toEqual(['.kb-a-input']);
  });
  test('the nested rule\'s message names it as written, after a declaration, and the rule it is inside', () => {
    expect(() => only('.kb-a { & .kb-a-input { border: 1px solid #fff; } }')).toThrow('nested rule & .kb-a-input inside .kb-a: write it flat, nesting is not read');
    expect(() => only('.kb-a { color: red; margin: 0; .kb-a-input { border: 1px solid #fff; } }')).toThrow('nested rule .kb-a-input inside .kb-a: write it flat, nesting is not read');
  });
  test(':not() inside :not() is taken out whole, however deep, and what is left of it is no state', () => {
    expect(only('.kb-a-input:not(:hover:not(.x)) { border: 1px solid #fff; }')).toEqual(['.kb-a-input:not(:hover:not(.x))']);
    expect(only('.kb-a-input:not(:not(:not(:hover))) { border: 1px solid #fff; }')).toEqual(['.kb-a-input:not(:not(:not(:hover)))']);
  });
  test('a border of 0px is an edge to the reader, and 0 or none, whatever follows, is not', () => {
    expect(borderContrast('.x { border: 0px solid #ffffff; }', SEL, VARS, 0)).toBeCloseTo(21, 5);
    expect(borderContrast('.x { border: 0 solid #101010; border-bottom: 1px solid #ffffff; }', SEL, VARS, 0)).toBeCloseTo(21, 5);
    expect(borderContrast('.x { border: none solid #101010; border-bottom: 1px solid #ffffff; }', SEL, VARS, 0)).toBeCloseTo(21, 5);
    expect(() => borderContrast('.x { border: 0; }', SEL, VARS, 0)).toThrow(/no border/u);
    expect(() => borderContrast('.x { border: none; }', SEL, VARS, 0)).toThrow(/no border/u);
  });
  test('a side\'s edge is read at the start of a rule, with no space after the colon, with a wide width or a width token, and not as part of another property', () => {
    expect(borderContrast('.x {border-bottom: 1px solid #ffffff;}', SEL, VARS, 0)).toBeCloseTo(21, 5);
    expect(borderContrast('.x { border-bottom:#ffffff; }', SEL, VARS, 0)).toBeCloseTo(21, 5);
    expect(borderContrast('.x { border-top: 12px dashed #ffffff; }', SEL, VARS, 0)).toBeCloseTo(21, 5);
    expect(borderContrast('.x { border-top: var(--kb-glass-line-frame) solid var(--kb-glass-neon); }', SEL, VARS, 0)).toBeCloseTo(21, 5);
    expect(() => borderContrast('.x { x-border-bottom: 1px solid #ffffff; }', SEL, VARS, 0)).toThrow(/no border/u);
    /* The width and the style are two words with any white space between them, a line break included. */
    expect(borderContrast('.x { border-top: 1px  solid #ffffff; }', SEL, VARS, 0)).toBeCloseTo(21, 5);
    expect(borderContrast('.x { border-top: 1px\n  solid\n  #ffffff; }', SEL, VARS, 0)).toBeCloseTo(21, 5);
  });
});

describe('borderContrast reads the rules the way a browser does, wherever the selector stands', () => {
  const dim = (css: string) => borderContrast(`.x { border: 1px solid #ffffff; }\n${css}`, SEL, VARS, 0);
  test('the first item of a selector list, a middle one and the last one are the selector\'s', () => {
    expect(dim('.x, .z { border-color: #101010; }')).toBeLessThan(3);
    expect(dim('.y, .x, .z { border-color: #101010; }')).toBeLessThan(3);
    expect(dim('.y,\n.x { border-color: #101010; }')).toBeLessThan(3);
    expect(dim('.xy, .z { border-color: #101010; }')).toBeCloseTo(21, 5);
    expect(dim('.y .x, .z { border-color: #101010; }')).toBeCloseTo(21, 5);
  });
  test('a one-line media block, and a supports block around a media block, hold rules that are read', () => {
    expect(dim('@media (min-width: 1px) { .x { border-color: #101010; } }')).toBeLessThan(3);
    expect(dim('@supports (a: b) { @media (c: d) { .x { border-color: #101010; } } }')).toBeLessThan(3);
  });
  test('a rule after another rule on the same line is read', () => {
    expect(dim('.y { color: red; } .x { border-color: #101010; }')).toBeLessThan(3);
    expect(dim('.y{a:b}.x{border-color:#101010}')).toBeLessThan(3);
  });
  test('a selector list item written over several lines or with runs of white space is the selector a pattern with one space names', () => {
    const css = '.a { border: 1px solid #ffffff; }\n.z,\n.a\n    .b ,\n  .y { border-color: #101010; }';
    expect(borderContrast(css, /\.a \.b/, VARS, 0)).toBeLessThan(3);
    expect(borderContrast('.a  \n .b { border: 1px solid #ffffff; }', /\.a \.b/, VARS, 0)).toBeCloseTo(21, 5);
  });
  test('a rule in forced colors is still the system\'s, and a nested rule is refused by name', () => {
    expect(dim('@media (forced-colors: active) { .x, .z { border-color: CanvasText; } }')).toBeCloseTo(21, 5);
    expect(() => dim('.w { .x { border-color: #101010; } }')).toThrow(/nested rule/u);
  });
});

describe('fieldSelectors, an element with a pseudo-class after it, and a last declaration with no semicolon', () => {
  const only = (css: string) => fieldSelectors(`/* world: glass */\n${css}`);
  test('an input, a textarea or a select followed by :not(), :where() or :is() is a field; followed by a state it is not', () => {
    for (const sel of [".kb-a input:not([type='checkbox'])", '.kb-a textarea:where(.x)', 'select:is(.y)', 'input:not(:hover)']) expect(only(`${sel} { border: 1px solid #fff; }`), sel).toEqual([sel]);
    for (const sel of ['input:hover', 'textarea:focus', 'select:disabled', 'input:checked', 'input::placeholder', 'inputs:not(.x)', 'input-box:not(.x)']) expect(only(`${sel} { border: 1px solid #fff; }`), sel).toEqual([]);
  });
  test('a border that is the last declaration of its rule needs no semicolon to be an edge', () => {
    expect(only('.kb-a-input { color: red; border-color: #fff }')).toEqual(['.kb-a-input']);
    expect(only('.kb-a-input{border:0}')).toEqual([]);
  });
});
