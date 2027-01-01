/**
 * The rendered glass measurement's judgment (the web plan's glass amendment to Task 12; the glass
 * plan, section 6): what e2e/glass-text.spec.ts holds every text node on a glass page to, as pure
 * functions over plain data, so e2e/glass-text.test.ts drives each poison red without a browser and
 * the spec hands the same functions the facts it gathers in the page (e2e/glass-text-page.ts).
 *
 * The design's section 4 (docs/plans/2026-10-29-two-worlds-design.md) is the rule; the numbers are
 * the guard's (tools/check-glass-contrast.mjs), which writes each surface's ceilings from its own
 * recipe to e2e/glass-ceilings.json. A text node, one line of it at a time, is held to:
 *
 * - **Size.** Its face, at its computed size, inks at least 18px from ascender to descender, as the
 *   canvas measures it in the loaded face (the design's XAG 101 figure at 1080p); on the Phone
 *   board's layout, at least 16px of computed size (the design's phone floor, which the guard reads
 *   as a size and not as ink).
 * - **Opaque type.** Its color, times every opacity above it, has no alpha under 1.
 * - **A glass text color.** Its color is one of the active key's text tokens, a class's large text,
 *   or an ink; any other has no ceiling and fails by name.
 * - **Large, or where the worst is under the ceiling.** Large text (the design's 36px of ink,
 *   Anton at 37px and Barlow Condensed at 40px, or WCAG's large size, 24px or 18.66px at weight 700
 *   or more, by the owner's answer on #54) in a token tagged `large` may stand on the full
 *   smoke, under that token's large ceiling. Everything else stands where the worst pixel its
 *   surface can put under it is under its token's body ceiling (or waiting, for a token that has
 *   no body tag): inside its calm's interior (the backing inset by its feather, where the backing
 *   is at its full opacity), in a pane (blurred or solid), on an opaque well, or on a recipe whose
 *   full worst (the ceilings file's `worst`, and on the phone its `narrowWorst` too) is under that
 *   ceiling. That last is the owner's answer on #53 (the web plan's Task 12 and the glass plan's
 *   section 6, amended 2026-10-30): the Turn board draws its words on the turn recipe's smoke with
 *   no calm, and that recipe is dim enough for its tokens. On a
 *   `calmAll` surface every node needs a calm (or such a panel), large or not. A class's large text has a ceiling only
 *   on a surface the engine's `classLargeText` says draws it (apply.ts; the guard writes `classes`
 *   only there), and needs a calm where that says `calmed`. Under the large size a class's large color is
 *   body text (#54): it takes the body path, at the 4.5:1 ceiling worked out from its own color.
 * - **Ink** (a token tagged `ink`, or a class's ink) stands on an opaque fill, and is not held to a
 *   ceiling over the smoke: the guard holds it to 4.5:1 on its fill. A color that is also one of the key's
 *   text tokens (white, the caption's ink, is the high key's body text) is judged as that text, never as ink.
 * - **The brightest pixel.** With all text made transparent, the brightest pixel under the line's
 *   box is under its color's ceiling for the surface.
 * - **High contrast.** Under the `high` key every line is in one of that key's text colors and
 *   stands on solid ground: with the text made transparent, taking the smoke away changes no pixel
 *   under it by more than a level, and its brightest pixel is under its color's 7:1 ceiling.
 *
 * "An opaque well" is a backing at full opacity between the text and the element whose smoke it stands
 * on (the gatherer's job; an input's face, `--kb-glass-field`, is one): a pixel under it is the well's
 * own, whatever the smoke is. A translucent box is no backing, however solid: the glass screens plan's
 * Task 11 removed "a panel at least as solid as the calm" with the cut classes that drew one, so a line
 * on a translucent box stands in a calm, in a pane (the guard holds each pane's worst pixel), or bare
 * on a recipe dim enough, and nowhere else.
 */

export interface Box { readonly x: number; readonly y: number; readonly width: number; readonly height: number }
export type Rgba = readonly [number, number, number, number];

/** The least opacity a backing may be drawn at and be an opaque well: the gatherer reports only wells at it, and the judgment reads them by it too. */
export const OPAQUE = 1 - 1e-6;

/** A layer under the text that is not the smoke: a well's background, at the opacity it is drawn (the gatherer reports only those at full opacity). */
export interface Backing { readonly box: Box; readonly opacity: number }

/** A calm: its backing as drawn, its feather, `box` (the backing inset by the feather: its interior), and `element`, the calmed element's own border box. */
export interface Calm extends Backing { readonly backing: Box; readonly feather: number; readonly element: Box }

/** A pane a line stands in: the kind (`pane`, `bar`, `slab` or `control`), the pane's border box in the screenshot's pixels, and whether the pane itself draws its solid fill (`data-kb-solid`). */
export interface PaneFact { readonly kind: string; readonly box: Box; readonly solid?: boolean }

/** One line of one text node on a glass surface, as the gatherer read it in the page. */
export interface TextFact {
  /** The words and where they are, for a message. */
  readonly name: string;
  /** The `GlassSurface` whose smoke the line stands on. */
  readonly surface: string;
  /** The line's visible box, in the screenshot's pixels. */
  readonly box: Box;
  /** Its color, with every opacity above it folded into the alpha. */
  readonly color: Rgba;
  readonly family: string;
  /** Its computed size in px, times its zoom. */
  readonly size: number;
  /** Its computed weight. */
  readonly weight: number;
  /** What its face inks at that size, ascender to descender, measured by the canvas. */
  readonly ink: number;
  /** Its nearest calm, or none. */
  readonly calm: Calm | null;
  /** The opaque wells between the line and its smoke's element (an input's face, a fill an ink stands on), each with its box: a background drawn at full opacity, and no translucent one. */
  readonly wells: readonly Backing[];
  /** The innermost pane (`[data-kb-pane]`, engine/ui/glass/Pane.tsx) the line's element stands in: its kind and its box; none where it stands in no pane. */
  readonly pane?: PaneFact | null;
  /** The brightest pixel's luminance under the box, with all text transparent. */
  readonly brightest: number;
  /** The most the smoke changes any channel under the box, with all text transparent (pixelStats): 0 is solid ground. */
  readonly smoke: number;
}

type CeilingTag = 'body' | 'large' | 'waiting';

/** One surface's block of e2e/glass-ceilings.json. */
export interface SurfaceCeilings {
  readonly recipe: string;
  readonly calmAll: boolean;
  readonly worst: number;
  readonly calmedWorst: number;
  readonly narrowWorst?: number;
  readonly narrowCalmedWorst?: number;
  /** Each pane kind's worst pixel over this surface, blurred and solid (the guard's model, tools/check-glass-contrast.mjs). */
  readonly panes?: Readonly<Record<string, { readonly worst: number; readonly solidWorst: number }>>;
  readonly tokens: Readonly<Record<string, Partial<Record<CeilingTag, number>>>>;
  readonly classLarge?: 'full' | 'calmed';
  readonly classes?: Readonly<Record<string, { readonly large: number }>>;
}

/** One overlay sheet's block of e2e/glass-ceilings.json (tools/check-glass-contrast.mjs): the scrim's share, the worst pixel's luminance and each text token's body ceiling. */
export interface OverlayCeilings {
  readonly scrim: number;
  readonly worst: number;
  readonly tokens: Readonly<Record<string, { readonly body: number }>>;
}

export type CeilingsFile = Readonly<Record<string, { readonly surfaces: Readonly<Record<string, SurfaceCeilings>>; readonly overlays: Readonly<Record<string, OverlayCeilings>> }>>;

/** What the measurement reads of a GlassTheme (glass.json): its keys and its classes' colors. */
export interface GlassColors {
  readonly keys: Readonly<Record<string, Readonly<Record<string, { readonly value: string; readonly tags?: readonly string[] }>>>>;
  readonly classes: Readonly<Record<string, { readonly fill: string; readonly ink: string; readonly large: string }>>;
}

/** What a color is on the glass: a text token (its tags), a class's large text, or an ink. */
export type ColorRole =
  | { readonly kind: 'token'; readonly name: string; readonly tags: readonly CeilingTag[] }
  | { readonly kind: 'class'; readonly name: string }
  | { readonly kind: 'ink'; readonly name: string };

/** A key's text colors, by `r,g,b`; a color two roles share (a token and a class) has both. */
export interface Palette { readonly key: string; readonly roles: ReadonlyMap<string, readonly ColorRole[]> }

/** The design's floors and the large-text line, in px. */
export const INK_FLOOR = 18;
export const PHONE_FLOOR = 16;
export const LARGE_INK = 36;
/** WCAG's large text, by the owner's answer on #54: 24px, or 18.66px (14pt) at a weight of 700 or more. */
export const WCAG_LARGE = 24;
export const WCAG_LARGE_BOLD = 18.66;

/** Text that may stand at 3:1 as large: the design's 36px of ink, or WCAG's large size (#54). */
export function isLarge(fact: Pick<TextFact, 'ink' | 'size' | 'weight'>): boolean {
  return fact.ink >= LARGE_INK || fact.size >= WCAG_LARGE - 0.01 || (fact.size >= WCAG_LARGE_BOLD - 0.01 && fact.weight >= 700);
}

/** The brightest background a color of luminance `lum` still meets `need`:1 on, as the guard works out a token's ceiling. */
const ceilingOf = (lum: number, need: number) => Math.round(((lum + 0.05) / need - 0.05) * 10000) / 10000;
/** A box may run past its container by this much: subpixel layout, not a defect. */
const SLACK = 0.5;

/**
 * What a computed `clip-path` leaves of its box as a rectangle every line of it may stand in: the insets, from the box's left and right, of the largest rectangle
 * the polygon contains over the box's whole height, or null where the clip is not a polygon this can read. Only a four-vertex polygon whose vertices stand on
 * the box's top and bottom edges is read (a slanted row's fill, as the lit row's is, rankings.css: `polygon(14px 0, 100% 0, calc(100% - 14px) 100%, 0 100%)`), and
 * each x is a length from the left (`14px`) or from the right (`100%`, `calc(100% - 14px)`). Anything else is null, and the clipped pseudo-element is not ground
 * (fail closed: what a clip takes away shows what is under it).
 */
export function clipInset(clipPath: string): { readonly left: number; readonly right: number } | null {
  const m = /^polygon\((.*)\)$/u.exec(clipPath.trim());
  if (!m) return null;
  const points = m[1]!.split(/,(?![^(]*\))/u).map((p) => p.trim());
  if (points.length !== 4) return null;
  /* Each vertex is an end of the top row or the bottom row: from the left by `inset` px, or from the right. */
  const rows: Record<'top' | 'bottom', { side: 'left' | 'right'; inset: number }[]> = { top: [], bottom: [] };
  for (const point of points) {
    const xy = /^(calc\(100% - [\d.]+px\)|[\d.]+px|0%|100%)\s+(0px|0%|0|100%)$/u.exec(point);
    if (!xy) return null;
    const x = xy[1]!;
    const end = x === '0%' ? { side: 'left' as const, inset: 0 } : x === '100%' ? { side: 'right' as const, inset: 0 } : /^calc\(/u.test(x) ? { side: 'right' as const, inset: parseFloat(/- ([\d.]+)px/u.exec(x)![1]!) } : { side: 'left' as const, inset: parseFloat(x) };
    rows[xy[2] === '100%' ? 'bottom' : 'top'].push(end);
  }
  const ends = [rows.top, rows.bottom].map((r) => ({ left: r.find((e) => e.side === 'left'), right: r.find((e) => e.side === 'right') }));
  if (rows.top.length !== 2 || rows.bottom.length !== 2 || ends.some((e) => !e.left || !e.right)) return null;
  return { left: Math.max(...ends.map((e) => e.left!.inset)), right: Math.max(...ends.map((e) => e.right!.inset)) };
}

/**
 * How opaque the bottom layer of a computed `background-image` is: the lowest alpha among the colors of its last top-level layer, or 0 where that
 * layer is not a gradient. A lit control's fill is a gradient of opaque colors under the light's translucent highlight (parts.css), so the fill an ink
 * stands on is read from the layer under the highlight, never from the highlight's own colors.
 */
export function gradientFillOpacity(backgroundImage: string): number {
  const layers: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < backgroundImage.length; i++) {
    const c = backgroundImage[i];
    if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (c === ',' && depth === 0) { layers.push(backgroundImage.slice(from, i)); from = i + 1; }
  }
  layers.push(backgroundImage.slice(from));
  const bottom = layers[layers.length - 1]!.trim();
  if (!/gradient\(/.test(bottom)) return 0;
  const read = /rgba?\([^)]*\)|color\(srgb[^)]*\)/g;
  const colors = [...bottom.matchAll(read)].map((m) => parseColor(m[0]));
  /* Fail closed: a color in a notation the parser does not read (oklch, lab, hwb, hsl, color(display-p3 …), a hex, a keyword) is not skipped, which would leave
     a translucent stop out and read the layer as opaque; the fill is then not counted as ground. */
  if (/#[0-9a-f]{3,8}\b|\b(?:oklch|oklab|lab|lch|hwb|hsla?|color|color-mix|light-dark|transparent|currentcolor)\b/i.test(bottom.replace(read, ''))) return 0;
  if (colors.length === 0 || colors.some((c) => c === null)) return 0;
  return Math.min(...colors.map((c) => c![3]));
}

/** A color string's channels: `#rgb`, `#rrggbb`, `rgb()`, `rgba()` and `color(srgb …)` (what a color-mix computes to). */
export function parseColor(value: string): Rgba | null {
  const v = value.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(v);
  if (hex) {
    const h = hex[1]!.length === 3 ? [...hex[1]!].map((c) => c + c).join('') : hex[1]!;
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), 1];
  }
  const fn = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(v);
  if (fn) return [+fn[1]!, +fn[2]!, +fn[3]!, alphaOf(fn[4])];
  const srgb = /^color\(srgb\s+([\d.e-]+)\s+([\d.e-]+)\s+([\d.e-]+)(?:\s*\/\s*([\d.]+%?))?\s*\)$/.exec(v);
  if (srgb) return [+srgb[1]! * 255, +srgb[2]! * 255, +srgb[3]! * 255, alphaOf(srgb[4])];
  return null;
}

function alphaOf(a: string | undefined): number {
  if (a === undefined) return 1;
  return a.endsWith('%') ? parseFloat(a) / 100 : parseFloat(a);
}

const keyOf = (c: Rgba | readonly number[]) => c.slice(0, 3).map((n) => Math.round(n)).join(',');

/** A key's text colors: each token by its tags, each class's large text and ink. */
export function paletteOf(glass: GlassColors, key: string): Palette {
  const roles = new Map<string, ColorRole[]>();
  const add = (value: string, role: ColorRole) => {
    const c = parseColor(value);
    if (!c) return;
    const k = keyOf(c);
    roles.set(k, [...(roles.get(k) ?? []), role]);
  };
  for (const [name, token] of Object.entries(glass.keys[key] ?? {})) {
    const tags = token.tags ?? [];
    if (tags.includes('ink')) add(token.value, { kind: 'ink', name });
    const text = tags.filter((t): t is CeilingTag => t === 'body' || t === 'large' || t === 'waiting');
    if (text.length) add(token.value, { kind: 'token', name, tags: text });
  }
  for (const [name, look] of Object.entries(glass.classes)) {
    add(look.large, { kind: 'class', name });
    add(look.ink, { kind: 'ink', name: `class ${name}'s ink` });
  }
  return { key, roles };
}

/** `inner` lies inside `outer`, give or take half a pixel. */
export function within(inner: Box, outer: Box): boolean {
  return inner.x >= outer.x - SLACK && inner.y >= outer.y - SLACK
    && inner.x + inner.width <= outer.x + outer.width + SLACK && inner.y + inner.height <= outer.y + outer.height + SLACK;
}

/** How far `inner` runs past `outer` on its worst side, in px. */
function overrun(inner: Box, outer: Box): number {
  return Math.max(outer.x - inner.x, outer.y - inner.y, inner.x + inner.width - (outer.x + outer.width), inner.y + inner.height - (outer.y + outer.height));
}

/** WCAG 2.x relative luminance of 0-255 channels. */
export function luminance(r: number, g: number, b: number): number {
  const lin = (v: number) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** The contrast of `color` as it is seen on `ground`: a see-through color is laid over the ground first, so it never measures as its opaque self. */
export function contrastOn(color: string, ground: string): number {
  const [c, g] = [parseColor(color), parseColor(ground)];
  if (c === null || g === null) throw new Error(`no color: ${c === null ? color : ground}`);
  if (g[3] < OPAQUE) throw new Error(`a see-through ground: ${ground}`);
  const seen = ([0, 1, 2] as const).map((i) => c[i] * c[3] + g[i] * (1 - c[3])) as [number, number, number];
  const [a, b] = [luminance(...seen), luminance(g[0], g[1], g[2])];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/**
 * Under `box`, in an RGBA buffer `width` pixels wide: the brightest pixel's luminance, and `smoke`,
 * the most any channel of any pixel changes against `bare`, the same window drawn with the smoke
 * taken away (0 with no `bare`). A glow or a gradient is in both and is no smoke; solid ground
 * under high contrast is a line the smoke changes nothing under. The pixels read are those whose
 * centers lie in the box; a box that holds no pixel center is read at its nearest pixel.
 */
export function pixelStats(data: ArrayLike<number>, width: number, height: number, box: Box, bare?: ArrayLike<number>): { brightest: number; smoke: number } {
  let x0 = Math.max(0, Math.ceil(box.x - 0.5));
  let y0 = Math.max(0, Math.ceil(box.y - 0.5));
  let x1 = Math.min(width, Math.ceil(box.x + box.width - 0.5));
  let y1 = Math.min(height, Math.ceil(box.y + box.height - 0.5));
  if (x1 <= x0) { x0 = Math.min(width - 1, Math.max(0, Math.round(box.x))); x1 = x0 + 1; }
  if (y1 <= y0) { y0 = Math.min(height - 1, Math.max(0, Math.round(box.y))); y1 = y0 + 1; }
  let brightest = 0;
  let smoke = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * width + x) * 4;
      brightest = Math.max(brightest, luminance(data[i]!, data[i + 1]!, data[i + 2]!));
      if (bare) for (let c = 0; c < 3; c++) smoke = Math.max(smoke, Math.abs(data[i + c]! - bare[i + c]!));
    }
  }
  return { brightest, smoke };
}

export interface JudgeContext {
  /** The surface's block of the ceilings file; none where the surface has no recipe. */
  readonly ceilings: SurfaceCeilings | undefined;
  /** The active key's colors. */
  readonly palette: Palette;
  /** On the Phone board's layout. */
  readonly phone: boolean;
  /** Under the high-contrast key. */
  readonly high: boolean;
  /** The page is marked `data-kb-pane-solid`: a pane draws its solid fill, and a line in one is read against the kind's `solidWorst`. */
  readonly paneSolid?: boolean;
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const colorText = (c: Rgba) => (c[3] < 1 ? `rgba(${c.slice(0, 3).map(Math.round).join(', ')}, ${round1(c[3] * 100) / 100})` : `rgb(${c.slice(0, 3).map(Math.round).join(', ')})`);

/**
 * Every way one line fails the glass's rules for text, as whole sentences naming the line, its
 * surface and the number it missed; [] is clean.
 */
export function judge(fact: TextFact, ctx: JudgeContext): string[] {
  const at = `${fact.name} (surface ${fact.surface})`;
  const out: string[] = [];
  if (ctx.phone) {
    if (fact.size < PHONE_FLOOR - 0.01) out.push(`${at}: is ${round1(fact.size)}px of ${fact.family}, under the phone's floor of ${PHONE_FLOOR}px`);
  } else if (fact.ink < INK_FLOOR - 0.01) {
    out.push(`${at}: inks ${round1(fact.ink)}px at ${round1(fact.size)}px of ${fact.family}, under the floor of ${INK_FLOOR}px of ink`);
  }
  if (fact.color[3] < 1) out.push(`${at}: its color ${colorText(fact.color)} is translucent; glass type is opaque`);
  const named = ctx.palette.roles.get(keyOf(fact.color)) ?? [];
  /* A color that is both a text token and an ink (the caption's white is the key's body text too) is judged as text: the ink reading excuses a line from every ceiling on an opaque fill, and would excuse all of that text. Only a color with no text role is read as an ink. */
  const textual = named.filter((r) => r.kind !== 'ink');
  const roles = textual.length > 0 ? textual : named;
  if (roles.length === 0) out.push(`${at}: its color ${colorText([fact.color[0], fact.color[1], fact.color[2], 1])} is not one of the glass's text colors in the ${ctx.palette.key} key`);
  /* Under high contrast the ground is solid, so the smoke's ceilings do not apply; the key's colors, which the guard holds at 7:1 on that ground, do. */
  if (ctx.high) {
    if (fact.smoke > 1) out.push(`${at}: under high contrast the smoke shows through under it (it changes a channel by ${fact.smoke} levels), not solid ground`);
    /* An ink stands on its fill, which the guard holds at 7:1 under the high key; it has no ceiling over a ground. */
    if (roles.some((r) => r.kind === 'ink')) {
      if (!fact.wells.some((p) => p.opacity >= OPAQUE && within(fact.box, p.box))) out.push(`${at}: is ink, and stands on no opaque fill`);
      return out;
    }
    /* Solid is not enough: the ground must be dark enough for the line's color at 7:1, the high key's ratio. */
    const high = ceilingOf(luminance(fact.color[0], fact.color[1], fact.color[2]), 7);
    if (!(fact.brightest < high)) out.push(`${at}: under high contrast its brightest pixel, luminance ${fact.brightest.toFixed(4)}, is not under the 7:1 ceiling ${high} for its color, ${colorText([fact.color[0], fact.color[1], fact.color[2], 1])}`);
    return out;
  }
  if (roles.length === 0) return out;
  const s = ctx.ceilings;
  if (!s) return [...out, `${at}: surface ${fact.surface} has no ceilings in e2e/glass-ceilings.json`];
  /* A color two roles share passes as either; the first role's faults are the ones told. */
  /* A pane the line lies wholly inside is its ground, read at the kind's worst (the solid worst where the page or the pane is marked solid), as a calm's interior is. */
  const kind = fact.pane && within(fact.box, fact.pane.box) ? s.panes?.[fact.pane.kind] : undefined;
  const solid = ctx.paneSolid === true || fact.pane?.solid === true;
  const pane: PaneGround | undefined = kind ? { kind: fact.pane!.kind, worst: solid ? kind.solidWorst : kind.worst, solid } : undefined;
  const readings = roles.map((role) => reading(fact, role, s, at, ctx.phone, pane));
  const clean = readings.find((r) => r.length === 0);
  return clean ? out : [...out, ...readings[0]!];
}

/** The pane a line stands in, with the worst pixel it is read at (the solid one where the page is marked pane-solid). */
interface PaneGround { readonly kind: string; readonly worst: number; readonly solid: boolean }

/** A recipe dim enough to stand on bare: its full worst, and the ceiling the line is read at there. */
interface Dim { readonly worst: number; readonly ceiling: number; readonly as: string; readonly where: string }

/** What a pane's ground is read against: the ceiling the line is read at, and how to name it in a message. */
interface PaneRead extends PaneGround { readonly ceiling: number; readonly as: string; readonly where: string }

/**
 * Whether the line stands where the worst pixel its surface can put under it is under its
 * ceiling: in its calm's interior, on an opaque well, in a pane whose worst pixel is under the
 * ceiling, or, where `dim` is given, on a recipe whose full worst is under the ceiling (the owner's answer on #53); the fault if not.
 */
function grounded(fact: TextFact, at: string, why: string, dim?: Dim, pane?: PaneRead): string | null {
  if (fact.calm && within(fact.box, fact.calm.box)) return null;
  if (fact.wells.some((p) => p.opacity >= OPAQUE && within(fact.box, p.box))) return null;
  if (pane) {
    if (pane.worst < pane.ceiling) return null;
    return `${at}: lies in a pane of kind ${pane.kind}, whose ${pane.solid ? 'solid worst' : 'worst'} pixel is ${pane.worst}, not under the ceiling ${pane.ceiling} for ${pane.as} ${pane.where}; ${why}`;
  }
  if (dim && dim.worst < dim.ceiling) return null;
  const bright = dim ? `, and its recipe's full worst, ${dim.worst}, is not under the ceiling ${dim.ceiling} for ${dim.as} ${dim.where}` : '';
  if (fact.calm) {
    return `${at}: lies outside its calm's interior (its backing inset by its ${round1(fact.calm.feather)}px feather) by ${round1(overrun(fact.box, fact.calm.box))}px${bright}; ${why}`;
  }
  return `${at}: stands in no calm, in no pane and on no opaque well${bright}; ${why}`;
}

const paneRead = (ground: PaneGround | undefined, ceiling: number, as: string, where: string): PaneRead | undefined => (ground ? { ...ground, ceiling, as, where } : undefined);

function reading(fact: TextFact, role: ColorRole, s: SurfaceCeilings, at: string, phone: boolean, ground?: PaneGround): string[] {
  const large = isLarge(fact);
  const where = `on surface ${fact.surface} (recipe ${s.recipe})`;
  const calmAllWhy = `surface ${fact.surface} (recipe ${s.recipe}) is calmAll: every text node on it stands in a calm, large or not`;
  /* The most the surface's smoke can put under a line: on the phone, its narrow layers' too. */
  const worst = phone && s.narrowWorst !== undefined ? Math.max(s.worst, s.narrowWorst) : s.worst;
  if (role.kind === 'ink') {
    return fact.wells.some((p) => p.opacity >= OPAQUE && within(fact.box, p.box)) ? [] : [`${at}: is ink, and stands on no opaque fill`];
  }
  let ceiling: number | undefined;
  let as: string;
  const faults: string[] = [];
  if (role.kind === 'class' && !large) {
    /* Under WCAG's large size a class's large color is body text (#54): its 4.5:1 ceiling, from its own color. */
    ceiling = ceilingOf(luminance(fact.color[0], fact.color[1], fact.color[2]), 4.5);
    as = `class ${role.name}'s large color as body text`;
    const why = `a class's large color under WCAG's large size (this is ${round1(fact.size)}px at weight ${fact.weight}) stands in a calm ${where}`;
    const f = s.calmAll ? grounded(fact, at, calmAllWhy, undefined, paneRead(ground, ceiling, as, where)) : grounded(fact, at, why, { worst, ceiling, as, where }, paneRead(ground, ceiling, as, where));
    if (f) faults.push(f);
  } else if (role.kind === 'class') {
    const own = s.classes?.[role.name]?.large;
    if (own === undefined || !s.classLarge) {
      return [`${at}: is class ${role.name}'s large text, and surface ${fact.surface} draws no class's large text (classLargeText says none), so it has no ceiling there`];
    }
    ceiling = own;
    as = `class ${role.name}'s large text`;
    if (s.calmAll || s.classLarge === 'calmed') {
      const f = grounded(fact, at, s.calmAll ? calmAllWhy : `surface ${fact.surface} draws a class's large text in a calm (classLargeText says calmed)`, undefined, paneRead(ground, ceiling, as, where));
      if (f) faults.push(f);
    }
  } else {
    const onSmoke = large && role.tags.includes('large') && !s.calmAll;
    const tag: CeilingTag = onSmoke ? 'large' : role.tags.includes('body') ? 'body' : role.tags.includes('waiting') ? 'waiting' : 'large';
    ceiling = s.tokens[role.name]?.[tag];
    as = `${role.name} as ${tag} text`;
    if (ceiling === undefined) return [`${at}: ${role.name} has no ${tag} ceiling ${where}`];
    if (s.calmAll) {
      const f = grounded(fact, at, calmAllWhy, undefined, paneRead(ground, ceiling, as, where));
      if (f) faults.push(f);
    } else if (!onSmoke) {
      const why = large
        ? `${role.name} is not a large token, so it stands in a calm at any size`
        : `text under the large size (this inks ${round1(fact.ink)}px at ${round1(fact.size)}px) stands in a calm ${where}`;
      const f = grounded(fact, at, why, { worst, ceiling, as, where }, paneRead(ground, ceiling, as, where));
      if (f) faults.push(f);
    }
  }
  if (!(fact.brightest < ceiling)) {
    faults.push(`${at}: its brightest pixel, luminance ${fact.brightest.toFixed(4)}, is not under the ceiling ${ceiling} for ${as} ${where}`);
  }
  return faults;
}

/**
 * The board drawn inside the glass: the post a Turn or a debut previews as the thread will show it
 * (characters/PreviewBox.tsx), the postbit and the post Edit profile previews beside its fields
 * (profile-edit/ProfilePreview.tsx), and the 2003 window on the hand sheet's story, around the card's tag
 * (cards/Hand.board.stories.tsx; the tag itself is glass and is read): in the board's own ground
 * and type, opaque, which the board's rules and axe hold, not the glass's; and the post Stick Around
 * lifts into its full-screen view, still the board's 2003 post, white, with the release and the bar
 * (the glass's, read) around it; and Settings › The board's miniature of the board's first screen in the chosen theme's
 * own colors (account/ThemePicker.tsx), decoration that a screen reader skips (its tiles carry the names); and the board's
 * button Back to the board is drawn as, inside the glass bar's target (glass/MenuBar.tsx, docs/plans/2026-12-12-themed-back-design.md):
 * the theme's Chrome button on its own opaque face, its label held to 4.5:1 on that face for every theme by engine/ui/contrast.ts;
 * and the application's sheet on Register (account/Application.tsx): the board's table in the player's own board look, on its own opaque paper.
 */
export const BOARD = '.kb-app-sheet, .kb-preview-post, .kb-profile-preview-post, .kb-hand-board-post-bar, .kb-hand-board-post-foot, .kb-hold-post, .kb-tp-big, .kb-glass-menu-back[data-kb-face="board"] > .kb-button';
/**
 * The instance's drawn art, marked `data-kb-art` by the engine screen that leaves it a place (the Vending
 * Machine's sign and the codes printed on its slots): decoration, hidden from a screen reader, with no
 * words in it a player needs (what a slot is and costs is said by its button's name), and so outside the
 * type measurement (docs/plans/2026-10-30-glass-to-the-boards-plan.md, section 7, board 07). A
 * postcard drawn at the slot size is art too (Postcard.tsx marks it so): the name printed on its
 * face is not measured, and the slot's button, named "Buy Stick Around, 0.50 orbs, common Move", says it in words.
 * Postcards at the other sizes are glass and are read. The event band's ghost word (the class's name, hollow, behind the face and clipped by the pane) is art too:
 * the plate in front of it says the class in words.
 */
export const ART = '[data-kb-art]';
/**
 * The board's title bar (engine/ui/frame/TitleBar.tsx), wherever the glass shows it: the frame's bar over a glass page, and the one Settings › The board's
 * Title bar row draws as its preview. Its words repeat the page's title, which the browser's tab and a screen reader already give (they are `aria-hidden`),
 * so CLAUDE.md's "An accessible path costs what the obstacle costs" holds them to no contrast ratio, as it does the masthead's name and tagline; the bar is
 * the board's own Windows 98 caption face, in its own colors, not glass on smoke. Its buttons are not text and are held by e2e/titlebar.spec.ts and axe.
 */
export const TITLEBAR_WORDS = '.kb-titlebar-title';
export const SKIP = `.kb-smoke, script, style, noscript, template, option, ${BOARD}, ${ART}, ${TITLEBAR_WORDS}`;

/** The node is outside the glass's type measurement: its text is the board's, instance art, or not text a player reads. */
export const isSkipped = (el: Element): boolean => el.closest(SKIP) !== null;

