/**
 * What both sides of the splash's color storage share: the engine writes it once a theme is applied, and the
 * splash script (boot.ts) reads it before first paint. It imports nothing, because boot.ts bundles it into a
 * classic script that runs before the app.
 */
export const SPLASH_KEY = 'kb-splash';

export const SPLASH_TOKENS = [
  '--kb-page-bg',
  '--kb-fg',
  '--kb-meter-face',
  '--kb-meter-lo',
  '--kb-meter-hi',
  '--kb-meter-dark',
  '--kb-meter-fill',
] as const;

export type SplashToken = (typeof SPLASH_TOKENS)[number];

export type Stored = {
  v: 1;
  mode: 'light' | 'dark';
  /** True when the theme or the player fixed the mode; false when it followed the device. */
  fixed: boolean;
  motion: 'reduce' | 'full' | null;
  tokens: Record<SplashToken, string>;
};

/** A plain color and nothing else, so a stored value is never put on the page as a url() or an expression. */
const PLAIN_COLOR = /^(#[0-9a-f]{3,8}|rgba?\([\d.,\s%]+\)|[a-z]+)$/iu;

/** The stored shape, or null for anything else: bad JSON, a wrong shape, a missing token, a value that is not a plain color. */
export function parseStored(text: string | null): Stored | null {
  if (text === null) return null;
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return null; }
  if (typeof raw !== 'object' || raw === null) return null;
  const o = raw as Record<string, unknown>;
  if (o.v !== 1) return null;
  if (o.mode !== 'light' && o.mode !== 'dark') return null;
  if (typeof o.fixed !== 'boolean') return null;
  if (o.motion !== 'reduce' && o.motion !== 'full' && o.motion !== null) return null;
  if (typeof o.tokens !== 'object' || o.tokens === null) return null;
  const t = o.tokens as Record<string, unknown>;
  const tokens = {} as Record<SplashToken, string>;
  for (const name of SPLASH_TOKENS) {
    const value = t[name];
    if (typeof value !== 'string' || !PLAIN_COLOR.test(value.trim())) return null;
    tokens[name] = value.trim();
  }
  return { v: 1, mode: o.mode, fixed: o.fixed, motion: o.motion, tokens };
}
