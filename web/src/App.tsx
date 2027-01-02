/**
 * The app: the backend, the instance, its look and words, and the screens, put together. This and
 * web/src/data/ are the only places the engine's screens and an instance meet.
 */
import { AnimatePresence, useIsPresent } from 'motion/react';
import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { failureKind, ReadFailure } from '../../engine/ui/data/api.ts';
import { barHolds, destination, playsNow, WELCOME_PATH, welcomeFirst } from '../../engine/ui/data/arrive.ts';
import { safeNext } from '../../engine/ui/account/next.ts';
import type { AlertsPage, BoardPage, Boot, ContactLink, Estimate, IndexPage, KayfaApi, MembersPage, MyCharactersPage, MyInvite, ProfilePage, QueuePage, RecordPage, ScreenSettings, SeasonPage, Session, ThreadPage, UpdatesPage } from '../../engine/ui/data/api.ts';
import { fallbackSettings } from './data/settings.ts';
import { BootProvider } from '../../engine/ui/boot.tsx';
import { EndSplash } from '../../engine/ui/frame/splash/handoff.ts';
import { CannotDisplay } from '../../engine/ui/frame/Unavailable.tsx';
import { addressPreference, applyAppearance, type AppearancePreference } from '../../engine/ui/appearance.ts';
import { setTiltPreference } from '../../engine/ui/shine/tilt.ts';
import { setSoundPreference, useVisitorStage } from '../../engine/ui/audio/sound.ts';
import { DEFAULT_PREFERENCES } from '../../engine/ui/data/api.ts';
import { cryptoChance, fromAddress, type Chance } from '../../engine/ui/chance.ts';
import { KayfaProvider } from '../../engine/ui/context.tsx';
import { BoardScreen } from '../../engine/ui/board/Board.tsx';
import { LinkHandProvider } from '../../engine/ui/account/LinkHand.tsx';
import { Claim } from '../../engine/ui/account/providers/Claim.tsx';
import { ConnectHandProvider } from '../../engine/ui/account/providers/hand.tsx';
import { BoardPaths } from '../../engine/ui/account/move-on.ts';
import { AccountGate } from '../../engine/ui/account/OpenAccount.tsx';
import { ProfileScreen } from '../../engine/ui/profile/Profile.tsx';
import { RecordScreen } from '../../engine/ui/profile/Record.tsx';
import { Frame } from '../../engine/ui/frame/Frame.tsx';
import { boardPlace, keepBoardPlace } from '../../engine/ui/glass/back.ts';
import { NavClick } from '../../engine/ui/frame/NavClick.tsx';
import { Leaving, useRest } from '../../engine/ui/glass/Held.tsx';
import { crossingPinned, useFeel, type PinnedExit } from '../../engine/ui/glass/motion.ts';
import { hudTabRect } from '../../engine/ui/frame/hud-tab.ts';
import { applyGlass, installGlassFonts } from '../../engine/ui/glass/index.ts';
import { HazeLoop } from '../../engine/ui/glass/haze-motion-react.tsx';
import { Reading } from '../../engine/ui/glass/Reading.tsx';
import { Page as GlassPage } from '../../engine/ui/glass/Page.tsx';
import { IndexScreen } from '../../engine/ui/index/Index.tsx';
import { PlayerProvider, usePlayer, type Arrival, type Arrive, type PlayerInitial } from '../../engine/ui/player.tsx';
import { seasonAt } from '../../engine/ui/season/Season.tsx';
import { Captions } from '../../engine/ui/audio/Captions.tsx';
import { SendToWelcome } from '../../engine/ui/welcome/Welcome.tsx';
import { SettlementOnLoad } from '../../engine/ui/log/Settlement.tsx';
import { LOAD_LIMIT_MS, match, RouterProvider, useArrivalRouter, useLocation, useNavigate, useRouterAccount, useRouterInternals, type Failure, type Prepared } from '../../engine/ui/router.tsx';
import { effectCards } from '../../engine/ui/cards/plays.ts';
import { boardKey, loadBoard, loadIndex, loadMembers, loadProfile, loadRecord, loadSearch, loadThread, recordKey, searchKey, membersKey, threadKey, type LoadEnv, type ScreenDoc, type SearchDoc } from '../../engine/ui/screen-docs.ts';
import { MembersScreen } from '../../engine/ui/members/Members.tsx';
import { SearchScreen } from '../../engine/ui/search/SearchScreen.tsx';
import { Routes, type DisplayFailure, type Failures, type Route } from '../../engine/ui/routes.tsx';
import { ESTIMATE_WAIT_MS, lazyScreen, withPreload } from '../../engine/ui/glass-docs.ts';
import { glassRoutes, type GlassScreens } from '../../engine/ui/glass-routes.tsx';
import { GlassCannotDisplay, GlassCannotFind } from '../../engine/ui/glass/Unavailable.tsx';
import { ThreadScreen } from '../../engine/ui/thread/Thread.tsx';
import { instance } from '../../instances/divided-world/index.ts';
import { instanceUi } from '../../instances/divided-world/ui/index.ts';
import { GLASS, isGlass } from './glass-paths.ts';

/*
 * The glass screens, the admin queue and the vending machine load on first use, so the board's first script is the board's
 * (the forum-load plan, Task 15). Each is made with `lazyScreen`: the lazy component, and `preload`, which a glass route's loader awaits
 * beside its document (the glass-load plan, Task 11), so a route that has landed never draws a Suspense fallback. The fallback below is
 * only the net under that: on a glass page the reading meter inside its own `main`, on a board page an empty block marked aria-busy.
 */
const screens: GlassScreens = {
  signIn: lazyScreen(() => import('../../engine/ui/account/Application.tsx').then((m) => ({ default: m.AccountDoor }))),
  characters: lazyScreen(() => import('../../engine/ui/characters/Characters.tsx').then((m) => ({ default: m.Characters }))),
  newCharacter: lazyScreen(() => import('../../engine/ui/characters/NewCharacter.tsx').then((m) => ({ default: m.NewCharacter }))),
  profileEdit: lazyScreen(() => import('../../engine/ui/profile-edit/ProfileEdit.tsx').then((m) => ({ default: m.ProfileEdit }))),
  connect: lazyScreen(() => import('../../engine/ui/account/Connect.tsx').then((m) => ({ default: m.ConnectScreen }))),
  settings: lazyScreen(() => import('../../engine/ui/account/Settings.tsx').then((m) => ({ default: m.SettingsScreen }))),
  season: lazyScreen(() => import('../../engine/ui/season/Season.tsx').then((m) => ({ default: m.SeasonScreen }))),
  vending: lazyScreen(() => import('../../engine/ui/vending/Vending.tsx').then((m) => ({ default: m.Vending }))),
  trading: lazyScreen(() => import('../../engine/ui/trading/TradingPost.tsx').then((m) => ({ default: m.TradingScreen }))),
  pound: lazyScreen(() => import('../../engine/ui/pound/PoundPage.tsx').then((m) => ({ default: m.PoundScreen }))),
  alerts: lazyScreen(() => import('../../engine/ui/alerts/Alerts.tsx').then((m) => ({ default: m.AlertsScreen }))),
  updates: lazyScreen(() => import('../../engine/ui/updates/Updates.tsx').then((m) => ({ default: m.UpdatesScreen }))),
  guide: withPreload(lazyScreen(() => import('../../engine/ui/guide/Guide.tsx').then((m) => ({ default: m.Guide }))), instanceUi.guide.preload),
  cards: lazyScreen(() => import('../../engine/ui/guide/CardBrowser.tsx').then((m) => ({ default: m.CardBrowser }))),
  contact: lazyScreen(() => import('../../engine/ui/contact/Contact.tsx').then((m) => ({ default: m.ContactScreen }))),
  conduct: lazyScreen(() => import('../../engine/ui/conduct/Conduct.tsx').then((m) => ({ default: m.ConductScreen }))),
  license: lazyScreen(() => import('../../engine/ui/license/License.tsx').then((m) => ({ default: m.LicenseScreen }))),
  welcome: withPreload(lazyScreen(() => import('../../engine/ui/welcome/Welcome.tsx').then((m) => ({ default: m.WelcomeScreen }))), instanceUi.guide.preload),
  queue: lazyScreen(() => import('../../engine/ui/admin/Queue.tsx').then((m) => ({ default: m.QueueScreen }))),
  reports: lazyScreen(() => import('../../engine/ui/admin/Reports.tsx').then((m) => ({ default: m.ReportsScreen }))),
  machine: lazyScreen(() => import('../../engine/ui/admin/Machine.tsx').then((m) => ({ default: m.MachineScreen }))),
  trophies: lazyScreen(() => import('../../engine/ui/admin/Trophies.tsx').then((m) => ({ default: m.TrophiesScreen }))),
  jobs: lazyScreen(() => import('../../engine/ui/admin/Jobs.tsx').then((m) => ({ default: m.JobsScreen }))),
  links: lazyScreen(() => import('../../engine/ui/admin/Links.tsx').then((m) => ({ default: m.LinksScreen }))),
  trades: lazyScreen(() => import('../../engine/ui/admin/Trades.tsx').then((m) => ({ default: m.TradesScreen }))),
  wardrobe: lazyScreen(() => import('../../engine/ui/wardrobe/Wardrobe.tsx').then((m) => ({ default: m.Wardrobe }))),
  log: lazyScreen(() => import('../../engine/ui/log/Log.tsx').then((m) => ({ default: m.LogScreen }))),
  settlement: lazyScreen(() => import('../../engine/ui/log/Settlement.tsx').then((m) => ({ default: m.SettlementScreen }))),
};

/**
 * The routes. The board-world routes load their screen's whole document before they move (the forum-load plan, Task 13), and the glass routes
 * (engine/ui/glass-routes.tsx, one table for the app and the tests) do too, each awaiting its screen's chunk beside its document; signed out, a
 * document loader answers a marker with no request. `env` is what a loader needs of the app, read when it runs.
 */
function routesFor(env: LoadEnv): readonly Route[] {
  return [
    { path: '/', load: () => loadIndex(env), render: (_, doc) => <IndexScreen doc={doc as ScreenDoc<IndexPage>} /> },
    {
      path: '/b/:slug', load: ({ params, query }) => loadBoard(env, params.slug!, query), key: (params, query) => boardKey(params.slug!, query),
      render: ({ slug }, doc) => <BoardScreen slug={slug!} doc={doc as ScreenDoc<BoardPage>} />,
    },
    ...glassRoutes(env, screens),
    /* The member list is a board page: its address holds the order and the page. */
    { path: '/members', load: ({ query }) => loadMembers(env, query), key: (_, query) => membersKey(query), render: (_, doc) => <MembersScreen doc={doc as ScreenDoc<MembersPage>} /> },
    /* Search is a board page like the board's: its document (the results of the address) loads before the move, and the form's fields are the address's. */
    { path: '/search', load: ({ query }) => loadSearch(env, query), key: (_, query) => searchKey(query), render: (_, doc) => <SearchScreen doc={doc as ScreenDoc<SearchDoc>} /> },
    /* The standings and the rankings are the season page's Rankings tab (the alerts design, section 7); `?page=` goes with them. */
    { path: '/standings', render: () => <MovedToRankings /> },
    { path: '/rankings', render: () => <MovedToRankings /> },
    { path: '/c/:id', load: ({ params }) => loadProfile(env, params.id!), render: ({ id }, doc) => <ProfileScreen id={id!} doc={doc as ScreenDoc<ProfilePage>} /> },
    {
      path: '/c/:id/record', load: ({ params, query }) => loadRecord(env, params.id!, query), key: (params, query) => recordKey(params.id!, query),
      render: ({ id }, doc) => <RecordScreen id={id!} doc={doc as ScreenDoc<RecordPage>} />,
    },
    /* Invites live in Settings › Account (the glass build's Task 2.4); the old address opens it, so a link to it still works. */
    { path: '/invites', render: () => <Moved to={INVITES} /> },
    { path: '/t/:thread', load: ({ params, query, hash }) => loadThread(env, params.thread!, query, hash), key: (params) => threadKey(params.thread!), render: ({ thread }, doc) => <ThreadScreen thread={thread!} doc={doc as ScreenDoc<ThreadPage>} /> },
  ];
}

/** What a glass page shows for a load that failed or an address that is not there: the glass's own plain screens, not the board's. */
const GLASS_FAILURES: Failures = {
  display: ({ kind, onRetry }) => <GlassCannotDisplay kind={kind} onRetry={onRetry} />,
  find: () => <GlassCannotFind />,
};

/** The glass pages drawn with no menu bar: the settlement's summary, a screen of results whose ways out are its own. */
export const NO_MENU: ReadonlySet<string> = new Set(['/log/settlement']);

/** Every move into the glass keeps the board's place for Back, and every move out forgets it (engine/ui/glass/back.ts). */
const keepPlace = keepBoardPlace(isGlass);

/** Where Settings › Account is, which `/invites` now opens. */
const INVITES = '/settings?section=account';

/** An address that moved: it opens the new one in its place, so Back does not return to it. */
function Moved({ to }: { readonly to: string }) {
  const navigate = useNavigate();
  useEffect(() => { navigate(to, { replace: true }); }, [navigate, to]);
  return null;
}

/** `/rankings` and `/standings`: the season page's Rankings tab, keeping the page asked for. */
function MovedToRankings() {
  const { query } = useLocation();
  const page = Number.parseInt(query.get('page') ?? '', 10);
  return <Moved to={seasonAt('rankings', Number.isFinite(page) ? page : undefined)} />;
}

/**
 * Which look a page wears, and whether this device remembers it: the one place that says, for the first load and for `Appearance`.
 * Signed in, the account's, by its own boot (the device's until that is in hand); the address names nothing. Signed out, the look the
 * address names (`?theme=` and `?mode=`, `addressPreference`), worn for this load only and never remembered
 * (docs/plans/2026-12-11-address-theme-design.md section 1), else the device's. A glass page whose own address names no look wears the
 * look of the board place its Back to the board returns to, so Back's face, the active theme's board button, shows the page the visitor
 * will land on (#1858).
 */
export function lookFor(session: Session, boot: Boot | null, path: string, query: string): { readonly pref: AppearancePreference; readonly remember: boolean } {
  if (session.account) return { pref: boot?.account === session.account ? boot.preferences : DEVICE, remember: true };
  const named = addressPreference(lookSearch(path, query));
  return named ? { pref: named, remember: false } : { pref: DEVICE, remember: true };
}
const DEVICE: AppearancePreference = { theme: 'system', motion: 'system' };

/** Puts a look on the page: its theme and motion, and the glass's smoke, contrast and text size (engine/ui/appearance.ts). */
function wearLook({ pref, remember }: ReturnType<typeof lookFor>): void {
  applyAppearance(document, pref, instanceUi.themes, instanceUi.glass, { remember });
}

/**
 * The page's look (`lookFor`), its tilt and its sounds, as they change: one look for each change, before paint, so with boot in hand the
 * device's is never put on first. A signed-in account whose boot is not in hand wears the device's while its preferences are read. It
 * follows the address as the router moves (Back and Forward too) only while signed out.
 */
function Appearance({ api, boot }: { readonly api: KayfaApi; readonly boot: Boot | null }) {
  const { session } = usePlayer();
  /* Signed out, every page holds the buses at the visitor's switch, the one the front door's button shows: the glass's cues sound on Sign in and Register, and on the way back to the door. */
  useVisitorStage(!session.account);
  const { path, query } = useLocation();
  /*
   * The address matters only while signed out: signed in it is a constant, so a move between addresses does not re-run the effect (no flicker
   * of the look). It is read once per address, because Back to the board forgets the kept place before it moves: read again on a render in
   * between, the glass page would wear the device's look for a moment before the board's.
   */
  const at = session.account ? '' : path;
  const own = session.account ? '' : query.toString();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const look = useMemo(() => lookFor(session, boot, at, own), [session.account, boot, at, own]);
  /* By its value, so a move between two addresses of one look applies nothing. */
  const asked = JSON.stringify(look);
  useLayoutEffect(() => {
    wearLook(look);
    /* Boot's preferences are this account's; without them nothing of the last account's stands for this one. */
    const mine = session.account && boot ? boot.preferences : null;
    setTiltPreference(mine ? mine.tilt : 'off');
    setSoundPreference(mine ?? DEFAULT_PREFERENCES);
    /* A session that changed after boot is read again until boot is. */
    if (!session.account || boot) return;
    let live = true;
    void api.preferences().then((p) => { if (live) { wearLook({ pref: p, remember: true }); setTiltPreference(p.tilt); setSoundPreference(p); } }, () => { /* keep the device's choice */ });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, session.account, boot, asked]);
  return null;
}

/**
 * The search a signed-out page takes its look from: its own, unless it is a glass page whose own names no look, which takes
 * the search of the board place Back to the board returns to (the router keeps that place before the glass page draws), or
 * none where no place is kept and Back goes to the index.
 */
function lookSearch(path: string, own: string): string {
  if (!isGlass(path) || addressPreference(own)) return own;
  const href = boardPlace()?.href ?? '/';
  const at = href.indexOf('?');
  return at < 0 ? '' : href.slice(at + 1);
}

/** Draws its children only while the tree it is in is present: a world that is leaving (held for its exit) keeps its screen but stops acting. */
function WhilePresent({ children }: { readonly children: ReactNode }) {
  return useIsPresent() ? <>{children}</> : null;
}

/**
 * A glass page in the glass's shell, every other page in the board's frame. A move between a glass
 * route and a board route swaps one shell for the other, so the screen inside remounts: that is on
 * purpose, since the two are different places (the glass is entered and left, not scrolled into),
 * and each shell starts its own page at its top with focus on its main. A move within one shell
 * keeps it mounted and only the routed screen changes.
 */
function Shell({ routes }: { readonly routes: readonly Route[] }) {
  const { path } = useLocation();
  const { session, sessionKnown, barred } = usePlayer();
  /* The locked screen, which takes every page's place (AccountGate), is lettered for the glass: at a board's address too it stands on the glass, as at /sign-in, since its words cannot be read on a light board. */
  const surface = isGlass(path) ? GLASS[path] : barred ? GLASS['/sign-in'] : undefined;
  /*
   * The routed screen is the signed-in account's: when the session changes under it (another tab
   * signed someone else in, on a device two players share), it starts afresh in the same render, so
   * nothing the last account typed, chose or was told is drawn for the next. The first reading of the
   * session on a load is no change of account: the screen mounted while it was unknown is kept, and
   * asks for nothing twice.
   */
  const [mountedFor, setMountedFor] = useState<{ readonly known: boolean; readonly account: string | null; readonly n: number }>({ known: false, account: null, n: 0 });
  if (sessionKnown && (!mountedFor.known || mountedFor.account !== session.account)) {
    setMountedFor({ known: true, account: session.account, n: mountedFor.known ? mountedFor.n + 1 : mountedFor.n });
  }
  const content = (
    <AccountGate>
      {/* The emailed link in hand is the sign-in page's alone, and outlives the screen starting afresh under the account it signed in: the provider sits above the keyed Routes, in each world's own content. */}
      <LinkHandProvider>
        <Suspense fallback={surface ? <Reading what="the page" busy failed={null} /> : <div aria-busy="true" />}>
          <Routes key={mountedFor.n} routes={routes} {...(surface ? { failures: GLASS_FAILURES } : {})} />
        </Suspense>
      </LinkHandProvider>
      {/* A world that is leaving moves nobody: what a board page does on its own (below) stops with its exit, not at its end (the crossing, below). */}
      <WhilePresent>
        {/* The first load of a board page after a settlement the device has not seen opens its summary (engine/ui/log/Settlement.tsx). */}
        <SettlementOnLoad active={!surface} />
        {/* An account with the welcome unseen is sent to it from its first board page (engine/ui/welcome/Welcome.tsx). */}
        <SendToWelcome active={!surface} />
      </WhilePresent>
    </AccountGate>
  );
  const world = surface ? 'glass' : 'board';
  /*
   * The crossing (the glass polish design, section 9): the two worlds sit under one AnimatePresence, keyed, so a move from one to the other
   * holds the leaving world for the exit and draws the arriving one at once. The glass opens from the HUD's tab to the window and closes
   * back into it; the board does not move (its hold only keeps it under the glass until the glass has opened). The tab's box is read in
   * the render that changes the world, from the HUD that is still mounted, and an exit uses the box its world last rendered with.
   * Esc or Back mid-crossing flips the keys: the world that was leaving is present again, the same element, and Motion animates both
   * from where they are. Under Off the presets are empty, no element has an exit, and the old world is gone in the same commit.
   *
   * What is subscribed or polled lives below the screens, in the world that leaves; it is held (not unmounted) for the exit, and the
   * arriving world mounts its own as the world always did, so nothing is subscribed twice by the crossing for longer than the exit.
   */
  const feel = useFeel(instanceUi.glass.motion);
  const within = { width: window.innerWidth, height: window.innerHeight };
  const glassMotion = useMemo(
    () => (world === 'glass' ? crossingPinned(feel, { tab: hudTabRect(within), within }) : {}),
    // The window's size is read when the world changes, not on every render: an exit closes into the box it opened from.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [feel, world],
  );
  /* The board keeps under the glass until the glass has opened, whatever its spring takes; a stalled enter lets go after a while. */
  const opened = useRef(new Set<() => void>());
  const holdBoard = useCallback((release: () => void) => {
    opened.current.add(release);
    const stalled = setTimeout(release, holdLimitMs ?? BOARD_HOLD_LIMIT_MS);
    return () => { opened.current.delete(release); clearTimeout(stalled); };
  }, []);
  /* An exit reads the window's scroll as it starts (the leaving world is pinned that far up, Held.tsx) and whether the world had come to rest (motion.ts, header). */
  const { exitRested, onRest } = useRest(world);
  const leave: PinnedExit = { scrollY: window.scrollY, rested: exitRested };
  return (
    <>
    {/* The haze's loop is asked for here, once, for both worlds: every window over glass draws it, a board page's HUD and Lens as a glass page's menu bar (glass/haze-motion-react.tsx). */}
    <HazeLoop />
    <AnimatePresence initial={false} custom={leave}>
      {surface
        ? (
          <Leaving
            key="glass" pin custom={leave} className="kb-world" data-kb-world="glass" {...glassMotion}
            onAnimationComplete={(def) => { if (def === 'open') { onRest(); for (const release of [...opened.current]) release(); } }}
          >
            <GlassPage surface={surface} menu={!NO_MENU.has(path)}>{content}</GlassPage>
          </Leaving>
        )
        : <Leaving key="board" pin holdUntil={feel ? holdBoard : undefined} className="kb-world" data-kb-world="board"><Frame>{content}</Frame></Leaving>}
    </AnimatePresence>
    {/* The caption bar is the page's, once, outside both worlds: the glass pages play sound too, and it stands above the HUD where there is one (--kb-hud-measured, 0px fallback) and at the screen's bottom where there is none. Sound captions are never behind a sign-in. */}
    <Captions />
    </>
  );
}

/** The longest the board is held under a glass whose enter has not ended (a tab in the background pauses animation frames). */
export const BOARD_HOLD_LIMIT_MS = 2000;
let holdLimitMs: number | undefined;
/**
 * Sets the stall limit for the crossing's tests, which drive Motion's clock themselves and keep the window's clock out of the crossing
 * (App.test.tsx); `undefined` is the limit's own. Nothing in the app calls it.
 */
export function holdBoardFor(ms: number | undefined): void {
  holdLimitMs = ms;
}

/** The instance's glass on the page: its standard key's tokens and colors on the root, and its fonts. */
function useGlass() {
  useLayoutEffect(() => {
    applyGlass(document.documentElement, instanceUi.glass, 'standard');
    installGlassFonts(document, instanceUi.glass);
  }, []);
}

/* Read once at load. The end-to-end build's chance is seeded from the address (engine/ui/chance.ts); a player's is real. */
const CHANCE: Chance = import.meta.env.MODE === 'e2e' ? fromAddress(window.location.search) : cryptoChance();

/** How long after boot and the first load the estimate is waited for before the page draws without it. */
export { ESTIMATE_WAIT_MS };

/** What the first load read: the session, boot (a session's), the instance's settings, and the estimate if it landed in time. */
interface FirstLoad {
  readonly session: Session;
  readonly boot: Boot | null;
  readonly settings: ScreenSettings;
  readonly estimate: Estimate | null;
  readonly estimateLater?: Promise<Estimate | null>;
}

/**
 * What the first load and the routes' loaders share: the session asked once (a loader and boot both wait on it, then run side by side), the
 * session as the player's provider holds it once the page is drawn (a loader that runs on a later move asks that), and the instance's settings
 * once the first load has read them (until then a loader leaves the thread's page size to the server).
 */
interface Known {
  session: Promise<Session> | null;
  live: Session | null;
  settings: ScreenSettings | null;
  /** The signed-out stand-in a failed session read became (by identity), so that "could not tell" is not read as "signed out". */
  unread: Session | null;
  /** The last boot asked for, and whose: an arrival for that account (agreeing to the code) shares it. One that failed is dropped, as it all is on a sign-out. */
  boot: { readonly account: string; readonly read: Promise<Boot> } | null;
}

/** Boot for `account`: the read already made or out for it, else a new one. A caller with no account yet shares none. */
function bootFor(api: KayfaApi, known: Known, account: string | null): Promise<Boot> {
  if (account !== null && known.boot?.account === account) return known.boot.read;
  const read = api.boot();
  if (account === null) return read;
  const mine = { account, read };
  known.boot = mine;
  read.catch(() => { if (known.boot === mine) known.boot = null; });
  return read;
}

/** What a signed-in session's first page needs, asked together: the estimate (none where it fails) and boot. */
function readFor(api: KayfaApi, known: Known, account: string | null): { readonly estimate: Promise<Estimate | null>; readonly boot: Promise<Boot> } {
  const estimate = api.estimate().then((e): Estimate | null => e, () => null);
  return { estimate, boot: bootFor(api, known, account) };
}

/** `promise`'s answer, or 'late' once `ms` has passed without one. */
function within<T>(promise: Promise<T>, ms: number): Promise<T | 'late'> {
  return new Promise((resolve, reject) => {
    const limit = setTimeout(() => resolve('late'), ms);
    promise.then((value) => { clearTimeout(limit); resolve(value); }, (error: unknown) => { clearTimeout(limit); reject(error); });
  });
}

const sessionOnce = (api: KayfaApi, known: Known): Promise<Session> => (known.session ??= api.session().catch((): Session => {
  const stand: Session = { signedIn: false, account: null, bar: null, conductAccepted: true };
  known.unread = stand;
  return stand;
}));

/**
 * The first page draws once (the forum-load plan, Tasks 12 and 13, and the design, section 3): boot and the estimate start together once
 * the session is known, beside the first route's load (which waits on the same session), the page drawn when boot and the load have landed
 * (in `Gate`), the estimate waited for 600 ms more and then left to land on its own. Signed out, `settings()` alone, as before; and for an
 * account a bar holds, since the server refuses it boot and all it is shown is the gate's locked screen, or Contact. A boot that fails has the
 * session read once more: a bar the first reading missed (it landed after, or that read failed) is why, and any other failure is boot's own.
 */
async function firstLoad(api: KayfaApi, known: Known): Promise<FirstLoad> {
  const session = await sessionOnce(api, known);
  if (!session.signedIn) return { session, boot: null, settings: await api.settings(), estimate: null };
  if (barHolds(session.bar, api.now())) return { session, boot: null, settings: await api.settings(), estimate: null };
  const read = readFor(api, known, session.account);
  let boot: Boot;
  try {
    boot = await read.boot;
  } catch (error) {
    const now = await api.session().catch(() => null);
    if (!now || !barHolds(now.bar, api.now())) throw error;
    known.session = Promise.resolve(now);
    return { session: now, boot: null, settings: await api.settings(), estimate: null };
  }
  const asked = read.estimate;
  const estimate = await within(asked, ESTIMATE_WAIT_MS);
  return estimate === 'late' ? { session, boot, settings: boot.settings, estimate: null, estimateLater: asked } : { session, boot, settings: boot.settings, estimate };
}

/** What an arrival needs of the app. */
interface Arriving {
  readonly api: KayfaApi;
  readonly known: Known;
  readonly router: ReturnType<typeof useArrivalRouter>;
  /** The routes' loaders as a signed-in player's, for the page read behind a screen that is still signed out. */
  readonly routes: readonly Route[];
  readonly stageIn: ((pref: AppearancePreference) => Promise<void>) | undefined;
  readonly setBoot: (boot: Boot | null) => void;
  /** A landing has changed the address, or taken a screen down where the page stood: focus goes to the new page if it went with the screen. */
  readonly setLanded: () => void;
}

/** How long what was read under a hold is kept, as the router keeps a page read early. */
const HOLD_KEPT_MS = 30_000;
const isBoard = (path: string): boolean => !isGlass(path);
const unreadPage = (to: string, failure: Failure): Prepared => ({ to, route: null, key: null, doc: undefined, failure });

/**
 * A sign-in's reads (docs/plans/2026-12-29-one-move-in-design.md, section 3): boot and the estimate, the page being gone to beside them
 * (read again where boot sends the player elsewhere), then the theme's sheet, all behind the screen as it stands, within LOAD_LIMIT_MS of
 * the start. A hold (player.tsx, holdArrival) keeps the reads going and only the commit waiting, and does not count toward the limit. A
 * boot that fails lands with its failure and no boot; a page that fails, or the limit with boot in hand, lands that failure with the boot,
 * so it is not read twice; a sheet still out at the limit lands as it is. After a hold of HOLD_KEPT_MS or more everything is
 * read again. It never rejects, and an aborted one is ignored.
 */
export async function readArrival(app: Arriving, session: Session, signal: AbortSignal, released: () => Promise<void>, held: boolean): Promise<Arrival> {
  const { api, known, router, routes, stageIn, setBoot, setLanded } = app;
  const account = session.account!;
  /* A boot kept from before the account was gone (or from before a long hold) is not this arrival's: only an account still held shares its own. */
  if (!held) known.boot = null;
  const started = Date.now();
  let holding = 0;
  const left = () => Math.max(0, started + LOAD_LIMIT_MS + holding - Date.now());
  const where = (boot: Boot | null) => destination(router.target(), boot, isBoard, safeNext);
  const open = (to: string) => {
    const controller = new AbortController();
    const drop = () => controller.abort();
    signal.addEventListener('abort', drop);
    return { to, drop, read: router.prepare(to, controller.signal, routes, account) };
  };
  /* Whether the hold outlasted what is read early: the account's channel is not joined under it, so what was read is as old as the hold. */
  const hold = async () => { const since = Date.now(); await released(); const waited = Date.now() - since; holding += waited; return waited >= HOLD_KEPT_MS && !signal.aborted; };
  const again = () => readArrival(app, session, signal, released, held);

  const land = (boot: Boot | null, page: Prepared) => {
    /* Signed in already, the screen that asked (the code of conduct, the open-account form) goes from where it stood, though the address stays. */
    const asked = known.live?.signedIn ?? false;
    known.live = session;
    setBoot(boot);
    /* The address moved in the last moment: the account's change reads the page shown again, rather than put an old page over a new one. */
    if (where(boot) === page.to && (router.landAs(account, page) || asked)) setLanded();
  };

  let page = open(where(null));
  /* An account already held (agreeing to the code) has its estimate: none is asked, and none waited for. */
  const reads = held ? { boot: bootFor(api, known, account), estimate: Promise.resolve(null) } : readFor(api, known, account);
  const asked = known.boot;
  const forget = () => { if (known.boot === asked) known.boot = null; };
  /* An arrival that is dropped forgets its boot: the same account signing in again reads it afresh. */
  signal.addEventListener('abort', forget);
  let boot: Boot;
  try {
    const answered = await within(reads.boot, left());
    if (answered === 'late') throw new ReadFailure('silent');
    if (answered.account !== account) throw new ReadFailure('server');
    boot = answered;
  } catch (error) {
    page.drop();
    forget();
    if (await hold()) return again();
    const failed = unreadPage(where(null), failureKind(error));
    return {
      boot: null, estimate: null,
      commit: () => land(null, failed),
    };
  }

  const move = () => { const to = where(boot); if (to === page.to) return false; page.drop(); page = open(to); return true; };
  const arrived = async (): Promise<Prepared> => {
    const read = await within(page.read, left());
    if (read !== 'late') return read;
    page.drop();
    return unreadPage(page.to, 'silent');
  };
  if (!signal.aborted) move();
  const sheet = stageIn && !signal.aborted ? stageIn(boot.preferences).catch(() => {}) : Promise.resolve();
  let prepared = await arrived();
  const [, estimate] = await Promise.all([within(sheet, Math.min(THEME_WAIT_MS, left())), within(reads.estimate, Math.min(ESTIMATE_WAIT_MS, left()))]);
  /* The address may have moved while this waited: the page is worked out again until it holds still. */
  for (;;) {
    if (await hold()) return again();
    if (signal.aborted || !move()) break;
    prepared = await arrived();
  }
  return {
    boot,
    estimate: estimate === 'late' ? null : estimate,
    ...(estimate === 'late' ? { estimateLater: reads.estimate } : {}),
    commit: () => land(boot, prepared),
  };
}

/** The player's provider and what stands under it, with boot held where an arrival's commit can set it. */
function Signed({ api, known, first, initial, routes, arrivalRoutes, stageIn }: {
  readonly api: KayfaApi; readonly known: Known; readonly first: Boot | null; readonly initial: PlayerInitial;
  readonly routes: readonly Route[]; readonly arrivalRoutes: readonly Route[]; readonly stageIn: Arriving['stageIn'];
}) {
  const [boot, setBoot] = useState<Boot | null>(first);
  const router = useArrivalRouter();
  const [landings, setLandings] = useState(0);
  const arrive = useCallback<Arrive>(
    (session, signal, released, held) => readArrival({ api, known, router, routes: arrivalRoutes, stageIn, setBoot, setLanded: () => setLandings((n) => n + 1) }, session, signal, released, held),
    [api, known, router, arrivalRoutes, stageIn],
  );
  /*
   * After a landing that changed the address, or that took the code of conduct down where it stood, focus is on the new page, as after a move (Frame leaves its first mount's focus alone, and a
   * sign-in can mount one). This runs after the effects of everything under it, so a screen that put focus inside its page keeps it.
   */
  useEffect(() => {
    if (landings === 0) return;
    /* Only where the screen that went took focus along: what stays (the frame, the menu bar) may be where the player is typing. A closing screen is inert, and lets go of focus only at the next frame. */
    const active = document.activeElement;
    if (active && active !== document.body && !active.closest('[inert]')) return;
    document.querySelector<HTMLElement>('[data-kb-world]:not([inert]) main')?.focus({ preventScroll: true });
  }, [landings]);
  return (
    <PlayerProvider api={api} initial={initial} arrive={arrive}>
      <Booted api={api} known={known} boot={boot} setBoot={setBoot}>
        <BoardPaths.Provider value={isBoard}>
          {/* What a trip back from a provider carries (engine/ui/account/providers/hand.tsx), above both worlds, so a move between pages keeps it. */}
          {/* The claim a sign-in marked is sent once, whatever page the player lands on (account/providers/Claim.tsx). */}
          <ConnectHandProvider><Claim /><Shell routes={routes} /></ConnectHandProvider>
        </BoardPaths.Provider>
      </Booted>
    </PlayerProvider>
  );
}

/**
 * Inside the providers: boot for the account signed in now, read again when the session's account changes after the first load (a sign-in,
 * a sign-out, a switch), so the frame and the HUD never show the last account's data, and the router told whose session this is. Signed out,
 * the boot held is dropped, so a sign-in as the same account reads it afresh.
 */
function Booted({ api, known, boot, setBoot, children }: { readonly api: KayfaApi; readonly known: Known; readonly boot: Boot | null; readonly setBoot: (boot: Boot | null) => void; readonly children: ReactNode }) {
  const { session, barred } = usePlayer();
  /* The loaders ask the session as it is now: set before the router is told of an account that changed, which reads the page again. */
  useLayoutEffect(() => { known.live = session; }, [known, session]);
  /* A session the read failed on is not known to be signed out (a signed-in player reloading offline), so the router is told nothing yet. */
  useRouterAccount(session === known.unread ? undefined : session.account);
  useEffect(() => {
    if (!session.signedIn) { known.boot = null; if (boot !== null) setBoot(null); return; }
    if (barred || (boot !== null && boot.account === session.account)) return;
    let live = true;
    /* A boot for another account than the session's (a whoami that failed beside it) is left: held, it would never match, and be asked for again after every answer. The session's next account asks. */
    const read = bootFor(api, known, session.account);
    void read.then((b) => {
      if (b.account !== session.account) { if (known.boot?.read === read) known.boot = null; return; }
      if (live) setBoot(b);
    }, () => { /* each piece reads for itself until boot can be read */ });
    return () => { live = false; };
  }, [api, known, session.signedIn, session.account, barred, boot, setBoot]);
  /* Boot is drawn only for the account it was read for: after a switch it is null until it is read again. */
  const mine = boot !== null && session.signedIn && boot.account === session.account ? boot : null;
  return (
    <BootProvider boot={mine}>
      <Appearance api={api} boot={mine} />
      {children}
    </BootProvider>
  );
}

/** The longest the first page waits for its theme's stylesheet once everything else is in: it then draws, and the theme lands when it comes. */
export const THEME_WAIT_MS = 3000;

/**
 * The page waits, empty and busy, for the first load (boot) and for the first route's load: both started together, so the page is as slow as
 * the slower of the two, never the two in a row. Once both are in it waits for the theme's stylesheet (`themeIn`), at most THEME_WAIT_MS. The
 * routes are handed to the router at once, which starts the first route's load; a route without a loader needs none. What draws in place of
 * the wait ends the first-load splash in the commit it mounts in.
 *
 * An account that has not seen the welcome (`newcomer`) and opens the app at a board's address is taken to the welcome within the same wait, so
 * no board is drawn first (#3070). It ends: a welcome that fails, or has not come in LOAD_LIMIT_MS, lands its failure there, with Try again.
 */
function Gate({ routes, ready, newcomer, themeIn, children }: { readonly routes: readonly Route[]; readonly ready: boolean; readonly newcomer: string | null; readonly themeIn: (() => Promise<void>) | undefined; readonly children: ReactNode }) {
  const { shown, attach } = useRouterInternals();
  useLayoutEffect(() => { attach(routes); });
  const loads = routes.some((r) => r.load !== undefined && match(r.path, shown.location.path) !== null);
  /* Only the first draw waits for the route: a later load (a move, a switch of account) leaves the frame up and the router holds the old page. */
  const [opened, setOpened] = useState(false);
  const { prepare, landAs } = useArrivalRouter();
  const toWelcome = !opened && newcomer !== null && isBoard(shown.location.path);
  useEffect(() => {
    if (!toWelcome) return;
    const controller = new AbortController();
    void within(prepare(WELCOME_PATH, controller.signal, routes, newcomer), LOAD_LIMIT_MS).then((page) => {
      if (!controller.signal.aborted) landAs(newcomer, page === 'late' ? unreadPage(WELCOME_PATH, 'silent') : page);
    });
    return () => controller.abort();
  }, [toWelcome, newcomer, routes, prepare, landAs]);
  const waiting = toWelcome || (loads && !shown.ready && !shown.failure);
  const [themed, setThemed] = useState(themeIn === undefined);
  const dataIn = ready && !waiting;
  useEffect(() => {
    if (themed || !dataIn || !themeIn) return;
    let live = true;
    const open = () => { if (live) setThemed(true); };
    const limit = setTimeout(open, THEME_WAIT_MS);
    void themeIn().then(open, open);
    return () => { live = false; clearTimeout(limit); };
  }, [themed, dataIn, themeIn]);
  if (!opened && dataIn && themed) setOpened(true);
  if (!ready || (!opened && (waiting || !themed))) return <main className="kb-page" aria-busy="true" />;
  return <><EndSplash />{children}</>;
}

const EFFECTS: readonly string[] = [...effectCards(instanceUi)];

export function App({ api, themeIn, stageIn }: { readonly api: KayfaApi; readonly themeIn?: () => Promise<void>; /** Puts a look's stylesheet in the page without showing it, settling when it is in; not given, a sign-in waits for none. */ readonly stageIn?: (pref: AppearancePreference) => Promise<void> }) {
  useGlass();
  const [first, setFirst] = useState<FirstLoad | null>(null);
  const [failed, setFailed] = useState<DisplayFailure | null>(null);
  const [attempt, setAttempt] = useState(0);
  const known = useRef<Known>({ session: null, live: null, settings: null, unread: null, boot: null });
  const env = useMemo<LoadEnv>(() => ({
    api,
    signedIn: () => known.current.live?.signedIn ?? sessionOnce(api, known.current).then((s) => s.signedIn),
    postsPerPage: () => known.current.settings?.postsPerPage ?? null,
    effects: EFFECTS,
  }), [api]);
  const routes = useMemo(() => routesFor(env), [env]);
  /* A table of its own: were the routes' loaders told the player is signed in, a move made while the screen is still signed out would read the account's pages. */
  const arrivalRoutes = useMemo(() => routesFor({ ...env, signedIn: () => true }), [env]);
  useEffect(() => {
    let live = true;
    setFailed(null);
    /* The first load has no other limit once the app claims the splash (the router's LOAD_LIMIT_MS bounds only the route's load): one that has not settled by then ends in CannotDisplay with Try again, and an answer after that is ignored (issue #1301). */
    const limit = setTimeout(() => { if (live) { live = false; setFailed('silent'); } }, LOAD_LIMIT_MS);
    void firstLoad(api, known.current).then((f) => {
      clearTimeout(limit);
      if (!live) return;
      known.current.settings = f.settings;
      /* On the page before the Gate asks after its stylesheet. */
      wearLook(lookFor(f.session, f.boot, window.location.pathname, window.location.search));
      setFirst(f);
    }, (error: unknown) => { clearTimeout(limit); if (live) setFailed(failureKind(error)); });
    return () => { live = false; clearTimeout(limit); };
  }, [api, attempt]);
  const retry = useCallback(() => { known.current.session = null; known.current.unread = null; known.current.boot = null; setFirst(null); setAttempt((n) => n + 1); }, []);
  /* Only one the page is for: any other is shown its own screen (the bar, the code of conduct) first. */
  const newcomer = first?.boot && first.boot.account === first.session.account && playsNow(first.session, api.now()) && welcomeFirst('/', first.boot.preferences, isBoard) !== '/' ? first.session.account : null;
  const initial: PlayerInitial | null = first ? { session: first.session, boot: first.boot, estimate: first.estimate, ...(first.estimateLater ? { estimateLater: first.estimateLater } : {}) } : null;
  return (
    <RouterProvider onMove={keepPlace}>
      {failed
        /* No boot: the bare page, with the instance's own words and the way to try again. */
        ? (
          <KayfaProvider value={{ api, instance, ui: instanceUi, settings: fallbackSettings, chance: CHANCE }}>
            <main className="kb-page"><EndSplash /><CannotDisplay kind={failed} address={window.location.pathname + window.location.search} onRetry={retry} /></main>
          </KayfaProvider>
        )
        : (
          <Gate routes={routes} ready={first !== null} newcomer={newcomer} themeIn={themeIn}>
            {first && initial && (
              <KayfaProvider value={{ api, instance, ui: instanceUi, settings: first.settings, chance: CHANCE }}>
                <NavClick isGlass={isGlass} />
                <Signed api={api} known={known.current} first={first.boot} initial={initial} routes={routes} arrivalRoutes={arrivalRoutes} stageIn={stageIn} />
              </KayfaProvider>
            )}
          </Gate>
        )}
    </RouterProvider>
  );
}
