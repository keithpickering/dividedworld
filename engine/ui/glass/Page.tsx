/**
 * The page shell every glass page sits in (the web plan's glass amendment to Task 3): the smoke of
 * its surface behind, the menu bar, and the content column, which is the page's `main`. The
 * board's banner and HUD are not on it; Back to the board and Esc leave it (MenuBar.tsx).
 *
 * A move between glass pages reads as one, as the frame's does: the page starts at its top and
 * focus is on its main, so a keyboard and a screen reader begin there. The content is drawn on
 * the glass itself, in the glass's type, at the column's scale. A press on a link in the column taps
 * (`link`), heard by one listener on the main, so no screen marks its links; a link that sounds a cue
 * of its own carries `data-kb-cue`.
 *
 * Its menu bar and column are the Main board's layout from the width useBoard works out and the
 * Phone board's below it, the switch the HUD makes at the same width; between that width and
 * 1440px the Main board's is drawn at the window's scale (shell.css).
 */
import { AnimatePresence, useIsPresent } from 'motion/react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { useKayfa } from '../context.tsx';
import { GlassWaits, useShown, waitsLit } from '../wait.ts';
import { useLocation, useNavigation, useRouterInternals } from '../router.tsx';
import type { GlassSurface } from '../types.ts';
import { cameFromBoard, restoreScroll } from './back.ts';
import { ClaimsProvider } from './claims.tsx';
import { CornerMeter, useCorner } from './CornerMeter.tsx';
import { enterScreen } from './enter.ts';
import { playFills } from './fills.ts';
import { entranceKind } from './entrance.ts';
import { Leaving } from './Held.tsx';
import { plainClick } from './keys.ts';
import { MenuBar } from './MenuBar.tsx';
import { menuEntries, menuPlace } from './menu.ts';
import { screen, useFeel } from './motion.ts';
import { ScreenKeyContext } from './ScreenBody.tsx';
import { useHeadReach } from './headReach.ts';
import { Smoke, useSurfaceStyle } from './Smoke.tsx';
import { PAGE_LAYER } from './smoke-hold.ts';
import { useBoard } from './useBoard.ts';
import { useCue, useFill, useWarmCues } from './useCue.ts';
import { FILL_CUES } from './cues.ts';
import './shell.css';
import './wait.css';

export interface PageProps {
  readonly surface: GlassSurface;
  /**
   * False for a page that is a screen of results with no menu bar (the settlement's summary, the glass plan's section 9, choice 8),
   * whose own ways out are on it and which answers Esc itself.
   */
  readonly menu?: boolean;
  readonly children: ReactNode;
}

/** How long `Screen loaded` stays in the status region before it is emptied. */
const LOADED_MS = 4000;

export function Page({ surface, menu = true, children }: PageProps) {
  const location = useLocation();
  const { path, hash, popped } = location;
  const main = useRef<HTMLElement>(null);
  const calm = useSurfaceStyle(surface);
  /* The page's layout is the board's the window is wide enough for, as the HUD's is: the two switch at one width. */
  useBoard();
  /*
   * A change between screens: the old content leaves toward the side of the tab being left, the new enters from the side of the tab chosen
   * (motion.ts `screen`), by the tabs' order in the menu bar. A page with no tab (the settlement's summary) keeps the direction it had; a move within one tab that groups
   * pages goes by the pages' order (the menu's `menuPlace`). The direction is decided in the render that changes the path, from the two paths alone.
   */
  const { ui } = useKayfa();
  const feel = useFeel(ui.glass.motion);
  /* The admin's list, since the Admin tab has a place in the order whoever is looking; the words in it are not read. */
  const entries = useMemo(() => menuEntries({ market: ui.copy.marketName, vending: ui.copy.shopName, trading: ui.copy.tradingPostName }, true), [ui.copy]);
  const place = menuPlace(entries, path);
  const [seen, setSeen] = useState(place);
  const [dir, setDir] = useState<1 | -1>(1);
  if (place.entry !== seen.entry || place.page !== seen.page) {
    /* The tab's index first, then the page's within one tab (the Vending Machine to the Trading Post slides as two tabs did). */
    if (place.entry >= 0 && seen.entry >= 0) {
      if (place.entry !== seen.entry) setDir(place.entry > seen.entry ? 1 : -1);
      else if (place.page >= 0 && seen.page >= 0) setDir(place.page > seen.page ? 1 : -1);
    }
    setSeen(place);
  }
  /* The screen is the router's key where the route has one (two paths that share a key are one screen, as My characters and Edit profile are), else the path. */
  const { shown } = useRouterInternals();
  const resolved = shown.ready && shown.route?.key !== undefined && shown.key !== null ? shown.key : path;
  /*
   * A count of screens, bumped by the render that changes the path to one whose key is new. A change of key within one path is not a new
   * screen: the screen stays mounted and its body swaps (ScreenBody.tsx), and the key settling as the first page lands (the path's, then the
   * route's) is such a change. A load that fails is a new screen on any path, and so is the page that follows a failed one, or the other error screen (#438),
   * since what was pressed went with the screen before: `turns` counts those, and one move never counts twice. The first page's own failure is that page
   * landing, no turn. A page taken off the screen while it is read for another account (`ready` false) is neither, so what it was stands.
   */
  /* Which error screen stands in the page's place, if one does; null where nothing has landed. */
  const failed = !shown.ready ? null : shown.failure === null ? 'none' : shown.failure === 'find' ? 'find' : 'display';
  const [now, setNow] = useState<{ key: string; path: string; ready: boolean; failed: typeof failed; turns: number; n: number }>({ key: resolved, path, ready: shown.ready, failed, turns: 0, n: 0 });
  if (now.key !== resolved || now.path !== path || now.ready !== shown.ready || (failed !== null && now.failed !== failed)) {
    const turned = failed !== null && now.failed !== null && now.failed !== failed;
    const moved = now.path !== path && now.key !== resolved;
    setNow({ key: resolved, path, ready: shown.ready, failed: failed ?? now.failed, turns: now.turns + (turned ? 1 : 0), n: now.n + (turned || moved ? 1 : 0) });
  }
  const screenKey = now.n;
  /* The wait: `main` is busy while a move is out, and a hidden status says so (nothing at rest). A silent re-read is no move: nothing shows or says it. */
  const { pending, outcome } = useNavigation();
  const moving = pending !== null && !pending.silent;
  /* The status says Loading when the plate shows, so a move that lands at once says only that it landed. */
  const shownWait = useShown(moving);
  const lit = waitsLit();
  const corner = useCorner(lit && moving);
  /* A move between a page with the bar and one without draws the plate in its other place as it lands: from then until it is gone it is `kept`. */
  const [plateAt, setPlateAt] = useState({ menu, kept: false });
  if (plateAt.menu !== menu || (plateAt.kept && !corner.drawn)) setPlateAt({ menu, kept: corner.drawn });
  const waited = useRef(false);
  const [landed, setLanded] = useState(false);
  useEffect(() => {
    if (moving) { waited.current = true; setLanded(false); }
  }, [pending, moving]);
  useEffect(() => {
    if (!outcome || !(waited.current || outcome.behind)) return;
    waited.current = false;
    setLanded(outcome.kind === 'landed');
    // Per outcome: the sequence number rises with each.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outcome?.seq]);
  /* Said once: the words are cleared a few seconds on, so the region is empty at rest. */
  useEffect(() => {
    if (!landed) return;
    const t = setTimeout(() => setLanded(false), LOADED_MS);
    return () => clearTimeout(t);
  }, [landed]);
  /*
   * The page's notes, played from effects (never from the render that sets `dir`), each once however many times React runs an effect: the
   * glass opened from a board (not the document's own first page, nor a reload, which keep no place), the glass left for a board, and a
   * move between screens, by the feel's name and the side the screen slides from.
   */
  const cue = useCue();
  /* The leaving's note, the pane's sounds, the link's tap and the entrance's ticks are fetched ahead, while the interface bus is on, so a screen's first tick, or its first link's tap, is not a play that waits for its file. */
  useWarmCues(['menu.back', 'pane.screen', 'pane.strip', 'link', ...FILL_CUES]);
  /*
   * The screens seen on this visit, by their resolved key (entrance.ts `entranceKind`): a visit runs from the menu's opening to its closing, so
   * the set is emptied wherever the page sounds `menu.open`, keeping the screen then on show (its entrance was decided before, or is not played
   * at all). It is this page's own: a reload is a new document, so its first glass page is full.
   */
  const visited = useRef<Set<string>>(new Set());
  const shownKey = useRef(resolved);
  shownKey.current = resolved;
  const opening = useCallback(() => {
    visited.current.clear();
    visited.current.add(shownKey.current);
    cue('menu.open');
  }, [cue]);
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    if (cameFromBoard()) opening();
  }, [opening]);
  /*
   * The page goes when the glass is left for a board: at the render that ends its presence (the app holds the glass for its exit, Held.tsx, so
   * its unmount would sound a whole exit late; the glass's opening undone starts with the exit), or at its removal where it has no exit. The
   * removal's cleanup waits a tick so a StrictMode rehearsal's (which runs the effect again at once) is no leaving. Each is sounded once; a
   * return to the glass before the exit ends (the same page, present again) is an opening again.
   */
  const present = useIsPresent();
  const wentBack = useRef(false);
  const goBack = useCallback(() => {
    if (wentBack.current) return;
    wentBack.current = true;
    cue('menu.back');
  }, [cue]);
  useEffect(() => {
    if (!present) { goBack(); return; }
    if (!wentBack.current) return;
    wentBack.current = false;
    if (cameFromBoard()) opening();
  }, [present, goBack, opening]);
  const leaving = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (leaving.current !== null) { clearTimeout(leaving.current); leaving.current = null; }
    return () => { leaving.current = setTimeout(goBack, 0); };
  }, [goBack]);
  /* The place last drawn, whether or not it changed the screen: the next change of screen is judged from where the page last stood. */
  const last = useRef({ key: screenKey, entry: place.entry, page: place.page });
  useEffect(() => {
    const was = last.current;
    last.current = { key: screenKey, entry: place.entry, page: place.page };
    if (was.key === screenKey) return;
    const strip = place.entry >= 0 && place.entry === was.entry && place.page >= 0 && was.page >= 0 && place.page !== was.page;
    cue(strip ? 'pane.strip' : 'pane.screen', { feel: feel?.name ?? null, side: dir > 0 ? 'right' : 'left' });
    // Per screen or place: the feel and the direction are those of the render that changed it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screenKey, place.entry, place.page]);
  /*
   * The scroll to the top is a layout effect, declared before the entrance's (below), so it runs before the entrance reads the screen: the entrance
   * reads which parts are in the window, and a scroll made after the read (a passive effect runs after every layout effect) leaves the head above the
   * window when it was read and the page at its top when it is shown. A child's layout effect (the roster scrolling its chosen card into view) runs
   * before any of the page's, so the page's scroll is the last before the read, as it was the last after it.
   */
  const scrolled = useRef(true);
  useLayoutEffect(() => {
    /* As the frame's: a fragment is the page's to scroll to, and back or forward keeps the browser's scroll. */
    const toTop = !hash && !popped;
    /*
     * The page's first screen: a move from a board into the glass mounts this page afresh, with the window still scrolled where the board
     * was (the board has already been pinned there, Held.tsx), so the glass starts at its top too. On the document's own first page the
     * window is at its top already and nothing moves.
     */
    if (scrolled.current) { scrolled.current = false; if (toTop && globalThis.scrollY > 0) globalThis.scrollTo?.(0, 0); return; }
    if (toTop) globalThis.scrollTo?.(0, 0);
    // Per path, not per screen: two paths that share a key are one screen drawn, but two pages to the player (My characters and Edit profile). And per turn into or out of a failure.
  }, [path, now.turns]);
  /*
   * Back and Forward: the router scrolls once, as the page is drawn, and a page whose reads have not answered is too short for it then (the Wardrobe,
   * #2932). So the scroll is held until the page is tall enough, and is let go at the reader's first input, at the next move, and as the glass is left.
   */
  useEffect(() => (present && location.restored !== undefined ? restoreScroll(window, location.restored) : undefined), [location, present]);
  /* Focus is on the new page's main after it is on show, per path and turn as the scroll is; on the first it stays where the crossing and the load leave it. */
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    main.current?.focus({ preventScroll: true });
  }, [path, now.turns]);
  /* The room the window leaves at the column's left, which the title's lockup reaches the window's edge by (headReach.ts). */
  useHeadReach(main);
  /*
   * The screen's parts enter on their own beats (enter.ts), once the screen has mounted, before it paints: full the first time the screen is seen on
   * this visit, brief on a return to it (Back and Forward included). Decided once per screen, so a StrictMode rehearsal of the effect plays the
   * same one; a key within one path that is not a new screen is the body's (ScreenBody.tsx), which consults the same set.
   */
  const fill = useFill();
  const decided = useRef<{ readonly n: number; readonly kind: 'full' | 'brief' } | null>(null);
  useLayoutEffect(() => {
    if (decided.current?.n !== screenKey) decided.current = { n: screenKey, kind: entranceKind(visited.current, resolved) };
    visited.current.add(resolved);
    const screenEl = main.current?.querySelector<HTMLElement>('.kb-glass-screen:not([data-kb-exiting])');
    if (!screenEl) return undefined;
    /* A part that lands while the entrance is open has its fills played from its landing, a chain of its own (fills.ts). */
    const late: Array<() => void> = [];
    const entering = enterScreen(feel, screenEl, decided.current.kind, (fills) => { late.push(playFills({ fills, ended: entering.ended }, fill)); });
    const stopFills = playFills(entering, fill);
    return () => { entering.stop(); stopFills(); late.forEach((s) => s()); };
    // Per screen: a change of feel mid-screen does not replay it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screenKey]);
  /* The key settling after the first page lands (the path's, then the route's) is the same screen seen. */
  useEffect(() => { visited.current.add(resolved); }, [resolved]);
  /*
   * A link's tap: a plain click (a keyboard's Enter arrives as one) on a link with an address on this site (one with no `href` has no
   * origin). Walking up from the link to the main, nothing may be disabled or sound a cue of its own; a walk that never meets the main
   * is a link outside the column (one a portal drew, whose click React still brings here). The click is left to the link.
   */
  const tap = (e: MouseEvent<HTMLElement>) => {
    const link = (e.target as Element).closest('a');
    if (!link || link.origin !== window.location.origin || !plainClick(e)) return;
    let el: Element | null = link;
    for (; el && el !== e.currentTarget; el = el.parentElement) {
      if (el.getAttribute('aria-disabled') === 'true' || el.hasAttribute('data-kb-cue')) return;
    }
    if (el) cue('link');
  };
  return (
    <GlassWaits value={true}>
    <div className="kb-glass kb-glass-page" data-kb-surface={surface} data-kb-pending={moving ? '' : undefined} style={calm}>
      <ClaimsProvider>
        <Smoke surface={surface} loop layer={PAGE_LAYER}>
          {menu && <MenuBar surface={surface} plate={<CornerMeter corner={corner} kept={plateAt.kept} />} />}
          <main ref={main} className="kb-glass-content" tabIndex={-1} aria-busy={moving ? true : undefined} onClick={tap}>
            <AnimatePresence initial={false} custom={dir}>
              <Leaving key={screenKey} custom={dir} className="kb-glass-screen" {...screen(feel)}>
                <ScreenKeyContext.Provider value={{ key: now.key, popped, visited: visited.current }}>{children}</ScreenKeyContext.Provider>
              </Leaving>
            </AnimatePresence>
          </main>
          {!menu && <CornerMeter corner={corner} kept={plateAt.kept} fixed />}
          <div role="status" className="kb-visually-hidden">{lit && shownWait ? 'Loading' : landed && !moving ? 'Screen loaded' : ''}</div>
        </Smoke>
      </ClaimsProvider>
    </div>
    </GlassWaits>
  );
}
