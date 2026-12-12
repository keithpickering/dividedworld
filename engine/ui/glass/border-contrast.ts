/**
 * A button's border read from the stylesheet, for the tests that hold it to 3:1 on the worst pixel of the
 * `control` pane it stands on (engine/ui/glass/parts.test.tsx with the tokens' plain defaults,
 * web/src/contrast.test.ts with each instance's keys). Pure: the callers read the files.
 *
 * What is held, and what is not (the glass language design, section 17; the owner's answer of 2026-12-05, who accepted the plan's choice).
 * Only the primary's border, the neon, is held to 3:1: it is the primary's edge and its mark beside a secondary. A resting control is
 * identified by its label, which tools/check-glass-contrast.mjs holds to 4.5:1 on the control pane's worst pixel, so its outline (the
 * pane's thin edge) is not held to 3:1; the standard asks 3:1 of a boundary only where the boundary is what identifies a control. A
 * disabled control's edge is exempt, as the standard exempts a disabled control. The secondary's outline test and the disabled edge's
 * are removed with this reason; the text fields' edges stay held where they are.
 *
 * The resting hairline (the glass's flat controls design, section 7; the owner's answer of 2026-12-12, which reverses the answer of 2026-12-05 above).
 * A resting control now draws one flat hairline, `--kb-glass-control-edge` (the text color at the strong strength), and the design relies on it, so it is held:
 * `BORDER_RULES` names the rules that carry it, the resting button's and the tab's, each held to 3:1 on the control pane's worst pixel with the tokens'
 * defaults and in each instance's keys. A disabled control's edge is still exempt. The primary's fill is a flat block, and its ink on it is held to 4.5:1 by
 * tools/check-glass-contrast.mjs through the ink tokens' `on` lists, so no label rule is kept here (`LABEL_RULES` is gone).
 *
 * The primary's ring (the glass primary button design, section 2; the owner's answer of 2026-12-12 on #1641, which the flat controls design retires). The primary's border was a ring of three
 * stops, `--kb-ring-top`, `--kb-ring-mid` and `--kb-ring-foot`, and each stop is held to 3:1 on its own: the ring is read in place of the
 * border, and the lowest of its stops is its contrast. Its label is held to 4.5:1 on both ends of its fill, `--kb-fill-top` and
 * `--kb-fill-foot`, so the lower of the two is the label's. The readers read the shapes the sheets write and no others: a value or a
 * declaration of any other shape (`!important`, a name in capitals, a property given twice, a nested mix) throws an error that names it,
 * so the check fails loudly and never passes on a guess. `labelContrast` and the ring's reading stay for #1641's laid acceptance tests alone; no sheet's rule is
 * read through them now.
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

/** The body of the rule a selector names. */
function ruleBody(css: string, selector: RegExp): string {
  const rule = new RegExp(`(?:^|\\n|,)\\s*${selector.source}\\s*\\{([^}]*)\\}`).exec(css);
  if (!rule) throw new Error(`no rule for ${selector}`);
  return rule[1]!;
}

/** A color value with its var()s and color-mix(in srgb, X N%, Y) resolved to rgb and alpha; Y is transparent or an opaque color. */
export function resolveColor(value: string, vars: Vars): { r: number; g: number; b: number; a: number } {
  /* A var whose value names another var (the hairline's, which mixes the text color at a strength) resolves in passes, to a depth no sheet reaches. */
  let v = value.trim();
  for (let pass = 0; pass < 8 && /var\(--/.test(v); pass++) v = v.replace(/var\((--[\w-]+)\)/g, (m, n: string) => vars[n] ?? m);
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

/** The contrast of the border a rule (found by its selector text) draws, over a pixel of the given luminance (the control pane's worst); a ring's lowest stop in its place. */
export function borderContrast(partsCss: string, selector: RegExp, vars: Vars, smoke: number): number {
  const body = ruleBody(partsCss, selector);
  /* The gray of that luminance (sRGB's inverse). */
  const lin = smoke <= 0.0031308 ? smoke * 12.92 : 1.055 * smoke ** (1 / 2.4) - 0.055;
  const g = 255 * lin;
  const over = (value: string) => {
    const c = resolveColor(value, vars);
    return contrastRatio([c.r, c.g, c.b].map((x) => x * c.a + g * (1 - c.a)) as never, [g, g, g] as never);
  };
  const ring = ['--kb-ring-top', '--kb-ring-mid', '--kb-ring-foot'].map((n) => declared(body, n));
  if (ring.some((s) => s !== undefined)) {
    if (ring.includes(undefined)) throw new Error(`a ring needs all three stops in ${selector}`);
    return Math.min(...ring.map((s) => over(s!)));
  }
  /* A `border-color` is the edge's color, wherever a `border` shorthand (the weight and a transparent color) stands beside it. */
  const decl = /(?:^|[;\s])border-color:\s*([^;]+);/.exec(body)
    ?? /(?:^|[;\s])border:\s*(?:(?:\d+px|var\(--kb-glass-line-\w+\))\s+\w+\s+)?([^;]+);/.exec(body);
  if (!decl) throw new Error(`no border in ${selector}`);
  return over(decl[1]!);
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
