/**
 * The browser toolbar (docs/plans/2026-12-06-browser-toolbar-design.md, section 2): a 2003 browser's strip fixed to the
 * top of the board. In order: the grip; the Browser group (Back, Forward, Stop, Refresh, Home, Search); a separator; the
 * Address; Go; the status pane (its words, which are `aria-hidden` because the polite status says the same, and the
 * meter); the zone pane; the throbber. Every control is a real button or field. The group is one tab stop, moved by
 * Left, Right, Home and End over its enabled, shown buttons, as the ARIA toolbar pattern has it. A button the width
 * hides (display: none, set on it or on a parent) is skipped, and the tab stop is re-chosen when the window resizes.
 *
 * Back and Forward use the history, and are disabled from the Navigation API's `canGoBack` and `canGoForward` where the
 * browser has one, read again each time the router's location changes; without it both stay enabled. Stop is enabled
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
import { useLocation, useNavigate, useNavigation, useRouterInternals, useStop } from '../router.tsx';
import { AddressField } from './AddressField.tsx';
import { pushRecent, safeStorage } from './recent.ts';
import { shortenPath } from './address.ts';
import { toolbarHeight } from '../glass/place.ts';
import { useMeter } from './meter.ts';
import { useFullScreen } from './fullscreen.ts';
import { SPLASH_BOARD_KEY } from './splash/stored.ts';
import { Throbber } from './Throbber.tsx';
import './toolbar.css';

const svg = (children: ReactNode) => <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">{children}</svg>;

const ICON = {
  back: svg(<><circle cx="8" cy="8" r="7" fill="var(--kb-tb-green)" stroke="var(--kb-tb-green-edge)" /><path d="M9.5 4 5.5 8l4 4" fill="none" stroke="var(--kb-tb-white)" strokeWidth="2.2" /></>),
  forward: svg(<><circle cx="8" cy="8" r="7" fill="var(--kb-tb-green)" stroke="var(--kb-tb-green-edge)" /><path d="m6.5 4 4 4-4 4" fill="none" stroke="var(--kb-tb-white)" strokeWidth="2.2" /></>),
  stop: svg(<><rect x="1.5" y="1.5" width="13" height="13" rx="2" fill="var(--kb-tb-red)" stroke="var(--kb-tb-red-edge)" /><path d="m5 5 6 6M11 5l-6 6" stroke="var(--kb-tb-white)" strokeWidth="2" /></>),
  refresh: svg(<><path d="M13 8a5 5 0 1 1-1.6-3.7" fill="none" stroke="var(--kb-tb-blue)" strokeWidth="2" /><path d="M13.5 1.5v4h-4z" fill="var(--kb-tb-blue)" /></>),
  /* A window with four corner brackets pointing out, the period's full-screen glyph. */
  full: svg(<><rect x="4.5" y="4.5" width="7" height="7" fill="var(--kb-tb-glass)" stroke="var(--kb-tb-blue-edge)" /><path d="M1.5 5v-3.5H5M11 1.5h3.5V5M14.5 11v3.5H11M5 14.5H1.5V11" fill="none" stroke="var(--kb-tb-blue-edge)" strokeWidth="1.6" /></>),
  home: svg(<path d="M8 1.5 1.5 7.5H3.5v7h3.5v-4h2v4h3.5v-7h2z" fill="var(--kb-tb-gold)" stroke="var(--kb-tb-gold-edge)" />),
  search: svg(<><circle cx="6.5" cy="6.5" r="4.5" fill="var(--kb-tb-glass)" stroke="var(--kb-tb-blue-edge)" strokeWidth="1.6" /><path d="m10 10 4.5 4.5" stroke="var(--kb-tb-gold-edge)" strokeWidth="2.4" /></>),
  page: svg(<><path d="M3 1.5h7l3 3v10H3z" fill="var(--kb-tb-white)" stroke="var(--kb-tb-paper-edge)" /><path d="M10 1.5v3h3" fill="var(--kb-tb-fold)" stroke="var(--kb-tb-paper-edge)" /><path d="M5 7h6M5 9h6M5 11h4" stroke="var(--kb-tb-blue-edge)" /></>),
  go: svg(<path d="M2 6h7V2.5L14.5 8 9 13.5V10H2z" fill="var(--kb-tb-green)" stroke="var(--kb-tb-green-edge)" />),
  done: svg(<><path d="M3 1.5h7l3 3v10H3z" fill="var(--kb-tb-white)" stroke="var(--kb-tb-paper-edge)" /><path d="m5 9 2 2 4-5" fill="none" stroke="var(--kb-tb-green)" strokeWidth="1.8" /></>),
};

/*
 * The zone's Earth, drawn on a 16-unit grid so its edges fall on whole pixels at 1x: the Americas on the left of the
 * disc, the western edge of Europe and Africa at its right, flat green on ocean blue, a dark outline and a one-pixel
 * highlight at the upper left. Original work.
 */
export function ZoneGlobe() {
  return svg(
    <>
      <circle cx="8" cy="8" r="6.5" fill="var(--kb-tb-sea)" stroke="var(--kb-tb-sea-edge)" />
      <path d="M3 5 4 3h3v2L6 6v1H5L4 6z" fill="var(--kb-tb-green)" />
      <path d="M5 9h2l1 1-1 2-1 1-1-2z" fill="var(--kb-tb-green)" />
      <path d="M10 4h2l1 2-1 1v2l-1 2-1 1V9L9 7l1-1z" fill="var(--kb-tb-green)" />
      <path d="M5 2h1v1H5z" fill="var(--kb-tb-white)" fillOpacity=".7" />
    </>,
  );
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
  const { retry } = useRouterInternals();
  const online = useOnline();
  const fullScreen = useFullScreen();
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
        <button className="kb-tb-btn" type="button" aria-label="Back" disabled={!canBack} onClick={() => history.back()}>
          {ICON.back}<span className="kb-tb-label" aria-hidden="true">Back</span>
        </button>
        <button className="kb-tb-btn kb-tb-hide-sm" type="button" aria-label="Forward" disabled={!canForward} onClick={() => history.forward()}>
          {ICON.forward}
        </button>
        <button className="kb-tb-btn kb-tb-hide-md" type="button" aria-label="Stop" disabled={meter.phase !== 'opening'} onClick={() => stop()}>
          {ICON.stop}
        </button>
        <button className="kb-tb-btn kb-tb-hide-sm" type="button" aria-label="Refresh" onClick={() => retry()}>
          {ICON.refresh}
        </button>
        <button className="kb-tb-btn kb-tb-hide-sm" type="button" aria-label="Home" onClick={() => navigate('/')}>
          {ICON.home}
        </button>
        {/* Not hidden at the narrowest width: a phone mostly lacks the API (so it is not drawn), and a small
            tablet that has it keeps it. */}
        {fullScreen.supported && (
          <button className="kb-tb-btn" type="button" aria-label={fullScreen.on ? 'Exit Full Screen' : 'Full Screen'} onClick={fullScreen.toggle}>
            {ICON.full}
          </button>
        )}
        <button className="kb-tb-btn kb-tb-hide-md" type="button" aria-label="Search" onClick={() => navigate('/search')}>
          {ICON.search}<span className="kb-tb-label" aria-hidden="true">Search</span>
        </button>
      </div>
      <span className="kb-tb-sep kb-tb-hide-sm" aria-hidden="true" />
      <label className="kb-tb-addr-label kb-tb-hide-md" htmlFor="kb-tb-url">Address</label>
      <AddressField icon={ICON.page} onRefuse={refuse} />
      <button className="kb-tb-btn kb-tb-hide-sm" type="submit" form={ADDRESS_FORM} aria-label="Go">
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
      <span className="kb-tb-zone kb-tb-well"><ZoneGlobe />{online ? 'Internet' : 'Working Offline'}</span>
      <Throbber busy={meter.busy} />
    </div>
  );
}
