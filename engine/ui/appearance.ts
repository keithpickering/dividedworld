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
 * A change of theme keeps the whole old look until the new stylesheet is in (docs/plans/2026-12-29-one-move-in-design.md
 * section 2); `stageTheme` puts a sheet in ahead of an apply, and `themeLanded` says when the latest apply's is in.
 *
 * `applyAppearance` also remembers the splash's colors (engine/ui/frame/splash/remember.ts) once the theme's stylesheet
 * is in, and again when the device changes light or dark while the mode follows the device, so the next first load's
 * splash wears them (docs/plans/2026-11-27-first-load-splash-design.md section 3).
 *
 * A look the address names (`addressPreference`: a `theme` and a `mode` in the query, read for the first of each, an empty theme
 * or a mode but light or dark naming nothing) is a look for this load only, so it is applied with `{ remember: false }`: the page
 * is put up exactly as ever, and nothing is written to the splash's storage, not at once, not on the theme link's load, and not
 * when the device later changes light or dark. The latest apply decides, so a sheet an earlier remembered apply was waiting for
 * writes nothing once an unremembered one is latest, and a later apply without the option remembers again as before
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

/*
 * The theme's stylesheet on the page. A change of theme puts the new sheet in beside the one on show, not matching (`media="not all"`),
 * and swaps the whole look to it in one step once it is in, so the page is never between two themes; a sheet that fails leaves the old
 * look. Where the link on show has no sheet (a page's first theme) there is nothing to keep, and its address changes in place.
 */
interface Sheet {
  readonly link: HTMLLinkElement;
  state: 'loading' | 'in' | 'failed';
  /** Settles once the sheet is in, has failed or is dropped. */
  readonly settled: Promise<void>;
  readonly settle: () => void;
}
/** An appearance, and whether the splash is to remember it (`remember: false` says not). */
interface Worn {
  readonly appearance: Appearance;
  readonly wanted: boolean;
}
interface ThemePage {
  /** The sheet whose look is on the root; its link holds `kb-theme` unless another is pending. */
  shown: Sheet | null;
  /** The sheet the latest apply waits for, and the look to write with it. */
  pending: { readonly sheet: Sheet; look: Worn } | null;
  /** A sheet put in ahead of an apply (stageTheme). */
  staged: Sheet | null;
  /** The look on the root now, which is what a device's change of light or dark re-reads. */
  worn: Worn | null;
  /** Whether the latest apply is to be remembered: while it is not, nothing is written for an earlier one either. */
  wanted: boolean;
  listening: boolean;
  readonly waiting: Set<() => void>;
}
const pages = new WeakMap<Document, ThemePage>();

/** The document's record, with any link that has left the page forgotten: with the shown or pending one gone, it starts as a new page. */
function pageOf(doc: Document): ThemePage {
  let page = pages.get(doc);
  if (!page) { page = { shown: null, pending: null, staged: null, worn: null, wanted: false, listening: false, waiting: new Set() }; pages.set(doc, page); }
  if ((page.shown && !page.shown.link.isConnected) || (page.pending && !page.pending.sheet.link.isConnected)) {
    for (const sheet of [page.shown, page.pending?.sheet]) if (sheet) drop(sheet);
    page.shown = null;
    page.pending = null;
    dropStaged(page);
  }
  if (page.staged && !page.staged.link.isConnected) dropStaged(page);
  return page;
}

/** A sheet for `link`, with the one load and error listener it keeps for its life; a listener of a dropped link does nothing. */
function sheetFor(doc: Document, page: ThemePage, link: HTMLLinkElement): Sheet {
  let settle = () => {};
  const settled = new Promise<void>((resolve) => { settle = resolve; });
  const sheet: Sheet = { link, state: link.sheet ? 'in' : 'loading', settled, settle };
  link.addEventListener('load', () => loaded(doc, page, sheet, true));
  link.addEventListener('error', () => loaded(doc, page, sheet, false));
  return sheet;
}

function newLink(doc: Document, href: string): HTMLLinkElement {
  const link = doc.createElement('link');
  link.rel = 'stylesheet';
  link.setAttribute('href', href);
  return link;
}

/** A sheet put in beside the one on show without applying: after it, so the order against every other stylesheet stays. */
function hiddenSheet(doc: Document, page: ThemePage, href: string): Sheet {
  const link = newLink(doc, href);
  /* Before it is inserted, so it never applies for a moment. */
  link.setAttribute('media', 'not all');
  if (page.shown) page.shown.link.after(link);
  else doc.head.append(link);
  return sheetFor(doc, page, link);
}

const isAt = (sheet: Sheet, href: string): boolean => sheet.link.getAttribute('href') === href;
/** By the state first: a browser may leave a failed link an empty sheet, as Chromium does. */
const isIn = (sheet: Sheet): boolean => sheet.state !== 'failed' && (sheet.state === 'in' || sheet.link.sheet !== null);

function drop(sheet: Sheet): void {
  sheet.link.remove();
  sheet.settle();
}
function dropStaged(page: ThemePage): void {
  if (page.staged) drop(page.staged);
  page.staged = null;
}
/** Calls off the change being waited for: the sheet on show takes its id back. */
function dropPending(page: ThemePage): void {
  if (!page.pending) return;
  drop(page.pending.sheet);
  page.pending = null;
  if (page.shown) page.shown.link.id = 'kb-theme';
}

/** The marks that are the look's, written with its sheet. */
function writeLook(root: HTMLElement, a: Appearance): void {
  /* Which theme is on, for what reads it from the root (the footer's credit for its art, useThemeKey). */
  root.setAttribute('data-kb-theme', a.key);
  /* The group bars' style, only when it is not the gel bar, which is no mark. */
  mark(root, 'data-kb-bars', a.bars === 'gel' ? null : a.bars);
  applyBannerArt(root, a.banner);
  mark(root, 'data-kb-mode', a.mode);
}

/** The new sheet starts to apply, the old one goes and the look's marks are written, all in one step. */
function swap(doc: Document, page: ThemePage, sheet: Sheet, look: Worn): void {
  sheet.link.removeAttribute('media');
  sheet.link.id = 'kb-theme';
  if (page.shown && page.shown !== sheet) drop(page.shown);
  page.shown = sheet;
  page.pending = null;
  if (page.staged === sheet) page.staged = null;
  writeLook(doc.documentElement, look.appearance);
  page.worn = look;
  rememberWorn(doc, page);
  sheet.settle();
}

function loaded(doc: Document, page: ThemePage, sheet: Sheet, ok: boolean): void {
  if (sheet !== page.shown && sheet !== page.pending?.sheet && sheet !== page.staged) return;
  sheet.state = ok ? 'in' : 'failed';
  if (page.pending?.sheet === sheet) {
    if (ok) swap(doc, page, sheet, page.pending.look);
    else dropPending(page);
  } else if (page.shown === sheet) {
    if (ok) rememberWorn(doc, page);
  }
  sheet.settle();
  flush(page);
}

/** Nothing is waited for: no change is pending, and the sheet on show is in or has failed. */
const landed = (page: ThemePage): boolean => !page.pending && (!page.shown || page.shown.state !== 'loading' || page.shown.link.sheet !== null);
function flush(page: ThemePage): void {
  if (!landed(page)) return;
  for (const done of page.waiting) done();
  page.waiting.clear();
}

/**
 * Puts an appearance on the page: one theme link and the override attributes. The marks that are not the theme's are written at once;
 * the theme's (its key, light or dark, group bars, banner art) are written with its stylesheet, which where one theme is on show is
 * only once the new one is in. The answer is what was asked for, on the page yet or not (themeLanded says when).
 */
export function applyAppearance(
  doc: Document, pref: AppearancePreference, themes: readonly ThemeOption[], glass?: GlassTheme,
  options?: { readonly remember?: boolean },
): Appearance {
  const a = resolveAppearance(pref, themes);
  const page = pageOf(doc);
  const root = doc.documentElement;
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

  const look: Worn = { appearance: a, wanted: options?.remember !== false };
  page.wanted = look.wanted;
  listenToDevice(doc, page);
  /* A link already in the page under the id is taken as the one on show. */
  if (!page.shown) {
    const there = doc.querySelector<HTMLLinkElement>('link#kb-theme');
    if (there) page.shown = sheetFor(doc, page, there);
  }
  wear(doc, page, a.href, look);
  flush(page);
  return a;
}

/** Gets the look onto the page: at once, or once its sheet is in. */
function wear(doc: Document, page: ThemePage, href: string, look: Worn): void {
  const shown = page.shown;
  const staged = page.staged && isAt(page.staged, href) ? page.staged : null;
  if (!shown) {
    /* The page's first theme: the sheet applies as it lands, and there is nothing a stage could have waited behind. */
    dropStaged(page);
    const link = newLink(doc, href);
    link.id = 'kb-theme';
    doc.head.append(link);
    page.shown = sheetFor(doc, page, link);
    writeAtOnce(doc, page, look);
    return;
  }
  if (shown.state !== 'failed' && isAt(shown, href)) {
    dropPending(page);
    writeAtOnce(doc, page, look);
    return;
  }
  if (page.pending && isAt(page.pending.sheet, href)) {
    page.pending.look = look;
    keepRest(doc, page, look);
    return;
  }
  dropPending(page);
  if (staged && isIn(staged)) { swap(doc, page, staged, look); return; }
  if (shown.state === 'failed') {
    /* No theme is on: a new link takes its place, so the same theme is asked for again too. */
    dropStaged(page);
    const link = newLink(doc, href);
    link.id = 'kb-theme';
    shown.link.after(link);
    drop(shown);
    page.shown = sheetFor(doc, page, link);
    writeAtOnce(doc, page, look);
    return;
  }
  if (!shown.link.sheet) {
    dropStaged(page);
    shown.link.setAttribute('href', href);
    shown.state = 'loading';
    writeAtOnce(doc, page, look);
    return;
  }
  const next = staged && staged.state !== 'failed' ? staged : null;
  if (next) page.staged = null;
  else dropStaged(page);
  const sheet = next ?? hiddenSheet(doc, page, href);
  sheet.link.id = 'kb-theme';
  shown.link.removeAttribute('id');
  page.pending = { sheet, look };
  keepRest(doc, page, look);
}

function writeAtOnce(doc: Document, page: ThemePage, look: Worn): void {
  writeLook(doc.documentElement, look.appearance);
  page.worn = look;
  if (page.shown?.link.sheet) rememberWorn(doc, page);
}

/** What is not the theme's (motion, text size, the title bar) is on the page already, so it is remembered at once with the look on show: a sheet that fails loses none of it. */
function keepRest(doc: Document, page: ThemePage, look: Worn): void {
  if (!page.worn) return;
  const { motion, feel } = look.appearance;
  page.worn = { ...page.worn, appearance: { ...page.worn.appearance, motion, feel } };
  rememberWorn(doc, page);
}

/**
 * Puts a theme's stylesheet in the page without showing it, and settles once it is in or has failed (at once where that theme is on
 * show), so an applyAppearance that follows swaps to it in the same call. It never disturbs a change already being waited for.
 */
export function stageTheme(doc: Document, pref: AppearancePreference, themes: readonly ThemeOption[]): Promise<void> {
  const { href } = resolveAppearance(pref, themes);
  const page = pageOf(doc);
  if (page.shown && page.shown.state !== 'failed' && isAt(page.shown, href)) return Promise.resolve();
  if (page.pending && isAt(page.pending.sheet, href)) return page.pending.sheet.settled;
  if (page.staged && isAt(page.staged, href) && page.staged.state !== 'failed') return page.staged.settled;
  dropStaged(page);
  page.staged = hiddenSheet(doc, page, href);
  return page.staged.settled;
}

/** Settles once the latest apply's stylesheet is in or has failed; a newer apply made meanwhile is waited for instead. */
export function themeLanded(doc: Document): Promise<void> {
  const page = pageOf(doc);
  if (landed(page)) return Promise.resolve();
  return new Promise((resolve) => { page.waiting.add(resolve); });
}

/*
 * The splash's colors are remembered (frame/splash/remember.ts) from the look on show, once its sheet is in: on the link's load, at
 * once where the sheet is there already, and after a swap. While the mode follows the device they are read again when the device
 * changes light or dark. That listener is one per document and reads the look on show, so ten applies leave one listener and neither
 * a stale look nor a theme still on its way is ever written.
 */
function deviceDark(doc: Document): boolean {
  return doc.defaultView?.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
}
function rememberWorn(doc: Document, page: ThemePage): void {
  /* A theme that failed left no colors of its own to remember. */
  if (!page.wanted || !page.worn?.wanted || page.shown?.state === 'failed') return;
  let storage: Storage | null = null;
  try { storage = doc.defaultView?.localStorage ?? null; } catch { /* blocked storage */ }
  rememberSplash(doc, page.worn.appearance, storage, deviceDark(doc));
}
function listenToDevice(doc: Document, page: ThemePage): void {
  if (page.listening) return;
  const query = doc.defaultView?.matchMedia?.('(prefers-color-scheme: dark)');
  if (!query?.addEventListener) return;
  query.addEventListener('change', () => { if (page.worn?.appearance.mode === null) rememberWorn(doc, page); });
  page.listening = true;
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
