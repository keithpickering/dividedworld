/**
 * Putting an instance's glass on the page: its key's tokens as `--kb-glass-*` properties on a
 * root, and its fonts as faces in the document's font set. The engine knows the token names
 * (tokens.css) and reads the values from `InstanceUi.glass`; it names no color and no family itself.
 *
 * A key is the standard values or the high-contrast ones; both name the same tokens
 * (tools/check-glass-contrast.mjs holds that), so swapping the key re-colors the glass and
 * moves nothing. `applyGlass` marks the key on the root (`data-kb-glass-key`) for the stylesheet.
 */
import { FEELS, feelTokens } from './motion-tokens.ts';
import type { ClassLargeDraw, GlassControls, GlassControlsInput, GlassSurface, GlassTheme } from '../types.ts';

/** The skewed controls' measure where a theme gives none (the values tokens.css names as plain defaults). */
export const DEFAULT_CONTROLS: GlassControls = {
  m: { height: 48, pad: 'l', size: 'body' },
  s: { height: 36, pad: 'm', size: 'label' },
  phone: { m: { height: 40, pad: 'm' }, s: { height: 32, pad: 's' } },
  spacing: 'label',
  gap: 's',
};

/** The theme's controls over the defaults, field by field: a theme that gives one height keeps every other default. */
export function controlsOf(given: GlassControlsInput | undefined): GlassControls {
  const d = DEFAULT_CONTROLS;
  return {
    m: { ...d.m, ...given?.m },
    s: { ...d.s, ...given?.s },
    phone: { m: { ...d.phone.m, ...given?.phone?.m }, s: { ...d.phone.s, ...given?.phone?.s } },
    spacing: given?.spacing ?? d.spacing,
    gap: given?.gap ?? d.gap,
  };
}

export type GlassKeyName = 'standard' | 'high';

/**
 * Every property a key sets: its tokens, each size step and type role size (in rem: its px over 16), the scales, the calm's opacity and feather, and the dim's opacity.
 * Then the instance's own colors, which are its data and not tokens (the glass plan, section 4):
 * each orb's three stops by its place in the row (`--kb-glass-orb-<n>-highlight`, `-color`,
 * `-shade`) and the orb's body (`--kb-glass-orb-body-core`, `-edge`), and each class's fill, ink and
 * large text by the class's key (`--kb-glass-class-<key>-fill`, `-ink`, `-large`). The engine
 * reads those names and never a value; an orb or a class the instance does not give is unset.
 */
export function glassVars(glass: GlassTheme, key: GlassKeyName): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, token] of Object.entries(glass.keys[key])) out[name] = token.value;
  /*
   * The type roles: each one's two sizes in rem (so the player's text size, the root's font size in engine/ui/appearance.ts, scales the glass
   * with the board; at 100% it is the px), and its `font` shorthand. The bare `--kb-glass-type-<role>-size` is never written: it is
   * tokens.css's swap between the two, and an inline property would beat the phone layout's stylesheet rule.
   */
  for (const [role, t] of Object.entries(glass.type)) {
    out[`--kb-glass-type-${role}-size-main`] = `${t.px / 16}rem`;
    out[`--kb-glass-type-${role}-size-phone`] = `${t.phone / 16}rem`;
    out[`--kb-glass-type-${role}`] = `${t.weight} var(--kb-glass-type-${role}-size)/var(--kb-glass-leading-${t.leading}) var(--kb-glass-font-${t.face})`;
  }
  /* The display role's weight alone, for a rule in the display face that takes no role whole (a role carries its weight): the glass's own weights would draw a face that has one weight in a faux bold. The instance's face, so the instance's number. */
  if (glass.type.display) out['--kb-glass-weight-display'] = String(glass.type.display.weight);
  out['--kb-glass-type-eyebrow-tracking'] = 'var(--kb-glass-tracking-wide)';
  out['--kb-glass-type-label-tracking'] = 'var(--kb-glass-tracking-label)';
  for (const [name, w] of Object.entries(glass.weights)) out[`--kb-glass-weight-${name}`] = String(w);
  for (const [name, l] of Object.entries(glass.leadings)) out[`--kb-glass-leading-${name}`] = String(l);
  for (const [name, t] of Object.entries(glass.trackings)) out[`--kb-glass-tracking-${name}`] = t === 0 ? '0' : `${t}em`;
  /* A theme from before the strengths and lines (an older saved or stand-in one) writes none of them and still applies. */
  for (const [name, pct] of Object.entries(glass.strengths ?? {})) out[`--kb-glass-strength-${name}`] = `${pct}%`;
  for (const [name, px] of Object.entries(glass.lines ?? {})) out[`--kb-glass-line-${name}`] = `${px}px`;
  for (const [name, px] of Object.entries(glass.space)) out[`--kb-glass-space-${name}`] = `${px}px`;
  /* A measure is written as its Main value, and its phone value where it has one, under names of their own: tokens.css and the stylesheets choose between them. */
  for (const [name, m] of Object.entries(glass.measures)) {
    out[`--kb-glass-measure-${name}-main`] = `${m.px}px`;
    if (m.phone !== undefined) out[`--kb-glass-measure-${name}-phone`] = `${m.phone}px`;
  }
  /*
   * Each pane kind's numbers and the names of its tokens (the glass look plan, Task 3): the backdrop's dim, blur and saturate, and the fill, the solid
   * fill and the highlight as a `var()` of the token the kind names. The names are the glass's and not base.css's, so the one list the guard reads
   * (`glass.panes`) is the list that is drawn. A kind's own token is `--kb-glass-<kind>-uses-<field>`: `--kb-glass-pane-solid` is a color already.
   */
  for (const [kind, p] of Object.entries(glass.panes)) {
    out[`--kb-glass-${kind}-dim`] = String(p.dim);
    out[`--kb-glass-${kind}-blur`] = `${p.blur}px`;
    out[`--kb-glass-${kind}-saturate`] = String(p.saturate);
    out[`--kb-glass-${kind}-uses-fill`] = `var(${p.fill})`;
    out[`--kb-glass-${kind}-uses-solid`] = `var(${p.solid})`;
    out[`--kb-glass-${kind}-uses-light`] = `var(${p.light})`;
  }
  out['--kb-glass-calm-opacity'] = String(glass.calm.opacity);
  out['--kb-glass-calm-feather'] = `${glass.calm.feather}px`;
  /* The dim is not a color, so neither key has it: both write the theme's one opacity (forced colors sets the stepper's own back to 1 in parts.css). */
  out['--kb-glass-dim-opacity'] = String(glass.dim.opacity);
  const c = controlsOf(glass.controls);
  for (const k of ['m', 's'] as const) {
    out[`--kb-glass-control-${k}-height`] = `${c[k].height}px`;
    out[`--kb-glass-control-${k}-pad`] = `var(--kb-glass-space-${c[k].pad})`;
    out[`--kb-glass-control-${k}-size`] = `var(--kb-glass-type-${c[k].size}-size)`;
    out[`--kb-glass-control-${k}-height-phone`] = `${c.phone[k].height}px`;
    out[`--kb-glass-control-${k}-pad-phone`] = `var(--kb-glass-space-${c.phone[k].pad})`;
  }
  out['--kb-glass-control-spacing'] = `var(--kb-glass-tracking-${c.spacing})`;
  out['--kb-glass-control-gap'] = `var(--kb-glass-space-${c.gap})`;
  /* Each feel's durations and easing, for the stylesheet's own transitions: the defaults under the instance's overrides. */
  for (const feel of FEELS) {
    const t = feelTokens(feel, glass.motion);
    for (const k of ['enter', 'exit', 'screen', 'stagger'] as const) out[`--kb-motion-${feel}-${k}`] = `${t[k]}ms`;
    out[`--kb-motion-${feel}-ease`] = t.ease;
  }
  glass.orbs.gradients.forEach((g, i) => {
    out[`--kb-glass-orb-${i + 1}-highlight`] = g.highlight;
    out[`--kb-glass-orb-${i + 1}-color`] = g.color;
    out[`--kb-glass-orb-${i + 1}-shade`] = g.shade;
  });
  if (glass.orbs.body.core) out['--kb-glass-orb-body-core'] = glass.orbs.body.core;
  if (glass.orbs.body.edge) out['--kb-glass-orb-body-edge'] = glass.orbs.body.edge;
  for (const [cls, c] of Object.entries(glass.classes)) {
    out[`--kb-glass-class-${cls}-fill`] = c.fill;
    out[`--kb-glass-class-${cls}-ink`] = c.ink;
    out[`--kb-glass-class-${cls}-large`] = c.large;
  }
  return out;
}

/**
 * What a surface sets on its own element: the calm's opacity, where its recipe has a calm of its
 * own (the glass plan, section 6: "the calm's opacity for this surface, default the theme's"). Every
 * calm on the surface's text reads it there; a surface whose recipe has none inherits the theme's
 * from the root. tools/check-glass-contrast.mjs reads the surface's text at this same number.
 */
export function surfaceCalm(glass: GlassTheme, surface: GlassSurface): Record<string, string> | undefined {
  const calm = glass.smoke.recipes[glass.smoke.surfaces[surface]]?.calm;
  return calm === undefined ? undefined : { '--kb-glass-calm-opacity': String(calm) };
}

/**
 * Where a class's large text is drawn, for every surface: on the full smoke, inside a calm, or not
 * at all (the glass plan, section 6, amended 2026-10-30: the owner's answer "Per screen + 9% lift").
 * Each is read from the boards (docs/research/2026-10-29-two-worlds/), by what the board draws in a
 * class's large colors at large-text size and whether it stands in a calm; a board's gold or red
 * that is the ready-text or the over token, not a class, does not count. The guard
 * (tools/check-glass-contrast.mjs) reads this list from the source, holds each class's large text to
 * 3:1 against the full or the calmed worst of the surface's recipe, and writes a class ceiling only
 * for a surface that draws it, so Part 2's rendered measurement (e2e/glass-text.spec.ts) fails
 * class large text anywhere else: a screen that comes to draw a class's large text where this says
 * `none` changes this list first.
 */
export const classLargeText: Readonly<Record<GlassSurface, ClassLargeDraw>> = {
  /* 01 main and 02 phone show the played character's class as a fill-and-ink chip; 04 orbs' bright words are the over and ready-text tokens. */
  hud: 'none',
  /* 05 cards and 02 phone's sheet draw no class's large text in the hand. */
  hand: 'none',
  /* 05 cards' play form draws no class's large text either. */
  play: 'none',
  /* 03 react's quadrant labels are the classes' large colors at 22px Anton on the picker's smoke. */
  react: 'full',
  /* 06 turn's classes are named at 40px Anton on the modal's smoke, with no calm; Heel's 9% lift is for this. */
  turn: 'full',
  /* 08 hold's BREAK FREE is the ready-text token in the release's calm; the frame, the tag and the panel name no class. */
  effect: 'none',
  /* 07 vending's gold (4 SLOTS EMPTY, AURA IN) is the ready-text token, not Jabroni's. */
  vending: 'none',
  /* 10 roster shows each class as a fill-and-ink chip and "Was: Heel" as body text; NEW CHARACTER's gold is the ready-text token. */
  characters: 'none',
  /* No board draws rankings; the page recipe's boards (11, 12) draw no class's color at all. */
  rankings: 'none',
  /* 12 log names a class only in body text ("Scored as a Heel"). */
  log: 'none',
  /* 11 settings draws no class's color. */
  settings: 'none',
  /* No board draws the account page; it shares the page recipe with 11 and 12, which draw none. */
  account: 'none',
  /* The Trading Post draws plain glass on the page recipe: item names in body text, gold and Salty pink for state, no class's color. */
  trading: 'none',
  /* 09 settlement names the new class (FACE, 52px Anton) in the heading's calm. */
  settlement: 'calmed',
  /*
   * The event band's class words are ink on a class's fill (the plate) and body ink in a class's border (the hollow plate), never a class's large color. This is
   * the one place the build leaves the bench (docs/research/2026-12-14-event-band/hype-card.html), where the hollow plate's word is the class's color: at that
   * size it is body text, and a class's `large` color is held only as large text.
   */
  event: 'none',
  /* The desktop behind the board's window (engine/ui/frame/Desktop.tsx) is haze alone: nothing is written on it. */
  desktop: 'none',
};

/** Whether this browser can blur what is behind an element (`backdrop-filter`, prefixed in older Safari); false too where CSS cannot be asked (a test's window), so it is no mark there. */
function blurs(): boolean {
  if (typeof CSS === 'undefined' || typeof CSS.supports !== 'function') return true;
  return CSS.supports('backdrop-filter', 'blur(1px)') || CSS.supports('-webkit-backdrop-filter', 'blur(1px)');
}

/**
 * Sets the glass's properties on `root` and marks the key. Where the browser cannot blur, the root is also marked `data-kb-pane-solid` (once,
 * and taken off again where it can), so a pane draws its solid fill and a test can ask for the fallback (base.css; tools/check-glass-contrast.mjs
 * holds the same ratios against it).
 */
export function applyGlass(root: HTMLElement, glass: GlassTheme, key: GlassKeyName): void {
  for (const [name, value] of Object.entries(glassVars(glass, key))) root.style.setProperty(name, value);
  root.setAttribute('data-kb-glass-key', key);
  if (blurs()) root.removeAttribute('data-kb-pane-solid');
  else root.setAttribute('data-kb-pane-solid', '');
}

/** The faces put in each document, by file, weight and style, so a second call adds none. */
const installed = new WeakMap<object, Map<string, GlassTheme['fonts'][number]>>();

/**
 * The faces `installGlassFonts` put in `doc`. A `FontFace` does not say what file it was made from, and no rule names these, so what draws the page apart from it (an instance's picture of a post) asks here.
 */
export function glassFacesOf(doc: Document): readonly GlassTheme['fonts'][number][] {
  return [...(installed.get(doc)?.values() ?? [])];
}

/** The CSS format a font file's extension names (its path's, with any query or fragment left off); WOFF2 where it names none. */
const FONT_FORMATS: Readonly<Record<string, string>> = { woff2: 'woff2', woff: 'woff', ttf: 'truetype', otf: 'opentype' };
function fontFormat(file: string): string {
  const ext = /\.([a-z0-9]+)$/iu.exec(file.split(/[?#]/u)[0]!)?.[1]?.toLowerCase();
  return ext && Object.hasOwn(FONT_FORMATS, ext) ? FONT_FORMATS[ext]! : 'woff2';
}

/**
 * Puts each of the glass's font files in the document's font set as a FontFace, with `display:
 * swap` so text shows in the fallback while a font loads, declared in the format its file names
 * (fontFormat). A face added this way is fetched under the site's font-src, where an injected `<style>` of @font-face rules would be refused by its
 * style-src (web/headers.ts; e2e/csp.spec.ts holds it). Each face is added once per document,
 * however often this is called; a document with no font set (a test's) is left alone. A face whose
 * file fails to load goes to `error` in the font set and its text keeps the fallback stack, so
 * nothing throws.
 */
export function installGlassFonts(doc: Document, glass: GlassTheme): void {
  const Face = doc.defaultView?.FontFace;
  if (!doc.fonts || !Face) return;
  let done = installed.get(doc);
  if (!done) installed.set(doc, (done = new Map()));
  for (const f of glass.fonts) {
    const face = `${f.file} ${f.weight} ${f.style}`;
    if (done.has(face)) continue;
    done.set(face, f);
    doc.fonts.add(new Face(f.family, `url(${JSON.stringify(f.file)}) format("${fontFormat(f.file)}")`, { weight: String(f.weight), style: f.style, display: 'swap' }));
  }
}
