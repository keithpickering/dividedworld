/**
 * A world for a screen's unit test: a small Instance-shaped object (a test in engine/ui may not
 * import an instance), the in-memory backend built from it, and the app's providers around the
 * screen. `renderInWorld(<Screen />, { seed, path })` seeds the backend, opens the address, and
 * renders; it returns the backend and the ids the seed made.
 */
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { landsOn, ok, type CardRules } from '../rules/cards.ts';
import type { Instance, Settings } from '../rules/types.ts';
import { seededChance, type Chance } from './chance.ts';
import { KayfaProvider, type Kayfa } from './context.tsx';
import { createFake, type Fake } from './data/fake.ts';
import type { Boot, ScreenSettings, ThreadListener } from './data/api.ts';
import { BootProvider } from './boot.tsx';
import { PlayerProvider } from './player.tsx';
import { ACTION_TIPS, TIP_KEYS } from './tips/keys.ts';
import type { ConductUi, GuideUi, InstanceUi, Licensing } from './types.ts';
import { RouterProvider } from './router.tsx';
import type { ApplicationForm, Question } from '../rules/application.ts';
import { systemSettings, testCosmeticsContent, testSystem, testGroups } from '../rules/test-system.ts';

const settings: Settings = {
  walletCap: 600, vote: 10, halving: 0.5, revealPerk: 0.2, debateDays: 3, reactionCap: 3, postEffects: 8, crowdPayEach: 2, crowdFloor: 2, crowdPayMost: 10, charactersPerPlayer: 3,
  settlementCron: '17 8 * * *', viewCountCron: '41 * * * *', settlementLength: { unit: 'day', count: 1 },
  seasonLength: { unit: 'month', count: 3 }, turnCooldown: { unit: 'day', count: 30 }, registrationMode: 'invite',
  invitesPerPlayer: 2, inviteLifetime: { unit: 'day', count: 7 }, editGrace: { unit: 'minute', count: 2 }, presenceWindow: { unit: 'minute', count: 5 }, presenceNames: 15, presencePollSeconds: 30, setLasts: { unit: 'day', count: 7 }, reachRarity: { character: 'uncommon', thread: 'rare', board: 'legendary' }, reachLasts: { character: { unit: 'day', count: 7 }, thread: { unit: 'day', count: 1 }, board: { unit: 'day', count: 1 } }, jobGraceMinutes: {},
  hints: { least: 10, share: 0.6, split: 0.3, window: { unit: 'minute', count: 360 } }, toastDefaults: ['quote'],
  postMaxLength: 200, pollOptionsMax: 10, pollQuestionMax: 200, pollOptionMax: 100, pollLastsMin: { unit: 'hour', count: 1 }, pollLastsMax: { unit: 'day', count: 14 }, titleMaxLength: 40, postsPerPage: 20, hotReplies: 3, searchLanguage: 'english', searchRankPool: 5000, cardSettings: {}, economy: { 'whoops.price': 100 }, ...systemSettings,
};

/* What screen_settings's groups holds (0128) for the test instance: the ladder lowest first, then the conferred groups. */
const screenGroups = [...testGroups.ladder.map((g) => ({ key: g.key, name: g.name, ...(g.badge !== undefined ? { badge: g.badge } : {}), color: g.color, stripe: g.stripe === true, staff: g.when.kind === 'staff' })), ...testGroups.conferred.map((g) => ({ key: g.key, name: g.name, ...(g.badge !== undefined ? { badge: g.badge } : {}), color: g.color, stripe: g.stripe === true, staff: false }))];

const earn = () => [];

export const testInstance: Instance = {
  key: 'test', name: 'Test', withdrawn: [],
  copy: { rosterThreadTitle: 'Season {season}: Roster Report', poundThreadTitle: 'Season {season}: The Pound' },
  classes: [{ key: 'face', name: 'Face', earn }, { key: 'heel', name: 'Heel', earn }],
  /* One salty card at 1.00, whose play costs nothing more: enough rules for a screen that prices a card (the HUD's hand, the Vending Machine). */
  cards: [{
    key: 'whoops', name: 'Whoops!', alignment: 'salty', rarity: 'common', playPrice: () => 0,
    canApply: () => ({ ok: true, value: undefined }), validateConfig: (config) => ({ ok: true, value: config }),
  }],
  reactions: [
    { key: 'fire', emoji: 'F', quadrant: 'excitedPositive' }, { key: 'tomato', emoji: 'T', quadrant: 'excitedNegative' },
    { key: 'tea', emoji: 'E', quadrant: 'calmPositive' }, { key: 'zzz', emoji: 'Z', quadrant: 'boredNegative' },
  ],
  settings,
  packs: [], ...testCosmeticsContent,
  /* The Vending Machine sells the one card at 1.00. */
  machine: [{ item: { card: 'whoops' }, availability: 'onSale', price: 100 }],
  system: testSystem,
  boards: [
    { slug: 'general', name: 'General', description: 'Anything.' },
    { slug: 'off-topic', name: 'Off Topic', description: 'Elsewhere.' },
    { slug: 'announcements', name: 'Staff Announcements', description: 'Where the staff post.', system: true },
  ],
  ranks: [{ name: 'Jobber', from: 0 }, { name: 'Midcarder', from: 300 }, { name: 'Main Eventer', from: 600 }],
  pipStyles: [{ key: 'default', name: 'Default', full: 'f.svg', empty: 'e.svg' }],
  groups: testGroups,
};

/** A card that carries a reply (`CardRules.replies`): cast on a post, face up, with the words of a post written under it. Its key names no instance's. */
export const testCutter: CardRules = { key: 'cutter', name: 'Cutter', alignment: 'pepperoni', rarity: 'rare', replies: true, playPrice: () => 0, validateConfig: (c) => ok(c ?? {}), canApply: (t, e, _c, now) => landsOn(testCutter, t, e, now) };
/** A card that keeps (`CardRules.keeps`): one play on a thread for a week, which stays on every post written in the thread while it was up. Its key names no instance's. */
export const testKeeper: CardRules = { key: 'keeper', name: 'Keeper', alignment: 'sweet', rarity: 'rare', reaches: ['thread'], lasts: { unit: 'day', count: 7 }, keeps: true, playPrice: () => 0, validateConfig: (c) => ok(c ?? {}), canApply: (t, e, _c, now) => landsOn(testKeeper, t, e, now) };
/** A card that keeps and reaches a character (`CardRules.keeps`): one play on a character for a week, which stays on every post that character writes while it was up. Its key names no instance's. */
export const testKeeperMask: CardRules = { key: 'keepermask', name: 'Keeper Mask', alignment: 'sweet', rarity: 'rare', reaches: ['character'], lasts: { unit: 'day', count: 7 }, keeps: true, playPrice: () => 0, validateConfig: (c) => ok(c ?? {}), canApply: (t, e, _c, now) => landsOn(testKeeperMask, t, e, now) };

/**
 * The four kinds of pane (`GlassTheme.panes`, the glass look plan, Task 3), each with the pane's own token names and plain numbers: the glass
 * writes them for every kind it is given, so a stand-in glass without them is not a glass the engine can apply.
 */
export const testPanes = Object.fromEntries(
  ['pane', 'bar', 'slab', 'control'].map((k) => [k, { fill: '--kb-glass-pane', solid: '--kb-glass-pane-solid', light: '--kb-glass-light', dim: 0.5, blur: 20, saturate: 1.2 }]),
);

/**
 * A glass with one plain recipe for every surface, so a screen that draws smoke (the HUD, a glass
 * page) renders; the smoke's own tests (engine/ui/glass/Smoke.test.tsx) give it real recipes.
 */
export const testGlass = {
  keys: { standard: {}, high: {} },
  smoke: {
    field: { layers: [] },
    recipes: { plain: { colors: [] } },
    surfaces: Object.fromEntries(['hud', 'hand', 'play', 'react', 'turn', 'effect', 'vending', 'trading', 'characters', 'rankings', 'log', 'settings', 'account', 'settlement', 'event', 'desktop'].map((s) => [s, 'plain'])),
  },
  panes: testPanes,
  calm: { opacity: 0.85, feather: 32 }, dim: { opacity: 0.5 },
  /* The type roles the switch reads: the smallest of each kind (the Main board's layout holds from 1440 × 16 / 20 = 1152px). */
  type: {
    label: { face: 'body', weight: 800, px: 20, phone: 16, leading: 'solid' },
    body: { face: 'body', weight: 600, px: 21, phone: 17, leading: 'open' },
  },
  weights: {}, leadings: { solid: 1, open: 1.5 }, trackings: {}, space: {}, measures: {},
  fonts: [],
  classes: {},
  orbs: { gradients: [], body: { core: '', edge: '' } },
} as unknown as Kayfa['ui']['glass'];

/** A reason's words as an instance gives them: its name, then what it pays for (the log names each by the part before the colon). */
const COUNTS = ['zero', 'one', 'two', 'three', 'four', 'five'];
const REASONS: Readonly<Record<string, string | ((n: Readonly<Record<string, number | string>>, amount?: number) => string)>> = {
  /* A reason whose words turn on the line's own amount: a boost that takes pay back is said apart from one that pays. */
  'card.boost': (_n, amount) => (amount !== undefined && amount < 0 ? 'Boost: took pay back' : 'Boost: paid more'),
  /* A reason whose words state a tunable number (the core loop design, section 6): said with the numbers it is given. */
  'heel.postedTooMuch': (n) => `Posted too much: a post past ${COUNTS[Number(n['heel.postsAllowed'] ?? 0)] ?? n['heel.postsAllowed']} in one day`,
  'heel.drewHeat': 'Drew heat: excited, negative reactions to the character\'s posts and cards',
  'heel.stoleThunder': 'Stole the thunder: a Salty card the character played on another\'s post drew more votes than the post this window',
  'heel.shrugged': 'Shrugged off: calm, positive reactions to the character\'s posts and cards',
  'face.cheered': 'Cheered: excited, positive reactions to the character\'s posts and cards',
};
const reasonWords = (reason: string, params: Readonly<Record<string, number | string>>, amount?: number) => {
  const w = REASONS[reason];
  return w === undefined ? `Settled under "${reason}"` : typeof w === 'string' ? w : w(params ?? {}, amount);
};

/**
 * A theme's preview as the build would read it, with every token the miniature draws. The values are labels, not colors (the engine holds no
 * color literal, tools/check-ui-tokens.mjs): a test reads which theme and mode a miniature was drawn from by the `page` and `banner` labels.
 */
const previewTokens = (page: string, banner: string, buttonCase = 'lowercase'): Record<string, string> => Object.fromEntries([
  ...['--kb-fg', '--kb-link', '--kb-grid', '--kb-frame', '--kb-logo-fg', '--kb-nav-bg', '--kb-nav-fg', '--kb-head-bg', '--kb-head-fg', '--kb-row-1', '--kb-row-2', '--kb-row-3', '--kb-button-bg', '--kb-button-edge', '--kb-button-fg', '--kb-button-create-bg', '--kb-button-create-edge', '--kb-button-create-fg', '--kb-radius', '--kb-font-heading'].map((t) => [t, `test${t}`]),
  ['--kb-bg', page], ['--kb-banner-bg', banner], ['--kb-button-case', buttonCase],
]);

/** Neutral art for the test world's trophy kinds (the rules' test catalog: p1, p2, p3, met), and a belt a test adds to its instance; their keys name no instance's. */
export const TEST_TROPHIES = { p1: { art: 'p1.svg' }, p2: { art: 'p2.svg' }, p3: { art: 'p3.svg' }, met: { art: 'met.svg' }, belt: { art: 'belt.svg' } } as const;
/** Neutral pieces of gear (a wide flat one, a tall one, one placed by its corner, one with two views) for a screen that draws what a character wears; their keys name no instance's. */
export const TEST_GEAR = {
  band: { default: 'front', views: { front: { art: 'band.svg', width: 4, height: 1, pivot: { x: 2, y: 0.5 } } } },
  tall: { default: 'front', views: { front: { art: 'tall.svg', width: 1, height: 2, pivot: { x: 0.5, y: 1 } } } },
  /** A picture 2 wide and 1 tall placed by its bottom-left corner. */
  corner: { default: 'front', views: { front: { art: 'corner.svg', width: 2, height: 1, pivot: { x: 0, y: 1 } } } },
  /** An item that ships two views, the default one wider than the other. */
  sided: { default: 'front', views: { front: { art: 'sided-front.svg', width: 2, height: 1, pivot: { x: 1, y: 0.5 } }, 'side-left': { art: 'sided-left.svg', width: 1, height: 1, pivot: { x: 0.5, y: 0.5 } } } },
  /** An item that ships all five views, each picture the same size and pivot (so a change of view moves nothing). */
  visor: { default: 'front', views: Object.fromEntries(['side-left', 'three-quarter-left', 'front', 'three-quarter-right', 'side-right'].map((v) => [v, { art: `visor-${v}.svg`, width: 2, height: 1, pivot: { x: 1, y: 0.5 } }])) },
} as const;

/* A small application form that places each of the two classes. */
const testApplication: ApplicationForm = {
  title: 'Test', subtitle: 'An application',
  sections: [
    { title: 'About', questions: [{ kind: 'email', key: 'email', label: 'Email' }, { kind: 'name', key: 'name', label: 'Name' }, { kind: 'pronouns', key: 'pronouns', label: 'Pronouns' }] },
    { title: 'Placement', questions: ['first', 'second'].map((key): Question => ({ kind: 'choice', key, label: `The ${key} question`, options: [{ label: 'Cheer', weights: { face: 1 } }, { label: 'Boo', weights: { heel: 1 } }] })) },
    { title: 'Waiver', questions: [{ kind: 'waiver', key: 'waiver', label: 'I agree.' }] },
  ],
  placement: { section: 'Placement', lines: ['Placing…', 'Done.'] },
};

const ui = { application: testApplication, secretEmoji: [], glass: testGlass, themes: [{ key: 'house', name: 'House', href: '/house.css', modes: 'both', preview: { light: previewTokens('house-light', 'banner-light'), dark: previewTokens('house-dark', 'banner-dark') } }, { key: 'sepia', name: 'Sepia', href: '/sepia.css', modes: 'light', preview: { light: previewTokens('sepia-light', 'banner-sepia', 'none') } }], classLooks: { face: { color: 'currentColor', description: () => 'The crowd favorite: earns from cheers.', hurtsBy: () => 'Hurt by boos.', marks: { label: 'Earns from hype, hurt by the groan', earns: ['excitedPositive'], hurts: ['boredNegative'] } }, heel: { color: 'currentColor', description: () => 'Earns heat: boos and tomatoes.', hurtsBy: () => 'Hurt by the polite shrug.', marks: { label: 'Earns from heat, hurt by the calm', earns: ['excitedNegative'], hurts: ['calmPositive'] } } }, quadrantLabels: { excitedNegative: 'Heat', excitedPositive: 'Hype', boredNegative: 'Groan', calmPositive: 'Calm' }, reasonWords, stanceLabels: { listen: 'Hearing it out', doubleDown: 'Pressing on', shrug: 'Shrugging it off' }, quadrantClasses: { excitedNegative: 'heel', excitedPositive: 'face' }, copy: { siteName: 'Test', siteTagline: 'test', roleWord: 'The Boss', staffWord: 'The staff', gameWord: 'the game', staffBoardTag: 'Staff post here; you react and spin', stickyPrefix: 'Sticky:', adminStaffPins: 'Pinned staff threads', adminUnpin: 'Unpin', adminUnpinRefused: 'That thread has no live pin.', shopName: 'Shop', marketName: 'Market', tradingPostName: 'Trading Post', reducedMotionCard: 'the test card still moves you, only instantly.' }, pips: { default: { full: 'full.svg', empty: 'empty.svg' } }, gear: TEST_GEAR, trophies: TEST_TROPHIES, cards: [], packs: {}, onboarding: { tips: Object.fromEntries(TIP_KEYS.map((k) => [k, { title: `Title of ${k}`, line: `The line of ${k}.`, ...((ACTION_TIPS as readonly string[]).includes(k) ? { action: `Action of ${k}` } : {}) }])), letter: 'A letter.' }, frontDoor: { title: 'How do we explain this', label: 'Sample thread, made up', cast: [{ key: 'ann', name: 'Ann', rank: 0, posts: 12 }, { key: 'bo', name: 'Bo', title: 'Test Talent', rank: 2, posts: 340, revealed: { class: 'heel', at: '2026-10-03T12:00:00Z' } }], posts: [{ by: 'ann', body: 'Hello there.', reactions: { fire: 2 } }, { by: 'bo', body: 'It plays up to {{setting:charactersPerPlayer}} characters.', reactions: { tea: 1, tomato: 3 }, plays: [{ card: 'whoops', by: 'ann', config: { seed: 7 }, reactions: { fire: 1 } }] }], note: 'A note. It is by invite.', prompt: { title: 'Who will you play as?', line: 'A test game.' } }, licensing: { source: 'https://example.com/source', terms: 'Test terms.', credits: [] }, conduct: { version: 1, sections: [{ key: 'person', title: 'The mask is fair game.', text: 'Roast a **character** all you like.' }, { key: 'hate', title: 'No hate.', text: 'No slurs.' }] }, guide: { markdown: '## Welcome letter\n\n<!-- kayfabb:letter -->\n\n## Classes\n\n<!-- kayfabb:classes -->', hints: { face: 'Get behind the posts you like.', heel: 'Being hated is a living.' } } } as unknown as Kayfa['ui'];

export interface WorldOptions {
  /** The address the screen opens at (a path, a query, a fragment). */
  readonly path?: string;
  readonly settings?: Partial<ScreenSettings>;
  /** A different instance for the screen and its backend (a test of a bigger vocabulary); pass the same to `buildWorld`. */
  readonly instance?: Instance;
  /** What the address's history entry carries, as a navigation with state leaves it (Back's return to a thread). */
  readonly state?: unknown;
  /** A different glass than `testGlass` (a recipe with its own calm). */
  readonly glass?: Kayfa['ui']['glass'];
  /** The instance's cards' looks, one `CardUi` per card key (none by default: every play is shown as its tag alone). */
  readonly cards?: Kayfa['ui']['cards'];
  /** How the instance's packs draw themselves, by pack key (`InstanceUi.packs`; none by default). */
  readonly packs?: Kayfa['ui']['packs'];
  /** Class looks of the test's own, in place of the test world's Face and Heel (a description that reads the settlement span). */
  readonly classLooks?: Kayfa['ui']['classLooks'];
  /** The instance's pictures for its personas, by key (`InstanceUi.avatars`); none by default. */
  readonly avatars?: Readonly<Record<string, string>>;
  /** The instance's trophy art (`InstanceUi.trophies`), in place of the test world's. */
  readonly trophies?: InstanceUi['trophies'];
  /** The instance's mark and picture for a card's back (`InstanceUi.cardBack`), which a face-down mark is drawn without. */
  readonly cardBack?: InstanceUi['cardBack'];
  /** The row layers' order (`InstanceUi.rowOrder`), outermost first. */
  readonly rowOrder?: InstanceUi['rowOrder'];
  /** The instance's secret emoji pool (`InstanceUi.secretEmoji`); empty by default. */
  readonly secretEmoji?: InstanceUi['secretEmoji'];
  /** The instance's bar colors and pictures (`InstanceUi.bars`); none by default. */
  readonly bars?: InstanceUi['bars'];
  /** A different Strategy Guide (its Markdown and hints) than the test world's small one. */
  readonly guide?: GuideUi;
  /** A different welcome letter's Markdown than the test world's one line. */
  readonly letter?: string;
  /** A different code of conduct than the test world's small one. */
  readonly conduct?: ConductUi;
  /** Different licensing (source, terms, credits) than the test world's small one. */
  readonly licensing?: Licensing;
  /** Copy words of the test's own, laid over the test world's (a marquee list). */
  readonly copy?: Partial<Kayfa['ui']['copy']>;
  /** The chance the screens draw from (`Kayfa.chance`); a seeded one unless a test picks. */
  readonly chance?: Chance;
  /** The instance's sounds (`InstanceUi.sounds`); none by default. */
  readonly sounds?: Kayfa['ui']['sounds'];
  /** The instance's glass cue map (`InstanceUi.glassSounds`); none by default. */
  readonly glassSounds?: Kayfa['ui']['glassSounds'];
  /** The instance's board sounds (`InstanceUi.boardSounds`); none by default. */
  readonly boardSounds?: Kayfa['ui']['boardSounds'];
  /** The front door's sample thread (`InstanceUi.frontDoor`), in place of the test world's. */
  readonly frontDoor?: InstanceUi['frontDoor'];
  /** The first load's boot (`fake.boot()`): the player's provider starts from it as the app's does, and the screen takes the frame's rows from it. */
  readonly boot?: Boot;
}

/**
 * Holds the backend to the reads a screen makes after it has landed: every other method of the api throws and is recorded, so a test that
 * renders a screen from its document finds any read it still makes in the first render (and, being recorded, one the screen swallows).
 * `signInAs`, the seeds, the clock and the live subscriptions are not reads, nor is `randomEvent`: a board or thread page's one roll is a chance, not a read of the page.
 */
export function holdReads(fake: Fake, allowed: readonly string[] = []): readonly string[] {
  const skip = new Set(['now', 'signInAs', 'emailOf', 'clock', 'broadcast', 'seed', 'loseNextAnswer', 'describePicture', 'onSession', 'randomEvent', ...allowed]);
  const read: string[] = [];
  for (const [name, value] of Object.entries(fake)) {
    if (typeof value !== 'function' || skip.has(name) || name.startsWith('subscribe')) continue;
    (fake as unknown as Record<string, unknown>)[name] = () => { read.push(name); return Promise.reject(new Error(`the first render read ${name}`)); };
  }
  return read;
}

/** The backend alone, for a test that must do something asynchronous (a spin) before it renders. */
export function buildWorld(settingsOverride?: Partial<ScreenSettings>, instance: Instance = testInstance): Fake {
  return createFake({ instance, settings: settingsOverride });
}

/** Render a screen on a backend made by `buildWorld`. */
/**
 * Captures the thread screen's live listener, so a test can deliver events as the server would, twice or out of order. The screen
 * subscribes in a passive effect, which can run after the post a test waited for has already been committed (React defers a passive
 * effect from a commit made outside `act`, as one made while `findBy…` polls is). So the listener it hands back is a stand-in: an
 * event delivered before the screen has subscribed waits for it and is delivered then, never dropped and never thrown on. Each event
 * goes to the latest listener subscribed.
 */
export function tapThread(fake: Fake): () => ThreadListener {
  let listener: ThreadListener | undefined;
  const waiting: ((l: ThreadListener) => void)[] = [];
  const real = fake.subscribeThread.bind(fake);
  fake.subscribeThread = (t, l) => {
    listener = l;
    const off = real(t, l);
    for (const call of waiting.splice(0)) call(l);
    return off;
  };
  const proxy: ThreadListener = {
    onAct: (a) => (listener ? listener.onAct?.(a) : void waiting.push((l) => l.onAct?.(a))),
    onTally: (act, t) => (listener ? listener.onTally?.(act, t) : void waiting.push((l) => l.onTally?.(act, t))),
    onEffect: (p, at) => (listener ? listener.onEffect?.(p, at) : void waiting.push((l) => l.onEffect?.(p, at))),
    onUnder: (parent, play, a) => (listener ? listener.onUnder?.(parent, play, a) : void waiting.push((l) => l.onUnder?.(parent, play, a))),
    onPoll: (e) => (listener ? listener.onPoll?.(e) : void waiting.push((l) => l.onPoll?.(e))),
  };
  return () => proxy;
}

export function renderIn(fake: Fake, element: ReactElement, options: WorldOptions = {}) {
  window.history.replaceState(options.state ?? null, '', options.path ?? '/');
  const kayfa: Kayfa = { api: fake, instance: options.instance ?? testInstance, ui: options.glass || options.cards || options.packs || options.classLooks || options.avatars || options.guide || options.letter || options.conduct || options.licensing || options.copy || options.cardBack || options.sounds || options.glassSounds || options.boardSounds || options.rowOrder || options.secretEmoji || options.bars || options.trophies || options.frontDoor ? { ...ui, ...(options.copy ? { copy: { ...ui.copy, ...options.copy } } : {}), ...(options.glass ? { glass: options.glass } : {}), ...(options.cards ? { cards: options.cards } : {}), ...(options.packs ? { packs: options.packs } : {}), ...(options.classLooks ? { classLooks: options.classLooks } : {}), ...(options.avatars ? { avatars: options.avatars } : {}), ...(options.guide ? { guide: options.guide } : {}), ...(options.letter ? { onboarding: { ...ui.onboarding, letter: options.letter } } : {}), ...(options.conduct ? { conduct: options.conduct } : {}), ...(options.licensing ? { licensing: options.licensing } : {}), ...(options.cardBack ? { cardBack: options.cardBack } : {}), ...(options.sounds ? { sounds: options.sounds } : {}), ...(options.glassSounds ? { glassSounds: options.glassSounds } : {}), ...(options.boardSounds ? { boardSounds: options.boardSounds } : {}), ...(options.rowOrder ? { rowOrder: options.rowOrder } : {}), ...(options.secretEmoji ? { secretEmoji: options.secretEmoji } : {}), ...(options.bars ? { bars: options.bars } : {}), ...(options.trophies ? { trophies: options.trophies } : {}), ...(options.frontDoor ? { frontDoor: options.frontDoor } : {}) } : ui, settings: { ...settings, groups: screenGroups, ...options.settings } as unknown as ScreenSettings, chance: options.chance ?? seededChance('test-world') };
  return {
    fake,
    ...render(
      <RouterProvider>
        <KayfaProvider value={kayfa}>
          <PlayerProvider api={fake} {...(options.boot ? { initial: { session: { signedIn: true, account: options.boot.account, bar: null, conductAccepted: true }, boot: options.boot, estimate: null } } : {})}>
            <BootProvider boot={options.boot ?? null}>{element}</BootProvider>
          </PlayerProvider>
        </KayfaProvider>
      </RouterProvider>,
    ),
  };
}

/** Seed a backend, open the address and render: `seeded` is whatever the seed returned. */
export function renderInWorld<T = undefined>(element: ReactElement, options: WorldOptions & { readonly seed?: (fake: Fake) => T } = {}) {
  const fake = buildWorld(options.settings, options.instance);
  const seeded = options.seed?.(fake) as T;
  return { ...renderIn(fake, element, options), seeded };
}
