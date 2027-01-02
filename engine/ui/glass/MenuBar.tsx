/**
 * The menu bar on every glass page (the web plan's glass amendment to Task 3; the glass plan,
 * section 7, boards 02 and 07): Back to the board first, with Esc as its key, then the tabs `menuEntries` lists (menu.ts), the current one marked with
 * aria-current. Signed out, the bar holds Back alone, since its tabs are a player's. A tab that groups pages has a strip under the bar on each
 * of them (`GroupStrip`). The arrow and the ESC key cap the boards draw on Back are empty, hidden elements the stylesheet writes into (`data-kb-key`), so the
 * link's name and text are its words alone.
 *
 * An admin's bar has one more tab at the end, Admin, which opens the queue of The System's moves (engine/ui/admin/Queue.tsx); a player's
 * has none, and nothing about it is drawn or reserved for them.
 *
 * Esc anywhere on a glass page goes back, as the Back link does, unless something else has
 * answered it first (an overlay, which closes and leaves the page; a control that handled it), it
 * was typed into a text field, where Esc belongs to the field, or it is a held key's repeat or the
 * end of an IME composition (keys.ts). A modified or middle click on Back opens the board as the
 * browser would and leaves this page and its kept place alone. Where the bar's pages live is
 * GLASS_NAV's (nav.ts).
 *
 * On the Main board's layout the bar is the boards': 84px, its tabs skewed with their words set
 * upright, the current tab lit. Back is the active board theme's Chrome button (base.css's kb-button and the theme's
 * --kb-button-* tokens), at the board button's own size, with its ESC key cap before its words: the one control that
 * leaves the glass is a piece of the board it goes back to (docs/plans/2026-12-12-themed-back-design.md). The link is the bar's
 * target, as tall as a tab; the button is a face inside it. Its glyph is the board's "boards" glyph, shown only where the theme
 * draws glyphs on its buttons. While
 * an overlay is open over the page the bar stays in view, dimmed and inert (Overlay.tsx).
 *
 * The bar is a `bar` pane (Pane.tsx) over a window of the page's own smoke, on its own opaque ground. Its foot is a Seam (Seam.tsx), bright
 * where the light is and resting under the current tab, in place of the border and shadow it had.
 *
 * The bar is sticky: it stays at the top of the window while the page scrolls under it, on its own opaque ground, and the root's
 * scroll padding (shell.css) is its height, so a focused control is never scrolled under it.
 *
 * At the boards' width the tabs and Back are one row, never two: the tabs' padding and spacing step down as their count grows (the
 * boards: 13px and 1.5px past five, 10px and 1px past eight), and where they still do not fit the row scrolls sideways as the
 * phone's does, fading at the edge where more wait (`data-kb-fade`), the current tab scrolled into view.
 *
 * On a phone Back is on its own row and the pages are a strip under it that scrolls sideways, so
 * the current page's tab is scrolled into view as a page opens; with reduced motion it is there at
 * once. Back stays out of the strip, so no tab ever slides under it.
 *
 * A move shows the corner plate (CornerMeter.tsx), whatever began it; the tabs and Back keep their widths while it runs, mark themselves
 * `data-kb-pending`, and take the wait's line along their foot (wait.css), which the router's `Link` draws. While the `glass-loading` flag is
 * dark they take no line, and the old corner stands in the plate's place: one small Signal spinner, which fades in and out, for a load a bar
 * control started or no control claimed.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { motion, type Transition } from 'motion/react';
import { motionReduced } from '../appearance.ts';
import { useKayfa } from '../context.tsx';
import { usePlayer } from '../player.tsx';
import { useIsAdmin } from '../mini.tsx';
import { stoppedJobs } from '../../rules/jobs.ts';
import { useJobHealth } from '../jobs/useJobHealth.ts';
import { Link, useLocation, useNavigation } from '../router.tsx';
import type { GlassSurface } from '../types.ts';
import { waitsLit } from '../wait.ts';
import { CornerMeter, useCorner } from './CornerMeter.tsx';
import { ClaimsProvider, useHasClaims, usePendingControl, useUnclaimed } from './claims.tsx';
import { Pane } from './Pane.tsx';
import { Seam } from './Seam.tsx';
import { Smoke } from './Smoke.tsx';
import { Spinner } from './Spinner.tsx';
import { isLeaving } from './Held.tsx';
import { backHref, boardPlace, useBackToBoard } from './back.ts';
import { pageEscape, plainClick } from './keys.ts';
import { bezier, useFeel } from './motion.ts';
import { menuEntries, menuPlace, type MenuEntry, type MenuPage } from './menu.ts';
import { useCue } from './useCue.ts';
import { BoardButton } from '../button/BoardButton.tsx';
import './shell.css';

/** How long the corner's spinner takes to fade out, in ms (shell.css). */
const CORNER_FADE_MS = 180;
/** How long the corner's spinner must be up before it counts as seen, and so fades out rather than going at once, in ms. */
const CORNER_SEEN_MS = 100;

/** How crowded a bar of this many tabs is ('few' is an instance with five or fewer tabs; a player's eight is 'many' and an admin's nine 'most'), which the stylesheet steps the tabs' padding and spacing down on (the boards' `many` and `most`). */
function density(count: number): 'few' | 'many' | 'most' {
  return count > 8 ? 'most' : count > 5 ? 'many' : 'few';
}

/**
 * A tab, which names its own load: while it is pending it takes `data-kb-pending` and tells the bar, which draws the one Signal spinner
 * in its corner. The tab itself never changes width. The claim keeps the bar from drawing the same wait twice.
 */
function MenuTab({ tab, index, current, transition, onWait, stopped = 0 }: { readonly tab: MenuEntry; /** The tab's index in the bar's entries: the step its note sounds at. */ readonly index: number; /** Whether this is the tab the page belongs to (`menuPlace`'s entry). */ readonly current: boolean; readonly transition: Transition; readonly onWait: (key: string, on: boolean) => void; /** How many scheduled jobs have stopped, for the Admin tab alone: a mark after its words and a name that says so. */ readonly stopped?: number }) {
  const { source, pending } = usePendingControl();
  const cue = useCue();
  useEffect(() => {
    onWait(tab.key, pending);
    return () => onWait(tab.key, false);
  }, [onWait, tab.key, pending]);
  return (
    <>
      <Link to={tab.to} source={source} className="kb-glass-menu-tab kb-glass-skew" onClick={(e) => { if (plainClick(e)) cue('tab.major', { step: index }); }} aria-current={current ? 'page' : undefined} data-kb-pending={pending ? '' : undefined}>
        <span className="kb-glass-upright">
          {tab.label}
          {stopped > 0 && (
            <>
              <span className="kb-glass-menu-hidden">{`, ${stopped} ${stopped === 1 ? 'job' : 'jobs'} stopped`}</span>
              <span className="kb-glass-job-mark" data-kb-job-mark="" aria-hidden="true" />
            </>
          )}
        </span>
      </Link>
      {/* One element for the whole bar: it glides to the tab chosen (the layoutId), and under Off it is simply there. It sits in the item, not the skewed link, so its box is measured straight; its holder wears the link's skew, so the rule is drawn as the boards draw it, 3px along the foot of the skewed tab. */}
      {current && (
        <span className="kb-glass-menu-rule kb-glass-skew" aria-hidden="true">
          <motion.span layoutId="kb-glass-menu-underline" className="kb-glass-menu-underline" transition={transition} />
        </span>
      )}
    </>
  );
}

/** The bar makes its own set of claimed sources where no page has (a bar drawn alone); on a page, Page.tsx's serves it and the page's controls. */
export function MenuBar({ surface, plate }: { /** The page's surface: the bar takes a window of the same smoke under its pane (the page passes its own). */ readonly surface?: GlassSurface; /** The page's corner plate, whose state is the page's own; a bar drawn alone makes its own. */ readonly plate?: ReactNode } = {}) {
  return useHasClaims() ? <Bar surface={surface} plate={plate} /> : <ClaimsProvider><Bar surface={surface} plate={plate} /></ClaimsProvider>;
}

/** The plate of a bar with no page around it. */
function OwnPlate({ moving }: { readonly moving: boolean }) {
  return <CornerMeter corner={useCorner(moving)} />;
}

/** A link of the group's strip, which names its own load as a tab does (the pending mark and the corner's spinner). */
function StripLink({ group, page, index, current, onWait }: { readonly group: string; readonly page: MenuPage; /** The page's index in its strip: the step its note sounds at. */ readonly index: number; readonly current: boolean; readonly onWait: (key: string, on: boolean) => void }) {
  const { source, pending } = usePendingControl();
  const key = `${group}/${page.key}`;
  const cue = useCue();
  useEffect(() => {
    onWait(key, pending);
    return () => onWait(key, false);
  }, [onWait, key, pending]);
  return (
    <Link to={page.to} source={source} className="kb-glass-menu-strip-link kb-glass-skew" onClick={(e) => { if (plainClick(e)) cue('tab.minor', { step: index }); }} aria-current={current ? 'page' : undefined} data-kb-pending={pending ? '' : undefined}>
      <span className="kb-glass-upright">{page.label}</span>
    </Link>
  );
}

/**
 * The strip under the bar on a page of a group (`menuPlace`'s page is 0 or more): a second `nav`, named for the group, with a link to each of its pages, the
 * current one marked aria-current. It is a band of its own, a pane of the bar's kind the bar's full width with an edge between it and the tab row, and the bar's
 * seam lies under it. It is inside the bar's element, so the bar's measured height, stickiness, dimming under an overlay and pending marks cover it. `at` is where
 * the group tab's left edge stands as a share of the strip's content width: a spacer of that width starts the first link there at the boards' width, and on a
 * phone the stylesheet takes it away and the links share the width equally.
 */
function GroupStrip({ ref, group, page, at, onWait }: { readonly ref: React.Ref<HTMLDivElement>; readonly group: MenuEntry; readonly page: number; readonly at: number; readonly onWait: (key: string, on: boolean) => void }) {
  return (
    <Pane as="nav" kind="bar" cut="none" className="kb-glass-menu-strip" aria-label={group.label}>
      <div ref={ref} className="kb-glass-menu-strip-row">
        <span className="kb-glass-menu-strip-pad" aria-hidden="true" style={{ flexBasis: `${at * 100}%` }} />
        {group.pages.map((p, i) => <StripLink key={p.key} group={group.key} page={p} index={i} current={i === page} onWait={onWait} />)}
      </div>
    </Pane>
  );
}

/** The Admin tab, which reads the jobs for its mark: only an admin's bar mounts it, so no other bar asks for them. */
function AdminTab(props: { readonly tab: MenuEntry; readonly index: number; readonly current: boolean; readonly transition: Transition; readonly onWait: (key: string, on: boolean) => void }) {
  const health = useJobHealth();
  return <MenuTab {...props} stopped={health === null ? 0 : stoppedJobs(health).length} />;
}

function Bar({ surface, plate }: { readonly surface?: GlassSurface; readonly plate?: ReactNode }) {
  const { api, ui } = useKayfa();
  const feel = useFeel(ui.glass.motion);
  const { session } = usePlayer();
  /* Boot's answer where the first load read it; a read only where there is none. */
  const admin = useIsAdmin(api, session.signedIn);
  const { path } = useLocation();
  const backControl = usePendingControl();
  const back = useBackToBoard(backControl.source);
  /* A load out that no control here or on the page draws (a Back or Forward, a `navigate` with no source) is drawn at the bar's end. */
  const { pending } = useNavigation();
  /* A load out when Esc is pressed is the router's to stop (router.tsx); this Esc does not start another. */
  const loadOut = useRef(false);
  /* A silent re-read is no move, so it is never drawn. */
  const moving = pending !== null && !pending.silent;
  loadOut.current = moving;
  const waitAtEnd = useUnclaimed(moving ? pending.source : undefined);
  const lit = waitsLit();
  /* The tabs and strip links that are waiting on their load, by key: Back, the tabs and a load no control claims share the corner's one spinner. */
  const [waiting, setWaiting] = useState<ReadonlySet<string>>(() => new Set());
  const onWait = useCallback((key: string, on: boolean) => {
    setWaiting((was) => {
      if (was.has(key) === on) return was;
      const next = new Set(was);
      if (on) next.add(key); else next.delete(key);
      return next;
    });
  }, []);
  const cornerOn = backControl.pending || waiting.size > 0 || waitAtEnd;
  /* The spinner fades out as well as in, so it is kept drawn for the fade once it has been up long enough to be seen; a wait that came and went within a beat
     (a read-ahead load answering at once) leaves nothing behind it. Under Off or reduced motion it goes with the wait. */
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (cornerOn) {
      const t = setTimeout(() => setSeen(true), CORNER_SEEN_MS);
      return () => clearTimeout(t);
    }
    if (!seen) return undefined;
    if (!feel || motionReduced()) { setSeen(false); return undefined; }
    const t = setTimeout(() => setSeen(false), CORNER_FADE_MS);
    return () => clearTimeout(t);
  }, [cornerOn, feel, seen]);
  const list = useRef<HTMLUListElement>(null);
  const transition: Transition = feel ? (feel.spring ? { type: 'spring', stiffness: feel.spring.stiffness, damping: feel.spring.damping } : { duration: feel.screen / 1000, ease: bezier(feel.ease) }) : { duration: 0 };
  const entries = useMemo(() => menuEntries({ market: ui.copy.marketName, vending: ui.copy.shopName, trading: ui.copy.tradingPostName }, admin), [ui.copy, admin]);
  const place = menuPlace(entries, path);
  const group = place.page >= 0 ? entries[place.entry]! : null;
  const groupStrip = useRef<HTMLDivElement>(null);
  /* Where the group tab's left edge stands along the strip, as a share of its width (measured with the seam's hot spot, below). */
  const [stripAt, setStripAt] = useState(0);

  const [fade, setFade] = useState<'none' | 'start' | 'end' | 'both'>('none');
  const bar = useRef<HTMLElement>(null);
  /* Where the seam's hot spot rests along the bar's width: under the current tab's middle (Back's, where no tab is current), measured as the tabs move. */
  const [hot, setHot] = useState(0.5);

  /* The bar stays at the top of the window while the page scrolls under it, so what the page scrolls to (a focused control, a link's target) stands clear of its foot. */
  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    const root = document.documentElement;
    const measure = () => root.style.setProperty('--kb-glass-menu-height', `${Math.round(el.getBoundingClientRect().height)}px`);
    measure();
    const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    watch?.observe(el);
    return () => { watch?.disconnect(); root.style.removeProperty('--kb-glass-menu-height'); };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!pageEscape(e) || loadOut.current || isLeaving(bar.current)) return;
      e.preventDefault();
      back();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [back]);

  /*
   * The current tab is scrolled into view as the page opens, and again whenever the tab changes size while the page settles (the
   * display face loading, the text size taking hold): a position worked out against the first sizes is past the window's edge at
   * the last, at large text. The strip is left alone from the first touch, wheel or key the reader gives it.
   *
   * The strip alone moves, by the least that brings the tab whole into it. `scrollIntoView` would move the window as well: the bar is stuck at the
   * window's top, inside the scroll padding its own height sets (shell.css), so the browser takes the tab for hidden and scrolls the page up (#2922).
   */
  useEffect(() => {
    const current = list.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!current) return;
    const strip = list.current!;
    const show = (behavior: ScrollBehavior) => {
      const tab = current.getBoundingClientRect();
      const box = strip.getBoundingClientRect();
      const start = tab.left - box.left;
      const end = tab.right - box.right;
      /* Whole in the strip, or wider than it and over both its edges: there is nothing to bring in. */
      if ((start >= 0 && end <= 0) || (start <= 0 && end >= 0)) return;
      strip.scrollTo?.({ left: strip.scrollLeft + (Math.abs(start) < Math.abs(end) ? start : end), behavior });
    };
    show(motionReduced() ? 'auto' : 'smooth');
    const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(() => show('auto')) : null;
    watch?.observe(current);
    watch?.observe(strip);
    const stop = () => watch?.disconnect();
    for (const e of ['pointerdown', 'wheel', 'keydown']) strip.addEventListener(e, stop, { once: true });
    return () => {
      stop();
      for (const e of ['pointerdown', 'wheel', 'keydown']) strip.removeEventListener(e, stop);
    };
  }, [path, session.signedIn, admin]);

  /*
   * The seam's hot spot rests under the current tab's middle. It is measured as the page opens and again when the tabs scroll or the window
   * resizes, and when a tab or the strip changes size (the display face loading, the text size taking hold).
   */
  useLayoutEffect(() => {
    const nav = bar.current;
    const strip = list.current;
    if (!nav) return;
    const measure = () => {
      const whole = nav.getBoundingClientRect();
      const at = strip?.querySelector<HTMLElement>('[aria-current="page"]') ?? nav.querySelector<HTMLElement>('.kb-glass-menu-back');
      if (!at || whole.width <= 0) return;
      const r = at.getBoundingClientRect();
      const next = Math.min(Math.max(((r.left + r.right) / 2 - whole.left) / whole.width, 0), 1);
      setHot((was) => (Math.abs(was - next) < 0.0005 ? was : next));
      /* The group tab's left edge along the strip, as a share of the strip's width: its item's, which is not skewed, so the edge is the tab's own. */
      const under = groupStrip.current;
      const tab = strip?.querySelector<HTMLElement>('[aria-current="page"]')?.closest('li');
      if (!under || !tab) return;
      /* The row's content starts at its spacer: the rest of its width is the ring room, the same on both sides. */
      const box = under.getBoundingClientRect();
      const start = under.firstElementChild?.getBoundingClientRect().left ?? box.left;
      const content = box.width - 2 * (start - box.left);
      if (content <= 0) return;
      const edge = Math.min(Math.max((tab.getBoundingClientRect().left - start) / content, 0), 1);
      setStripAt((was) => (Math.abs(was - edge) < 0.0005 ? was : edge));
    };
    measure();
    let frame: number | null = null;
    const soon = () => { if (frame === null) frame = requestAnimationFrame(() => { frame = null; measure(); }); };
    strip?.addEventListener('scroll', soon, { passive: true });
    window.addEventListener('resize', soon);
    const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(soon) : null;
    watch?.observe(nav);
    if (groupStrip.current) watch?.observe(groupStrip.current);
    if (strip) for (const t of Array.from(strip.children)) watch?.observe(t);
    return () => {
      if (frame !== null) cancelAnimationFrame(frame);
      strip?.removeEventListener('scroll', soon);
      window.removeEventListener('resize', soon);
      watch?.disconnect();
    };
  }, [path, session.signedIn, admin]);

  /* Where the tabs still do not fit, the row scrolls sideways and fades at the edge where more wait. */
  useEffect(() => {
    const strip = list.current;
    if (!strip) return;
    const measure = () => {
      const more = strip.scrollWidth - strip.clientWidth > 1;
      const before = more && strip.scrollLeft > 1;
      const after = more && strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 1;
      setFade(before && after ? 'both' : before ? 'start' : after ? 'end' : 'none');
    };
    measure();
    let live = true;
    let frame: number | null = null;
    const soon = () => { if (frame === null) frame = requestAnimationFrame(() => { frame = null; if (live) measure(); }); };
    strip.addEventListener('scroll', soon, { passive: true });
    const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(soon) : null;
    watch?.observe(strip);
    /* The tabs widen as the display face loads while the strip's own width stays put. */
    for (const t of Array.from(strip.children)) watch?.observe(t);
    void document.fonts?.ready.then(() => { if (live) measure(); });
    return () => {
      live = false;
      if (frame !== null) cancelAnimationFrame(frame);
      strip.removeEventListener('scroll', soon);
      watch?.disconnect();
    };
  }, [session.signedIn, admin]);

  /* Named apart so that the plate can stand in a box of Back's own row: on the Phone board's layout that row is what it is as tall as. */
  const backLink = (
    <Link
      to={backHref(boardPlace())}
      early={false}
      source={backControl.source}
      data-kb-pending={backControl.pending ? '' : undefined}
      className="kb-glass-menu-back"
      data-kb-face="board"
      aria-keyshortcuts="Escape"
      onClick={(e) => { if (!plainClick(e)) return; e.preventDefault(); back(); }}
    >
      <BoardButton as="span" glyph="boards">
        <span className="kb-glass-menu-arrow" aria-hidden="true" data-kb-key="‹" />
        <span className="kb-glass-menu-key" aria-hidden="true" data-kb-key="ESC" />
        Back to the board
      </BoardButton>
    </Link>
  );

  return (
    <Pane as="nav" ref={bar} kind="bar" cut="none" className="kb-glass-menu" aria-label="Menu">
      {surface !== undefined && <Smoke surface={surface} loop />}
      <div className="kb-glass-menu-top">
        <div className="kb-glass-menu-row">
          {lit ? <div className="kb-glass-menu-head">{backLink}{plate ?? <OwnPlate moving={moving} />}</div> : backLink}
          {session.signedIn && (
            <ul ref={list} className="kb-glass-menu-list" data-kb-tabs={density(entries.length)} data-kb-fade={fade}>
              {entries.map((t, i) => (
                <li key={t.key}>{t.key === 'admin' ? <AdminTab tab={t} index={i} current={i === place.entry} transition={transition} onWait={onWait} /> : <MenuTab tab={t} index={i} current={i === place.entry} transition={transition} onWait={onWait} />}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
      {session.signedIn && group && <GroupStrip ref={groupStrip} group={group} page={place.page} at={stripAt} onWait={onWait} />}
      {!lit && (cornerOn || seen) && <span className="kb-glass-menu-corner" data-kb-old="" aria-hidden="true" data-kb-on={cornerOn ? '' : undefined}><Spinner /></span>}
      <Seam points="0,5 10000,5" hot={hot} className="kb-glass-menu-seam" />
    </Pane>
  );
}
