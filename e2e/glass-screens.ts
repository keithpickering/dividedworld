import { expect, type Page } from '@playwright/test';
import { STORY_FACES } from '../engine/ui/story-faces.ts';
import type { Fake } from '../engine/ui/data/fake.ts';
import type { Demo } from '../web/src/demo.ts';
import { loadFaces } from './fonts.ts';
import { armCard } from './focus.ts';
import { screenAtRest, storyMovesDone } from './settled.ts';

/**
 * Every screen the glass is measured on, shared by the specs that visit them all
 * (e2e/glass-text.spec.ts reads their text, e2e/glass-layout.spec.ts their layout): the glass
 * pages, the overlays, the stories, and `open`, which brings one up ready to read. Each `Screen` names the board it is held to
 * (e2e/boards.spec.ts checks that the id is a board's) or says why it has none; `open` takes a `Probe`, the part of a screen it needs,
 * so a spec's own one-off page needs no board.
 */
export type E2eWindow = typeof globalThis & { readonly __kbFake: Fake; readonly __kbDemo: Demo };

/** Where a screen opens and how it is brought up: all `open` needs. A spec's own probe of a screen no board holds is one. */
export interface Probe {
  readonly name: string;
  /** Where it opens: a route, a moment of the boards' fixture, or a board story. */
  readonly path: string;
  /** What a player does there to bring it up, once the page is ready. */
  readonly then?: (page: Page) => Promise<void>;
  /** It is read signed out, as a player reaches it. */
  readonly signedOut?: boolean;
  /** It is read as an admin: the demo's player is made one in the app (a load starts the demo over), then the page is moved to. */
  readonly asAdmin?: boolean;
}

/** A glass screen the specs visit, each held to a board or told why not. */
export interface Screen extends Probe {
  /**
   * The board the screen is held to (e2e/boards.spec.ts compares it, or lists it in PENDING until its task builds it), by the board's
   * id; or why it has none, a sentence. A screen held by two boards names the one its manifest compares on (a phone board is its
   * 1440 board's second comparison).
   */
  readonly board: string | { readonly none: string };
}

/**
 * The demo world has nobody in the Pound: another player gives up three characters (a file open, one with no file, one with a long name and tagline), and the reader, out and back in, reads the page
 * again with them on it.
 */
async function waitingInThePound(page: Page) {
  await page.waitForFunction(() => '__kbFake' in globalThis);
  await page.evaluate(async (face) => {
    const w = globalThis as E2eWindow;
    /* The page reads its own clock, so the fake's is brought up to it: the file below is open, not closed months ago. */
    w.__kbFake.clock.advance(Math.max(0, Date.now() - w.__kbFake.clock.now()));
    const giver = w.__kbFake.seed.account('pound-giver');
    const writer = w.__kbFake.seed.account('pound-writer');
    w.__kbFake.seed.wallet(writer, 500);
    const ids = ['Spritey', 'Gloomba', 'Wigglerwigglerwigglerwiggler'].map((name) => w.__kbFake.seed.character(giver, name, 'face'));
    w.__kbFake.signInAs(giver);
    await w.__kbFake.setProfile(ids[2]!, 'Aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '', 'default');
    for (const id of ids) await w.__kbFake.giveUp(id);
    /* One with a picture, the others with their first letters. */
    w.__kbFake.seed.avatar(ids[0]!, { square: face });
    w.__kbFake.signInAs(writer);
    await w.__kbFake.writeLetter(ids[0]!, 'heel', 'I would look after it.');
    w.__kbFake.signInAs(null);
  }, STORY_FACES.green);
  await expect(page.getByRole('main').getByRole('link', { name: 'Sign in' })).toBeVisible();
  await page.evaluate(() => { const w = globalThis as E2eWindow; w.__kbFake.signInAs(w.__kbDemo.me); });
  await expect(page.getByRole('link', { name: 'Spritey' })).toBeVisible();
}

/**
 * Every glass page: the routes web/src/App.tsx's GLASS map draws on the glass, each read in full
 * (Invites is Settings › Account, where /invites now opens). The HUD is glass on every board page:
 * it is read on the Main board's moment, where it holds the most, signed out, and with a wallet
 * past its cap, the longest its figures get.
 */
export const PAGES: readonly Screen[] = [
  { name: 'My characters', board: '10-roster', path: '/characters' },
  { name: 'New character', board: '2026-11-05-backfill/23-new-character', path: '/characters/new' },
  { name: 'Edit profile', board: '2026-11-05-backfill/26-edit-profile', path: '/characters/edit' },
  { name: 'Rankings', board: '13-rankings', path: '/season?tab=rankings' },
  { name: 'Season news', board: '04-season-news', path: '/season?tab=news' },
  { name: 'Alerts', board: '02-alerts', path: '/alerts' },
  { name: 'Updates', board: '03-updates', path: '/updates' },
  { name: 'Strategy Guide', board: '2026-11-05-backfill/20-guide', path: '/guide' },
  /* Reach a person is read signed out, as the player who cannot sign in reaches it; the demo world sets its links. */
  { name: 'Reach a person', board: '2026-11-05-backfill/16-contact', path: '/contact', signedOut: true },
  { name: 'Welcome', board: '2026-11-05-backfill/19-welcome', path: '/welcome' },
  { name: 'My log, before anything has settled', board: '2026-11-05-backfill/30-log-empty', path: '/log' },
  { name: 'The wardrobe', board: '2026-11-04-cosmetics/02-dressup', path: '/wardrobe' },
  { name: 'The Vending Machine', board: '07-vending', path: '/vending' },
  { name: 'The Trading Post', board: { none: 'plain glass on the page recipe: no board draws it, and the plan has the owner check it by eye' }, path: '/trading' },
  /* The Pound, with characters waiting (the Pound plan, Task 14): a file open, and names long enough to wrap. */
  { name: 'The Pound', board: { none: 'plain glass on the page recipe: no board draws it, and the plan has the owner check it by eye' }, path: '/pound', then: waitingInThePound },
  { name: 'The hand, open', board: '05-cards', path: '/b/general', then: async (page) => { await page.getByRole('button', { name: /^Hand, \d+ postcards?$/ }).click(); } },
  /* The armed card, with its floating tag where the layout keeps the hand open to show it. */
  {
    name: 'The hand, with a card armed',
    board: '05-cards',
    path: '/b/general',
    then: async (page) => {
      await page.getByRole('button', { name: /^Hand, \d+ postcards?$/ }).click();
      await armCard(page, /^Whoops!, Salty\b/);
    },
  },
  { name: 'Settings', board: '11-settings', path: '/settings' },
  /* Where a provider sends the browser back, opened by a browser that began nothing: it says so. */
  { name: 'Connect, with no trip', board: { none: 'plain glass on the account pages\' own look: no board draws it' }, path: '/connect' },
  /* The admin queue, with the form for how players reach the admins (AdminContact), read as an admin. */
  { name: 'The admin queue', board: '2026-11-05-backfill/37-admin-queue', path: '/admin/queue', asAdmin: true },
  /* The machine's admin page, read as an admin: the strip under its lead, the slots, one Save changes. */
  { name: 'The machine\'s admin page', board: '2026-11-07-booster-packs/05-admin', path: '/admin/machine', asAdmin: true },
  /* The reports admin page, read as an admin: the open reports, the edits waiting for a second look and the failed mail. No board draws it (its story is engine/ui/admin/Reports.stories.tsx). */
  { name: 'The reports admin page', board: { none: 'plain glass on the admin queue\'s own look: no board draws it' }, path: '/admin/reports', asAdmin: true },
  /* The jobs admin page, read as an admin: the table of scheduled jobs. Its board story (Boards/00 Admin jobs) is held by no manifest. */
  { name: 'The jobs admin page', board: { none: 'plain glass on the admin queue\'s own look: no manifest holds its story' }, path: '/admin/jobs', asAdmin: true },
  /* The account links admin page, read as an admin: the open flags of each signal and a known link (the demo sets them: web/src/demo.ts). Its board story (Boards/00 Admin links) is held by no manifest. */
  { name: 'The links admin page', board: { none: 'plain glass on the admin queue\'s own look: no manifest holds its story' }, path: '/admin/links', asAdmin: true },
  /* The trophies and gear admin page, read as an admin: the strip, the three forms, the recent awards and the failures. Its board is held by e2e/boards/2026-11-04-cosmetics/05-admin.ts. */
  { name: 'The trophies admin page', board: '2026-11-04-cosmetics/05-admin', path: '/admin/trophies', asAdmin: true },
  /* Updates as an admin with Write an update open, and its preview of what everyone will see. */
  {
    name: 'Updates, with Write an update open', board: '2026-11-05-backfill/38-write-update', path: '/updates', asAdmin: true,
    then: async (page) => { await page.getByRole('button', { name: 'Write an update' }).click(); await expect(page.getByRole('form', { name: 'Write an update' })).toBeVisible(); },
  },
  { name: 'Settings › The board', board: '2026-11-06-board-look/19-theme-picker', path: '/settings?section=board' },
  { name: 'Settings › Account, with the invites', board: '2026-11-05-backfill/33-settings-account', path: '/settings?section=account' },
  { name: 'Sign in', board: '2026-11-05-backfill/14-sign-in', path: '/sign-in', signedOut: true },
  { name: 'Register', board: { none: 'the application: no backfill board draws it, and the owner checks it by eye against docs/research/2026-12-30-fighter-application/' }, path: '/register?invite=ab12cd34', signedOut: true },
  { name: 'The HUD, on the Main board\'s moment', board: '01-main', path: '/?fixture=boards&moment=01-main' },
  { name: 'The HUD, signed out', board: '2026-11-05-backfill/17-front-door', path: '/b/general', signedOut: true },
  {
    name: 'The HUD, with a wallet past its cap',
    board: '2026-11-05-backfill/35-hud-cap',
    path: '/b/general',
    then: async (page) => {
      /* A full wallet puts the demo's estimate wholly past the cap; the HUD reads the wallet when the account changes, out and back in. */
      await page.waitForFunction(() => '__kbFake' in globalThis);
      await page.evaluate(() => {
        const w = globalThis as E2eWindow;
        w.__kbFake.seed.wallet(w.__kbDemo.me, 600);
        w.__kbFake.signInAs(null);
      });
      await expect(page.locator('.kb-hud-orbs')).toHaveCount(0);
      await page.evaluate(() => { const w = globalThis as E2eWindow; w.__kbFake.signInAs(w.__kbDemo.me); });
      await expect(page.locator('.kb-hud-orbs .kb-orbs-over, .kb-hud-orbs-note .kb-orbs-over')).toHaveText(/^\+\d\.\d\d est\. past the cap$/u);
    },
  },
];

/** Every glass overlay (engine/ui/glass/Overlay.tsx), opened from where a player opens it. */
export const OVERLAYS: readonly Screen[] = [
  {
    name: 'The React picker, from a post',
    board: '03-react',
    path: '/b/general',
    then: async (page) => {
      await page.getByRole('link', { name: 'Who keeps reacting with a thumbs up?', exact: true }).click();
      await page.locator('#post-3').getByRole('button', { name: 'React' }).click();
      await expect(page.getByRole('dialog', { name: /^React to / })).toBeVisible();
    },
  },
  {
    name: 'The Turn modal, from My characters',
    board: '06-turn',
    path: '/characters',
    then: async (page) => {
      await page.getByRole('tablist', { name: /^Roster, /u }).getByRole('tab', { name: /^Pipewrench/u }).click();
      await page.getByRole('button', { name: 'Turn Pipewrench' }).click();
      await expect(page.getByRole('dialog', { name: 'Turn Pipewrench' })).toBeVisible();
    },
  },
  {
    name: 'The Reveal modal, from My characters',
    board: '2026-11-05-backfill/25-reveal',
    path: '/characters',
    then: async (page) => {
      await page.getByRole('tablist', { name: /^Roster, /u }).getByRole('tab', { name: /^Pipewrench/u }).click();
      await page.getByRole('button', { name: "Reveal Pipewrench's class" }).click();
      await expect(page.getByRole('dialog', { name: "Reveal Pipewrench's class" })).toBeVisible();
    },
  },
  {
    name: 'The Vending Machine\'s card info, from a slot',
    board: '2026-11-05-backfill/34-vending-info',
    path: '/vending',
    then: async (page) => {
      await page.getByRole('button', { name: 'About Whoops!' }).click();
      await expect(page.getByRole('dialog', { name: 'Whoops!' })).toBeVisible();
    },
  },
  /* Kept at the end: e2e/light.spec.ts opens the first overlay as the React picker. */
  {
    name: 'The letter form, from the Pound',
    board: { none: 'plain glass on the dialog\'s recipe: no board draws it, and the plan has the owner check it by eye' },
    path: '/pound',
    then: async (page) => {
      await waitingInThePound(page);
      await page.getByRole('button', { name: 'Write a letter for Spritey' }).click();
      await expect(page.getByRole('dialog', { name: 'A letter for Spritey' })).toBeVisible();
    },
  },
];

/**
 * An overlay that opens on its own on the boards' fixture, whose account is the fixture's and not the demo world's: read in
 * the first run only, as the stories are (the runs below sign in as the demo's player, which this fixture has no use for).
 */
export const FIXTURE_OVERLAYS: readonly Screen[] = [
  {
    name: 'Stick Around\'s view, taking the reader over on the Hold board\'s moment',
    board: '08-hold',
    path: '/?fixture=boards&moment=08-hold',
    then: async (page) => { await expect(page.getByRole('dialog', { name: 'Stick Around' })).toBeVisible({ timeout: 10_000 }); },
  },
  {
    /* The Cards board's moment: the hand, the card armed, then the post's own button, which opens the form on the post. */
    name: 'The play form, on the Cards board\'s moment',
    board: '05-cards',
    path: '/?fixture=boards&moment=05-cards',
    then: async (page) => {
      await page.getByRole('button', { name: /^Hand, \d+ postcards?$/ }).click();
      await armCard(page, /^Whoops!, Salty\b/);
      await page.getByRole('button', { name: /^Play Whoops! on post \d+$/u }).last().click();
      await expect(page.getByRole('dialog', { name: 'Whoops!' })).toBeVisible();
    },
  },
];

/**
 * The log and the settlement's summary, at the Log and Settlement boards' moments, where they hold lines (the demo world's
 * log has none), and the log's breakdown open, which no board draws (its story, "12 Log, open"). The summary is the
 * `calmAll` surface: every line on it, large text too, stands in a calm. Read in the first runs only, as the overlays above
 * are. The other board stories are the boards' drawings for the board match, whose screens are read above as the app draws them.
 */
export const SETTLEMENT: Screen = { name: 'The settlement\'s summary, on the Settlement board\'s moment', board: '09-settlement', path: '/?fixture=boards&moment=09-settlement' };
/** A Lens story opens its Lens on its own once the thread is read; the lines are read when it stands. */
/* The Lens opens over a post whose card effects load on first use (instances/divided-world/ui/cards.ts); its text is read once they have landed, as the page behind it is then what the reader sees. */
const lensOpen = async (page: Page) => { await expect(page.getByRole('dialog', { name: 'Cards on this post' })).toBeVisible({ timeout: 15_000 }); await page.waitForLoadState('networkidle'); };
/** The panes' story, read at the page's own preferences and, in glass-text.spec.ts, again with the page marked `data-kb-pane-solid`. */
export const PANES: Screen = { name: 'The panes, in its story', board: { none: 'the panes have no design board; the glass text, layout and accessibility checks hold them' }, path: '/?fixture=boards&story=boards-glass-pane--main' };
/** The connected accounts' stories on Sign in, Register and `/connect`: no design board draws them but the design's two pictures of Sign in. */
const connectStory = (name: string, story: string, then?: Screen['then']): Screen => ({ name, board: { none: 'no design board draws it; the glass text, layout and accessibility checks hold it' }, path: `/?fixture=boards&story=boards-00-signing-in-with-a-connected-account--${story}`, ...(then && { then }) });
/** The event band's stories (engine/ui/thread/EventBand.board.stories.tsx), each held to the glass's own rules: the band has no design board but the pictures the plan shows. */
const bandStory = (name: string, story: string): Screen => ({ name, board: { none: 'the event band has no design board; the plan\'s pictures, and the glass text, layout and accessibility checks, hold it' }, path: `/?fixture=boards&story=boards-30-event-band--${story}` });
export const BAND_STORIES: readonly Screen[] = [
  bandStory('The event band, its five stories, in its story', 'five'),
  bandStory('The event band, its five stories under high contrast, in its story', 'five-high-contrast'),
  bandStory('The event band, a reveal for each class, in its story', 'six-classes'),
  bandStory('The event band, a Turn that has landed, in its story', 'turn-landed'),
  bandStory('The event band, three on a page, in its story', 'three-bands'),
  /* The debut band (docs/plans/2026-12-15-debut-band-plan.md, Task 8): a new character's first post as a reply and as a thread's opening, a debut with a reveal and a Turn, and the first under high contrast. */
  bandStory('The debut band, before a reply, in its story', 'debut-reply'),
  bandStory('The debut band, before a reply, under high contrast, in its story', 'debut-reply-high-contrast'),
  bandStory('The debut band, before a thread\'s opening post, in its story', 'debut-opening'),
  bandStory('The debut band, with a reveal and a Turn, in its story', 'debut-mixed'),
  /* A first debut and an adopted character's re-debut on one page (docs/plans/2026-12-21-the-pound-re-debut-plan.md, Task 2). */
  bandStory('The debut band and a re-debut, in its story', 'redebut-mixed'),
];
/** The move band's stories (engine/ui/thread/MoveBand.board.stories.tsx): a move's thread in force, after each ending and a keep, and a bundle of three; it has no design board but the plan's pictures. */
const moveStory = (name: string, story: string): Screen => ({ name, board: { none: 'the move band has no design board; the plan\'s pictures, and the glass text, layout and accessibility checks, hold it' }, path: `/?fixture=boards&story=boards-31-move-band--${story}` });
export const MOVE_STORIES: readonly Screen[] = [
  moveStory('The move band, in force, in its story', 'in-force'),
  moveStory('The move band, in force, under high contrast, in its story', 'in-force-high-contrast'),
  moveStory('The move band, in force, with the smoke off, in its story', 'in-force-smoke-off'),
  moveStory('The move band, demand met, in its story', 'met'),
  moveStory('The move band, demand met, under high contrast, in its story', 'met-high-contrast'),
  moveStory('The move band, ran out, in its story', 'expired'),
  moveStory('The move band, reversed, in its story', 'reversed'),
  moveStory('The move band, overturned, in its story', 'overturned'),
  moveStory('The move band, unmet, in its story', 'unmet'),
  moveStory('The move band, set aside at a handover, in its story', 'superseded'),
  moveStory('The move band, used up at a handover, in its story', 'spent'),
  moveStory('The move band, kept by the new Boss, in its story', 'kept'),
  moveStory('The move band, a bundle of three, in its story', 'bundle'),
];
/**
 * A thread spun from a reveal, opened on its ORIGIN box, which keeps its one line and draws no band (the design's section 9). It holds no glass text and no window of the glass, so the specs that read
 * those screens leave it out; e2e/glass-rest.spec.ts reads that it draws the line and no band.
 */
export const BAND_ORIGIN: Screen = bandStory('The event band\'s ORIGIN box, in its story', 'origin-box');
export const STORIES: readonly Screen[] = [
  { name: 'My log, on the Log board\'s moment', board: '12-log', path: '/?fixture=boards&moment=12-log' },
  SETTLEMENT,
  { name: 'My log before anything has settled, in its story', board: '2026-11-05-backfill/30-log-empty', path: '/?fixture=boards&story=boards-12-log--empty' },
  { name: 'My log with a settlement\'s posts open, in its story', board: '2026-11-05-backfill/31-log-open', path: '/?fixture=boards&story=boards-12-log--open' },
  /* The emailed link's panel on the sign-in screen (engine/ui/account/SignIn.board.stories.tsx): no design board draws it, so it is held to the glass's own rules. */
  { name: 'The link panel, ready, in its story', board: { none: 'the emailed link\'s panel has no design board; the glass text, layout and accessibility checks hold it' }, path: '/?fixture=boards&story=boards-00-sign-in--link-ready' },
  { name: 'The link panel, with this browser already signed in, in its story', board: { none: 'the emailed link\'s panel has no design board; the glass text, layout and accessibility checks hold it' }, path: '/?fixture=boards&story=boards-00-sign-in--link-already-signed-in' },
  {
    name: 'The link panel, signed in, in its story',
    board: { none: 'the emailed link\'s panel has no design board; the glass text, layout and accessibility checks hold it' },
    path: '/?fixture=boards&story=boards-00-sign-in--link-signed-in',
    then: async (page) => { await page.getByRole('button', { name: 'Sign in', exact: true }).click(); await expect(page.getByText(/^You are signed in as /u)).toBeVisible(); },
  },
  /* Signing in with a connected account (engine/ui/account/Providers.board.stories.tsx): what Sign in and Register draw past their buttons at rest, which the pages above read. */
  connectStory('Sign in, Bluesky\'s handle step, in its story', 'handle-step', async (page) => { await page.getByRole('button', { name: 'Continue with Bluesky / atproto' }).click(); await expect(page.getByRole('textbox', { name: 'Your handle' })).toBeVisible(); }),
  connectStory('Connect, an account nobody here holds, in its story', 'unknown-account'),
  connectStory('Sign in, with an account waiting to be connected, in its story', 'waiting-on-sign-in'),
  connectStory('Register, with an account waiting to be connected, in its story', 'waiting-on-register'),
  /* The booster packs boards' story (engine/ui/vending/Packs.board.stories.tsx): the machine with the Booster picked. The reveal is not read here: it is a window-wide dark layer over the machine with no smoke under its words, and these read glass text on smoke; the board match and a11y read it. */
  { name: 'The machine with a Booster picked, in its story', board: '2026-11-07-booster-packs/01-machine', path: '/?fixture=boards&story=boards-booster-packs--machine', then: async (page) => { await page.getByRole('button', { name: /^Buy Booster, / }).click(); } },
  /* The panes' story (engine/ui/glass/Pane.board.stories.tsx): each kind of pane on the page's own smoke. A line in one is read against the kind's worst pixel (the ceilings file's `panes`). */
  PANES,
  /* The event band (engine/ui/thread/EventBand.board.stories.tsx): a reveal or an announced Turn as a window of the glass in a thread. Read under reduced motion (these specs'), so each is at rest with its class's air; the six classes' story draws each class's tint; the high contrast one's world chooses high contrast, so every spec reads it under it. No design board draws them. */
  ...BAND_STORIES,
  /* The move band (engine/ui/thread/MoveBand.board.stories.tsx): a move's band in a thread of Staff Announcements, in force and after each ending, read at rest under reduced motion like the event band's. */
  ...MOVE_STORIES,
  /* The Lens, on each tab with Who unfolded, for a reader and for the post's author: glass type over the 2003 post. */
  { name: 'The Lens on Whoops!, Who unfolded, in its story', board: '2026-11-05-backfill/28-lens', path: '/?fixture=boards&story=boards-01-lens--lens-whoops-who', then: lensOpen },
  /* Five kinds on the post (Whoops!, Stick Around, Glitter Bomb, Autocorrect, Force Field): the tab strip scrolls, and board 28's manifest holds it. */
  { name: 'The Lens with five kinds, its tabs one row that scrolls, in its story', board: '2026-11-05-backfill/28-lens', path: '/?fixture=boards&story=boards-01-lens--five-kinds', then: lensOpen },
  { name: 'The Lens on Stick Around, Who unfolded, in its story', board: '2026-11-05-backfill/29-lens-states', path: '/?fixture=boards&story=boards-01-lens--lens-stick-around-who', then: lensOpen },
  { name: 'The author\'s Lens on Whoops!, in its story', board: '2026-11-05-backfill/29-lens-states', path: '/?fixture=boards&story=boards-01-lens--lens-author-whoops-who', then: lensOpen },
  /*
   * The Lens opened inside Stick Around's view (story `held-inside`) is not read here: the Lens stands over the view's tag and, at a phone,
   * over the checkbox's words, as the mockup's held shot does, and a line it covers is read through the Lens's own pixels. The view's lines are
   * read above with the Lens closed (the Hold board's moment), and the Lens's lines on the post's own page.
   */
];

/** The demo world starts signed in, and starts over on a load: sign out in the app. */
async function signOut(page: Page) {
  await page.goto('/settings?section=account');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('region', { name: 'Game HUD' }).getByRole('link', { name: 'Sign in' })).toBeVisible();
}

/** Moves the app to `path` as a link does, without a load, so the signed-out session stays. */
async function goInApp(page: Page, path: string) {
  await page.evaluate((to) => { history.pushState(null, '', to); window.dispatchEvent(new PopStateEvent('popstate')); }, path);
}

/** The demo world's player becomes an admin, in the app, from a page the admin does not need (the queue itself is moved to after). */
async function makeAdmin(page: Page) {
  await page.goto('/settings');
  await page.waitForFunction(() => '__kbFake' in globalThis);
  await page.evaluate(() => { const w = globalThis as E2eWindow; w.__kbFake.seed.admin(w.__kbDemo.me, true); });
  /* Boot (and with it the admin flag every screen and the menu take from it) was read before the flag was seeded, and is read once per account
     (engine/ui/boot.tsx): out and back in as the same player reads it afresh, as the HUD's wallet screen does. */
  await page.evaluate(() => { const w = globalThis as E2eWindow; w.__kbFake.signInAs(null); });
  await expect(page.getByRole('main').getByRole('link', { name: 'Sign in' })).toBeVisible();
  await page.evaluate(() => { const w = globalThis as E2eWindow; w.__kbFake.signInAs(w.__kbDemo.me); });
  await expect(page.getByRole('link', { name: 'Admin' })).toBeVisible();
}

/** Opens a screen ready to read: a glass page when its menu bar shows, a board page when its HUD does, a story once rendered. */
export async function open(page: Page, s: Probe) {
  if (s.signedOut) await signOut(page);
  if (s.asAdmin) await makeAdmin(page);
  if (s.signedOut || s.asAdmin) await goInApp(page, s.path);
  else await page.goto(s.path);
  const ready = s.path.includes('story=')
    ? page.locator('#root > *').first()
    /* The settlement's summary has no menu bar: its heading says it is drawn. */
    : page.getByRole('navigation', { name: 'Menu' }).or(page.getByRole('region', { name: 'Game HUD' })).or(page.getByRole('heading', { level: 1, name: 'While you were away' })).first();
  await expect(ready).toBeVisible();
  /* A story's own presses and scrolls are made before the screen's (engine/ui/story-moves.ts). */
  await storyMovesDone(page);
  await s.then?.(page);
  /*
   * The screen is drawn, not only its frame: a glass screen loads on first use (web/src/App.tsx), and one that reads its data says
   * so with aria-busy until it lands (My characters, until the player is read). What lands can move the page: the roster opens on
   * the chosen character and scrolls it into view, 343px down at 200% text on a phone, under a measure that had already begun.
   */
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  /* Its entrance is over: a measure of what a pointer finds, or of where a part stands, is taken at rest (engine/ui/glass/enter.ts). */
  await screenAtRest(page);
  await loadFaces(page);
}

