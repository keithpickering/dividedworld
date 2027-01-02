/**
 * The five board screens, and the glass screens that read, given the document their route would load, for the places that render a screen without a route: a screen's test and
 * a story (the forum-load plan, Task 13). The app itself never uses these: its routes load (web/src/App.tsx), and the router draws the screen
 * from the document. Each reads what a first load reads (the session, the document, boot), draws nothing until they have landed, and
 * reads the document again when the address names another (a board's page), as a route does; a screen with no such document is "cannot find".
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { BootProvider } from './boot.tsx';
import { useKayfa } from './context.tsx';
import type { Boot, BoardPage, IndexPage, MembersPage, ProfilePage, RecordPage, ThreadPage } from './data/api.ts';
import { CannotFind } from './frame/Unavailable.tsx';
import { BoardScreen } from './board/Board.tsx';
import { IndexScreen } from './index/Index.tsx';
import { MembersScreen } from './members/Members.tsx';
import { ProfileScreen } from './profile/Profile.tsx';
import { RecordScreen } from './profile/Record.tsx';
import { effectCards } from './cards/plays.ts';
import { usePlayer } from './player.tsx';
import { addressOf, useLocation } from './router.tsx';
import { boardKey, loadBoard, loadIndex, loadMembers, loadProfile, loadRecord, loadSearch, loadThread, recordKey, searchKey, membersKey, threadKey, type LoadEnv, type ScreenDoc, type SearchDoc } from './screen-docs.ts';
import { SearchScreen } from './search/SearchScreen.tsx';
import { ThreadScreen } from './thread/Thread.tsx';
import { JobsScreen } from './admin/Jobs.tsx';
import { LinksScreen } from './admin/Links.tsx';
import { TradesScreen } from './admin/Trades.tsx';
import { Characters } from './characters/Characters.tsx';
import { NewCharacter } from './characters/NewCharacter.tsx';
import { ProfileEdit } from './profile-edit/ProfileEdit.tsx';
import type { PictureIo } from './profile-edit/crops.ts';
import { SeasonScreen } from './season/Season.tsx';
import { ContactScreen } from './contact/Contact.tsx';
import { ConductScreen } from './conduct/Conduct.tsx';
import { LicenseScreen } from './license/License.tsx';
import { SettingsScreen } from './account/Settings.tsx';
import { ConnectScreen } from './account/Connect.tsx';
import { AccountDoor } from './account/Application.tsx';
import { Vending } from './vending/Vending.tsx';
import { TradingScreen } from './trading/TradingPost.tsx';
import { PoundScreen } from './pound/PoundPage.tsx';
import { Guide } from './guide/Guide.tsx';
import { CardBrowser } from './guide/CardBrowser.tsx';
import { WelcomeScreen } from './welcome/Welcome.tsx';
import { AlertsScreen } from './alerts/Alerts.tsx';
import { UpdatesScreen } from './updates/Updates.tsx';
import { QueueScreen } from './admin/Queue.tsx';
import { ReportsScreen } from './admin/Reports.tsx';
import { MachineScreen } from './admin/Machine.tsx';
import { TrophiesScreen } from './admin/Trophies.tsx';
import { Wardrobe } from './wardrobe/Wardrobe.tsx';
import { LogScreen } from './log/Log.tsx';
import { SettlementScreen } from './log/Settlement.tsx';
import type { GlassEnv } from './glass-docs.ts';
import { glassRoutes, type GlassScreen, type GlassScreens } from './glass-routes.tsx';
import { Routes, type Route } from './routes.tsx';

function Loaded<T>({ keyed, load, children }: { readonly keyed: string; readonly load: (env: LoadEnv) => Promise<ScreenDoc<T> | null>; readonly children: (doc: ScreenDoc<T>) => ReactNode }) {
  const { api, ui, settings } = useKayfa();
  const location = useLocation();
  const player = usePlayer();
  const [held, setHeld] = useState<{ readonly key: string; readonly doc: ScreenDoc<T> | null; readonly boot: Boot | null } | null>(null);
  useEffect(() => {
    let live = true;
    void (async () => {
      const session = await api.session();
      const env: LoadEnv = { api, signedIn: () => session.signedIn, postsPerPage: () => settings.postsPerPage, effects: [...effectCards(ui)] };
      const [doc, boot] = await Promise.all([load(env), session.signedIn ? api.boot().catch((): Boot | null => null) : Promise.resolve(null)]);
      if (live) setHeld({ key: keyed, doc, boot });
    })().catch(() => { if (live) setHeld({ key: keyed, doc: null, boot: null }); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a document is read again for another key, as the router's is
  }, [api, keyed]);
  /* The app draws a page once boot has brought the player's rows with it: here the provider's own read is waited for. */
  if (held === null || held.key !== keyed || !player.sessionKnown || !player.loaded) return <div aria-busy="true" />;
  if (held.doc === null) return <CannotFind address={addressOf(location)} />;
  return <BootProvider boot={held.boot}>{children(held.doc)}</BootProvider>;
}

export function LoadedIndex() {
  return <Loaded<IndexPage> keyed="/" load={(env) => loadIndex(env)}>{(doc) => <IndexScreen doc={doc} />}</Loaded>;
}

export function LoadedBoard({ slug }: { readonly slug: string }) {
  const { query } = useLocation();
  return <Loaded<BoardPage> keyed={boardKey(slug, query)} load={(env) => loadBoard(env, slug, query)}>{(doc) => <BoardScreen slug={slug} doc={doc} />}</Loaded>;
}

export function LoadedThread({ thread }: { readonly thread: string }) {
  const { query, hash } = useLocation();
  return <Loaded<ThreadPage> keyed={threadKey(thread)} load={(env) => loadThread(env, thread, query, hash)}>{(doc) => <ThreadScreen thread={thread} doc={doc} />}</Loaded>;
}

export function LoadedProfile({ id }: { readonly id: string }) {
  return <Loaded<ProfilePage> keyed={`/c/${id}`} load={(env) => loadProfile(env, id)}>{(doc) => <ProfileScreen id={id} doc={doc} />}</Loaded>;
}

export function LoadedRecord({ id }: { readonly id: string }) {
  const { query } = useLocation();
  return <Loaded<RecordPage> keyed={recordKey(id, query)} load={(env) => loadRecord(env, id, query)}>{(doc) => <RecordScreen id={id} doc={doc} />}</Loaded>;
}

/*
 * The glass screens (the glass-load plan, Tasks 11 and 12) are drawn by the router from the document their route loads, so a test or a story that
 * draws one gives it the same route: the app's own table of glass routes (glass-routes.tsx), over the screens imported directly (there is no
 * chunk to wait for) and a router of its own. A refresh after an action (the router's retry of the shown key) is then the real one.
 */
function useGlassEnv(): GlassEnv {
  const { api } = useKayfa();
  return useMemo(() => ({ api, signedIn: async () => (await api.session()).signedIn }), [api]);
}

const direct = <P,>(Component: GlassScreen<P>['Component']): GlassScreen<P> => ({ Component, preload: () => Promise.resolve() });

const SCREENS: GlassScreens = {
  signIn: direct(AccountDoor), connect: direct(ConnectScreen), characters: direct(Characters), newCharacter: direct(NewCharacter), profileEdit: direct(ProfileEdit),
  settings: direct(SettingsScreen), season: direct(SeasonScreen), vending: direct(Vending), trading: direct(TradingScreen), pound: direct(PoundScreen), alerts: direct(AlertsScreen), updates: direct(UpdatesScreen),
  guide: direct(Guide), cards: direct(CardBrowser), contact: direct(ContactScreen), conduct: direct(ConductScreen), license: direct(LicenseScreen), welcome: direct(WelcomeScreen), queue: direct(QueueScreen), reports: direct(ReportsScreen), machine: direct(MachineScreen), trophies: direct(TrophiesScreen), jobs: direct(JobsScreen), links: direct(LinksScreen), trades: direct(TradesScreen), wardrobe: direct(Wardrobe), log: direct(LogScreen),
  settlement: direct(SettlementScreen),
};

/** The app's glass routes for `paths`, over a router of its own. `extras` fixes what a test fixes (the picture codec, the clock). */
function Glass({ paths, io, now }: { readonly paths: readonly string[]; readonly io?: PictureIo; readonly now?: number }) {
  const env = useGlassEnv();
  const routes = useMemo<readonly Route[]>(() => glassRoutes(env, SCREENS, { io, now }).filter((r) => paths.includes(r.path)), [env, paths, io, now]);
  return <Routes routes={routes} />;
}

const CHARACTERS = ['/characters', '/characters/new', '/characters/edit'];
const SEASON = ['/season'];
const CONTACT = ['/contact'];
const CONDUCT = ['/conduct'];
const LICENSE = ['/license'];
const SETTINGS = ['/settings'];
const CONNECT = ['/connect'];
const ALERTS = ['/alerts'];
const TRADING = ['/trading'];
const POUND = ['/pound'];
const UPDATES = ['/updates'];
const QUEUE = ['/admin/queue'];
const REPORTS = ['/admin/reports'];
const LOG = ['/log', '/log/settlement'];

/** My characters at `/characters` and Edit profile at `/characters/edit`, one document, with New character at `/characters/new` beside them: the page opens at the address it is given. */
export function LoadedCharacters({ io }: { readonly io?: PictureIo } = {}) { return <Glass paths={CHARACTERS} io={io} />; }
export function LoadedSeason() { return <Glass paths={SEASON} />; }
/** The Pound at `/pound`. */
export function LoadedPound(): ReactNode { return <Glass paths={POUND} />; }
export function LoadedContact() { return <Glass paths={CONTACT} />; }
export function LoadedConduct() { return <Glass paths={CONDUCT} />; }
export function LoadedLicense() { return <Glass paths={LICENSE} />; }
export function LoadedSettings() { return <Glass paths={SETTINGS} />; }
/** Where a provider sends the browser back, at `/connect`. */
export function LoadedConnect() { return <Glass paths={CONNECT} />; }
export function LoadedAlerts() { return <Glass paths={ALERTS} />; }
/** The Trading Post at `/trading`; its tab is `?tab=`. */
export function LoadedTrading() { return <Glass paths={TRADING} />; }
export function LoadedUpdates() { return <Glass paths={UPDATES} />; }
/** The admin queue; `now` fixes the clock the countdowns are read against. */
export function LoadedQueue({ now }: { readonly now?: number } = {}) { return <Glass paths={QUEUE} now={now} />; }
/** The reports screen at `/admin/reports`. */
export function LoadedReports() { return <Glass paths={REPORTS} />; }
/** My log at `/log` and the settlement summary at `/log/settlement`, one document. */
export function LoadedLog() { return <Glass paths={LOG} />; }

export function LoadedMembers() {
  const { query } = useLocation();
  return <Loaded<MembersPage> keyed={membersKey(query)} load={(env) => loadMembers(env, query)}>{(doc) => <MembersScreen doc={doc} />}</Loaded>;
}

export function LoadedSearch() {
  const { query } = useLocation();
  return <Loaded<SearchDoc> keyed={searchKey(query)} load={(env) => loadSearch(env, query)}>{(doc) => <SearchScreen doc={doc} />}</Loaded>;
}
