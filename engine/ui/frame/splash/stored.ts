/**
 * What both sides of the splash's color storage share: the engine writes it once a theme is applied, and the
 * splash script (boot.ts) reads it before first paint. It imports nothing, because boot.ts bundles it into a
 * classic script that runs before the app.
 */
export const SPLASH_KEY = 'kb-splash';

/** The flag that the last page was a board page, so the splash can draw the toolbar's layout; sign-out removes it. */
export const SPLASH_BOARD_KEY = 'kb-splash-board';

export const SPLASH_TOKENS = [
  '--kb-page-bg',
  '--kb-fg',
  '--kb-meter-face',
  '--kb-meter-lo',
  '--kb-meter-hi',
  '--kb-meter-dark',
  '--kb-meter-fill',
  /** The desktop the window stands on outside its frame (the board-window design, section 8): the glass's, which no theme sets (the instance's glass.json does), so the plugin's fallback comes from its option. */
  '--kb-glass-ground',
] as const;

export type SplashToken = (typeof SPLASH_TOKENS)[number];

export type Stored = {
  /** 2 since the toolbar became Windows Classic's in every theme: a version 1 record holds the dark theme's own meter colors and is dropped once. */
  v: 2;
  mode: 'light' | 'dark';
  /** True when the theme or the player fixed the mode; false when it followed the device. */
  fixed: boolean;
  motion: 'reduce' | 'full' | null;
  tokens: Record<SplashToken, string>;
  /** The player's two title bar colors, `#rrggbb`, or the token's default (--kb-titlebar-default-from and -to) where they chose none. A record without them is refused, so the first load after they were added draws the defaults once. */
  titlebarFrom: string;
  titlebarTo: string;
  /** The root's font size in px when the record was written (the player's text size), so the toolbar row draws at its real height. */
  rem: number;
  /** The key of the theme the colors are from, so the next start asks for its stylesheet at once: the key and not the file's address, which a release renames. A record without one is still good for its colors. */
  theme?: string;
};

/** The root's font size when a record has none (one saved before it was) or a bad one: the browser's default, which is what the
 * stylesheet's fallback draws. A bad size never fails the record, so a stale one costs the colors nothing. */
export const DEFAULT_REM = 16;
const MIN_REM = 8;
const MAX_REM = 96;

/** A root font size as the record holds it: the number if it is a usable size, else the default. The writer and the reader share it. */
export function remOf(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= MIN_REM && value <= MAX_REM ? value : DEFAULT_REM;
}

const THEME_KEY = /^[a-z0-9-]{1,40}$/u;
/** Whether `value` has the shape of a theme's key. The writer and the reader share it. */
export function isThemeKey(value: unknown): value is string {
  return typeof value === 'string' && THEME_KEY.test(value);
}

/**
 * A plain color and nothing else, so a stored value is never put on the page as a url(), a var() or an expression.
 * The list is the forms a browser serializes a resolved color in, which is what the engine stores (getComputedStyle,
 * color-mix() results included): `#hex`; rgb(), rgba(), hsl(), hsla(), hwb(), lab(), lch(), oklab() and oklch() with
 * only numbers, separators, signs and `none` (a missing component) inside; color(<space> ...) with a predefined space
 * and the same arguments; and a bare keyword. No argument can hold a letter other than `none`, a parenthesis, a quote,
 * a semicolon or a backslash, so nothing else can reach setProperty. An unresolved color-mix() is rejected: it names
 * its inputs with letters. A value over MAX_LENGTH characters is rejected before the pattern runs.
 */
const MAX_LENGTH = 64;
const ARGS = String.raw`(?:[\d.,\s%/+-]|none)+`;
const FUNCTION = String.raw`(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(${ARGS}\)`;
const SPACES = 'srgb|srgb-linear|display-p3|a98-rgb|prophoto-rgb|rec2020|xyz|xyz-d50|xyz-d65';
const HEX = /^#[0-9a-f]{6}$/u;
const PLAIN_COLOR = new RegExp(`^(?:#[0-9a-f]{3,8}|${FUNCTION}|color\\((?:${SPACES})\\s${ARGS}\\)|[a-z]+)$`, 'iu');

/** Whether `value` is a plain color by the rule above (at most MAX_LENGTH characters, nothing that could be more than a color). The plugin holds the glass ground to it. */
export function isPlainColor(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_LENGTH && PLAIN_COLOR.test(value.trim());
}

/** The stored shape, or null for anything else: bad JSON, a wrong shape, a missing token, a value that is not a plain color. */
export function parseStored(text: string | null): Stored | null {
  if (text === null) return null;
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return null; }
  if (typeof raw !== 'object' || raw === null) return null;
  const o = raw as Record<string, unknown>;
  if (o.v !== 2) return null;
  if (o.mode !== 'light' && o.mode !== 'dark') return null;
  if (typeof o.fixed !== 'boolean') return null;
  if (o.motion !== 'reduce' && o.motion !== 'full' && o.motion !== null) return null;
  if (typeof o.tokens !== 'object' || o.tokens === null) return null;
  const t = o.tokens as Record<string, unknown>;
  const tokens = {} as Record<SplashToken, string>;
  for (const name of SPLASH_TOKENS) {
    const value = t[name];
    if (typeof value !== 'string' || value.length > MAX_LENGTH || !PLAIN_COLOR.test(value.trim())) return null;
    tokens[name] = value.trim();
  }
  /* Both are `#rrggbb` and nothing else: they are put on the root with setProperty, as the tokens are. */
  const { titlebarFrom, titlebarTo } = o;
  if (typeof titlebarFrom !== 'string' || !HEX.test(titlebarFrom) || typeof titlebarTo !== 'string' || !HEX.test(titlebarTo)) return null;
  const rem = remOf(o.rem);
  return { v: 2, mode: o.mode, fixed: o.fixed, motion: o.motion, tokens, titlebarFrom, titlebarTo, rem, ...(isThemeKey(o.theme) ? { theme: o.theme } : {}) };
}

/**
 * The look to ask for as the app starts, before the account is known: the remembered theme, and its mode where the theme or the
 * player had fixed it. Null where nothing names a theme.
 */
export function rememberedPreference(text: string | null): { readonly theme: string; readonly mode: 'system' | 'light' | 'dark'; readonly motion: 'system' } | null {
  const stored = parseStored(text);
  return stored?.theme === undefined ? null : { theme: stored.theme, mode: stored.fixed ? stored.mode : 'system', motion: 'system' };
}
