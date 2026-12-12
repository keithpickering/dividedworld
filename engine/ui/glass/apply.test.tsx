/**
 * The glass's applier and its fonts: the instance's keys become `--kb-glass-*` properties on a
 * root, and each font file becomes a FontFace in the document's font set with `display: swap`
 * (a face the site's policy allows under font-src, where an injected style is refused).
 */
import { describe, expect, it } from 'vitest';
import type { GlassTheme } from '../types.ts';
import { DEFAULT_CONTROLS, applyGlass, glassVars, installGlassFonts } from './apply.ts';

const glass = {
  keys: {
    standard: { '--kb-glass-ground': { value: '#07050d' }, '--kb-glass-text': { value: '#f1ecff', tags: ['body'] } },
    high: { '--kb-glass-ground': { value: '#000000' }, '--kb-glass-text': { value: '#ffffff', tags: ['body'] } },
  },
  panes: Object.fromEntries(['pane', 'bar', 'slab', 'control'].map((k) => [k, { fill: '--kb-glass-pane', solid: '--kb-glass-pane-solid', light: '--kb-glass-light', dim: 0.5, blur: 20, saturate: 1.2 }])),
  smoke: { recipes: {}, surfaces: {} },
  calm: { opacity: 0.85, feather: 32 }, dim: { opacity: 0.5 },
  type: {
    display: { face: 'display', weight: 400, px: 112, phone: 64, leading: 'solid' },
    body: { face: 'body', weight: 600, px: 21, phone: 17, leading: 'open' },
    label: { face: 'body', weight: 800, px: 20, phone: 16, leading: 'solid' },
    eyebrow: { face: 'body', weight: 800, px: 20, phone: 16, leading: 'solid' },
  },
  weights: { quiet: 500, regular: 600, strong: 800 },
  leadings: { display: 0.95, solid: 1, snug: 1.2, open: 1.5 },
  trackings: { none: 0, hair: 0.01, tight: 0.025, open: 0.05, label: 0.09, wide: 0.15 },
  strengths: { faint: 8, soft: 14, mid: 35, strong: 55, dense: 80 },
  lines: { edge: 1, frame: 2, mark: 3, side: 4 },
  space: { '3xs': 2, '2xs': 4, xs: 8, s: 12, m: 16, l: 24, xl: 32, '2xl': 48, '3xl': 64, '4xl': 96 },
  measures: { gutter: { px: 64 }, 'title-gap': { px: 12, phone: 8 } },
  fonts: [
    { family: 'Anton', file: '/assets/Anton-Regular.woff2', weight: 400, style: 'normal', ink: 0.99 },
    { family: 'Barlow Condensed', file: '/assets/BarlowCondensed-BoldItalic.woff2', weight: 700, style: 'italic', ink: 0.9 },
  ],
  classes: {}, orbs: { gradients: [], body: { core: '', edge: '' } },
} as unknown as GlassTheme;

describe('glassVars: motion', () => {
  it('writes each feel\'s durations and easing as --kb-motion-* from the engine\'s defaults', () => {
    const v = glassVars(glass, 'standard');
    expect(v['--kb-motion-smooth-enter']).toBe('380ms');
    expect(v['--kb-motion-smooth-exit']).toBe('300ms');
    expect(v['--kb-motion-smooth-screen']).toBe('420ms');
    expect(v['--kb-motion-smooth-stagger']).toBe('30ms');
    expect(v['--kb-motion-smooth-ease']).toBe('cubic-bezier(0.22, 1, 0.36, 1)');
    expect(v['--kb-motion-snappy-enter']).toBe('180ms');
    expect(v['--kb-motion-snappy-exit']).toBe('140ms');
    expect(v['--kb-motion-snappy-screen']).toBe('220ms');
    expect(v['--kb-motion-snappy-stagger']).toBe('24ms');
  });

  it('takes the instance\'s overrides over the defaults, token by token', () => {
    const v = glassVars({ ...glass, motion: { smooth: { enter: 500, ease: 'cubic-bezier(0, 0, 1, 1)' } } }, 'standard');
    expect(v['--kb-motion-smooth-enter']).toBe('500ms');
    expect(v['--kb-motion-smooth-ease']).toBe('cubic-bezier(0, 0, 1, 1)');
    expect(v['--kb-motion-smooth-exit']).toBe('300ms');
    expect(v['--kb-motion-snappy-enter']).toBe('180ms');
  });
});

describe('glassVars', () => {
  it('names each token of the chosen key by its own name', () => {
    const v = glassVars(glass, 'standard');
    expect(v['--kb-glass-ground']).toBe('#07050d');
    expect(v['--kb-glass-text']).toBe('#f1ecff');
  });

  it('takes the high key\'s values when asked', () => {
    expect(glassVars(glass, 'high')['--kb-glass-ground']).toBe('#000000');
  });

  it('sets each type role\'s two sizes in rem, its px over 16, so the player\'s text size scales them, writes no size step of the old names, and sets the calm\'s opacity and feather', () => {
    const v = glassVars(glass, 'standard');
    expect(v['--kb-glass-type-body-size-main']).toBe('1.3125rem');
    expect(v['--kb-glass-type-body-size-phone']).toBe('1.0625rem');
    expect(v['--kb-glass-type-display-size-main']).toBe('7rem');
    expect(Object.keys(v).filter((k) => k.startsWith('--kb-glass-size-'))).toEqual([]);
    expect(v['--kb-glass-calm-opacity']).toBe('0.85');
    expect(v['--kb-glass-calm-feather']).toBe('32px');
  });

  it('writes the dim\'s opacity from the theme, the same in either key (forced colors resets it in the stylesheet)', () => {
    const own = { ...glass, dim: { opacity: 0.4 } };
    expect(glassVars(own, 'standard')['--kb-glass-dim-opacity']).toBe('0.4');
    expect(glassVars(own, 'high')['--kb-glass-dim-opacity']).toBe('0.4');
  });

  it('writes the display role\'s weight as --kb-glass-weight-display, whatever face the instance gives it', () => {
    expect(glassVars(glass, 'standard')['--kb-glass-weight-display']).toBe('400');
    const heavy = { ...glass, type: { ...glass.type, display: { ...glass.type.display, weight: 700 } } } as unknown as GlassTheme;
    expect(glassVars(heavy, 'standard')['--kb-glass-weight-display']).toBe('700');
  });

  it('writes the controls\' measure, the engine\'s defaults where the theme gives none, and the phone\'s as names of their own', () => {
    const v = glassVars(glass, 'standard');
    expect(v['--kb-glass-control-m-height']).toBe('48px');
    expect(v['--kb-glass-control-spacing']).toBe('var(--kb-glass-tracking-label)');
    /* A role's size swaps by itself on the phone, so the controls state no phone size of their own. */
    expect(v['--kb-glass-control-s-size-phone']).toBeUndefined();
    expect(v['--kb-glass-control-m-size-phone']).toBeUndefined();
    const own = glassVars({ ...glass, controls: { ...DEFAULT_CONTROLS, gap: 'xl', phone: { ...DEFAULT_CONTROLS.phone, m: { height: 44, pad: 'l' } } } }, 'standard');
    expect(own['--kb-glass-control-gap']).toBe('var(--kb-glass-space-xl)');
    expect(own['--kb-glass-control-m-pad-phone']).toBe('var(--kb-glass-space-l)');
    expect(own['--kb-glass-control-m-height-phone']).toBe('44px');
  });
});

describe('glassVars: the strengths, the lines and the blooms (the glass screens plan, Task 1)', () => {
  const given = {
    ...glass,
    keys: {
      standard: { ...glass.keys.standard, '--kb-glass-bloom-salty': { value: 'rgba(255, 61, 127, 0.4)' }, '--kb-glass-bloom-ready': { value: 'rgba(255, 217, 61, 0.4)' } },
      high: { ...glass.keys.high, '--kb-glass-bloom-salty': { value: 'rgba(0, 0, 0, 0)' }, '--kb-glass-bloom-ready': { value: 'rgba(0, 0, 0, 0)' } },
    },
    strengths: { faint: 8, soft: 14, mid: 35, strong: 55, dense: 80 },
    lines: { edge: 1, frame: 2, mark: 3, side: 4 },
  } as unknown as GlassTheme;

  it('a theme without strengths or lines writes none of their properties and does not throw', () => {
    const { strengths: _s, lines: _l, ...bare } = glass as unknown as Record<string, unknown>;
    const v = glassVars(bare as unknown as GlassTheme, 'standard');
    expect(Object.keys(v).filter((k) => k.startsWith('--kb-glass-strength-') || k.startsWith('--kb-glass-line-'))).toEqual([]);
  });

  it('writes the five strengths as percentages and the four lines as pixels', () => {
    const v = glassVars(given, 'standard');
    expect(v['--kb-glass-strength-faint']).toBe('8%');
    expect(v['--kb-glass-strength-soft']).toBe('14%');
    expect(v['--kb-glass-strength-mid']).toBe('35%');
    expect(v['--kb-glass-strength-strong']).toBe('55%');
    expect(v['--kb-glass-strength-dense']).toBe('80%');
    expect(v['--kb-glass-line-edge']).toBe('1px');
    expect(v['--kb-glass-line-frame']).toBe('2px');
    expect(v['--kb-glass-line-mark']).toBe('3px');
    expect(v['--kb-glass-line-side']).toBe('4px');
  });

  it('writes the two other blooms, each key\'s own, so eleven properties are the plan\'s and the high key\'s are transparent', () => {
    const standard = glassVars(given, 'standard');
    const high = glassVars(given, 'high');
    expect(standard['--kb-glass-bloom-salty']).toBe('rgba(255, 61, 127, 0.4)');
    expect(standard['--kb-glass-bloom-ready']).toBe('rgba(255, 217, 61, 0.4)');
    expect(high['--kb-glass-bloom-salty']).toBe('rgba(0, 0, 0, 0)');
    expect(high['--kb-glass-bloom-ready']).toBe('rgba(0, 0, 0, 0)');
    const eleven = Object.keys(standard).filter((k) => /^--kb-glass-(?:strength-|line-|bloom-(?:salty|ready)$)/u.test(k));
    expect(eleven).toHaveLength(11);
  });

  it('never writes the focus ring: tokens.css composes it from the line', () => {
    expect(glassVars(given, 'standard')['--kb-glass-focus']).toBeUndefined();
  });

  it('puts them on the root with the rest', () => {
    const root = document.createElement('div');
    applyGlass(root, given, 'standard');
    expect(root.style.getPropertyValue('--kb-glass-strength-mid')).toBe('35%');
    expect(root.style.getPropertyValue('--kb-glass-line-mark')).toBe('3px');
  });
});

describe('glassVars: the scales', () => {
  const v = glassVars(glass, 'standard');
  it('writes a role\'s two sizes in rem and its font shorthand', () => {
    expect(v['--kb-glass-type-body-size-main']).toBe('1.3125rem');
    expect(v['--kb-glass-type-body-size-phone']).toBe('1.0625rem');
    expect(v['--kb-glass-type-body']).toBe('600 var(--kb-glass-type-body-size)/var(--kb-glass-leading-open) var(--kb-glass-font-body)');
    expect(v['--kb-glass-type-display']).toBe('400 var(--kb-glass-type-display-size)/var(--kb-glass-leading-solid) var(--kb-glass-font-display)');
  });
  it('never writes a role\'s bare size, which an inline property would hold against the phone swap', () => {
    expect(Object.keys(v).filter((k) => /^--kb-glass-type-[a-z]+-size$/.test(k))).toEqual([]);
    expect(v['--kb-glass-type-body-size']).toBeUndefined();
  });
  it('writes the eyebrow\'s and the label\'s tracking, and no other role\'s', () => {
    expect(v['--kb-glass-type-eyebrow-tracking']).toBe('var(--kb-glass-tracking-wide)');
    expect(v['--kb-glass-type-label-tracking']).toBe('var(--kb-glass-tracking-label)');
    expect(Object.keys(v).filter((k) => k.endsWith('-tracking'))).toHaveLength(2);
  });
  it('writes the weights, leadings, trackings, spacing and measures', () => {
    expect(v['--kb-glass-weight-strong']).toBe('800');
    expect(v['--kb-glass-leading-display']).toBe('0.95');
    expect(v['--kb-glass-tracking-label']).toBe('0.09em');
    expect(v['--kb-glass-tracking-none']).toBe('0');
    expect(v['--kb-glass-space-3xs']).toBe('2px');
    expect(v['--kb-glass-space-l']).toBe('24px');
    expect(v['--kb-glass-measure-gutter-main']).toBe('64px');
    expect(v['--kb-glass-measure-title-gap-main']).toBe('12px');
    expect(v['--kb-glass-measure-title-gap-phone']).toBe('8px');
    expect(v['--kb-glass-measure-gutter-phone']).toBeUndefined();
    expect(v['--kb-glass-measure-gutter']).toBeUndefined();
  });
  it('writes a control\'s pad as a var() of a spacing step, and its gap and spacing the same way', () => {
    expect(v['--kb-glass-control-m-pad']).toBe('var(--kb-glass-space-l)');
    expect(v['--kb-glass-control-s-pad']).toBe('var(--kb-glass-space-m)');
    expect(v['--kb-glass-control-m-pad-phone']).toBe('var(--kb-glass-space-m)');
    expect(v['--kb-glass-control-s-pad-phone']).toBe('var(--kb-glass-space-s)');
    expect(v['--kb-glass-control-gap']).toBe('var(--kb-glass-space-s)');
  });
});

describe('a theme that gives some of the controls\' measure', () => {
  it('takes the engine\'s default for every field it leaves out, field by field, not all or nothing', () => {
    const v = glassVars({ ...glass, controls: { gap: 'xl', m: { height: 52 }, phone: { s: { pad: '2xs' } } } }, 'standard');
    /* What it gave. */
    expect(v['--kb-glass-control-gap']).toBe('var(--kb-glass-space-xl)');
    expect(v['--kb-glass-control-m-height']).toBe('52px');
    expect(v['--kb-glass-control-s-pad-phone']).toBe('var(--kb-glass-space-2xs)');
    /* What it left out: the default's, down to a size's other fields. */
    expect(v['--kb-glass-control-spacing']).toBe('var(--kb-glass-tracking-label)');
    expect(v['--kb-glass-control-m-pad']).toBe(`var(--kb-glass-space-${DEFAULT_CONTROLS.m.pad})`);
    expect(v['--kb-glass-control-m-size']).toBe('var(--kb-glass-type-body-size)');
    expect(v['--kb-glass-control-s-height']).toBe(`${DEFAULT_CONTROLS.s.height}px`);
    expect(v['--kb-glass-control-s-height-phone']).toBe(`${DEFAULT_CONTROLS.phone.s.height}px`);
    expect(v['--kb-glass-control-m-height-phone']).toBe(`${DEFAULT_CONTROLS.phone.m.height}px`);
  });
});

describe('the instance\'s own colors as properties', () => {
  /* The orbs and the classes are the instance's data, not tokens (the glass plan, section 4): the engine reads them by position and by key. */
  const colored = {
    ...glass,
    classes: { heel: { fill: '#ff3d57', ink: '#14030a', large: '#ff8a96' } },
    orbs: { gradients: [{ highlight: '#ead6ff', color: '#b46cff', shade: '#3d1475' }, { highlight: '#d6e9ff', color: '#3d9bff', shade: '#0c3275' }], body: { core: '#1c1533', edge: '#07060c' } },
  } as unknown as GlassTheme;

  it('gives each orb its three stops, by its place in the row, and the orb\'s body', () => {
    const v = glassVars(colored, 'standard');
    expect(v['--kb-glass-orb-1-highlight']).toBe('#ead6ff');
    expect(v['--kb-glass-orb-1-color']).toBe('#b46cff');
    expect(v['--kb-glass-orb-2-shade']).toBe('#0c3275');
    expect(v['--kb-glass-orb-body-core']).toBe('#1c1533');
    expect(v['--kb-glass-orb-body-edge']).toBe('#07060c');
  });

  it('gives each class its fill, its ink and its large text, by the class\'s key', () => {
    const v = glassVars(colored, 'standard');
    expect(v['--kb-glass-class-heel-fill']).toBe('#ff3d57');
    expect(v['--kb-glass-class-heel-ink']).toBe('#14030a');
    expect(v['--kb-glass-class-heel-large']).toBe('#ff8a96');
  });
});

describe('applyGlass', () => {
  it('sets the properties on the root and marks the key', () => {
    const el = document.createElement('div');
    applyGlass(el, glass, 'standard');
    expect(el.style.getPropertyValue('--kb-glass-text')).toBe('#f1ecff');
    expect(el.getAttribute('data-kb-glass-key')).toBe('standard');
  });

  it('swapping to the high key replaces the values', () => {
    const el = document.createElement('div');
    applyGlass(el, glass, 'standard');
    applyGlass(el, glass, 'high');
    expect(el.style.getPropertyValue('--kb-glass-text')).toBe('#ffffff');
    expect(el.getAttribute('data-kb-glass-key')).toBe('high');
  });
});

/** A document's font set and its FontFace constructor, as far as installGlassFonts reaches; jsdom has neither. */
class FakeFace {
  constructor(readonly family: string, readonly source: string, readonly descriptors: FontFaceDescriptors) {}
}
function fakeDoc() {
  const fonts = new Set<FakeFace>();
  const own = { fonts, defaultView: { FontFace: FakeFace } };
  /* The rest of the document is jsdom's, so a style element put in it would show. */
  return new Proxy(own, {
    get: (target, key) => {
      if (key in target) return target[key as keyof typeof target];
      const value = (document as unknown as Record<PropertyKey, unknown>)[key];
      return typeof value === 'function' ? value.bind(document) : value;
    },
  });
}
const install = (doc: ReturnType<typeof fakeDoc>) => installGlassFonts(doc as unknown as Document, glass);

describe('installGlassFonts', () => {
  it('adds one face per font file to the document, through the font set and never a style element', () => {
    const doc = fakeDoc();
    install(doc);
    const faces = [...doc.fonts];
    expect(faces.map((f) => [f.family, f.source])).toEqual([
      ['Anton', 'url("/assets/Anton-Regular.woff2") format("woff2")'],
      ['Barlow Condensed', 'url("/assets/BarlowCondensed-BoldItalic.woff2") format("woff2")'],
    ]);
    expect(document.getElementById('kb-glass-fonts')).toBeNull();
  });

  it('names the weight and the style, and swaps: text shows in the fallback while a font loads', () => {
    const doc = fakeDoc();
    install(doc);
    expect([...doc.fonts].map((f) => f.descriptors)).toEqual([
      { weight: '400', style: 'normal', display: 'swap' },
      { weight: '700', style: 'italic', display: 'swap' },
    ]);
  });

  it('adds each face once, however often it is called', () => {
    const doc = fakeDoc();
    install(doc);
    install(doc);
    expect(doc.fonts.size).toBe(2);
  });

  it('keeps two faces one file serves at different weights, as a variable font does', () => {
    const doc = fakeDoc();
    const variable = { ...glass, fonts: [
      { family: 'Var', file: '/assets/Var.woff2', weight: 400, style: 'normal' as const, ink: 1 },
      { family: 'Var', file: '/assets/Var.woff2', weight: 700, style: 'normal' as const, ink: 1 },
    ] };
    installGlassFonts(doc as unknown as Document, variable);
    expect([...doc.fonts].map((f) => f.descriptors.weight)).toEqual(['400', '700']);
  });

  it('declares each face in the format its file names, a query or fragment aside, and WOFF2 where it names none', () => {
    const doc = fakeDoc();
    const mixed = { ...glass, fonts: [
      { family: 'T', file: '/assets/PT_Sans-Web-Bold-1a2b.ttf', weight: 700, style: 'normal' as const, ink: 1 },
      { family: 'T', file: '/assets/Face.TTF?v=3#x', weight: 400, style: 'normal' as const, ink: 1 },
      { family: 'O', file: '/assets/Face.otf', weight: 400, style: 'normal' as const, ink: 1 },
      { family: 'W', file: '/assets/Face.woff', weight: 400, style: 'normal' as const, ink: 1 },
      { family: 'X', file: '/assets/face', weight: 400, style: 'normal' as const, ink: 1 },
    ] };
    installGlassFonts(doc as unknown as Document, mixed);
    expect([...doc.fonts].map((f) => f.source.replace(/^url\([^)]*\) /u, ''))).toEqual([
      'format("truetype")', 'format("truetype")', 'format("opentype")', 'format("woff")', 'format("woff2")',
    ]);
  });

  it('does nothing where the document has no font set (a test document)', () => {
    expect(() => installGlassFonts(document, glass)).not.toThrow();
  });
});
