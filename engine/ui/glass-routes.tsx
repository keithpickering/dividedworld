/**
 * The glass routes, once: each path with its loader, its key and the screen it draws (the glass-load plan, Tasks 11 and 12). The composition
 * root (web/src/App.tsx) puts them in its routes with each screen loaded on first use (`lazyScreen`), and the screens' tests and stories
 * (loaded.tsx) put the same ones over screens imported directly, so the paths, loaders and keys cannot differ between the app and what is
 * tested. A glass route with no document loads its chunk alone.
 *
 * Routes that share one loader (and so one document) are built from one function here: the router keeps a document by its loader and key,
 * so a move between them, or a change of the chosen character, reads nothing.
 */
import type { ComponentProps, ComponentType, JSXElementConstructor, LazyExoticComponent } from 'react';
import type { ContactLink } from './data/api.ts';
import type { PictureIo } from './profile-edit/crops.ts';
import {
  alertsKey, charactersKey, loadAlerts, loadChunk, loadContact, loadLog, loadMyCharacters, loadPound, loadQueue, loadReports, loadSeason, loadSettings, loadTrading, loadUpdates, logKey,
  poundKey, queueKey, reportsKey, seasonKey, settingsKey, tradingKey, updatesKey, type GlassEnv, type Preload,
} from './glass-docs.ts';
import type { Route } from './routes.tsx';
import { CONNECT_PATH } from '../rules/providers.ts';
import { connectsLit } from './account/providers/lit.ts';
import type { SignInScreen } from './account/SignIn.tsx';
import type { ConnectScreen } from './account/Connect.tsx';
import type { SettingsScreen } from './account/Settings.tsx';
import type { Characters } from './characters/Characters.tsx';
import type { NewCharacter } from './characters/NewCharacter.tsx';
import type { ProfileEdit } from './profile-edit/ProfileEdit.tsx';
import type { SeasonScreen } from './season/Season.tsx';
import type { Vending } from './vending/Vending.tsx';
import type { TradingScreen } from './trading/TradingPost.tsx';
import type { PoundScreen } from './pound/PoundPage.tsx';
import type { AlertsScreen } from './alerts/Alerts.tsx';
import type { UpdatesScreen } from './updates/Updates.tsx';
import type { Guide } from './guide/Guide.tsx';
import type { CardBrowser } from './guide/CardBrowser.tsx';
import type { ContactScreen } from './contact/Contact.tsx';
import type { ConductScreen } from './conduct/Conduct.tsx';
import type { LicenseScreen } from './license/License.tsx';
import type { WelcomeScreen } from './welcome/Welcome.tsx';
import type { QueueScreen } from './admin/Queue.tsx';
import type { ReportsScreen } from './admin/Reports.tsx';
import type { MachineScreen } from './admin/Machine.tsx';
import type { TrophiesScreen } from './admin/Trophies.tsx';
import type { JobsScreen } from './admin/Jobs.tsx';
import type { LinksScreen } from './admin/Links.tsx';
import type { TradesScreen } from './admin/Trades.tsx';
import type { Wardrobe } from './wardrobe/Wardrobe.tsx';
import type { LogScreen } from './log/Log.tsx';
import type { SettlementScreen } from './log/Settlement.tsx';

/** A screen and the way to load it ahead: lazy in the app, the component itself (nothing to wait for) in a test. */
export interface GlassScreen<P> {
  readonly Component: ComponentType<P> | LazyExoticComponent<ComponentType<P>>;
  readonly preload: Preload;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- any screen's props
type Props<C extends JSXElementConstructor<any>> = ComponentProps<C>;

/** Every screen the glass routes draw. */
export interface GlassScreens {
  readonly signIn: GlassScreen<Props<typeof SignInScreen>>;
  readonly connect: GlassScreen<Props<typeof ConnectScreen>>;
  readonly characters: GlassScreen<Props<typeof Characters>>;
  readonly newCharacter: GlassScreen<Props<typeof NewCharacter>>;
  readonly profileEdit: GlassScreen<Props<typeof ProfileEdit>>;
  readonly settings: GlassScreen<Props<typeof SettingsScreen>>;
  readonly season: GlassScreen<Props<typeof SeasonScreen>>;
  readonly vending: GlassScreen<Props<typeof Vending>>;
  readonly trading: GlassScreen<Props<typeof TradingScreen>>;
  readonly pound: GlassScreen<Props<typeof PoundScreen>>;
  readonly alerts: GlassScreen<Props<typeof AlertsScreen>>;
  readonly updates: GlassScreen<Props<typeof UpdatesScreen>>;
  readonly guide: GlassScreen<Props<typeof Guide>>;
  readonly cards: GlassScreen<Props<typeof CardBrowser>>;
  readonly contact: GlassScreen<Props<typeof ContactScreen>>;
  readonly conduct: GlassScreen<Props<typeof ConductScreen>>;
  readonly license: GlassScreen<Props<typeof LicenseScreen>>;
  readonly welcome: GlassScreen<Props<typeof WelcomeScreen>>;
  readonly queue: GlassScreen<Props<typeof QueueScreen>>;
  readonly reports: GlassScreen<Props<typeof ReportsScreen>>;
  readonly machine: GlassScreen<Props<typeof MachineScreen>>;
  readonly trophies: GlassScreen<Props<typeof TrophiesScreen>>;
  readonly jobs: GlassScreen<Props<typeof JobsScreen>>;
  readonly links: GlassScreen<Props<typeof LinksScreen>>;
  readonly trades: GlassScreen<Props<typeof TradesScreen>>;
  readonly wardrobe: GlassScreen<Props<typeof Wardrobe>>;
  readonly log: GlassScreen<Props<typeof LogScreen>>;
  readonly settlement: GlassScreen<Props<typeof SettlementScreen>>;
}

/** What a test gives a screen that the app does not: the picture codec of Edit profile, and the clock the queue's countdowns are read against. */
export interface GlassExtras {
  readonly io?: PictureIo;
  readonly now?: number;
}

/** The paths of the glass routes, in the table's order. */
export function glassRoutes(env: GlassEnv, s: GlassScreens, extras: GlassExtras = {}): readonly Route[] {
  const both = (...screens: readonly { readonly preload: Preload }[]) => () => Promise.all(screens.map((x) => x.preload()));
  /* My characters and Edit profile are one document, and so one loader. */
  const loadCharacters = () => loadMyCharacters(env, both(s.characters, s.profileEdit));
  /* My log and the settlement summary are one document, and so one loader. */
  const loadLogDoc = () => loadLog(env, both(s.log, s.settlement));
  const chunk = (x: { readonly preload: Preload }) => ({ load: () => loadChunk(x.preload) });
  const CharactersC = s.characters.Component;
  const ProfileEditC = s.profileEdit.Component;
  const SeasonC = s.season.Component;
  const AlertsC = s.alerts.Component;
  const UpdatesC = s.updates.Component;
  const ContactC = s.contact.Component;
  const ConductC = s.conduct.Component;
  const LicenseC = s.license.Component;
  const QueueC = s.queue.Component;
  const ReportsC = s.reports.Component;
  const MachineC = s.machine.Component;
  const TrophiesC = s.trophies.Component;
  const JobsC = s.jobs.Component;
  const LinksC = s.links.Component;
  const TradesC = s.trades.Component;
  const WardrobeC = s.wardrobe.Component;
  const LogC = s.log.Component;
  const SettlementC = s.settlement.Component;
  const SettingsC = s.settings.Component;
  const SignInC = s.signIn.Component;
  const ConnectC = s.connect.Component;
  const NewCharacterC = s.newCharacter.Component;
  const VendingC = s.vending.Component;
  const TradingC = s.trading.Component;
  const PoundC = s.pound.Component;
  const GuideC = s.guide.Component;
  const CardsC = s.cards.Component;
  const WelcomeC = s.welcome.Component;
  return [
    { path: '/characters', load: loadCharacters, key: charactersKey, render: (_, doc) => <CharactersC doc={doc as Props<typeof Characters>['doc']} /> },
    { path: '/characters/new', ...chunk(s.newCharacter), render: () => <NewCharacterC /> },
    { path: '/characters/edit', load: loadCharacters, key: charactersKey, render: (_, doc) => <ProfileEditC doc={doc as Props<typeof ProfileEdit>['doc']} io={extras.io} /> },
    {
      path: '/season', load: ({ query }) => loadSeason(env, query, s.season.preload), key: (_, query) => seasonKey(query),
      render: (_, doc) => <SeasonC doc={doc as Props<typeof SeasonScreen>['doc']} />,
    },
    { path: '/vending', ...chunk(s.vending), render: () => <VendingC /> },
    {
      path: '/trading', load: ({ query }) => loadTrading(env, query, s.trading.preload), key: (_, query) => tradingKey(query),
      render: (_, doc) => <TradingC doc={doc as Props<typeof TradingScreen>['doc']} />,
    },
    { path: '/pound', load: () => loadPound(env, s.pound.preload), key: poundKey, render: (_, doc) => <PoundC doc={doc as Props<typeof PoundScreen>['doc']} /> },
    { path: '/alerts', load: () => loadAlerts(env, s.alerts.preload), key: alertsKey, render: (_, doc) => <AlertsC doc={doc as Props<typeof AlertsScreen>['doc']} /> },
    {
      path: '/updates', load: ({ query }) => loadUpdates(env, query, s.updates.preload), key: (_, query) => updatesKey(query),
      render: (_, doc) => <UpdatesC doc={doc as Props<typeof UpdatesScreen>['doc']} />,
    },
    { path: '/guide', ...chunk(s.guide), render: () => <GuideC /> },
    /* The finder is the address's query, written in place: a change of it is a move within the page, not a load. */
    { path: '/guide/cards', ...chunk(s.cards), key: () => '/guide/cards', render: () => <CardsC /> },
    { path: '/contact', load: () => loadContact(env, s.contact.preload), render: (_, doc) => <ContactC doc={doc as readonly ContactLink[]} /> },
    { path: '/conduct', ...chunk(s.conduct), render: () => <ConductC /> },
    { path: '/license', ...chunk(s.license), render: () => <LicenseC /> },
    { path: '/welcome', ...chunk(s.welcome), render: () => <WelcomeC /> },
    { path: '/admin/queue', load: () => loadQueue(env, s.queue.preload), key: queueKey, render: (_, doc) => <QueueC doc={doc as Props<typeof QueueScreen>['doc']} now={extras.now} /> },
    { path: '/admin/reports', load: () => loadReports(env, s.reports.preload), key: reportsKey, render: (_, doc) => <ReportsC doc={doc as Props<typeof ReportsScreen>['doc']} /> },
    { path: '/admin/machine', ...chunk(s.machine), render: () => <MachineC /> },
    { path: '/admin/trophies', ...chunk(s.trophies), render: () => <TrophiesC /> },
    { path: '/admin/jobs', ...chunk(s.jobs), render: () => <JobsC /> },
    { path: '/admin/links', ...chunk(s.links), render: () => <LinksC /> },
    { path: '/admin/trades', ...chunk(s.trades), render: () => <TradesC /> },
    { path: '/wardrobe', ...chunk(s.wardrobe), render: () => <WardrobeC /> },
    { path: '/log', load: loadLogDoc, key: logKey, render: (_, doc) => <LogC doc={doc as Props<typeof LogScreen>['doc']} /> },
    { path: '/log/settlement', load: loadLogDoc, key: logKey, render: (_, doc) => <SettlementC doc={doc as Props<typeof SettlementScreen>['doc']} /> },
    { path: '/sign-in', ...chunk(s.signIn), render: () => <SignInC mode="sign-in" /> },
    { path: '/register', ...chunk(s.signIn), render: () => <SignInC mode="register" /> },
    /*
     * One key whatever the query, so the screen takes it out of the address at once and stays as it was. Sign in's own key, so a trip
     * that ends back there crosses no screens, and the page that left is not drawn beside the one that arrives.
     */
    ...(connectsLit() ? [{ path: CONNECT_PATH, ...chunk(s.connect), key: () => '/sign-in', render: () => <ConnectC /> }] : []),
    {
      path: '/settings', load: ({ query }) => loadSettings(env, query, s.settings.preload), key: (_, query) => settingsKey(query),
      render: (_, doc) => <SettingsC doc={doc as Props<typeof SettingsScreen>['doc']} />,
    },
  ];
}
