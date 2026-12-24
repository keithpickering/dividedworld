/**
 * The deck's stage (docs/plans/2026-12-21-effects-deck-plan.md, Task 7; docs/plans/2026-12-21-effects-deck-design.md, section 2): the board the Effects
 * Deck's takes are filmed on, built as the hype stage is (../hype/Stage.board.stories.tsx): a small world of its own on the fake (deck-world.ts), drawn
 * as the app draws it, with the fake handed to the page as `window.__kbDeck`. Only the end-to-end build's story route and Storybook draw it; the app
 * exposes nothing.
 *
 * The address dresses the stage: `look=<theme key>` is the forum's theme as the player's own preference (`default` when absent), and `mode=light|dark`
 * its mode (for `house`, which holds both); `as=<a DECK_CAST key or author:<name>>` is the seat: that seat's player is signed in and its character is the one the HUD plays
 * (`author:<name>` is one of the snapshot's own characters, played by the player who holds it; no seat: a reader who holds no character; `seatAs` changes it in place); `view=thread:<id>` shows one of the snapshot's threads (by its index, `0`, `1`, ..., or its id as seeded), or a thread a take wrote on the fake (by its id), and `view=end` the end card's
 * ground (a screen of its own: the glass's air, moving, with the title lockup reading "Divided World" and its fact strip "dw.gripe", and no other words); `world=snapshot` reads `world.json`, and the sample (`world.sample.json`) is read otherwise, and always when `world.json` is absent.
 * The root says which it read in `data-deck-world` (`sample` or `snapshot`), and carries `data-deck-real` while the HUD plays one of the five real characters: the class
 * each is seeded with is made up for the film, so the HUD's class line is not shown for them (stage.css). The film's own cast keeps theirs.
 *
 * Tips are off, motion is full (Smooth), smoke is full, game sound is on and the sound captions are hidden, always: the deck is filmed with its sound
 * and without its captions. As the stage mounts it asks for the haze's loop to move on a software renderer too (`allowSoftwareMotion`), the solids to be
 * drawn on one (`allowSoftware`) and every smoked post at its first rung (`forceFogLevel(0)`), and it asks for the loop itself (`HazeLoop`: the switch alone
 * moves nothing, since only the app's shell asks); as it unmounts it turns the three back and lets the loop go.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { stageSound } from '../../../../engine/ui/audio/sound.ts';
import { applyAppearance } from '../../../../engine/ui/appearance.ts';
import { useKayfa } from '../../../../engine/ui/context.tsx';
import type { Fake } from '../../../../engine/ui/data/fake.ts';
import { Frame } from '../../../../engine/ui/frame/Frame.tsx';
import { Page } from '../../../../engine/ui/glass/Page.tsx';
import { allowSoftwareMotion } from '../../../../engine/ui/glass/haze-motion.ts';
import { HazeLoop, useHazeMotion } from '../../../../engine/ui/glass/haze-motion-react.tsx';
import { LoadedThread } from '../../../../engine/ui/loaded.tsx';
import { hudKey, usePlayer } from '../../../../engine/ui/player.tsx';
import { storyLater, storyWork } from '../../../../engine/ui/story-moves.ts';
import type { World } from '../../../../engine/ui/story.tsx';
import type { DeckSnapshot } from '../../../../tools/deck/snapshot.ts';
import { forceFogLevel } from '../hot-box/ladder.ts';
import { allowSoftware } from '../steel-chair/solid.ts';
import { DECK_CAST, seedDeck, type DeckWorld } from './deck-world.ts';
import { EndCard } from './EndCard.tsx';
import { takeHouseOff } from './house-off.ts';
import { Label } from './Label.tsx';
import './stage.css';
import sample from './world.sample.json';

interface Deck extends DeckWorld {
  readonly fake: Fake;
  /** The snapshot the stage read: `sample` or `snapshot`. */
  readonly read: 'sample' | 'snapshot';
  /** The seat the page is signed in as (a `DECK_CAST` key, or `author:<name>`), or null for the reader. */
  readonly seat: string | null;
  /**
   * Changes the seat in place (null for the reader): signs in as it, holds its character for the HUD, puts the stage's look and preferences on its account and
   * draws the view again. A key that is no seat is refused, naming it.
   */
  readonly seatAs: (key: string | null) => Promise<void>;
  /** A seat key's player and character (a `DECK_CAST` key, or `author:<name>` of `authors`). A key that is neither is refused, naming it and those there are. */
  readonly seatOf: (key: string) => Seat;
  /**
   * Signs the page back in as its own seat (or the reader), at once, after a take signed in as another to act for it. The seat's character is kept for
   * the HUD first: the HUD forgets an account's character as another signs in, and the sample's authors share an account.
   */
  readonly signBack: () => void;
  /** The reader's account: a player who holds no character. */
  readonly reader: string;
  /** Shows another screen in place (`thread:<id or index>`, `end`), drawn afresh from what the fake holds now. */
  readonly show: (view: string) => void;
  /** Puts another look on the page in place, as the player's own preference: a theme key, and for `house` its mode. */
  readonly look: (key: string, mode?: 'light' | 'dark') => Promise<void>;
  /** Shows the card's label over the stage, coming in (Label.tsx). */
  readonly label: (cardKey: string) => void;
  /** Turns the label to going out; it is taken away once its out has played. */
  readonly unlabel: () => void;
  /** Puts the haze's loop at `seconds` of its own time: it has been playing since the stage loaded, on the wall clock, so where it stands differs from shoot to shoot. */
  readonly hazeAt: (seconds: number) => void;
  /** The Front Door's own pictures of its cast, by name (front-door.ts), for a take that writes a post as one of them. */
  readonly faces: Readonly<Record<string, { readonly square?: string; readonly portrait?: string }>>;
  /**
   * Makes another player, holding one character named `name` (in the Front Door's picture of that name where it has one, `faces`), and seats it under `key`,
   * so `seatAs(key)` signs it in as it does a `DECK_CAST` seat: for a take whose players outnumber the film's cast. A key that is a seat already is refused, and
   * so is a name a seat already has.
   */
  readonly addSeat: (key: string, name: string) => { readonly account: string; readonly character: string };
}
declare global { interface Window { __kbDeck?: Deck } }

type Seat = DeckWorld['seats'][string];
const AUTHOR = 'author:';
/** The HUD's character for a seat, kept before its sign-in, since the HUD reads it as it reads the account. */
function holdHud(seat: Seat): void {
  try { globalThis.localStorage?.setItem(hudKey(seat.account), seat.character); } catch { /* a private window keeps nothing; the HUD plays its first character */ }
}
function seatOf(world: DeckWorld, key: string): Seat {
  const [from, name] = key.startsWith(AUTHOR) ? [world.authors, key.slice(AUTHOR.length)] : [world.seats, key];
  if (!Object.hasOwn(from, name)) throw new Error(`the deck has no seat "${key}": its seats are ${[...Object.keys(world.seats), ...Object.keys(world.authors).map((n) => AUTHOR + n)].join(', ')}`);
  return from[name]!;
}

/** `world.json` where it exists (the owner commits it, O1); the build runs without it. */
const FILES = import.meta.glob<DeckSnapshot>('./world.json', { eager: true, import: 'default' });

const ASKED = new URLSearchParams(globalThis.location?.search ?? '');
const LOOK = ASKED.get('look') ?? 'default';
const MODE = ASKED.get('mode');
const VIEW = ASKED.get('view') ?? 'thread:0';
const SEAT = ASKED.get('as');
/**
 * The Wiggler sheet's address on the stage. A post draws a picture only from an https address, and the bundled file's (what `seedDeck` puts in) is the page's own,
 * which a preview serves over http: so the stage names the address the camera answers for the same file (tools/hype/stage.mjs's `SERVE`), as the hype stage's post does.
 */
const SHEET = 'https://dw.gripe/hype/wiggler-sheet.gif';
const drawable = (shot: DeckSnapshot | undefined): DeckSnapshot | undefined =>
  shot && (JSON.parse(JSON.stringify(shot).replaceAll('[img]wiggler-sheet.gif[/img]', `[img]${SHEET}[/img]`)) as DeckSnapshot);
const SNAPSHOT = ASKED.get('world') === 'snapshot' ? drawable(FILES['./world.json']) : undefined;
const READ: 'sample' | 'snapshot' = SNAPSHOT === undefined ? 'sample' : 'snapshot';

let made: (DeckWorld & { readonly reader: string }) | null = null;

const world: World = (fake) => {
  const seeded = seedDeck(fake, SNAPSHOT ?? (sample as unknown as DeckSnapshot));
  const seat = SEAT === null ? null : seatOf(seeded, SEAT);
  made = { ...seeded, reader: fake.seed.account('deck-reader', { seasoned: true }) };
  fake.signInAs(seat === null ? made.reader : seat.account);
  if (seat !== null) holdHud(seat);
};

/** The longest the label's out plays (label.css: the back slab's 150ms delay and 240ms wipe), with room to spare, at the research page's time scale of 1. */
const OUT_MS = 600;

/** The stage's preferences, set as the signed-in player: the look, full motion and smoke, the sound on and its captions off, and no tip left to open. */
async function dress(fake: Fake, key: string, mode: string | null) {
  await fake.setPreferences({ theme: key, ...(mode === 'light' || mode === 'dark' ? { mode } : {}), motion: 'full', smoke: 'full', effects: 'bright', gameSound: 'on', captions: 'off' });
  await fake.skipTips();
}

function Staged() {
  const { api, ui, instance } = useKayfa();
  const controller = useHazeMotion();
  const [ready, setReady] = useState(false);
  const [labeled, setLabeled] = useState<{ readonly card: string; readonly phase: 'in' | 'out'; readonly take: number } | null>(null);
  useEffect(() => {
    if (labeled?.phase !== 'out') return;
    return storyLater(() => { setLabeled(null); }, OUT_MS);
  }, [labeled]);
  const [shown, setShown] = useState<{ readonly view: string; readonly epoch: number }>({ view: VIEW, epoch: 0 });

  /*
   * The three switches go on in a layout effect, which runs before any passive effect: HazeLoop's `request` (a passive effect of a child) must find the
   * software switch already on, or the controller asks the renderer and keeps its no. The cleanup turns them off and then lets the loop go: the controller is the
   * page's, and a request this stage made stands until another is made (`request(undefined, level)` is the loop's release).
   */
  useLayoutEffect(() => {
    allowSoftwareMotion(true);
    allowSoftware(true);
    forceFogLevel(0);
    return () => {
      allowSoftwareMotion(false);
      allowSoftware(false);
      forceFogLevel(null);
      controller.request(undefined, 'full');
    };
  }, [controller]);
  useEffect(() => stageSound({ gameSound: 'on' }), []);
  /* Before anything is painted: the look the address asks for is then the page's only theme, as on the site. */
  useLayoutEffect(() => takeHouseOff(document), []);

  useEffect(() => {
    let live = true;
    void storyWork((async () => {
      const as = SEAT === null ? made?.reader : made && seatOf(made, SEAT).account;
      if (as === undefined) return;
      (api as Fake).signInAs(as);
      await dress(api as Fake, LOOK, MODE);
      for (const c of instance.cards) await api.closeCue(c.key);
      if (live) setReady(true);
    })()).catch((e: unknown) => { console.error('the deck could not be set', e); });
    return () => { live = false; };
  }, [api, instance]);

  /* The look goes on the page as the app puts a player's on, and its sheet is moved to the end of the head (the hype stage says why). */
  const [dressed, setDressed] = useState(0);
  /* Counts the changes of seat alone: a change of look is no reason to take the HUD back to the seat's character. */
  const [seated, setSeated] = useState(0);
  /* The look and seat as they stand now: a change of seat puts the same look on the next account, and `seat` is read through a getter. */
  const lookNow = useRef<{ key: string; mode: string | null }>({ key: LOOK, mode: MODE });
  const seatNow = useRef<string | null>(SEAT);
  useEffect(() => {
    if (!ready) return;
    void storyWork(api.preferences()).then((p) => {
      applyAppearance(document, p, ui.themes, ui.glass);
      const sheet = document.querySelector('link#kb-theme');
      if (sheet) document.head.append(sheet);
    });
  }, [api, ui, ready, dressed]);

  /*
   * The sample's authors share one player, so a change from one to another is no change of account to the HUD, which would go on playing the
   * character it read: it is told, once the account it holds is the seat's. Only a change of seat or account tells it, so a character picked on
   * the HUD by hand stays.
   */
  const player = usePlayer();
  useEffect(() => {
    if (!made || seatNow.current === null) return;
    const seat = seatOf(made, seatNow.current);
    if (player.session.account === seat.account && player.loaded) player.setHudCharacter(seat.character);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the seat's change is `seated`, and `setHudCharacter` changes with the account alone
  }, [seated, player.session.account, player.loaded]);

  useEffect(() => {
    if (!made || !ready) return;
    /** Every name a seat has, so a take's own player is never a second of one. */
    const seated = new Set(DECK_CAST.map((c) => c.name));
    const deck: Deck = {
      ...made, fake: api as Fake, read: READ,
      get seat() { return seatNow.current; },
      seatAs: async (key) => {
        const seat = key === null ? null : seatOf(made!, key);
        if (seat !== null) holdHud(seat);
        (api as Fake).signInAs(seat === null ? made!.reader : seat.account);
        await dress(api as Fake, lookNow.current.key, lookNow.current.mode);
        for (const c of instance.cards) await api.closeCue(c.key);
        seatNow.current = key;
        setDressed((n) => n + 1);
        setSeated((n) => n + 1);
        setShown((s) => ({ view: s.view, epoch: s.epoch + 1 }));
      },
      seatOf: (key) => seatOf(made!, key),
      signBack: () => {
        const seat = seatNow.current === null ? null : seatOf(made!, seatNow.current);
        if (seat !== null) holdHud(seat);
        (api as Fake).signInAs(seat === null ? made!.reader : seat.account);
      },
      show: (view) => { setShown((s) => ({ view, epoch: s.epoch + 1 })); },
      look: async (key, mode) => { lookNow.current = { key, mode: mode ?? null }; await dress(api as Fake, key, mode ?? null); setDressed((n) => n + 1); },
      /* Each call is a fresh label (its own `take`), so its in plays from the start and its foot is read from the HUD as it is now. */
      label: (card) => { setLabeled((l) => ({ card, phase: 'in', take: (l?.take ?? 0) + 1 })); },
      unlabel: () => { setLabeled((l) => (l === null ? l : { ...l, phase: 'out' })); },
      hazeAt: (seconds) => {
        const loop = controller.video();
        if (!loop) throw new Error("the haze's loop is not playing, so it cannot be put at a time");
        loop.currentTime = seconds;
      },
      faces: Object.fromEntries(ui.frontDoor.cast.map((c) => [c.name, { square: c.avatarSquare, portrait: c.avatarPortrait }])),
      addSeat: (key, name) => {
        const seats = made!.seats as Record<string, { account: string; character: string }>;
        if (seats[key] !== undefined) throw new Error(`the deck has a seat "${key}" already`);
        if (seated.has(name)) throw new Error(`the deck has a seat named "${name}" already`);
        seated.add(name);
        const fake = api as Fake;
        const account = fake.seed.account(`deck-seat-${key}`, { seasoned: true });
        /* Its class is never revealed, as a snapshot character's is not (deck-world.ts). */
        const character = fake.seed.character(account, name, 'jabroni', { at: fake.clock.now() - 29 * 24 * 3_600_000 });
        const face = ui.frontDoor.cast.find((c) => c.name === name);
        if (face) fake.seed.avatar(character, { square: face.avatarSquare, portrait: face.avatarPortrait });
        seats[key] = { account, character };
        return seats[key];
      },
    };
    window.__kbDeck = deck;
    return () => { delete window.__kbDeck; };
  }, [api, instance, ui, ready, controller]);

  /* Read from the character the HUD plays, not from the seat: a take may sign in as an author without a change of seat, and the class must not show for a frame. */
  const played = player.hudCharacter?.id;
  const real = made !== null && Object.values(made.authors).some((a) => a.character === played && a.account !== made!.others);
  if (!made) return <div data-deck-world={READ}><Frame><div aria-busy="true" /></Frame></div>;
  const [view, of = ''] = shown.view.split(':');
  /* A thread by its index or its id as seeded; else one a take wrote on the fake, by its id; else the first. */
  const index = Number.isInteger(Number(of)) && of !== '' ? Number(of) : made.threads.indexOf(of);
  const thread = made.threads[index] ?? (index === -1 && of !== '' ? of : made.threads[0]!);
  return (
    <div data-deck-world={READ} data-deck-real={real ? '' : undefined} style={{ display: 'contents' }}>
      <HazeLoop />
      {!ready ? <Frame><div aria-busy="true" /></Frame> : view === 'end' ? (
        /* The end card (EndCard.tsx) over the glass's air, moving. */
        <Page key={`view-${shown.epoch}`} surface="desktop" menu={false}><EndCard /></Page>
      ) : (
        <Frame key={`view-${shown.epoch}`}><LoadedThread thread={thread} /></Frame>
      )}
      {/* The view and the label are siblings: their keys are in spaces of their own, or a view and a label of the same number share one and React may keep a stale view. */}
      {labeled && <Label key={`label-${labeled.take}`} card={labeled.card} phase={labeled.phase} />}
    </div>
  );
}

const meta: Meta<typeof Staged> = {
  /* Under Boards, as every story the end-to-end build's story route serves is (web/src/data/fixtures/stories.test.tsx holds their ids to it). */
  title: 'Boards/Deck',
  component: Staged,
  parameters: { world, layout: 'fullscreen' },
};
export default meta;

export const Stage: StoryObj<typeof Staged> = {};
