/**
 * The browser toolbar (docs/plans/2026-12-06-browser-toolbar-design.md, section 2): a 2003 browser's strip fixed to the
 * top of the board. In order: the grip; the Browser group (Back, Forward, Stop, Refresh, Home, Search); a separator; the
 * Address; Go; the status pane (its words, which are `aria-hidden` because the polite status says the same, and the
 * meter); the zone pane (`Internet zone`, or `Working Offline`); the throbber. Every control is a real button or field. The group is one tab stop, moved by
 * Left, Right, Home and End over its enabled, shown buttons, as the ARIA toolbar pattern has it. A button the width
 * hides (display: none, set on it or on a parent) is skipped, and the tab stop is re-chosen when the window resizes.
 *
 * Back, Forward and Refresh ask the router (`useBoardMoves`), which tells the listeners of `useMoveStart` of each (the
 * board's click, NavClick) and marks the popstate that answers a Back or Forward as the board's own. Back and Forward
 * use the history, and are disabled from the Navigation API's `canGoBack` and `canGoForward` where the browser has
 * one, read again each time the router's location changes; without it both stay enabled. Stop is enabled
 * only while a click's load is out (`phase === 'opening'`). The meter's markup is what `Loading` drew, class names and
 * all, so the tests that find it keep finding it. The status words say `Opening page` and `Waiting for` with the
 * address of the page, its path shortened as the banner's was, and a single trailing ellipsis. The Address is
 * AddressField's. Each landed page's path and query is pushed to the recent pages. A refused typed address puts
 * `Only ${host} can be opened here` in the status pane for 4 seconds: it outranks `Done`, and a load in progress
 * (`Opening page`, `Waiting for`) outranks it, since that is what the page is really doing.
 *
 * A link under the pointer or focus inside `.kb-page` shows its address in the status pane (section 3): on this host as
 * `${protocol}//${host}` and the shortened path, off this host as the full `href` (the pane's ellipsis cuts it). It
 * ranks below a load and the refusal notice, and leaving the link brings back what was there. The listeners are
 * delegated on the document, so the page mounting after the toolbar changes nothing. The pane's words are not
 * announced.
 *
 * While an account is signed in the toolbar writes `kb-splash-board` = `1` to storage, which the first-load splash reads to draw the
 * toolbar's layout in this place before the app (docs/plans/2026-12-06-browser-toolbar-design.md, section 4).
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { usePlayerIfAny } from '../player.tsx';
import { useBoardMoves, useLocation, useNavigate, useNavigation, useStop } from '../router.tsx';
import { AddressField } from './AddressField.tsx';
import { pushRecent, safeStorage } from './recent.ts';
import { shortenPath } from './address.ts';
import { toolbarHeight } from '../glass/place.ts';
import { useMeter } from './meter.ts';
import { SPLASH_BOARD_KEY } from './splash/stored.ts';
import { Throbber } from './Throbber.tsx';
import { ZONE_GLOBE_INNER } from './zone-globe.ts';
import './toolbar.css';

const svg = (children: ReactNode) => <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">{children}</svg>;

/* The icons in the manner of IE5's (Back, Forward and Go in IE6's round and tiled green): a dark edge, a flat fill, a light
 * edge at the top left. They are drawn in full color and shown gray at rest; pointing at or focusing a button colors its
 * icon (toolbar.css), as IE5's toolbar did. The first-load splash draws the same icons from literals (splash/markup.ts). */
const ARROW = 'M3.5 8 8 3.8v2.7h4.5v3H8v2.7z';
const ROUND = <><circle cx="8" cy="8" r="7.5" fill="var(--kb-tb-green-edge)" /><circle cx="8" cy="8" r="6.5" fill="var(--kb-tb-green)" /><path d="M2.91 6.92A5.2 5.2 0 0 1 7.28 2.85" fill="none" stroke="var(--kb-tb-green-hi)" strokeWidth="1.4" strokeLinecap="round" /></>;
const arrow = (right: boolean) => <path d={ARROW} transform={right ? 'matrix(-1 0 0 1 16 0)' : undefined} fill="var(--kb-tb-white)" stroke="var(--kb-tb-green-edge)" strokeWidth=".6" strokeLinejoin="round" />;
const PAPER = <><path d="M3 1.5h7l3 3v10H3z" fill="var(--kb-tb-white)" stroke="var(--kb-tb-paper-edge)" /><path d="M10 1.5v3h3" fill="var(--kb-tb-fold)" stroke="var(--kb-tb-paper-edge)" /></>;

const ICON = {
  back: svg(<>{ROUND}{arrow(false)}</>),
  forward: svg(<>{ROUND}{arrow(true)}</>),
  stop: svg(<><path d="M5.2 1.5h5.6l3.7 3.7v5.6l-3.7 3.7H5.2l-3.7-3.7V5.2z" fill="var(--kb-tb-red)" stroke="var(--kb-tb-red-edge)" /><path d="M2.6 5.6 5.6 2.6h4.6" fill="none" stroke="var(--kb-tb-red-hi)" /><path d="m5.2 5.2 5.6 5.6m0-5.6-5.6 5.6" stroke="var(--kb-tb-white)" strokeWidth="2" strokeLinecap="round" /></>),
  /* A page with two curled arrows over it. */
  refresh: svg(<><path d="M2.5 1.5h7l3 3v10h-10z" fill="var(--kb-tb-white)" stroke="var(--kb-tb-paper-edge)" /><path d="M9.5 1.5v3h3" fill="var(--kb-tb-fold)" stroke="var(--kb-tb-paper-edge)" /><path d="M5.2 8.8A2.3 2.3 0 0 1 8.82 6.92" fill="none" stroke="var(--kb-tb-green)" strokeWidth="1.3" /><path d="M9.74 5.61L10.38 8.01L7.9 8.23z" fill="var(--kb-tb-green)" /><path d="M9.8 8.8A2.3 2.3 0 0 1 6.18 10.68" fill="none" stroke="var(--kb-tb-blue)" strokeWidth="1.3" /><path d="M5.26 11.99L4.62 9.59L7.1 9.37z" fill="var(--kb-tb-blue)" /></>),
  /* A house with a chimney and a door, its gable showing under the red roof's edges. */
  home: svg(<><path d="M10.5 1.5h2v5h-2z" fill="var(--kb-tb-roof)" stroke="var(--kb-tb-red-edge)" strokeWidth=".8" /><path d="M3.5 14.5V8.2L8 3.7l4.5 4.5v6.3z" fill="var(--kb-tb-wall)" stroke="var(--kb-tb-gold-edge)" /><path d="M6.5 10.5h3v4h-3z" fill="var(--kb-tb-gold-edge)" /><path d="M.6 8.7 8 1.3l7.4 7.4h-2.6L8 3.9 3.2 8.7z" fill="var(--kb-tb-roof)" stroke="var(--kb-tb-red-edge)" strokeLinejoin="round" /><path d="M2.4 7.6 8 2.2" stroke="var(--kb-tb-red-hi)" strokeWidth=".9" strokeLinecap="round" /></>),
  /* A magnifier with a glint on its lens and a gold handle. */
  search: svg(<><path d="m10.2 10.2 4.3 4.3" stroke="var(--kb-tb-gold-edge)" strokeWidth="3" strokeLinecap="round" /><path d="m10.6 10.6 3.4 3.4" stroke="var(--kb-tb-gold)" strokeWidth="1.2" strokeLinecap="round" /><circle cx="6.5" cy="6.5" r="5" fill="var(--kb-tb-glass)" stroke="var(--kb-tb-paper-edge)" strokeWidth="1.6" /><path d="M3.8 6.6a2.8 2.8 0 0 1 2.7-2.8" fill="none" stroke="var(--kb-tb-white)" strokeWidth="1.3" strokeLinecap="round" /></>),
  page: svg(<>{PAPER}<path d="M5 7h6M5 9h6M5 11h4" stroke="var(--kb-tb-blue-edge)" /></>),
  /* A green tile with Forward's arrow. */
  go: svg(<><rect x="1" y="1" width="14" height="14" rx="2" fill="var(--kb-tb-green-edge)" /><rect x="2" y="2" width="12" height="12" rx="1.5" fill="var(--kb-tb-green)" /><path d="M3 6V4a1 1 0 0 1 1-1h7" fill="none" stroke="var(--kb-tb-green-hi)" strokeWidth="1.2" strokeLinecap="round" />{arrow(true)}</>),
  done: svg(<>{PAPER}<path d="m5 9 2 2 4-5" fill="none" stroke="var(--kb-tb-green)" strokeWidth="1.8" /></>),
};

/* The zone's Earth: its drawing is zone-globe.ts's, shared with the first-load splash. */
export function ZoneGlobe() {
  return <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: ZONE_GLOBE_INNER }} />;
}

/* A button the layout hides cannot take focus. jsdom has no layout, so this reads the style, which is what hides the
 * narrow-width buttons (a class on the button itself) in a browser as well. */
function shown(el: HTMLElement): boolean {
  for (let n: HTMLElement | null = el; n; n = n.parentElement) if (getComputedStyle(n).display === 'none') return false;
  return true;
}
const usable = (b: HTMLButtonElement) => !b.disabled && shown(b);

type Navigator = { readonly canGoBack: boolean; readonly canGoForward: boolean };

function useOnline(): boolean {
  const [online, setOnline] = useState(() => globalThis.navigator?.onLine ?? true);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  return online;
}

/* The address a link's status shows: this host's with its path shortened, another host's in full. */
function linkWords(a: HTMLAnchorElement): string {
  const { protocol = '', host = '' } = globalThis.location ?? {};
  return a.host === host && a.protocol === protocol ? `${protocol}//${host}${shortenPath(a.pathname)}` : a.href;
}

/* The link in `.kb-page` an event's target sits in, if any. An SVG `<a href>` is not an HTML link: its href is an
 * SVGAnimatedString, not an address, so it is left out. */
const pageLink = (t: EventTarget | null): HTMLAnchorElement | null => {
  const a = t instanceof Element ? t.closest('a[href]') : null;
  return a instanceof HTMLAnchorElement && a.closest('.kb-page') ? a : null;
};

const ADDRESS_FORM = 'kb-tb-address-form';
const NOTICE_MS = 4000;

const PHONE = '(max-width: 560px)';
const HIDDEN = 'data-kb-tb-hidden';

/**
 * On a phone the toolbar slides away on a scroll down and comes back on any scroll up (design, section 7). It is set as an
 * attribute on the bar itself, so a scroll re-renders nothing: the listener is passive and reads only `scrollY`, and the
 * bar's height once per turn downward (so a change of text size is caught at the next turn). It never hides while a load or tracked read is out (`busy`) or while focus is inside the
 * bar, and focus moving in, a load starting, or the window growing past the phone's width shows it. Its way out is always a
 * scroll up. `scroll-padding-top` is left as it is, so a jump still clears the bar's place.
 */
function useSlideAway(bar: { current: HTMLElement | null }, busy: boolean) {
  const busyNow = useRef(busy);
  busyNow.current = busy;
  const show = useCallback(() => bar.current?.removeAttribute(HIDDEN), [bar]);
  useEffect(() => { if (busy) show(); }, [busy, show]);
  useEffect(() => {
    const el = bar.current;
    if (!el || typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia(PHONE);
    let prev = window.scrollY;
    let anchor = prev;
    let dir = 0;
    let height = 0;
    const onScroll = () => {
      const y = window.scrollY;
      if (y > prev) {
        if (dir !== 1) { dir = 1; anchor = prev; height = toolbarHeight() || el.offsetHeight; }
        if (y - anchor > height && !busyNow.current && !el.contains(document.activeElement)) hide();
      } else if (y < prev) {
        dir = -1;
        unhide();
      }
      prev = y;
    };
    const hide = () => { if (!el.hasAttribute(HIDDEN)) el.setAttribute(HIDDEN, ''); };
    const unhide = () => { if (el.hasAttribute(HIDDEN)) el.removeAttribute(HIDDEN); };
    const onFocus = unhide;
    const sync = () => {
      window.removeEventListener('scroll', onScroll);
      el.removeEventListener('focusin', onFocus);
      unhide();
      if (!query.matches) return;
      prev = window.scrollY; anchor = prev; dir = 0;
      window.addEventListener('scroll', onScroll, { passive: true });
      el.addEventListener('focusin', onFocus);
    };
    sync();
    query.addEventListener?.('change', sync);
    return () => {
      query.removeEventListener?.('change', sync);
      window.removeEventListener('scroll', onScroll);
      el.removeEventListener('focusin', onFocus);
    };
  }, [bar]);
}

export function Toolbar() {
  const meter = useMeter();
  const barRef = useRef<HTMLDivElement>(null);
  useSlideAway(barRef, meter.busy);
  const location = useLocation();
  const navigate = useNavigate();
  const stop = useStop();
  const { back, forward, reload } = useBoardMoves();
  const online = useOnline();
  const { outcome } = useNavigation();
  /* This device drew the board signed in: the first-load splash draws the toolbar next time (sign-out removes it, in useRouterAccount). */
  const signedIn = usePlayerIfAny()?.session.account != null;
  useEffect(() => {
    if (!signedIn) return;
    try { safeStorage()?.setItem(SPLASH_BOARD_KEY, '1'); } catch { /* storage refused: the centered splash */ }
  }, [signedIn]);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(noticeTimer.current), []);
  const refuse = useCallback((host: string) => {
    setNotice(`Only ${host} can be opened here`);
    clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), NOTICE_MS);
  }, []);
  /* Each landed page is pushed, once per outcome (the seq rises with every one). */
  const landed = outcome?.kind === 'landed' ? outcome.seq : 0;
  const here = `${location.path}${String(location.query) ? `?${String(location.query)}` : ''}`;
  useEffect(() => { if (landed > 0) pushRecent(safeStorage(), here); }, [landed]); // eslint-disable-line react-hooks/exhaustive-deps
  /* The pointer and focus are tracked apart: the pointer wins while it is over a link, and focus shows otherwise. */
  const [pointed, setPointed] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const hovered = pointed ?? focused;
  useEffect(() => {
    const make = (set: (v: string | null) => void) => ({
      over: (e: Event) => { const a = pageLink(e.target); if (a) set(linkWords(a)); },
      /* Moving to another element of the same link is not leaving it. */
      out: (e: Event) => {
        const a = pageLink(e.target);
        if (a && !a.contains((e as PointerEvent).relatedTarget as Node | null)) set(null);
      },
    });
    const p = make(setPointed);
    const f = make(setFocused);
    const pairs: [string, (e: Event) => void][] = [
      ['pointerover', p.over], ['pointerout', p.out], ['focusin', f.over], ['focusout', f.out],
    ];
    for (const [type, fn] of pairs) document.addEventListener(type, fn);
    return () => { for (const [type, fn] of pairs) document.removeEventListener(type, fn); };
  }, []);
  const { protocol = '', host = '' } = globalThis.location ?? {};
  const origin = `${protocol}//${host}`;
  /* A click's link is removed with its page and no leave event follows, so a new location drops both addresses. */
  useEffect(() => { setPointed(null); setFocused(null); }, [here]);

  /* Read on every render, so the router's location change that causes one reads them again. */
  const entries = (globalThis as { navigation?: Navigator }).navigation;
  const canBack = entries ? entries.canGoBack : true;
  const canForward = entries ? entries.canGoForward : true;

  const group = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const buttons = useCallback(() => Array.from(group.current?.querySelectorAll<HTMLButtonElement>('button') ?? []), []);
  const enabled = useCallback(() => buttons().filter(usable), [buttons]);
  /* The one tab stop is the remembered button, or the first usable one while it cannot take focus. It is chosen from
   * the DOM after each render and each resize, since what the width hides is known only there. */
  const choose = useCallback(() => {
    const all = buttons();
    const found = all[active] && usable(all[active]!) ? active : all.findIndex(usable);
    const at = found < 0 ? 0 : found;
    /* Each button's roving index is its place in the group's DOM, so adding or hiding one cannot desync it. */
    all.forEach((b, i) => { b.tabIndex = i === at ? 0 : -1; });
  }, [buttons, active]);
  useLayoutEffect(choose);
  useEffect(() => {
    window.addEventListener('resize', choose);
    return () => window.removeEventListener('resize', choose);
  }, [choose]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const list = enabled();
    const at = list.indexOf(document.activeElement as HTMLButtonElement);
    let next = -1;
    if (e.key === 'ArrowRight') next = (at + 1) % list.length;
    else if (e.key === 'ArrowLeft') next = (at - 1 + list.length) % list.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = list.length - 1;
    if (next < 0 || list.length === 0) return;
    e.preventDefault();
    list[next]!.focus();
  };

  const words =
    meter.phase === 'opening' && meter.to !== null ? `Opening page ${origin}${shortenPath(meter.to)}`
      : meter.phase === 'waiting' ? `Waiting for ${origin}${shortenPath(location.path)}`
        : null;

  return (
    <div className="kb-tb" ref={barRef}>
      <span className="kb-tb-grip" aria-hidden="true" />
      <div className="kb-tb-group" role="toolbar" aria-label="Browser" ref={group} onKeyDown={onKeyDown} onFocus={(e) => { const i = buttons().indexOf(e.target as unknown as HTMLButtonElement); if (i >= 0) setActive(i); }}>
        <button className="kb-tb-btn" type="button" aria-label="Back" disabled={!canBack} onClick={back}>
          {ICON.back}<span className="kb-tb-label" aria-hidden="true">Back</span>
        </button>
        <button className="kb-tb-btn kb-tb-hide-sm" type="button" aria-label="Forward" disabled={!canForward} onClick={forward}>
          {ICON.forward}
        </button>
        <button className="kb-tb-btn kb-tb-hide-md" type="button" aria-label="Stop" disabled={meter.phase !== 'opening'} onClick={() => stop()}>
          {ICON.stop}
        </button>
        <button className="kb-tb-btn kb-tb-hide-sm" type="button" aria-label="Refresh" onClick={reload}>
          {ICON.refresh}
        </button>
        <button className="kb-tb-btn kb-tb-hide-sm" type="button" aria-label="Home" onClick={() => navigate('/')}>
          {ICON.home}
        </button>
        <button className="kb-tb-btn kb-tb-hide-md" type="button" aria-label="Search" onClick={() => navigate('/search')}>
          {ICON.search}<span className="kb-tb-label" aria-hidden="true">Search</span>
        </button>
      </div>
      <span className="kb-tb-sep kb-tb-hide-sm" aria-hidden="true" />
      <label className="kb-tb-addr-label kb-tb-hide-md" htmlFor="kb-tb-url">Address</label>
      <AddressField icon={ICON.page} onRefuse={refuse} />
      <button className="kb-tb-btn kb-tb-go kb-tb-hide-sm" type="submit" form={ADDRESS_FORM} aria-label="Go">
        {ICON.go}<span className="kb-tb-label" aria-hidden="true">Go</span>
      </button>
      <span className="kb-tb-sep kb-tb-hide-sm" aria-hidden="true" />
      <span className="kb-tb-status kb-tb-well">
        <span className="kb-tb-status-text" aria-hidden="true">
          {words !== null ? words.replace(/…?$/u, '…') : notice ?? hovered ?? <>{ICON.done}Done</>}
        </span>
        <span className="kb-meter" role="progressbar" aria-label="Loading the page" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(meter.value)}>
          <span className="kb-meter-fill" style={{ width: `${meter.value}%` }} />
        </span>
        <span className="kb-visually-hidden" role="status">{notice ?? (meter.loaded ? 'Page loaded' : '')}</span>
      </span>
      <span className="kb-tb-zone kb-tb-well"><ZoneGlobe />{online ? 'Internet zone' : 'Working Offline'}</span>
      <Throbber busy={meter.busy} />
    </div>
  );
}
