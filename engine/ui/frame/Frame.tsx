/**
 * The frame every board page sits in: the board's own banner, the page, and the Game HUD docked at
 * the bottom (the glass plan, section 7, boards 01 and 02). The forum is the game screen and the
 * HUD is its status bar; the glass's pages (My characters, Settings and the rest) are not in the
 * frame but in the glass's own page shell (engine/ui/glass/Page.tsx), reached from the HUD's Menu.
 *
 * The banner is the instance's name, and under it, a row of its own as the Main board draws it, the
 * board's navigation: Index and the boards, and Sign in when signed out. It holds no Sign out (that
 * is Settings › Account's) and none of the glass's pages. On a phone its links fold behind the
 * banner's button that reads Boards, so it is never confused with the HUD's Menu. Its Sign in leads
 * into the glass; the board's place for Back is kept by that move, as by every move into the glass
 * (keepBoardPlace, engine/ui/glass/back.ts), not by the link.
 *
 * The page ends in the footer (the credit with its Source and License & credits links, the theme's art's credit, and the instance's badges). The frame also holds what playing a card is (engine/ui/cards/play.tsx): which card is armed, whether the
 * hand is open and for which post, and the play form, so the HUD's hand and every post's own buttons read
 * one state. It also holds the page's one tip (engine/ui/tips/Tips.tsx), above the HUD and the page both so a spotlight can cut out either.
 */
import { useIsPresent } from 'motion/react';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { signInHref } from '../account/next.ts';
import { useMotionReduced, useThemeKey } from '../appearance.ts';
import { useBoot } from '../boot.tsx';
import { useKayfa } from '../context.tsx';
import type { BoardSummary } from '../data/api.ts';
import { usePlayer } from '../player.tsx';
import { Icon, type IconName } from '../board/Icons.tsx';
import { Link, searchOf, useLocation, useNavigate, useNavigation } from '../router.tsx';
import { Wobble } from '../bbcode/Wobble.tsx';
import { PlayProvider } from '../cards/play.tsx';
import { WordsPage } from '../data/once-page.tsx';
import { BannerSearch } from '../search/BannerSearch.tsx';
import { TipsProvider, useTipsStore } from '../tips/Tips.tsx';
import { restoringOn } from '../glass/back.ts';
import { BannerToy } from './BannerToy.tsx';
import { Desktop } from './Desktop.tsx';
import { Zoom, awayFrom, noteBar } from './Zoom.tsx';
import { Hud } from './Hud.tsx';
import { GlassHostCtx } from './glass-host.ts';
import { OpenThreadProvider } from '../thread/open.tsx';
import { Toolbar } from './Toolbar.tsx';
import { WindowScrollbar } from './WindowScrollbar.tsx';
import { documentSource } from './scroll-source.ts';
import { TitleBar } from './TitleBar.tsx';
import { useFullScreen } from './fullscreen.ts';
import { WindowCtx, useWindow, useWindowStore } from './window.tsx';
import { isAway } from './window-state.ts';
import { useWindowActive } from './window-active.ts';
import { useShownTitle } from '../title.ts';
import './frame.css';
import './scrollbar.css';
import { BoardButton } from '../button/BoardButton.tsx';

/**
 * The site's name, one `<span>` per word with the spaces between kept as text, so the link's accessible name is the name as written
 * and a theme can color and weight every second word (frame.css, .kb-logo-word:nth-child(even)).
 */
function logoWords(name: string): ReactNode[] {
  return name.split(/(\s+)/u).map((part, i) => (part.trim() === '' ? part : <span key={i} className="kb-logo-word" data-kb-text={part}>{part}</span>));
}

/**
 * The tips are held while the window is away (tips/store.ts, `hold`): a spotlight measures its target as the page moves, and a target in a page
 * that is not laid out is a zero box at the screen's corner. A tip cannot be showing as the window goes away (its modal makes the title bar
 * inert), so the hold stops only one decided while away, which waits for the next load as one under any hold does. Let go when the window is back.
 */
function HoldTipsWhileAway() {
  const tips = useTipsStore();
  const away = isAway(useWindow().state);
  useLayoutEffect(() => {
    tips.hold('window', away);
    return () => tips.hold('window', false);
  }, [tips, away]);
  return null;
}

export function Frame({ children }: { readonly children: ReactNode }) {
  const { api, ui } = useKayfa();
  const { session } = usePlayer();
  const boot = useBoot();
  const [open, setOpen] = useState(false);
  /* The frame's own element, for glass a screen must draw outside the jolted parts (glass-host.ts). */
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [boards, setBoards] = useState<readonly BoardSummary[]>([]);
  const navId = useId();
  const theme = useThemeKey();
  /* A test's partial instance may offer no themes; a page always has its house theme. */
  const art = ui.themes?.find((t) => t.key === theme)?.banner;
  /* The theme's toy, if it has one, while motion is not reduced; the banner is marked once it has loaded (BannerToy). */
  const reduced = useMotionReduced();
  const toy = reduced ? undefined : ui.themes?.find((t) => t.key === theme)?.toy;
  const [toyReady, setToyReady] = useState(false);
  const { pending } = useNavigation();
  /*
   * A move to another page reads as one: the page starts at its top and focus is on it, so a
   * keyboard and a screen reader begin there, as after a load. An address with a fragment is the
   * page's to scroll to (a permalink), and a change of query alone is the same page.
   */
  const { path, query, hash, popped, state: landed } = useLocation();
  const win = useWindowStore();
  const { state: windowState, send } = win;
  const navigate = useNavigate();
  const main = useRef<HTMLElement>(null);
  const first = useRef(true);
  useEffect(() => {
    /*
     * The frame's first page: a move from the glass to a board mounts the frame afresh (web/src/App.tsx, Shell), with the window still scrolled
     * where the glass was, so the board starts at its top too (#1838). On the document's own first page the window is at its top already and
     * nothing moves, and focus stays where the load or the crossing leaves it. A kept place that Back is bringing back on this page
     * (glass/back.ts, restoreScroll) is left to it, so the board is never shown at its top on the way.
     */
    if (first.current) { first.current = false; if (!hash && !popped && globalThis.scrollY > 0 && !restoringOn(path)) globalThis.scrollTo?.(0, 0); return; }
    if (!hash && !popped) globalThis.scrollTo?.(0, 0);
    /*
     * A screen that came with the move may have put focus where it means it (a spun thread's ORIGIN box). A screen's effects run before this
     * one, since the new page now commits with the new address; focus already inside the page is left where the screen put it.
     */
    const there = document.activeElement;
    if (there && there !== main.current && main.current?.contains(there)) return;
    main.current?.focus({ preventScroll: true });
  }, [path]);

  /*
   * The window's state follows the moves (window-state.ts): every landed move after the first page sends `moved`, and it closes the window exactly
   * when it is the move Close made (its entry's state is `{ closes: true }`) and not a Back or Forward onto that entry. A query's change counts as a
   * move too, so Close from an Index with a query lands. It is told when the move lands, so a move a guard holds closes nothing.
   */
  const movedFirst = useRef(true);
  const movedWhileAway = useRef(false);
  const addressKey = `${path}?${query.toString()}`;
  /*
   * A layout effect: the router puts a Back's scroll back in a layout effect of its own, which runs after this child's, and the window must be open
   * (the root's attribute gone, which `send` does at once) and the page laid out by then, or the browser clamps that scroll to the top.
   */
  useLayoutEffect(() => {
    if (movedFirst.current) { movedFirst.current = false; return; }
    const closes = !popped && typeof landed === 'object' && landed !== null && Object.keys(landed).length === 1 && (landed as { closes?: unknown }).closes === true;
    if (windowState !== 'open') movedWhileAway.current = true;
    send({ type: 'moved', closes });
  }, [addressKey]);

  /*
   * A frame held for the glass's exit (web/src/App.tsx, Leaving) and then present again is the same element, not a fresh frame, and the router it
   * read while held is the one it reads now, so no move reaches it: the window it was left in would stay away over a board the player came back to.
   * A return from the glass shows the window open, as a fresh mount does.
   */
  const present = useIsPresent();
  const wasPresent = useRef(present);
  useLayoutEffect(() => {
    const was = wasPresent.current;
    wasPresent.current = present;
    if (present && !was) { movedWhileAway.current = true; send({ type: 'open' }); }
  }, [present]);

  /* The caption button last pressed, which the window's return puts focus back on; the scroll the window had when it was minimized. */
  const lastCaption = useRef<'Minimize' | 'Close'>('Minimize');
  const keptScroll = useRef(0);
  const wasWindow = useRef(windowState);
  /*
   * The return from minimized with no move between puts the scroll back before paint, after the page is laid out again (window.tsx sets the root's
   * attribute in a layout effect declared earlier, so it is gone by now). A return by a move is the move's to scroll, and a closed window keeps nothing.
   */
  useLayoutEffect(() => {
    const was = wasWindow.current;
    wasWindow.current = windowState;
    if (was === 'open' && windowState !== 'open') movedWhileAway.current = false;
    if (windowState === 'open' && was === 'minimized' && !movedWhileAway.current) globalThis.scrollTo?.(0, keptScroll.current);
  }, [windowState]);
  /* Back from the item or the icon, focus returns to the caption button that was pressed; a move's own focus (the page) and a card's (the hand) are left. */
  const returned = useRef(windowState);
  useEffect(() => {
    const was = returned.current;
    returned.current = windowState;
    if (windowState !== 'open' || was === 'open') return;
    const moved = movedWhileAway.current;
    movedWhileAway.current = false;
    if (moved || (document.activeElement && document.activeElement !== document.body)) return;
    document.querySelector<HTMLElement>(`.kb-titlebar [aria-label="${lastCaption.current}"]`)?.focus({ preventScroll: true });
  }, [windowState]);
  /*
   * The title bar's box is read while the window is open, so the zoom back has where the bar will be laid out (Zoom.tsx `barPlace`); a resize reads it again.
   * Minimize takes the window away at once and the caption zooms to the item after, which the desktop lays out (Desktop.tsx); Close does not zoom.
   */
  const readBar = () => { const bar = document.querySelector('.kb-titlebar'); if (bar) noteBar(bar.getBoundingClientRect()); };
  useEffect(() => {
    if (windowState !== 'open') return;
    readBar();
    window.addEventListener('resize', readBar);
    return () => window.removeEventListener('resize', readBar);
  }, [windowState]);
  const minimize = () => {
    lastCaption.current = 'Minimize';
    keptScroll.current = globalThis.scrollY;
    const bar = document.querySelector('.kb-titlebar');
    if (bar) { const rect = bar.getBoundingClientRect(); noteBar(rect); awayFrom(rect); }
    win.send({ type: 'minimize' });
  };
  /* Close asks the router for the Index, through its guard as every move is; the window closes when the move lands. On the Index itself there is no move to wait for. */
  const close = () => {
    lastCaption.current = 'Close';
    if (path === '/' && query.toString() === '') send({ type: 'moved', closes: true });
    else navigate('/', { state: { closes: true } });
  };

  /*
   * The boards come from boot, which the first load read once for the frame and the HUD; a session that changed after boot (a sign-in on
   * this page) reads them itself until boot is read again. Signed out the banner holds Index and Sign in.
   */
  const booted = boot !== null;
  useEffect(() => {
    let live = true;
    setBoards([]);
    if (!session.signedIn || booted) return;
    void api.boards().then((b) => { if (live) setBoards(b); }, () => {});
    return () => { live = false; };
  }, [api, session.signedIn, booted]);
  const shownBoards = boot ? boot.boards : boards;

  const badges = ui.copy.badges ?? [];
  const here = searchOf(query);
  const links: readonly { readonly to: string; readonly label: string; readonly icon?: IconName }[] = [
    { to: '/', label: 'Index', icon: 'home' },
    ...shownBoards.map((b) => ({ to: `/b/${b.slug}`, label: b.name, icon: 'board' as const })),
    ...(session.signedIn ? [] : [{ to: signInHref(path, here), label: 'Sign in' }]),
  ];
  /*
   * Search (the search design, section 7, as amended by the owner): signed in, the banner's right side is the search box alone. The address
   * and its loading meter that stood above it moved to the browser toolbar fixed to the window's top (Toolbar.tsx, drawn first in the
   * frame; docs/plans/2026-12-06-browser-toolbar-design.md). The column is a fixed width (frame.css, .kb-banner-side). The boards bar ends
   * in Members and then Search. On /search the page has its own keyword field, so the box is not drawn there.
   * Signed out there is neither (a visitor reads no thread).
   */
  const onSearch = path === '/search';
  const box = session.signedIn && !onSearch;
  /* The window's title bar (TitleBar.tsx): the page's title, in front unless the window has lost focus or a modal is open. Maximize is Full Screen (it moved from the toolbar). Minimize and Close are the window's own (window.tsx): Minimize takes the page to the taskbar item and Close takes it to the desktop, at the Index; the HUD's Menu is the pause menu's, not Close's. All three are drawn signed out too. */
  const title = useShownTitle();
  const active = useWindowActive();
  const fullScreen = useFullScreen();
  /* The window's drawn scrollbar reads the document's scroll (WindowScrollbar.tsx); it is drawn only while the board is windowed. */
  const scroll = useMemo(() => documentSource(), []);

  return (
    <WindowCtx.Provider value={win}>
    <TipsProvider>
      <HoldTipsWhileAway />
      {/* The open thread is read by the play form (a board card is played in a thread on its board, defaulting to this one), which PlayProvider draws: so the thread is provided outside it. */}
      <OpenThreadProvider>
        <PlayProvider>
        <WordsPage />
        <GlassHostCtx.Provider value={host}>
        {/* The glass's haze behind the board's window, drawn only while windowed (Desktop.tsx). A sibling before the frame, so it is under the frame's own ground by tree order (frame.css). */}
        <Desktop />
        <Zoom />
        <div className="kb-frame" data-kb-loading={pending ? true : undefined}>
          {/* The window's ground (frame.css, .kb-frame-ground), first: at z -1 in the page's own stacking order, so every layer inside the frame at the same z,
              the page's landed glitter and the posts paint over it by tree order. An element, since axe cannot read a pseudo-element's background and reports every
              text over one as unreadable. It is hidden from the tree and takes no press. */}
          <div className="kb-frame-ground" aria-hidden="true" />
          <TitleBar title={title} active={active} canMaximize={fullScreen.supported} maximized={fullScreen.on} onMaximize={fullScreen.toggle} onMinimize={minimize} onClose={close} />
          <Toolbar />
          {/* Outside every jolted part, so a jolt never shakes the bar the reader holds. */}
          <WindowScrollbar source={scroll} />
          <Wobble />
          <header className="kb-banner" data-kb-jolt="" data-kb-toy={toy && toyReady ? '' : undefined}>
            {/* The name and, under it, the tagline: the masthead (frame.css, .kb-masthead). The name links home, except at home, where a link
                would go nowhere and drop the address's theme (#1569): there it is the same words as text, styled by the same class. */}
            <div className="kb-masthead">
              {path === '/'
                ? <span className="kb-logo">{logoWords(ui.copy.siteName)}</span>
                : <Link to="/" className="kb-logo">{logoWords(ui.copy.siteName)}</Link>}
              <span className="kb-tagline">{ui.copy.siteTagline}</span>
            </div>
            <div className="kb-banner-side">
              {box && <BannerSearch />}
            </div>
            {toy && <BannerToy key={theme} load={toy} onReady={setToyReady} />}
            <BoardButton glyph="boards" type="button" press="quiet" className="kb-menu-button" aria-expanded={open} aria-controls={navId} onClick={() => setOpen((o) => !o)}>
              Boards
            </BoardButton>
          </header>
          <nav id={navId} className="kb-nav" data-kb-jolt="" aria-label="Main" data-kb-open={open || undefined}>
            <ul>
              {links.map((l) => (
                <li key={l.to}><Link to={l.to} onClick={() => setOpen(false)}>{l.icon && <Icon name={l.icon} />}{l.label}</Link></li>
              ))}
              {/* One item for the two: a bar that wraps takes them down together, and Search is never left alone on a row. */}
              {session.signedIn && (
                <li className="kb-nav-end">
                  <Link to="/members" aria-current={path === '/members' ? 'page' : undefined} onClick={() => setOpen(false)}>
                    <Icon name="members" />Members
                  </Link>
                  <Link to="/search" aria-current={onSearch ? 'page' : undefined} onClick={() => setOpen(false)}>
                    <Icon name="search" />Search
                  </Link>
                </li>
              )}
            </ul>
          </nav>
          <main ref={main} className="kb-page" data-kb-jolt="" tabIndex={-1} aria-busy={pending ? true : undefined}>{children}</main>
          {/* The glass host (glass-host.ts): glass a screen draws, mounted outside every jolted part, in the tab order where the page ends. */}
          <div ref={setHost} className="kb-glass-host" />
          {/*
            * The footer ends every board page: the credit, two links (Source, where this deployment's source can be had, which AGPL section 13
            * asks of every deployment, and License & credits, the /license page), the credit for the theme's art while a theme with art is on
            * (links to the work and its license, as the license asks), and the instance's badges, which are decoration.
            */}
          <footer className="kb-footer" data-kb-jolt="">
            <p className="kb-footer-credit">
              Powered by KayfaBB
              <span className="kb-footer-links">
                <a href={ui.licensing.source}>Source</a>
                <Link to="/license">License &amp; credits</Link>
              </span>
            </p>
            {art && (
              <p className="kb-art-credit">
                Banner art: <a href={art.credit.source}>{art.credit.work}</a> by {art.credit.author}, <a href={art.credit.licenseUrl}>{art.credit.license}</a>
              </p>
            )}
            {badges.length > 0 && (
              <div className="kb-badges" aria-hidden="true">
                {badges.map(([a, b]) => <span key={`${a} ${b}`} className="kb-badge"><span>{a}</span><span>{b}</span></span>)}
              </div>
            )}
          </footer>
          {/* The glass's violet laid toward the window's edges (frame.css); it is paint, so it is out of the reading order. */}
          <div className="kb-vignette" aria-hidden="true" />
          <Hud />
          {/* Says in plain words what the title bar's Minimize and Close did, since the page they were on is no longer laid out. */}
          <div className="kb-window-status kb-visually-hidden" role="status">{windowState === 'minimized' ? 'Window minimized.' : windowState === 'closed' ? 'Window closed.' : ''}</div>
        </div>
        </GlassHostCtx.Provider>
        </PlayProvider>
      </OpenThreadProvider>
    </TipsProvider>
    </WindowCtx.Provider>
  );
}
