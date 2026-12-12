/**
 * The at-rest rule's judgment (docs/plans/2026-12-03-glass-screens-plan.md, Task 2): what e2e/glass-rest.spec.ts holds every element
 * of a glass screen to when no pointer is on the page and nothing is focused, as pure functions over plain data, so
 * e2e/glass-rest.test.ts drives each poison red without a browser and the spec hands the same functions the facts it gathers in the page.
 *
 * The glass draws light in three places and no others (the design's section 8): the lit control's bloom, a seam's hot spot, and what was
 * just earned. So at rest:
 *
 * - **No blur.** No element's computed `box-shadow` or `text-shadow` has a blur radius above 0, and no computed `filter` or
 *   `backdrop-filter` blurs (a `blur()` above 0, a `drop-shadow()` whose radius is above 0), unless the element is exempt: a pane's face
 *   (the air's blur; a control's own backdrop blur is its `control` pane's face, drawn on the control itself), a calm (its feather), a seam's bloom, `.kb-glass-earned`, `.kb-glass-keyline` or `.kb-glass-scrim`, or one that stands
 *   inside a drawn object (the roots of the design's section 11, and `[data-kb-art]`). The spec says so in each fact's `exempt`.
 * - **No lit fill.** (A primary's resting face is its tone's color, so the neon on a primary is no fault; the lit-high and lit-low fills still are.) No control (a button, a link, a tab, a radio's face, a summary) has a background that is the neon or one of the two
 *   lit fills: that fill says "the pointer is here", and nothing is. A spend's Salty fill is not read: it says the press costs, which is
 *   true at rest.
 *
 * A ring (`0 0 0 <width> <color>`) has no blur and is an edge, so it passes. The shadow strings are Chromium's computed ones: the color
 * first (`rgba(0, 229, 255, 0.4) 0px 0px 18px 0px`), layers split on commas outside parentheses.
 */

/** What the spec gathers about one element (or one of its `::before`/`::after`) at rest. */
export interface RestFact {
  /** A reading of the element for the fault: its tag, classes and words. */
  readonly who: string;
  /** A button, a link, a tab, a radio's face or a summary. */
  readonly control: boolean;
  /** A control that carries a pane's face: a `.kb-glass-button` or `.kb-glass-tab`, or an element with `[data-kb-pane]`. Only such a control may blur what is behind it. */
  readonly controlPane: boolean;
  /** The element is a pane's face, a calm, a seam's bloom, `.kb-glass-earned`, `.kb-glass-keyline` or `.kb-glass-scrim`, or stands inside a drawn object. */
  readonly exempt: boolean;
  /** Its computed `background-color` and `background-image`, as one string. */
  readonly background: string;
  readonly boxShadow: string;
  readonly textShadow: string;
  readonly filter: string;
  readonly backdropFilter: string;
  /** The computed colors of the neon and of the two lit fills (`--kb-glass-neon`, `-lit-hi`, `-lit-lo`), in the page's key. */
  readonly lit: readonly string[];
  /** A primary button (`[data-kb-kind='primary']`): at rest its face is its tone's color, one flat block (the flat controls design, section 3). */
  readonly primary: boolean;
  /** The computed colors a primary rests on: the neon and the gold (`--kb-glass-neon`, `--kb-glass-ready`). Read only on a primary. */
  readonly primaryFills: readonly string[];
}

/** A value's top-level parts, split on `sep` outside parentheses. */
function split(value: string, sep: ',' | ' '): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const c of value) {
    if (c === '(') depth++; else if (c === ')') depth--;
    if (depth === 0 && (sep === ',' ? c === ',' : /\s/.test(c))) { out.push(cur); cur = ''; } else cur += c;
  }
  out.push(cur);
  return out.map((x) => x.trim()).filter((x) => x !== '');
}

/** The lengths of a shadow layer (its color taken out): offset x, offset y, blur, spread. */
function lengths(layer: string): number[] {
  const bare = layer.replace(/(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^)]*\)/gi, ' ');
  return [...bare.matchAll(/(?<![\w.-])(-?(?:\d+\.?\d*|\.\d+))(?:px)?(?![\w.%-])/g)].map((m) => parseFloat(m[1]!));
}

/** Whether any layer of a computed `box-shadow` or `text-shadow` has a blur radius above 0. */
const shadowBlurs = (value: string): boolean => value.trim() !== 'none' && split(value, ',').some((layer) => (lengths(layer)[2] ?? 0) > 0);

/** Whether a computed `filter` or `backdrop-filter` blurs: a `blur()` above 0, or a `drop-shadow()` whose blur radius is above 0. */
function filterBlurs(value: string): boolean {
  if (value.trim() === 'none') return false;
  for (const m of value.matchAll(/blur\(\s*(-?[\d.]+)/gi)) if (parseFloat(m[1]!) > 0) return true;
  for (const m of value.matchAll(/drop-shadow\(((?:[^()]|\([^)]*\))*)\)/gi)) if ((lengths(m[1]!)[2] ?? 0) > 0) return true;
  return false;
}

/**
 * Every fault in a screen's facts, `who: what`; [] is clean.
 * @param {readonly RestFact[]} facts
 */
export function glassRestFaults(facts: readonly RestFact[]): string[] {
  const out: string[] = [];
  for (const f of facts) {
    if (!f.exempt) {
      if (shadowBlurs(f.boxShadow)) out.push(`${f.who}: box-shadow ${f.boxShadow} blurs at rest; the glass draws one bloom, on the lit control, a seam's hot spot and what was just earned`);
      if (shadowBlurs(f.textShadow)) out.push(`${f.who}: text-shadow ${f.textShadow} blurs at rest; the glass draws one bloom, on the lit control, a seam's hot spot and what was just earned`);
      if (filterBlurs(f.filter)) out.push(`${f.who}: filter ${f.filter} blurs at rest; the glass draws one bloom, on the lit control, a seam's hot spot and what was just earned`);
      /* A control's face is the `control` pane's: its fill laid over the air's blur, drawn on the control itself, so the backdrop blur of a button, a tab or a pane-bearing control is a pane's face; any other control has none. */
      if (!(f.control && f.controlPane) && filterBlurs(f.backdropFilter)) out.push(`${f.who}: backdrop-filter ${f.backdropFilter} blurs at rest; only a pane's face, a calm and a scrim blur what is behind them`);
    }
    if (f.control) {
      const fill = f.lit.find((c) => f.background.includes(c) && !(f.primary && f.primaryFills.includes(c)));
      if (fill !== undefined) out.push(`${f.who}: its background holds ${fill}, the neon or a lit fill, at rest; a control is lit only under the pointer, the keys or a press`);
    }
  }
  return out;
}

/**
 * What a screen's result says, given REST_PENDING: null when it is as it should be. A screen outside the list must be clean; a screen in
 * it may fail, but one that passes has been converted, so it fails until it is taken off the list.
 */
export function restVerdict(name: string, faults: readonly string[], pending: ReadonlySet<string>): string | null {
  if (pending.has(name)) return faults.length === 0 ? `REST_PENDING names "${name}", which passes at rest with no fault left; remove it from the list` : null;
  return faults.length === 0 ? null : `${name} at rest:\n  ${faults.join('\n  ')}`;
}
