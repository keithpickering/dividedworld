/**
 * The resting hairline, a button's and a tab's, on the control pane's worst pixel, in each instance's own keys. The engine's test
 * (engine/ui/glass/parts.test.tsx) holds the tokens' defaults to 3:1; an instance's glass.json sets
 * the real colors and strengths, and the engine may not read it, so the composition side does. The disabled edge is not held; the hairline is, by the owner's
 * answer of 2026-12-12 (engine/ui/glass/border-contrast.ts). A primary's ink on its fill is held by tools/check-glass-contrast.mjs.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { BORDER_RULES, FIELD_OWNER, FIELD_RULES, PRIMARY_RULES, borderContrast, fieldSelectors, resolveColor, ruleOf, tokenDefaults } from '../../engine/ui/glass/border-contrast.ts';
import { contrastRatio } from '../../tools/check-glass-contrast.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (...p: string[]) => fs.readFileSync(path.join(root, ...p), 'utf8');
const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');

const ceilings = JSON.parse(read('e2e', 'glass-ceilings.json')) as Record<string, { surfaces: Record<string, { worst: number; narrowWorst?: number; panes?: Record<string, { worst: number; solidWorst: number }> }> }>;
const smoke = Math.max(...Object.values(ceilings).flatMap((i) => Object.values(i.surfaces).flatMap((x) => [x.panes?.['control']?.worst ?? 0, x.panes?.['control']?.solidWorst ?? 0])));
const parts = strip(read('engine', 'ui', 'glass', 'parts.css'));
const tabs = strip(read('engine', 'ui', 'glass', 'tabs.css'));
const defaults = tokenDefaults(strip(read('engine', 'ui', 'glass', 'tokens.css')));

/** An instance key's tokens over the defaults: its colors, and the strengths its glass.json sets for every key. */
const varsOf = (glass: { strengths?: Record<string, number> }, tokens: Record<string, { value: string }>): Record<string, string> => ({
  ...defaults,
  ...Object.fromEntries(Object.entries(glass.strengths ?? {}).map(([step, pct]) => [`--kb-glass-strength-${step}`, `${pct}%`])),
  ...Object.fromEntries(Object.entries(tokens).map(([a, b]) => [a, b.value])),
});

const instances = fs.readdirSync(path.join(root, 'instances')).filter((n) => fs.existsSync(path.join(root, 'instances', n, 'ui', 'glass.json')));

describe("a resting control's hairline in each instance's keys", () => {
  test('finds an instance', () => expect(instances.length).toBeGreaterThan(0));
  for (const name of instances) {
    const glass = JSON.parse(read('instances', name, 'ui', 'glass.json')) as { keys: Record<string, Record<string, { value: string }>>; strengths?: Record<string, number> };
    for (const [key, tokens] of Object.entries(glass.keys)) {
      const vars = varsOf(glass, tokens);
      /* The primary's ring and fill mix at the glass's strengths, which the instance sets beside its keys (apply.ts). */
      test(`${name}'s ${key} key: the hairline mixes at ${name}'s own strengths, not the defaults`, () => {
        for (const [step, pct] of Object.entries(glass.strengths ?? {})) expect(vars[`--kb-glass-strength-${step}`]).toBe(`${pct}%`);
        const odd = { ...glass, strengths: { ...glass.strengths, dense: 1 } };
        expect(varsOf(odd, tokens)['--kb-glass-strength-dense']).toBe('1%');
      });
      for (const [kind, sel] of BORDER_RULES) {
        test(`${name}'s ${key} key: the ${kind} hairline reaches 3:1 on the control pane's worst pixel`, () => {
          expect(borderContrast(kind === 'tab' ? tabs : parts, sel, vars, smoke)).toBeGreaterThanOrEqual(3);
        });
        test(`${name}'s ${key} key: the ${kind} check fails on a hairline no brighter than the pane (the poison)`, () => {
          expect(borderContrast(kind === 'tab' ? tabs : parts, sel, { ...vars, '--kb-glass-text': '#202020' }, smoke)).toBeLessThan(3);
        });
      }
    }
  }
});

/*
 * The primary's border in each tone and every text field's edge (the glass screens plan, Task 11), in each instance's own keys: each held to 3:1 on the worst pixel it
 * stands on, the worst of the `pane` and `control` kinds, blurred and solid (the engine's test holds the tokens' defaults). The instance's own sheets are read whole: every
 * text field its stylesheets draw is held, with no list to leave one off.
 */
const fieldSmoke = Math.max(...Object.values(ceilings).flatMap((i) => Object.values(i.surfaces).flatMap((x) => ['pane', 'control'].flatMap((k) => [x.panes?.[k]?.worst ?? 0, x.panes?.[k]?.solidWorst ?? 0]))));
const walkCss = (dir: string): string[] => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walkCss(`${dir}/${e.name}`) : e.name.endsWith('.css') ? [`${dir}/${e.name}`] : []));

describe("a primary's border and a text field's edge in each instance's keys", () => {
  for (const name of instances) {
    const glass = JSON.parse(read('instances', name, 'ui', 'glass.json')) as { keys: Record<string, Record<string, { value: string }>>; strengths?: Record<string, number> };
    const own = walkCss(`instances/${name}`).flatMap((f) => fieldSelectors(read(...f.split('/')), false).map((sel) => [f, sel] as const));
    test(`${name}'s own stylesheets draw their fields' edges where the check can read them`, () => {
      for (const [f, sel] of own) expect(() => borderContrast(strip(read(...f.split('/'))), ruleOf(sel), defaults, fieldSmoke), `${f} ${sel}`).not.toThrow();
    });
    for (const [key, tokens] of Object.entries(glass.keys)) {
      const vars = varsOf(glass, tokens);
      const dull = { ...vars, ...Object.fromEntries(['neon', 'ready', 'salty', 'over', 'loss', 'salty-text', 'neon-text', 'edge-hi'].map((n) => [`--kb-glass-${n}`, '#202020'])) };
      for (const [tone, sel] of PRIMARY_RULES) {
        test(`${name}'s ${key} key: the ${tone} primary's border reaches 3:1`, () => {
          expect(borderContrast(parts, sel, vars, fieldSmoke)).toBeGreaterThanOrEqual(3);
        });
        test(`${name}'s ${key} key: the ${tone} primary's check fails on a border no brighter than the pane (the poison)`, () => {
          expect(borderContrast(parts, sel, dull, fieldSmoke)).toBeLessThan(3);
        });
      }
      for (const [file, selector] of FIELD_RULES) {
        test(`${name}'s ${key} key: ${selector} (${path.basename(file)}) reaches 3:1`, () => {
          expect(borderContrast(strip(read(...file.split('/'))), ruleOf(selector), vars, fieldSmoke)).toBeGreaterThanOrEqual(3);
        });
        test(`${name}'s ${key} key: ${selector}'s check fails on an edge no brighter than the pane (the poison)`, () => {
          expect(borderContrast(strip(read(...file.split('/'))), ruleOf(selector), dull, fieldSmoke)).toBeLessThan(3);
        });
      }
      for (const [f, sel] of own) {
        test(`${name}'s ${key} key: ${sel} (${path.basename(f)}) reaches 3:1`, () => {
          expect(borderContrast(strip(read(...f.split('/'))), ruleOf(sel), vars, fieldSmoke)).toBeGreaterThanOrEqual(3);
        });
      }
      /* The two fields with the owner: their edge is a pane's top edge at 34%, under 3:1 in the standard key. They come off FIELD_OWNER into FIELD_RULES when the owner chooses an edge, and this fails the day one does. */
      for (const [file, selector] of FIELD_OWNER) {
        const ratio = borderContrast(strip(read(...file.split('/'))), ruleOf(selector), vars, fieldSmoke);
        test(`${name}'s ${key} key: ${selector} (${path.basename(file)}), with the owner, is ${key === 'standard' ? 'still under 3:1' : 'over 3:1'} (${ratio.toFixed(2)}:1)`, () => {
          if (key === 'standard') expect(ratio, 'the owner has chosen an edge: move this field into FIELD_RULES').toBeLessThan(3);
          else expect(ratio).toBeGreaterThanOrEqual(3);
        });
      }
    }
  }
});

/*
 * A spent mark (engine/ui/cards/marks.css; spent-marks design, section 2) is still a button, so its gray border, the glass text mixed toward
 * transparent and drawn over the ground it sits on, is held to 3:1 against that ground in each instance's keys.
 */
const marksCss = strip(read('engine', 'ui', 'cards', 'marks.css'));
const spentLine = /\.kb-mark\.kb-meta-tile\[data-kb-spent='true'\]\s*\{[^}]*--kb-meta-line:\s*([^;]+);/.exec(marksCss)?.[1]?.trim();

describe("a spent mark's border in each instance's keys", () => {
  test('finds the spent mark\'s border', () => expect(spentLine).toBeDefined());
  for (const name of instances) {
    const glass = JSON.parse(read('instances', name, 'ui', 'glass.json')) as { keys: Record<string, Record<string, { value: string }>>; strengths?: Record<string, number> };
    for (const [key, tokens] of Object.entries(glass.keys)) {
      const vars = varsOf(glass, tokens);
      /* The primary's ring and fill mix at the glass's strengths, which the instance sets beside its keys (apply.ts). */
      test(`${name}'s ${key} key: the ring and fill mix at ${name}'s own strengths, not the defaults`, () => {
        for (const [step, pct] of Object.entries(glass.strengths ?? {})) expect(vars[`--kb-glass-strength-${step}`]).toBe(`${pct}%`);
        const odd = { ...glass, strengths: { ...glass.strengths, dense: 1 } };
        expect(varsOf(odd, tokens)['--kb-glass-strength-dense']).toBe('1%');
      });
      test(`${name}'s ${key} key: the spent border reaches 3:1 on the ground`, () => {
        const line = resolveColor(spentLine!, vars);
        const ground = resolveColor(vars['--kb-glass-ground']!, vars);
        const under = [ground.r, ground.g, ground.b];
        const mixed = [line.r, line.g, line.b].map((x, i) => x * line.a + under[i]! * (1 - line.a));
        expect(contrastRatio(mixed as never, under as never)).toBeGreaterThanOrEqual(3);
      });
    }
  }
});

/*
 * The lit state (the flat controls design, sections 4 and 7), in the tokens' defaults and in each instance's keys: the lit edge and the high key's two edges reach
 * 3:1 on the control pane's worst pixel, and the words a lit element shows (the neon text color and the two body colors a screen keeps inside a tile) reach 4.5:1 on the
 * opaque tint, soft and mid; each tone's text color on its own tone's tint.
 */
/** A sheet without its `@media (forced-colors: active)` blocks (balanced), whose system colors are no color to measure. */
function withoutForced(css: string): string {
  let out = '';
  let from = 0;
  for (;;) {
    const at = css.indexOf('@media (forced-colors: active)', from);
    if (at < 0) return out + css.slice(from);
    out += css.slice(from, at);
    let depth = 0;
    let i = css.indexOf('{', at);
    for (; i < css.length; i += 1) {
      if (css[i] === '{') depth += 1;
      else if (css[i] === '}' && (depth -= 1) === 0) break;
    }
    from = i + 1;
  }
}
const lit = withoutForced(parts);
const squash = (x: string) => x.replace(/\s+/g, ' ').trim();
/** The declarations of the rule whose selector list holds exactly `selector`. */
function declsOf(css: string, selector: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!m[1]!.split(/,(?![^(]*\))/).map(squash).includes(selector)) continue;
    for (const d of m[2]!.split(';')) {
      const i = d.indexOf(':');
      if (i > 0) out[d.slice(0, i).trim()] = squash(d.slice(i + 1));
    }
  }
  return out;
}
const OFF = ":not(:disabled, [aria-disabled='true'], [aria-busy='true']";
const KEYS = ':is(:focus-visible, :active)';
const LIT_NP = `.kb-glass-lit${KEYS}`;
const LIT_PRESS = '.kb-glass-lit:active';
const HIGH = ":root[data-kb-contrast='high'] ";
const PRIMARY_HIGH = `${HIGH}.kb-glass-button[data-kb-kind='primary']:where(${OFF}))${KEYS}`;
const TONES = ['ready', 'salty'] as const;

/** The gray of a luminance, as sRGB's inverse gives it (the control pane's worst pixel). */
const gray = (lum: number) => 255 * (lum <= 0.0031308 ? lum * 12.92 : 1.055 * lum ** (1 / 2.4) - 0.055);
/** The contrast of a rule's `border-color` over the control pane's worst pixel. */
function edge(selector: string, vars: Record<string, string>): number {
  const value = declsOf(lit, selector)['border-color'];
  if (value === undefined) throw new Error(`no border-color in ${selector}`);
  const c = resolveColor(value, vars);
  const g = gray(smoke);
  return contrastRatio([c.r, c.g, c.b].map((x) => x * c.a + g * (1 - c.a)) as never, [g, g, g] as never);
}
/** The lowest contrast of each of `words` (token names) on the tint a rule's `background` draws. */
function words(selector: string, vars: Record<string, string>, ...names: string[]): number {
  const bg = declsOf(lit, selector)['background'];
  if (bg === undefined) throw new Error(`no background in ${selector}`);
  const tint = resolveColor(bg, vars);
  if (tint.a < 1) throw new Error(`${bg} is not opaque`);
  return Math.min(...names.map((n) => {
    const w = resolveColor(`var(${n})`, vars);
    return contrastRatio([w.r, w.g, w.b] as never, [tint.r, tint.g, tint.b] as never);
  }));
}
/**
 * The same, on the tint with the sheen's peak over it: the `::before` sheen is a radial gradient from `--kb-glass-lit-shine` (white at the shine's alpha at its
 * peak) to transparent, so the worst pixel under any word is the tint with that color composited over it (the owner's answer of 2026-12-12). It is held on the
 * soft tint (hover and keys) alone: the mid tint is the transient state while a press is held, exempt from the sheen's term as the hurt and the ban words are from
 * the mid tint (the owner's answer of 2026-12-12, "0.12, exempt the press"). The words on the bare mid tint are still held above.
 */
function wordsOnSheen(selector: string, vars: Record<string, string>, ...names: string[]): number {
  const bg = declsOf(lit, selector)['background'];
  if (bg === undefined) throw new Error(`no background in ${selector}`);
  const tint = resolveColor(bg, vars);
  const s = resolveColor('var(--kb-glass-lit-shine)', vars);
  const under = [tint.r, tint.g, tint.b].map((x) => x * (1 - s.a) + s.r * s.a);
  return Math.min(...names.map((n) => {
    const w = resolveColor(`var(${n})`, vars);
    return contrastRatio([w.r, w.g, w.b] as never, under as never);
  }));
}
/**
 * The hurt and the ban words and a class's large ink are held on the soft tint only (hover and keys); the mid tint is the transient state while a press is held (the
 * owner's answers of 2026-12-12 for the hurt and the ban, and of 2026-12-13 on #1653 for a class's large ink: "exempt the press"). Every other word is held on both.
 * This list is exactly those three names. A class's large ink is `--kb-class-large`, set per class from the instance's glass.json `classes`
 * (`--kb-glass-class-<key>-large`), so it is held below once for each class of each instance.
 */
const MID_EXEMPT = ['--kb-glass-hurt', '--kb-glass-ban-text', '--kb-class-large'];
const CLASS_LARGE = '--kb-class-large';
const WORDS = ['--kb-glass-neon-text', '--kb-glass-text', '--kb-glass-text-2'];
/** The word colors the screens keep inside a lit tile, plate, tab or row (the hurt and the ban words are held separately, below), which the tint's own words above do not hold (frame.css, characters.css, lens.css, reactions.css, present.css). */
const SCREEN_WORDS = ['--kb-glass-text-hi', '--kb-glass-estimate', '--kb-glass-ready', '--kb-glass-pale', '--kb-glass-sweet'];
const TONE_TEXT = { ready: '--kb-glass-ready-text', salty: '--kb-glass-salty-text' } as const;

/** One entry per class of the instance: its large ink, as `--kb-class-large` reads it on a card or a chip. */
const classInks = (glass: { classes?: Record<string, { large: string }> }): Array<[string, string]> => Object.entries(glass.classes ?? {}).map(([k, c]) => [k, c.large]);
const litCases: Array<[string, Record<string, string>, Array<[string, string]>]> = [['the tokens\' defaults', defaults, []]];
for (const name of instances) {
  const glass = JSON.parse(read('instances', name, 'ui', 'glass.json')) as { keys: Record<string, Record<string, { value: string }>>; strengths?: Record<string, number>; classes?: Record<string, { large: string }> };
  for (const [key, tokens] of Object.entries(glass.keys)) litCases.push([`${name}'s ${key} key`, varsOf(glass, tokens), classInks(glass)]);
}

/*
 * A primary's press disc (the flat controls follow-ups, #1655; the owner's answer of 2026-12-13, "a primary's press disc takes a dark color, so it shows on its bright face"). The disc is the
 * primary's own ink at a strength step, drawn over the pressed face (its lit-high color at the dense strength into the high text color). It is a graphic that shows the press, so it is held to
 * 3:1 against that face (WCAG 1.4.11, non-text), with the tokens' defaults and in each instance's keys, for the neon primary and for each tone.
 */
const FACE_TONES = [['neon', null], ['ready', 'ready'], ['salty', 'salty']] as const;
const OFF_PRIMARY = ":where(:not(:disabled, [aria-disabled='true'], [aria-busy='true']))";
/** The ratio of a primary's disc over its pressed face: the disc's own color (the ink at its strength, over the face) against the face. */
function discOnFace(vars: Record<string, string>, tone: 'ready' | 'salty' | null): number {
  const scoped = tone ? { ...vars, '--kb-tone-hi': vars[`--kb-glass-lit-${tone}-hi`]!, '--kb-tone-ink': vars[`--kb-glass-ink-${tone}`]! } : vars;
  const face = declsOf(lit, tone ? `.kb-glass-button[data-kb-kind='primary']:is([data-kb-tone='ready'], [data-kb-tone='salty'])${OFF_PRIMARY}:active` : `.kb-glass-button[data-kb-kind='primary']${OFF_PRIMARY}:active`)['background'];
  const rule = declsOf(lit, tone ? `[data-kb-ink][data-kb-kind='primary']:is([data-kb-tone='ready'], [data-kb-tone='salty'])::after` : `[data-kb-ink][data-kb-kind='primary']::after`)['background'];
  if (face === undefined || rule === undefined) throw new Error(`no pressed face or disc for ${tone ?? 'the neon'}`);
  const disc = /(color-mix\(in srgb, .*?, transparent\)) var\(--kb-ink-r/.exec(rule)?.[1];
  if (!disc) throw new Error(`no disc color in ${rule}`);
  const under = resolveColor(face, scoped);
  const c = resolveColor(disc, scoped);
  const mixed = [c.r, c.g, c.b].map((x, i) => x * c.a + [under.r, under.g, under.b][i]! * (1 - c.a));
  return contrastRatio(mixed as never, [under.r, under.g, under.b] as never);
}
describe("a primary's press disc on its pressed face", () => {
  for (const [label, vars] of litCases) {
    for (const [name, tone] of FACE_TONES) {
      test(`${label}: the ${name} primary's disc reaches 3:1 on its pressed face`, () => {
        expect(discOnFace(vars, tone)).toBeGreaterThanOrEqual(3);
      });
      test(`${label}: the ${name} primary's disc check fails on an ink as pale as the face (the poison)`, () => {
        const pale = { ...vars, '--kb-glass-ink-neon': '#f0f0f0', '--kb-glass-ink-ready': '#f0f0f0', '--kb-glass-ink-salty': '#f0f0f0' };
        expect(discOnFace(pale, tone)).toBeLessThan(3);
      });
    }
  }
});

describe('the lit state in the tokens\' defaults and in each instance\'s keys', () => {
  for (const [label, vars, classes] of litCases) {
    test(`${label}: the lit edge and both high-key edges reach 3:1 on the control pane's worst pixel`, () => {
      expect(edge(LIT_NP, vars)).toBeGreaterThanOrEqual(3);
      expect(edge(`${HIGH}${LIT_NP}`, vars)).toBeGreaterThanOrEqual(3);
      expect(edge(PRIMARY_HIGH, vars)).toBeGreaterThanOrEqual(3);
    });
    test(`${label}: the neon words, the text and the second text reach 4.5:1 on the tint, soft and mid`, () => {
      expect(words(LIT_NP, vars, ...WORDS)).toBeGreaterThanOrEqual(4.5);
      expect(words(LIT_PRESS, vars, ...WORDS)).toBeGreaterThanOrEqual(4.5);
    });
    test(`${label}: the words the screens keep inside a lit element (the high text, the estimate, the ready gold, the pale and the sweet) reach 4.5:1 on the tint, soft and mid; the hurt and the ban on the soft`, () => {
      for (const sel of [LIT_NP, LIT_PRESS]) for (const n of SCREEN_WORDS) expect(words(sel, vars, n), `${n} on ${sel}`).toBeGreaterThanOrEqual(4.5);
      for (const n of ['--kb-glass-hurt', '--kb-glass-ban-text']) expect(words(LIT_NP, vars, n), `${n} on ${LIT_NP}`).toBeGreaterThanOrEqual(4.5);
    });
    test(`${label}: every word the tint holds also reaches 4.5:1 with the sheen's peak over the soft tint (the press is exempt from the sheen)`, () => {
      for (const n of [...WORDS, ...SCREEN_WORDS, ...MID_EXEMPT.filter((m) => m !== CLASS_LARGE)]) expect(wordsOnSheen(LIT_NP, vars, n), `${n} on ${LIT_NP} + sheen`).toBeGreaterThanOrEqual(4.5);
    });
    test(`${label}: every class's large ink reaches 4.5:1 on the soft tint, with and without the sheen's peak (the press is exempt)`, () => {
      for (const [cls, large] of classes) {
        const v = { ...vars, [CLASS_LARGE]: large };
        expect(words(LIT_NP, v, CLASS_LARGE), `${cls} ${large} on ${LIT_NP}`).toBeGreaterThanOrEqual(4.5);
        expect(wordsOnSheen(LIT_NP, v, CLASS_LARGE), `${cls} ${large} on ${LIT_NP} + sheen`).toBeGreaterThanOrEqual(4.5);
      }
    });
    for (const tone of TONES) {
      test(`${label}: the ${tone} text color reaches 4.5:1 on the ${tone} soft tint with the sheen's peak over it`, () => {
        const soft = { ...vars, '--kb-tone-fill': vars[`--kb-glass-${tone}`]! };
        const sel = `.kb-glass-lit:is([data-kb-tone='ready'], [data-kb-tone='salty']):is(:focus-visible, :active)`;
        expect(wordsOnSheen(sel, soft, TONE_TEXT[tone]), sel).toBeGreaterThanOrEqual(4.5);
      });
    }
    for (const tone of TONES) {
      test(`${label}: the ${tone} text color reaches 4.5:1 on the ${tone} tint, soft and mid`, () => {
        const soft = { ...vars, '--kb-tone-fill': vars[`--kb-glass-${tone}`]! };
        for (const sel of [`.kb-glass-lit:is([data-kb-tone='ready'], [data-kb-tone='salty']):is(:focus-visible, :active)`, `.kb-glass-lit:is([data-kb-tone='ready'], [data-kb-tone='salty']):active`]) {
          const bg = declsOf(lit, sel)['background']!;
          const tint = resolveColor(bg, soft);
          const w = resolveColor(vars[TONE_TEXT[tone]]!, vars);
          expect(contrastRatio([w.r, w.g, w.b] as never, [tint.r, tint.g, tint.b] as never), sel).toBeGreaterThanOrEqual(4.5);
        }
      });
    }
    test(`${label}: the exemption list is exactly the hurt and the ban words and a class's large ink`, () => {
      expect(MID_EXEMPT).toEqual(['--kb-glass-hurt', '--kb-glass-ban-text', '--kb-class-large']);
    });
    test(`${label}: the checks fail on a neon of #202020 for the edge and a field of #ffffff for the words (the poisons)`, () => {
      expect(edge(LIT_NP, { ...vars, '--kb-glass-neon': '#202020' })).toBeLessThan(3);
      expect(edge(`${HIGH}${LIT_NP}`, { ...vars, '--kb-glass-neon': '#202020' })).toBeLessThan(3);
      expect(words(LIT_NP, { ...vars, '--kb-glass-field': '#ffffff' }, ...WORDS)).toBeLessThan(4.5);
      expect(wordsOnSheen(LIT_NP, { ...vars, '--kb-glass-lit-shine': 'rgba(255, 255, 255, 0.9)' }, ...WORDS)).toBeLessThan(4.5);
      for (const [, large] of classes) {
        const poisoned = { ...vars, [CLASS_LARGE]: '#303030' };
        expect(large).not.toBe('#303030');
        expect(words(LIT_NP, poisoned, CLASS_LARGE)).toBeLessThan(4.5);
        expect(wordsOnSheen(LIT_NP, { ...vars, [CLASS_LARGE]: large, '--kb-glass-lit-shine': 'rgba(255, 255, 255, 0.9)' }, CLASS_LARGE)).toBeLessThan(4.5);
      }
    });
  }
});
