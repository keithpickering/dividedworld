/**
 * The theme and motion a player's preferences resolve to, and applying them to the page.
 *
 * The device decides by default: its light or dark (the theme's prefers-color-scheme), its
 * reduced motion. A player overrides either, saved to the account (account_preferences, read
 * through the data layer) so it follows them across devices. The engine marks only an override on
 * <html>, `data-kb-mode` and `data-kb-motion` (Smooth and Snappy are both full motion, and also
 * mark `data-kb-motion-feel`), so a theme's own media query holds otherwise (engine/ui/tokens.css
 * says the shape every theme follows).
 *
 * The glass's three preferences (the web plan's glass amendment to Task 11) are marked the same
 * way, only when they leave their default: `data-kb-smoke-level` (low or off; Smoke.tsx reads it),
 * `data-kb-contrast` (high; contrast.css puts solid ground under the glass's text) and
 * `data-kb-text-size` (125, 150 or 200; base.css sets the root's font size from it, every size on
 * the board and the glass is in rem or a glass size token, which is rem, so all of it follows; and
 * from 150 up useBoard folds the glass to the Phone board's one column). Given the instance's glass,
 * high contrast also puts its `high` key on the root, and anything else its standard key.
 *
 * The theme's group-bar style is marked the same way, `data-kb-bars` (flat or pixel; the gel bar is no mark), for the bar's stylesheet.
 *
 * Brighter effects is not a glass preference but the board's: `data-kb-effects` (bright) tells the
 * shine (engine/ui/shine/band.ts) to leave the readable band, so a card's effects use their full
 * colors (docs/plans/2026-11-08-brighter-effects-design.md).
 *
 * The title bar's two colors (`--kb-titlebar-from` and `--kb-titlebar-to`) go on the root too, and come off when null.
 *
 * `applyAppearance` also remembers the splash's colors (engine/ui/frame/splash/remember.ts) once the theme's stylesheet
 * is in, and again when the device changes light or dark while the mode follows the device, so the next first load's
 * splash wears them (docs/plans/2026-11-27-first-load-splash-design.md section 3).
 *
 * A look the address names (`addressPreference`: a `theme` and a `mode` in the query, read for the first of each, an empty theme
 * or a mode but light or dark naming nothing) is a look for this load only, so it is applied with `{ remember: false }`: the page
 * is put up exactly as ever, and nothing is written to the splash's storage, not at once, not on the theme link's load, and not
 * when the device later changes light or dark. The latest apply decides, so a load listener an earlier remembered apply left
 * pending writes nothing once an unremembered one is latest, and a later apply without the option remembers again as before
 * (docs/plans/2026-12-11-address-theme-design.md section 1).
 */
import { useSyncExternalStore } from 'react';
import { applyGlass } from './glass/apply.ts';
import { rememberSplash } from './frame/splash/remember.ts';
import type { BannerArt, BarStyle, GlassTheme, ThemeOption } from './types.ts';

/** The account's preferences, as account_preferences holds them: "system" follows the device. */
export interface AppearancePreference {
  /** Which theme: "default" (the instance's first theme) or a theme's key. */
  readonly theme: string;
  /** Light, dark or the device's; a theme with one mode fixes it whatever this says. Left out, the device's. */
  readonly mode?: 'system' | 'light' | 'dark';
  readonly motion: 'system' | 'reduce' | 'full' | 'snappy';
  readonly smoke?: 'full' | 'low' | 'off';
  readonly contrast?: 'standard' | 'high';
  readonly textSize?: 100 | 125 | 150 | 200;
  readonly effects?: 'standard' | 'bright';
  /** The title bar's two colors, `#rrggbb`; null or left out is the default (titlebar.css). */
  readonly titlebarFrom?: string | null;
  readonly titlebarTo?: string | null;
}

export interface Appearance {
  /** The group bars' style, the theme's: gel when it names none. */
  readonly bars: BarStyle;
  /** The theme shown: its key, its stylesheet, and the art it tiles across the banner, if any. */
  readonly key: string;
  readonly href: string;
  readonly banner: BannerArt | null;
  /** Light or dark when the player or the theme fixes it; null follows the device. */
  readonly mode: 'light' | 'dark' | null;
  /** Reduced or full when the player overrides the device; null follows it. */
  readonly motion: 'reduce' | 'full' | null;
  /** How fast the animations run: snappy only when the player chose Snappy, smooth otherwise. */
  readonly feel: 'smooth' | 'snappy';
}

/** What a preference resolves to among the instance's themes; the first theme is the house one. */
export function resolveAppearance(pref: AppearancePreference, themes: readonly ThemeOption[]): Appearance {
  const house = themes[0];
  if (!house) throw new Error('an instance offers at least one theme, its house theme');
  /* A preference is a row the server holds; anything but an override it knows follows the device. */
  const motion = pref.motion === 'reduce' ? 'reduce' : pref.motion === 'full' || pref.motion === 'snappy' ? 'full' : null;
  const feel = pref.motion === 'snappy' ? 'snappy' : 'smooth';
  /* The theme is which theme: "default" is the instance's first, and a key it does not offer falls back to it. */
  const chosen = themes.find((t) => t.key === pref.theme && pref.theme !== 'default') ?? house;
  /* A theme with one mode fixes it; otherwise the player's own mode, which stays stored for a theme that holds both. */
  const own = pref.mode === 'light' || pref.mode === 'dark' ? pref.mode : null;
  return { bars: chosen.bars === 'flat' || chosen.bars === 'pixel' ? chosen.bars : 'gel', key: chosen.key, href: chosen.href, banner: chosen.banner ?? null, mode: chosen.modes === 'both' ? own : chosen.modes, motion, feel };
}

/*
 * The effects mark has two sources: what the last `applyAppearance` asked for (the account's), and the stages held over it. Each is
 * kept per root, so a second document has its own.
 */
const effectsPref = new WeakMap<HTMLElement, 'bright' | null>();
const effectsStages = new WeakMap<HTMLElement, { readonly value: 'bright' | null }[]>();
function markEffects(root: HTMLElement): void {
  const top = effectsStages.get(root)?.at(-1);
  mark(root, 'data-kb-effects', top ? top.value : (effectsPref.get(root) ?? null));
}

/**
 * The front door's effects, held over the account's: it stages `bright` (the first page's effects use their full colors) and calls the
 * release it gets when it unmounts. It is a layer, not a write, because a sign-in applies the account's preference while the door is
 * still mounted, and the door's unmount must not undo it: the release only takes the stage away, and the root goes to what the last
 * `applyAppearance` asked for, bright or none. The newest stage held wins, a release removes only its own, and a second call of it does
 * nothing, so a StrictMode double effect leaks and over-releases nothing.
 */
export function stageEffects(value: 'standard' | 'bright', doc: Document = document): () => void {
  const root = doc.documentElement;
  const held: 'bright' | null = value === 'bright' ? 'bright' : null;
  const mine = { value: held };
  let stack = effectsStages.get(root);
  if (!stack) { stack = []; effectsStages.set(root, stack); }
  stack.push(mine);
  markEffects(root);
  return () => {
    const i = stack.indexOf(mine);
    if (i < 0) return;
    stack.splice(i, 1);
    markEffects(root);
  };
}

/** The look the address names, or null when it names none. `search` is a location's search, with or without its `?`. */
export function addressPreference(search: string): AppearancePreference | null {
  const query = new URLSearchParams(search);
  const theme = query.get('theme');
  const mode = query.get('mode');
  const named = theme !== null && theme !== '' ? theme : null;
  const dressed = mode === 'light' || mode === 'dark' ? mode : null;
  if (named === null && dressed === null) return null;
  return { theme: named ?? 'default', mode: dressed ?? 'system', motion: 'system' };
}

/** Puts an appearance on the page: one theme link, swapped in place, and the override attributes. */
export function applyAppearance(
  doc: Document, pref: AppearancePreference, themes: readonly ThemeOption[], glass?: GlassTheme,
  options?: { readonly remember?: boolean },
): Appearance {
  const a = resolveAppearance(pref, themes);
  let link = doc.querySelector<HTMLLinkElement>('link#kb-theme');
  if (!link) {
    link = doc.createElement('link');
    link.id = 'kb-theme';
    link.rel = 'stylesheet';
    doc.head.append(link);
  }
  const fresh = link.getAttribute('href') !== a.href;
  if (fresh) link.setAttribute('href', a.href);
  const root = doc.documentElement;
  /* Which theme is on, for what reads it from the root (the footer's credit for its art, useThemeKey). */
  root.setAttribute('data-kb-theme', a.key);
  /* The group bars' style, only when it is not the gel bar, which is no mark. */
  mark(root, 'data-kb-bars', a.bars === 'gel' ? null : a.bars);
  applyBannerArt(root, a.banner);
  if (a.mode) root.setAttribute('data-kb-mode', a.mode);
  else root.removeAttribute('data-kb-mode');
  if (a.motion) root.setAttribute('data-kb-motion', a.motion);
  else root.removeAttribute('data-kb-motion');
  /* The feel is marked with the player's Smooth or Snappy; the device's own choice, and Off, leave
     it unmarked. */
  mark(root, 'data-kb-motion-feel', a.motion === 'full' ? a.feel : null);
  /* A preference the engine does not know is its default, as a theme it does not know is the device's. */
  const smoke = pref.smoke === 'low' || pref.smoke === 'off' ? pref.smoke : null;
  const high = pref.contrast === 'high';
  const size = pref.textSize === 125 || pref.textSize === 150 || pref.textSize === 200 ? pref.textSize : null;
  mark(root, 'data-kb-smoke-level', smoke);
  mark(root, 'data-kb-contrast', high ? 'high' : null);
  effectsPref.set(root, pref.effects === 'bright' ? 'bright' : null);
  markEffects(root);
  mark(root, 'data-kb-text-size', size === null ? null : String(size));
  applyTitleBar(root, pref);
  if (glass) applyGlass(root, glass, high ? 'high' : 'standard');
  rememberOnceLoaded(doc, link, a, fresh, options?.remember !== false);
  return a;
}

/*
 * The splash's colors are remembered (frame/splash/remember.ts) once the theme's stylesheet is in: on the link's load when this
 * apply set a new href, at once when the href was already there and its sheet is. While the mode follows the device they are read
 * again when the device changes light or dark. That listener is one per document, and reads the latest appearance, so ten applies
 * leave one listener and a stale appearance is never written. `latest` is null while the latest apply is not to be remembered
 * (`remember: false`), and then neither the device listener nor a load listener an earlier apply left pending writes anything.
 */
const remembering = new WeakMap<Document, { latest: Appearance | null; listening: boolean }>();
function deviceDark(doc: Document): boolean {
  return doc.defaultView?.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
}
function remember(doc: Document, a: Appearance): void {
  let storage: Storage | null = null;
  try { storage = doc.defaultView?.localStorage ?? null; } catch { /* blocked storage */ }
  rememberSplash(doc, a, storage, deviceDark(doc));
}
function rememberOnceLoaded(doc: Document, link: HTMLLinkElement, a: Appearance, fresh: boolean, wanted: boolean): void {
  let held = remembering.get(doc);
  if (!held) { held = { latest: null, listening: false }; remembering.set(doc, held); }
  held.latest = wanted ? a : null;
  if (!held.listening) {
    const query = doc.defaultView?.matchMedia?.('(prefers-color-scheme: dark)');
    if (query?.addEventListener) {
      const state = held;
      query.addEventListener('change', () => { if (state.latest && state.latest.mode === null) remember(doc, state.latest); });
      held.listening = true;
    }
  }
  if (!wanted) return;
  /* The pending listener reads the map at load, where an unremembered latest is null: `held` is always there, so no fallback to `a`. */
  if (fresh) link.addEventListener('load', () => { const now = held.latest; if (now) remember(doc, now); }, { once: true });
  else if (link.sheet) remember(doc, a);
}

/**
 * The theme's banner art, as custom properties on the root that frame.css paints (`.kb-banner`): set through the CSSOM, which the
 * page's style-src allows, and taken off when the theme has none. The addresses are the instance's own files (BannerArt).
 */
const BANNER_PROPS = ['--kb-banner-art-moving', '--kb-banner-art-still', '--kb-banner-art-height', '--kb-banner-art-clear'] as const;
function applyBannerArt(root: HTMLElement, art: BannerArt | null): void {
  if (!art) { for (const p of BANNER_PROPS) root.style.removeProperty(p); return; }
  root.style.setProperty('--kb-banner-art-moving', `url(${JSON.stringify(art.moving)})`);
  root.style.setProperty('--kb-banner-art-still', `url(${JSON.stringify(art.still)})`);
  root.style.setProperty('--kb-banner-art-height', `${art.height}px`);
  root.style.setProperty('--kb-banner-art-clear', `${art.clear}px`);
}

/** The title bar's colors, as custom properties on the root that titlebar.css reads: through the CSSOM, and taken off when null so its defaults hold. */
function applyTitleBar(root: HTMLElement, pref: AppearancePreference): void {
  for (const [name, value] of [['--kb-titlebar-from', pref.titlebarFrom], ['--kb-titlebar-to', pref.titlebarTo]] as const) {
    if (typeof value === 'string' && value !== '') root.style.setProperty(name, value);
    else root.style.removeProperty(name);
  }
}

/** The key of the theme on the page, as the root is marked now, or null before one is applied. */
export function themeKey(doc: Document = document): string | null {
  return doc.documentElement.getAttribute('data-kb-theme');
}

function mark(root: HTMLElement, name: string, value: string | null): void {
  if (value === null) root.removeAttribute(name);
  else root.setAttribute(name, value);
}

/** The smoke the player chose, as the root is marked now. */
export function smokeLevel(doc: Document = document): 'full' | 'low' | 'off' {
  const v = doc.documentElement.getAttribute('data-kb-smoke-level');
  return v === 'low' || v === 'off' ? v : 'full';
}

/** The text size the player chose, in percent, as the root is marked now. */
export function textSize(doc: Document = document): 100 | 125 | 150 | 200 {
  const v = Number(doc.documentElement.getAttribute('data-kb-text-size'));
  return v === 125 || v === 150 || v === 200 ? v : 100;
}

/*
 * A mark on the root as a component reads it, again whenever it changes: the root is where the
 * preferences are applied (by the app once they are read, by Settings the moment one is chosen), so
 * a component reads them there rather than being handed them.
 */
function subscribeRoot(onChange: () => void): () => void {
  if (typeof MutationObserver !== 'function') return () => {};
  const watch = new MutationObserver(onChange);
  watch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-kb-smoke-level', 'data-kb-text-size', 'data-kb-motion', 'data-kb-motion-feel', 'data-kb-theme'] });
  return () => watch.disconnect();
}

/** The smoke level on the root, kept current. */
export function useSmokeLevel(): 'full' | 'low' | 'off' {
  return useSyncExternalStore(subscribeRoot, () => smokeLevel(), () => 'full');
}

/** The key of the theme on the root, kept current. */
export function useThemeKey(): string | null {
  return useSyncExternalStore(subscribeRoot, () => themeKey(), () => null);
}

/** The text size on the root, kept current. */
export function useTextSize(): 100 | 125 | 150 | 200 {
  return useSyncExternalStore(subscribeRoot, () => textSize(), () => 100);
}

/** Whether motion is reduced, kept current: the player's override on the root as it changes, and the device's setting as it does. */
export function useMotionReduced(): boolean {
  return useSyncExternalStore(subscribeMotion, () => motionReduced(), () => false);
}
export function subscribeMotion(onChange: () => void): () => void {
  const off = subscribeRoot(onChange);
  const query = typeof window !== 'undefined' ? window.matchMedia?.('(prefers-reduced-motion: reduce)') : undefined;
  query?.addEventListener?.('change', onChange);
  return () => { off(); query?.removeEventListener?.('change', onChange); };
}

/** Whether motion is reduced now: the player's override, else the device's setting. */
export function motionReduced(doc: Document = document): boolean {
  const o = doc.documentElement.getAttribute('data-kb-motion');
  if (o === 'reduce') return true;
  if (o === 'full') return false;
  return doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}
