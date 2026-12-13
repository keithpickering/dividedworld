/**
 * Borders read from a stylesheet and held to 3:1 on the worst pixel they stand on. Pure: the callers read the files and the tokens
 * (engine/ui/glass/parts.test.tsx with the tokens' plain defaults, web/src/contrast.test.ts with each instance's keys).
 *
 * What is held (each has a poison in its tests)
 * - A resting control's hairline, `--kb-glass-control-edge`: `BORDER_RULES` (the resting button's and the tab's), on the `control` pane's worst pixel.
 * - A primary's border in each tone: `PRIMARY_RULES` (neon, gold `ready`, Salty pink `salty`), on the worst of the `pane` and `control` kinds, blurred and solid.
 * - Every text field's edge, at rest and invalid: `FIELD_RULES`, on the same pixel. `fieldSelectors` finds the fields the sheets draw (its comment says what it covers) and the
 *   callers fail a field it finds that is in none of `FIELD_RULES`, `FIELD_OWNER` and `notTextFields()`. `FIELD_OWNER` is a field with the owner, asserted still under 3:1.
 * - Every rule that names a held selector is measured, outside forced colors, and the dimmest is the field's.
 *
 * What is not held
 * - A disabled control's edge (the standard exempts a disabled control) and a secondary's outline apart from the hairline.
 * - A primary's ink on its fill: tools/check-glass-contrast.mjs holds it to 4.5:1 through the ink tokens' `on` lists.
 * - Nothing here restyles anything: the primary's look is #1641's and #1646's.
 *
 * The owners' answers behind it (the glass language design, section 17)
 * - 2026-12-05: only the primary's border was held, a resting control being identified by its label and a text field's edge staying held.
 * - 2026-12-12 (the flat controls design, section 7) reverses it: the resting hairline is held too, and a primary is one flat block, so `LABEL_RULES` is gone.
 * - The primary's ring (three stops, `--kb-ring-top`, `-mid` and `-foot`, each held on its own) is retired with the flat primary; `labelContrast` and the ring's reading stay for
 *   #1641's laid acceptance tests alone, and no sheet's rule is read through them now.
 *
 * How it reads
 * - A value or a declaration of a shape it does not read (`!important`, a name in capitals, a property given twice, a nested mix) throws an error that names it, so the check
 *   fails loudly and never passes on a guess.
 */
import { contrastRatio, parseColor } from '../../../tools/check-glass-contrast.mjs';

export type Vars = Readonly<Record<string, string>>;

/** The `--kb-glass-*` defaults a tokens.css text declares. */
export function tokenDefaults(tokensCss: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of tokensCss.matchAll(/(--kb-glass-[\w-]+):\s*([^;]+);/g)) out[m[1]!] = m[2]!.trim();
  return out;
}

/** The value of the declaration `name` in a rule's body, or undefined; a shape it does not read throws an error that names it. */
function declared(body: string, name: string): string | undefined {
  const found = [...body.matchAll(new RegExp(`(?:^|[;\\s])(${name})\\s*:\\s*([^;]*);`, 'gi'))];
  if (found.length > 1) throw new Error(`${name} is declared more than once in ${body.trim()}`);
  if (!found.length) return undefined;
  const [, written, value] = found[0]!;
  if (written !== name) throw new Error(`${written} is not read: write ${name} in lower case`);
  if (/!important/i.test(value!)) throw new Error(`${name}: ${value!.trim()} is not read`);
  if (!value!.trim()) throw new Error(`${name} is empty`);
  return value!.trim();
}

/** The body of the first rule a selector names. */
function ruleBody(css: string, selector: RegExp): string {
  return ruleBodies(css, selector)[0]!;
}

/**
 * The bodies of every style rule that names the selector as one of its selector list's items, in order, read as a browser reads the sheet (`styleRules`: a rule in a one-line
 * block, after another rule on its line, or anywhere in a list); none is an error. The selector pattern must match an item whole. A rule's last declaration needs no semicolon, so each body ends with one.
 */
function ruleBodies(css: string, selector: RegExp): string[] {
  const whole = new RegExp(`^(?:${selector.source})$`);
  const bodies = styleRules(css).filter((r) => r.selector.split(/,(?![^(]*\))/).some((item) => whole.test(item.replace(/\s+/g, ' ').trim()))).map((r) => `${r.body};`);
  if (bodies.length === 0) throw new Error(`no rule for ${selector}`);
  return bodies;
}

/** A color value with its var()s and color-mix(in srgb, X N%, Y) resolved to rgb and alpha; Y is transparent or an opaque color. */
export function resolveColor(value: string, vars: Vars): { r: number; g: number; b: number; a: number } {
  /* A var whose value names another var (the hairline's, which mixes the text color at a strength) resolves in passes, to a depth no sheet reaches. */
  let v = value.trim();
  for (let pass = 0; pass < 8; pass++) v = v.replace(/var\((--[\w-]+)\)/g, (m, n: string) => vars[n] ?? m);
  const mix = /^color-mix\(in srgb,\s*(.+?)\s+([\d.]+)%\s*,\s*(\S.*?)\s*\)$/.exec(v);
  if (mix) {
    const [, x, n, y] = mix;
    const p = Number(n);
    if (!(p <= 100) || /,|color-mix/.test(x! + y!)) throw new Error(`cannot resolve ${v}`);
    const read = (s: string) => {
      try { return resolveColor(s, vars); } catch { throw new Error(`cannot resolve ${v}`); }
    };
    const a = read(x!);
    if (y === 'transparent') return { ...a, a: a.a * p / 100 };
    const b = read(y!);
    if (a.a < 1 || b.a < 1) throw new Error(`cannot resolve ${v}`);
    const m = (s: number, t: number) => (s * p + t * (100 - p)) / 100;
    return { r: m(a.r, b.r), g: m(a.g, b.g), b: m(a.b, b.b), a: 1 };
  }
  const c = parseColor(v);
  if (!c) throw new Error(`cannot resolve ${v}`);
  return c;
}

/**
 * The contrast of the border the rules named by a selector draw, over a pixel of the given luminance (the control pane's worst); a ring's lowest stop in its place. Every rule that
 * names the selector and sets an edge is read (a later rule, or one in a media block, that dims the edge is the edge), outside forced colors, and the dimmest is the answer.
 */
export function borderContrast(partsCss: string, selector: RegExp, vars: Vars, smoke: number): number {
  const bodies = ruleBodies(withoutForced(partsCss), selector);
  /* The gray of that luminance (sRGB's inverse). */
  const lin = smoke <= 0.0031308 ? smoke * 12.92 : 1.055 * smoke ** (1 / 2.4) - 0.055;
  const g = 255 * lin;
  const over = (value: string) => {
    const c = resolveColor(value, vars);
    return contrastRatio([c.r, c.g, c.b].map((x) => x * c.a + g * (1 - c.a)) as never, [g, g, g] as never);
  };
  const read = (body: string): number | null => {
    const ring = ['--kb-ring-top', '--kb-ring-mid', '--kb-ring-foot'].map((n) => declared(body, n));
    if (ring.some((v) => v !== undefined)) {
      if (ring.includes(undefined)) throw new Error(`a ring needs all three stops in ${selector}`);
      return Math.min(...ring.map((v) => over(v!)));
    }
    /* A `border-color` is the edge's color, wherever a `border` shorthand (the weight and a transparent color) stands beside it. */
    const decl = /(?:^|[;\s])border-color:\s*([^;]+);/.exec(body)
      ?? /(?:^|[;\s])border:\s*(?:(?:\d+px|var\(--kb-glass-line-\w+\))\s+\w+\s+)?([^;]+);/.exec(body);
    /* A side's edge (a shorthand or its color) is read beside the whole's: the dimmest is the field's. */
    const sides = [...body.matchAll(/(?:^|[;\s])border-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?(?:-color)?:\s*(?:(?:\d+px|var\(--kb-glass-line-\w+\))\s+\w+\s+)?([^;]+);/g)].map((m) => m[1]!);
    /* A whole border of 0 or none draws no edge (the sides beside it do). */
    const whole = decl && !/^(?:0|none)(?![\w.-])/.test(decl[1]!) ? [decl[1]!] : [];
    const all = [...whole, ...sides];
    return all.length > 0 ? Math.min(...all.map(over)) : null;
  };
  const found = bodies.map(read).filter((r): r is number => r !== null);
  if (found.length === 0) throw new Error(`no border in ${selector}`);
  return Math.min(...found);
}

/** The lower contrast of a rule's `color` against the two fill stops it names, `--kb-fill-top` and `--kb-fill-foot`. */
export function labelContrast(css: string, selector: RegExp, vars: Vars): number {
  const body = ruleBody(css, selector);
  const color = declared(body, 'color');
  if (color === undefined) throw new Error(`no color in ${selector}`);
  const fills = ['--kb-fill-top', '--kb-fill-foot'].map((n) => {
    const v = declared(body, n);
    if (v === undefined) throw new Error(`no ${n} fill in ${selector}`);
    return v;
  });
  const [label, ...ends] = [color, ...fills].map((v) => {
    const c = resolveColor(v, vars);
    if (c.a < 1) throw new Error(`${v} is not opaque`);
    return [c.r, c.g, c.b] as never;
  });
  return Math.min(...ends.map((f) => contrastRatio(label!, f)));
}

/** The rules held to 3:1: the hairline's carriers, a resting button's (every kind but quiet) and a tab's, each reading `--kb-glass-control-edge`. */
export const BORDER_RULES = [
  ['button', /\.kb-glass-button:where\(:not\(\[data-kb-kind='quiet'\]\)\)/],
  ['tab', /\.kb-glass-tab/],
] as const;

/** The primary's border in each tone: the stylesheet's rule (parts.css) whose `border-color` is the tone's own color. */
export const PRIMARY_RULES = [
  ['neon', /\.kb-glass-button\[data-kb-kind='primary'\]/],
  ['ready', /\.kb-glass-button\[data-kb-kind='primary'\]\[data-kb-tone='ready'\]:where\(:not\(:disabled, \[aria-disabled='true'\]\)\)/],
  ['salty', /\.kb-glass-button\[data-kb-kind='primary'\]\[data-kb-tone='salty'\]:where\(:not\(:disabled, \[aria-disabled='true'\]\)\)/],
] as const;

/** The stylesheets that draw the engine's text fields, each field's rule and what it is: held to 3:1 by the callers. A path is under the repository. */
export const FIELD_RULES = [
  ['engine/ui/account/account.css', '.kb-acct-input'],
  ['engine/ui/account/account.css', ".kb-acct-input[aria-invalid='true']"],
  ['engine/ui/admin/machine.css', '.kb-machine-field'],
  ['engine/ui/admin/queue.css', '.kb-queue-select'],
  ['engine/ui/admin/trophies.css', '.kb-trophies-field'],
  ['engine/ui/admin/write-update.css', '.kb-write-update-input'],
  ['engine/ui/admin/admin-contact.css', ".kb-admin-contact-line .kb-write-update-input[aria-invalid='true']"],
  ['engine/ui/cards/forms.css', '.kb-mod-textarea'],
  ['engine/ui/cards/play.css', ".kb-play-input[aria-invalid='true']"],
  ['engine/ui/characters/characters.css', '.kb-glass-select'],
  ['engine/ui/characters/characters.css', '.kb-glass-input'],
  ['engine/ui/characters/characters.css', ".kb-pronoun-field .kb-glass-input[aria-invalid='true']"],
  ['engine/ui/frame/frame.css', '.kb-hud-select'],
  ['engine/ui/frame/frame.css', ":where(:root[data-kb-layout='phone']) .kb-hud-select"],
  ['engine/ui/cards/play.css', '.kb-play-input'],
  ['engine/ui/trading/trading.css', '.kb-trade-field'],
  ['engine/ui/cards/play.css', '.kb-play-reply .kb-editor-box'],
] as const;



/**
 * A text field whose edge does not reach 3:1 in the standard key and has not been decided: the fields are the owner's, not this guard's. The callers hold that each still measures
 * under 3:1 in the standard key, so it moves into `FIELD_RULES` the day an edge is chosen. None waits now: the play form's input, the trading post's field and the play form's reply
 * box drew `--kb-glass-edge-hi` at 2.46:1 and draw the neon (the owner's answer on #1699, 2026-12-13; the reply box by the coordinator's reading of that answer, the same form and fault).
 */
export const FIELD_OWNER: ReadonlyArray<readonly [string, string]> = [];

/** A rule that names a field-like selector and draws a border but is no text field, with the reason. */
export function notTextFields(): Readonly<Record<string, string>> {
  return {
    '.kb-turn-toggle input': 'a checkbox: the Turn dialog\'s toggle, a control, not a text field',
  };
}

/** The sheet's text with the `@media (forced-colors: active)` blocks taken out (their colors are the system's, which no key sets). */
export function withoutForced(css: string): string {
  let out = '';
  let i = 0;
  for (;;) {
    const at = css.indexOf('@media (forced-colors: active)', i);
    if (at < 0) return out + css.slice(i);
    out += css.slice(i, at);
    let depth = 0;
    let j = at;
    for (; j < css.length; j++) {
      if (css[j] === '{') depth++;
      else if (css[j] === '}' && --depth === 0) break;
    }
    i = j + 1;
  }
}

/** The part of a stylesheet written in the glass's world (`/* world: glass *\/` to the next marker), comments taken out. */
function glassWorld(css: string): string {
  const parts = css.split(/\/\*\s*world:\s*(\w+)\s*\*\//);
  let out = '';
  for (let k = 1; k < parts.length; k += 2) if (parts[k] === 'glass') out += parts[k + 1];
  return out.replace(/\/\*[\s\S]*?\*\//g, '');
}

/**
 * The style rules of a stylesheet, as `{ selector, body }`, in order, with an at-rule's block (a media query, a supports query) read through. A style rule inside a style rule (CSS
 * nesting: `&`, or a selector written under its parent) is not read, and is an error that names it, so nothing is read as a selector it was not written with.
 */
export function styleRules(css: string): { selector: string; body: string }[] {
  const out: { selector: string; body: string }[] = [];
  const open: { at: boolean; selector: string; body: string }[] = [];
  let prelude = '';
  for (const ch of css) {
    if (ch === '{') {
      const selector = prelude.trim();
      const at = selector.startsWith('@');
      if (open.length > 0 && !open.at(-1)!.at && !at) throw new Error(`nested rule ${selector} inside ${open.at(-1)!.selector}: write it flat, nesting is not read`);
      open.push({ at, selector, body: '' });
      prelude = '';
    } else if (ch === '}') {
      const rule = open.pop();
      if (rule && !rule.at) out.push({ selector: rule.selector, body: rule.body });
      prelude = '';
    } else if (open.length > 0 && !open.at(-1)!.at) {
      /* Inside a style rule: its declarations, and where a nested rule's selector would begin after a semicolon. */
      open.at(-1)!.body += ch;
      prelude += ch;
      if (ch === ';') prelude = '';
    } else prelude += ch;
  }
  return out;
}

/**
 * The selectors, whitespace squashed, of the style rules in a stylesheet's glass sections that draw a text field's edge. This is what the discovery covers, and no more:
 * - **A field** is a selector that names an `input`, a `textarea` or a `select` element (followed by an attribute, a class, a pseudo-class or the end of the selector), or a class ending in -input, -field, -select, -textarea, -search, -entry or -box.
 * - **An edge** is a `border` or `border-color`, or a side's (`border-top`, `border-bottom-color`, `border-inline`, `border-block-start`, and the other sides, with `-start`, `-end` and
 *   `-color`), that is not 0 or none. An `outline`, a `box-shadow` ring, a background or an image drawn as an edge is not read, and a field drawn only so is not found.
 * - **Left out on purpose:** rules in forced colors (the system's colors), a state (checked, hover, focus, active, disabled, empty, a pseudo-element, a pseudo-class that holds
 *   `:has`, or a color, range, file, checkbox or radio input), where `:not(...)` and the selectors it holds are never a state of the field.
 * - **Where it reads:** an engine sheet's glass sections (`/* world: glass *\/` to the next marker), or the whole of an instance's sheet (`marked` false). A rule nested in a rule is an error.
 * - **What it does not find:** a field whose class does not end in one of those names and is not an input, a textarea or a select; an edge drawn by another property.
 * The callers fail a field this finds that no list names, so a field outside that reach has no check and no mention.
 */
export function fieldSelectors(css: string, marked = true): string[] {
  const out: string[] = [];
  /* Inside the function, so a change to either pattern is read by the tests as it is made, not once at import. */
  const isField = /(?:^|[\s>+~])(?:input|textarea|select)(?:\[|\.|:|$)|\.[a-z][\w-]*(?:-input|-field|-select|-textarea|-search|-entry|-box)(?![\w-])/;
  const isState = /:(?:checked|hover|focus|focus-visible|active|disabled|has|empty|placeholder-shown)|::|\[type=['"]?(?:color|range|file|checkbox|radio)/;
  const edgeProp = /(?:^|[;\s])border(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?(?:-color)?:\s*([^;]+);/g;
  for (const { selector, body } of styleRules(withoutForced(marked ? glassWorld(css) : css.replace(/\/\*[\s\S]*?\*\//g, '')))) {
    if (![...`${body};`.matchAll(edgeProp)].some((m) => !/^(?:0|none)(?![\w.-])/.test(m[1]!))) continue;
    for (const raw of selector.split(/,(?![^(]*\))/)) {
      const sel = raw.replace(/\s+/g, ' ').trim();
      /* What `:not()` holds is no state of the field: the selector's states are read with every `:not(...)` taken out. */
      let kept = sel;
      for (let again = true; again;) { const next = kept.replace(/:not\([^()]*\)/g, ''); again = next !== kept; kept = next; }
      if (isField.test(sel) && !isState.test(kept)) out.push(sel);
    }
  }
  return out;
}

/** The selector as the pattern `borderContrast` reads a rule by. */
export function ruleOf(selector: string): RegExp {
  return new RegExp(selector.replace(/\s+/g, ' ').trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+'));
}
