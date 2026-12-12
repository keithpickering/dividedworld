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
 */
import { contrastRatio, parseColor } from '../../../tools/check-glass-contrast.mjs';

export type Vars = Readonly<Record<string, string>>;

/** The `--kb-glass-*` defaults a tokens.css text declares. */
export function tokenDefaults(tokensCss: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of tokensCss.matchAll(/(--kb-glass-[\w-]+):\s*([^;]+);/g)) out[m[1]!] = m[2]!.trim();
  return out;
}

/** A color value with its var()s and color-mix(in srgb, X N%, transparent) resolved to rgb and alpha. */
export function resolveColor(value: string, vars: Vars): { r: number; g: number; b: number; a: number } {
  const v = value.replace(/var\((--[\w-]+)\)/g, (_, n: string) => vars[n] ?? 'NOPE').trim();
  const mix = /^color-mix\(in srgb,\s*(.+?)\s+([\d.]+)%,\s*transparent\)$/.exec(v);
  if (mix) { const c = resolveColor(mix[1]!, vars); return { ...c, a: c.a * Number(mix[2]) / 100 }; }
  const c = parseColor(v);
  if (!c) throw new Error(`cannot resolve ${v}`);
  return c;
}

/** The contrast of the border a rule (found by its selector text) draws, over a pixel of the given luminance (the control pane's worst). */
export function borderContrast(partsCss: string, selector: RegExp, vars: Vars, smoke: number): number {
  const rule = new RegExp(`(?:^|\\n|,)\\s*${selector.source}\\s*\\{([^}]*)\\}`).exec(partsCss);
  if (!rule) throw new Error(`no rule for ${selector}`);
  const decl = /(?:^|[;\s])border(?:-color)?:\s*(?:(?:\d+px|var\(--kb-glass-line-\w+\))\s+\w+\s+)?([^;]+);/.exec(rule[1]!);
  if (!decl) throw new Error(`no border in ${selector}`);
  const c = resolveColor(decl[1]!, vars);
  /* The gray of that luminance (sRGB's inverse). */
  const lin = smoke <= 0.0031308 ? smoke * 12.92 : 1.055 * smoke ** (1 / 2.4) - 0.055;
  const g = 255 * lin;
  const mixed = [c.r, c.g, c.b].map((x) => x * c.a + g * (1 - c.a));
  return contrastRatio(mixed as never, [g, g, g] as never);
}

/** The lower contrast of a rule's `color` against the two fill stops it names, `--kb-fill-top` and `--kb-fill-foot`. */
export function labelContrast(_css: string, _selector: RegExp, _vars: Vars): number { throw new Error('labelContrast: not built'); }

/** The one rule held to 3:1: the primary kind's neon border. */
export const BORDER_RULES = [
  ['primary', /\.kb-glass-button\[data-kb-kind='primary'\]/],
] as const;
