/**
 * The stage the short ad's close-ups are filmed on: one small world on the in-memory backend, drawn as the app draws it, and handed to the page as
 * `window.__adStage`. It stands beside the Effects Deck's stage (../../../instances/divided-world/ui/deck/Deck.board.stories.tsx), which films the
 * cards on the real posts; this one films what that stage does not hold: the glass screens, the HUD of a player with more than one mask, the Staff,
 * a renamed board and a ban.
 *
 * It is a story, but no part of the app: `build.mjs` links it beside the instance's own stories for the length of one end-to-end build in the
 * scratch folder, and takes the link away. The address dresses it: `view=thread | staff | move | characters | new | season | settled | profile:<name> | card:<n> | run:<n>` (a post of `run.mjs`),
 * `as=<a character's name>` (whose player is signed in, and the mask the HUD plays), `look=` and `mode=` as the deck's, `banned=<name>[,<name>]`.
 *
 * Every name here is invented for the site's own pages. The thread, its words and its cast are the front door's. What the Staff say is their own, from
 * the rehearsal's logs (../../../instances/divided-world/ui/hype/staff-lines.json). Hotel Mario and Chadluminum are one player's, and the six
 * masks of the roster shot another's; only the banned roster (`view=characters`) gives one player everybody.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { applyAppearance } from '../../../engine/ui/appearance.ts';
import { stageSound } from '../../../engine/ui/audio/sound.ts';
import { useKayfa } from '../../../engine/ui/context.tsx';
import type { Fake } from '../../../engine/ui/data/fake.ts';
import { Frame } from '../../../engine/ui/frame/Frame.tsx';
import { allowSoftwareMotion } from '../../../engine/ui/glass/haze-motion.ts';
import { HazeLoop } from '../../../engine/ui/glass/haze-motion-react.tsx';
import { Page } from '../../../engine/ui/glass/Page.tsx';
import { PageTitle } from '../../../engine/ui/title.ts';
import { LoadedCharacters, LoadedLog, LoadedProfile, LoadedSeason, LoadedThread } from '../../../engine/ui/loaded.tsx';
import { hudKey } from '../../../engine/ui/player.tsx';
import type { GlassSurface } from '../../../engine/ui/types.ts';
import type { World } from '../../../engine/ui/story.tsx';
import { storyWork } from '../../../engine/ui/story-moves.ts';
import { takeHouseOff } from '../../../instances/divided-world/ui/deck/house-off.ts';
import { frontDoor } from '../../../instances/divided-world/ui/front-door.ts';
import { installForecast } from '../../../instances/divided-world/ui/hype/forecast.ts';
import LINES from '../../../instances/divided-world/ui/hype/staff-lines.json';
import coolguyPortrait from '../../../instances/divided-world/ui/avatars/coolguy-portrait.webp?url';
import coolguySquare from '../../../instances/divided-world/ui/avatars/coolguy-square.webp?url';
import ontopicPortrait from '../../../instances/divided-world/ui/avatars/ontopic-portrait.webp?url';
import ontopicSquare from '../../../instances/divided-world/ui/avatars/ontopic-square.webp?url';
import qcPortrait from '../../../instances/divided-world/ui/avatars/quality-control-portrait.webp?url';
import qcSquare from '../../../instances/divided-world/ui/avatars/quality-control-square.webp?url';
import fangamePortrait from '../../../instances/divided-world/ui/avatars/fangame-portrait.webp?url';
import fangameSquare from '../../../instances/divided-world/ui/avatars/fangame-square.webp?url';
import spriteyPortrait from '../../../instances/divided-world/ui/avatars/spritey-portrait.webp?url';
import spriteySquare from '../../../instances/divided-world/ui/avatars/spritey-square.webp?url';
import '../../../instances/divided-world/ui/deck/label.css';
import '../../../instances/divided-world/ui/deck/end.css';
import { allowSoftware } from '../../../instances/divided-world/ui/steel-chair/solid.ts';
import { STENCILS, type StencilKey } from '../../../instances/divided-world/cards/graffiti/stencils.ts';
import { CARDS } from './cards.mjs';
import { RUN } from './run.mjs';

const HOUR = 3_600_000, DAY = 24 * HOUR, CROWD = 24;
const ASKED = new URLSearchParams(globalThis.location?.search ?? '');
const VIEW = ASKED.get('view') ?? 'thread', AS = ASKED.get('as') ?? 'Hotel Mario', LOOK = ASKED.get('look') ?? 'house', MODE = ASKED.get('mode'), BANNED = ASKED.get('banned');
const PATHS: Readonly<Record<string, string>> = { characters: '/characters', new: '/characters/new', season: '/season?tab=rankings', settled: '/log/settlement' };

interface Ad {
  readonly fake: Fake;
  /** Each character by name: its id and its player's account. */
  readonly cast: Readonly<Record<string, { readonly account: string; readonly character: string }>>;
  readonly threads: Readonly<Record<string, string>>;
  /** The front door's posts' Acts, in order. */
  readonly posts: readonly string[];
  /** The mask signed in, by name. */
  readonly as: string;
  /** Shows another screen in place, drawn afresh from what the backend holds now. */
  readonly show: (view: string) => void;
  readonly look: (key: string, mode?: 'light' | 'dark') => Promise<void>;
  /** A reaction by a character of the cast, or by one of the crowd (`crowd:<n>`), as its player: counted, scored and heard by the page like any other. */
  readonly react: (name: string, seq: number, key: string) => Promise<void>;
  /** Files `points` more against a character, as a Mod Bot's visit to its last post does. */
  readonly warn: (name: string, points: number) => void;
  /** Bans a character for three days, as a full warn bar does: its player's screens hear of it at once. */
  readonly ban: (name: string) => void;
  /** A card landed live on a post of the thread by a character of the cast, as the server would write it; returns its id. */
  readonly play: (name: string, seq: number, card: string, options?: { id?: string; config?: Readonly<Record<string, unknown>>; message?: string; drawn?: string }) => Promise<string>;
}
declare global { interface Window { __adStage?: Ad } }

let made: Omit<Ad, 'fake' | 'show' | 'look' | 'react' | 'play' | 'warn' | 'ban'> | null = null;
let rested: Promise<void> | null = null;
/** The run's walls, drawn once the page is up: each by a player who is signed in for it. */
let walls: readonly { readonly play: string; readonly by: string; readonly marks: readonly Mark[] }[] = [];
/** The run's plays that are made as a player makes them, once the page is up. */
let hidden: readonly { readonly by: string; readonly act: string; readonly card: string }[] = [];
let file: Ad['warn'] = () => { throw new Error('the stage is not set yet'); };
let bar: Ad['ban'] = () => { throw new Error('the stage is not set yet'); };

/** A stencil on a wall: which, its paint, how far across and down the post its middle is, and how many ems wide. */
type Mark = readonly [StencilKey, string, number, number, number];
const WALL = { w: 60, h: 16 };
const drawnOn = (marks: readonly Mark[]) => ({
  box: WALL,
  groups: marks.map(([key, can, x, y, size]) => ({
    at: [x, y], anchor: { kind: 'box' }, unit: 'em',
    strokes: STENCILS[key].strokes.map((s) => ({ can, cap: s.cap, points: s.points.map(([u, v]) => [(u - 0.5) * size, (v - 0.5) * size].map((n) => Math.round(n * 100) / 100)) })),
  })),
});

const world: World = (fake, instance) => {
  const { seed } = fake;
  const now = Date.now();
  fake.clock.advance(now - fake.clock.now());
  seed.season({ number: 1, startsAt: new Date(now - 30 * DAY).toISOString() });
  const cast: Record<string, { account: string; character: string }> = {};
  const faces = [...frontDoor.cast, { name: 'Spritey', avatarSquare: spriteySquare, avatarPortrait: spriteyPortrait }];
  const join = (account: string, name: string, cls: string, n: number) => {
    const character = seed.character(account, name, cls, { at: now - 29 * DAY + n * HOUR });
    const face = faces.find((c) => c.name === name);
    if (face?.avatarSquare) seed.avatar(character, { square: face.avatarSquare, portrait: face.avatarPortrait });
    cast[name] = { account, character };
  };
  const player = (key: string, masks: readonly (readonly [string, string])[]) => {
    const account = seed.account(`ad-${key}`, { seasoned: true });
    masks.forEach(([name, cls], i) => { join(account, name, cls, Object.keys(cast).length + i); });
    seed.wallet(account, 400);
  };
  if (VIEW === 'characters') {
    /* The gag of its shot: everyone the film has shown arguing is one player's. */
    player('all', [['Hotel Mario', 'heel'], ['Snuckles', 'jabroni'], ['Chadluminum', 'face'], ['Serious Deer', 'technician'], ['Reply Guy', 'tweener'], ['Spritey', 'face']]);
    player('rest', [['Human Josh', 'heel'], ['Pipewrench', 'face'], ['Mrs. Hooligan', 'jabroni'], ['Thwompson', 'lurker']]);
  } else {
    /* The settlement's screen names every mask of its player, so there Hotel Mario stands alone. */
    if (VIEW === 'settled') { player('one', [['Hotel Mario', 'heel']]); player('two', [['Chadluminum', 'face']]); } else player('one', [['Hotel Mario', 'heel'], ['Chadluminum', 'face']]);
    player('other', [['Snuckles', 'jabroni']]);
    player('six', [['Serious Deer', 'technician'], ['Reply Guy', 'tweener'], ['Human Josh', 'heel'], ['Pipewrench', 'face'], ['Mrs. Hooligan', 'jabroni'], ['Thwompson', 'lurker']]);
    player('sprites', [['Spritey', 'face']]);
  }
  /* The crowd: whoever reacts and is never seen, since a reaction shows no name. */
  for (let n = 1; n <= CROWD; n++) {
    const account = seed.account(`ad-crowd-${n}`, { seasoned: true });
    cast[`crowd:${n}`] = { account, character: seed.character(account, `Crowd ${n}`, 'lurker', { at: now - 20 * DAY }) };
  }
  /* A character's first post draws its debut plate, so everyone here has posted once before, on a thread the film never opens. */
  let earlier = '';
  for (const { character } of Object.values(cast)) {
    if (earlier === '') earlier = seed.thread('general', character, 'Before the film', 'Hi.', { at: now - 12 * DAY }).thread;
    else seed.post(earlier, character, 'Hi.', { at: now - 12 * DAY });
  }

  /* The front door's thread, its posts and the reactions its visitors see. */
  const by = Object.fromEntries(frontDoor.cast.map((c) => [c.key, cast[c.name]!.character]));
  let thread = '';
  const posts = frontDoor.posts.map((p, i) => {
    const at = now - 5 * HOUR + i * 11 * 60_000;
    if (i === 0) { const opened = seed.thread('general', by[p.by]!, frontDoor.title, p.body, { at }); thread = opened.thread; return opened.act; }
    return seed.post(thread, by[p.by]!, p.body, { at });
  });
  if (VIEW === 'thread' && ASKED.get('bare') === null) frontDoor.posts.forEach((p, i) => { if (p.reactions) seed.tally(posts[i]!, p.reactions); });
  rested = storyWork(installForecast(fake, instance, thread).rest());

  /* The Staff, in the words they wrote in rehearsal, on a thread of their own. */
  const fangame = seed.staff('fangame', 'FanGaME', 'boss', { title: 'Boss, Mario Fangame Expert, Level Designer (self-appointed)', signature: '[i]Demo releasing soon. Per my documentation, it is ninety percent done.[/i]', at: now - 60 * DAY });
  const qc = seed.staff('quality-control', 'QC-1000', 'mod', { title: 'Mod Bot: Submissions Desk', at: now - 60 * DAY });
  seed.avatar(fangame, { square: fangameSquare, portrait: fangamePortrait });
  seed.avatar(qc, { square: qcSquare, portrait: qcPortrait });
  const staff = seed.thread('general', cast['Serious Deer']!.character, 'is a fangame a video game', 'I say it is a mod. A mod is not a game. I have a list.', { at: now - 30 * HOUR });
  /* The rehearsal was held before Reply Guy took D-Guy's place in the test data. */
  const named = (text: string) => text.replaceAll('D-Guy', 'Reply Guy');
  seed.staffPost(fangame, staff.thread, named(LINES.memo.text), { at: now - 28 * HOUR });
  seed.staffPost(qc, staff.thread, named(LINES.declined.text), { at: now - 27 * HOUR });
  /* The run: each post a thread of its own, with its cards on it since yesterday, so that nothing is landing as the film cuts to it. */
  const runs: Record<string, string> = {};
  if (VIEW.startsWith('run')) {
    const ontopic = seed.staff('ontopic', 'ONTOPIC 5.0', 'mod', { at: now - 60 * DAY }), coolguy = seed.staff('coolguy', 'coolguy2003', 'mod', { at: now - 60 * DAY });
    seed.avatar(ontopic, { square: ontopicSquare, portrait: ontopicPortrait });
    seed.avatar(coolguy, { square: coolguySquare, portrait: coolguyPortrait });
    const staffed: Record<string, string> = { FanGaME: fangame, 'QC-1000': qc, 'ONTOPIC 5.0': ontopic, coolguy2003: coolguy };
    for (const s of Object.values(staffed)) seed.staffPost(s, earlier, 'Hi.', { at: now - 12 * DAY });
    const casters = ['Human Josh', 'Pipewrench', 'Mrs. Hooligan', 'Thwompson'];
    let nth = 0;
    walls = RUN.flatMap((p, n) => {
      const at = now - 2 * DAY + n * 60_000, opened = seed.thread('general', staffed[p.by] ?? cast[p.by]!.character, 'Divided we stand', p.words, { at });
      runs[`run:${n}`] = opened.thread;
      /* Reactions: its own crowd of them, or a few. */
      const kinds = ['laughing', 'fire', 'x-1f480', 'heart', 'hundred-points', 'thumbs-down', 'facepalm', 'light-bulb'];
      seed.tally(opened.act, p.crowd ?? Object.fromEntries(Array.from({ length: 3 }, (_, k) => [kinds[(n * 3 + k) % 8]!, 1 + ((n + k * 5) % 7)])));
      const layers: Record<string, number> = {};
      return p.cards.flatMap(([card, config = {}, marks, kept], k) => {
        const by = casters[(n + k) % casters.length]!, layer = (layers[card] = (layers[card] ?? 0) + 1), id = `00000000-0000-4000-8ad0-${String(++nth).padStart(12, '0')}`;
        /* A card that hides who posted does it as it is played, which a seeded play is not. */
        if (card === 'whodunnit') { hidden = [...hidden, { by, act: opened.act, card }]; seed.cards(cast[by]!.account, { [card]: 1 }); return []; }
        const play = seed.card(cast[by]!.character, opened.act, card, { id, layer, config: { ...config, ...(card === 'whoops' ? { seed: 100 + nth } : {}) }, message: '', at: at + (k + 1) * HOUR });
        if (kept) try { globalThis.localStorage?.setItem(`kb-reader:${id}`, JSON.stringify(kept)); } catch { /* the card starts afresh */ }
        return marks ? [{ play, by, marks: marks as readonly Mark[] }] : [];
      });
    });
  }
  /* FanGaME's move, landed as the film opens on its band. */
  if (VIEW === 'move') {
    seed.move('fangame', { board: 'general', name: 'World -1', premise: 'Everything that is not a Mario fangame.', description: 'Everything that is not a Mario fangame.', body: LINES.created.text, at: now - 2 * HOUR,
      demand: { kind: 'distinctCharactersOnBoard', params: { board: 'general', count: 12 } }, expiresAt: now + 5 * DAY });
  }

  seed.nextSettlementAt(now + 9 * HOUR + 41 * 60_000);
  const c = (name: string) => cast[name]!.character;
  seed.settle({ at: now - 6 * HOUR, turns: false, standings: { [c('Hotel Mario')]: 985, [c('Chadluminum')]: 840, [c('Serious Deer')]: 795, [c('Snuckles')]: 610, [c('Reply Guy')]: 410, [c('Human Josh')]: 220, [c('Pipewrench')]: 120, [c('Mrs. Hooligan')]: 60 } });
  for (const [name, balance] of [['Hotel Mario', 210], ['Snuckles', 240], ['Serious Deer', 330]] as const) seed.wallet(cast[name]!.account, balance);
  /* The settlement after the insult: what the ghost in its shot stood at, paid. */
  if (VIEW === 'settled') seed.settle({ at: now - 60_000, turns: false, ledger: [{ character: c('Hotel Mario'), reason: 'heel.drewHeat', amount: 320, shares: [{ act: posts[2]!, quadrant: 'heat', amount: 320 }] }] });
  if (VIEW.startsWith('profile')) seed.award(c('Hotel Mario'), 'season-champion', { at: now - DAY, by: 'season' });
  file = (name, points) => {
    const last = posts[frontDoor.posts.findLastIndex((p) => by[p.by] === c(name))]!;
    seed.infraction(seed.visit(qc, last, { at: fake.clock.now() - 60_000, endsInMs: 30_000 }), { points });
  };
  if (ASKED.has('warned')) file('Snuckles', Number(ASKED.get('warned')));
  bar = (name) => {
    const post = frontDoor.posts.findLastIndex((p) => by[p.by] === c(name));
    const visit = seed.visit(qc, post < 0 ? staff.act : posts[post]!, { at: fake.clock.now() - 60_000, endsInMs: 30_000 });
    seed.ban(c(name), fake.clock.now() + 3 * DAY, { days: 3, infraction: seed.infraction(visit, { points: 1, band: 'severe' }) });
  };
  for (const name of BANNED?.split(',') ?? []) bar(name);
  const seat = cast[AS];
  if (!seat) throw new Error(`the ad's stage has no character named "${AS}": it has ${Object.keys(cast).join(', ')}`);
  made = { cast, threads: { thread, staff: staff.thread, ...runs }, posts, as: AS };
  fake.signInAs(seat.account);
  /* The page hears of its own player's session and no other's: a part that signs in as another for one call would otherwise draw that player's screens. */
  const heard = fake.onSession.bind(fake);
  fake.onSession = (listener) => heard((session) => { if (session.account === null || session.account === seat.account) listener(session); });
  try { globalThis.localStorage?.setItem(hudKey(seat.account), seat.character); } catch { /* a private window keeps nothing */ }
};

const dress = async (fake: Fake, key: string, mode: string | null) => {
  await fake.setPreferences({ theme: key, ...(mode === 'light' || mode === 'dark' ? { mode } : {}), motion: 'full', smoke: 'full', effects: 'bright', gameSound: 'on', captions: 'off' });
  await fake.skipTips();
};

/**
 * A text card: its lines on the Effects Deck's two slabs (../../../instances/divided-world/ui/deck/label.css), over the page's own haze. A second line's slabs
 * wait for its beat. Everything moves by the page's clock from the moment the card is drawn, so the film draws it on its first frame.
 */
const CARD_CSS = `
.ad-card { --t: .82; display: grid; align-content: center; justify-items: center; gap: 4.4vw; width: 100vw; margin-inline: calc(50% - 50vw); min-height: 100dvh; animation: ad-drift 4s linear both; }
.ad-card > div { position: relative; padding: 1.5vw 4.2vw 1.9vw 3.8vw; --kb-deck-a: linear-gradient(100deg, #19e3ff, #6a3cff 55%, #ff2bd6); }
@media (orientation: landscape) {
  .ad-card > div:nth-child(2) { margin-inline-start: 9vw; }
  .ad-card > div:nth-child(1):not(:last-child) { margin-inline-end: 9vw; }
}
.ad-card > div > .kb-deck-front { background: linear-gradient(100deg, rgb(24 34 76 / .94), rgb(16 11 38 / .94) 34%, rgb(26 10 56 / .94)); }
.ad-card b { display: block; position: relative; margin: 0; font: 400 10.4vw/1 var(--kb-glass-font-display); color: #fff; text-transform: uppercase; white-space: nowrap; transform: skewX(-10deg); }
.ad-card b > span { display: block; animation: kb-deck-c-slide calc(460ms * var(--t)) var(--expo) calc(var(--wait) + 130ms * var(--t)) both; }
/* A phone's picture: a line breaks into rows on bands that run off both sides, all on one lean, and each row's letters fill the width (fitted, below). */
@media (orientation: portrait) {
  :root:has(.ad-card) { overflow: clip; }
  .ad-card { gap: 1.6vw; padding-bottom: 5vh; overflow: visible; animation-name: ad-drift-tall; }
  .ad-card > div { width: 150vw; margin-inline: -25vw; padding: .09em 0 .13em; font: 400 calc(var(--fit) * 1vw)/1 var(--kb-glass-font-display); }
  .ad-card b { font-size: 1em; width: max-content; margin-inline: auto; translate: var(--mid) 0; }
}
@keyframes ad-drift-tall { from { transform: rotate(-8deg) scale(.95); } to { transform: rotate(-8deg) scale(1.01); } }
@keyframes ad-drift { from { transform: scale(.985); } to { transform: scale(1.055); } }`;
/** How far a portrait card leans, as `ad-drift-tall` turns it; the share of the width its letters fill; and the most a short row's letters may be, in hundredths of the width. */
const LEAN = 8, FILL = 0.95, MOST = 27;
/** Each row's letters as large as the leaning width lets them be, and moved along the lean so that a row far from the card's middle is still in the middle of the picture. */
function fitted(card: HTMLElement) {
  const rows = [...card.querySelectorAll<HTMLElement>(':scope > div')], rad = (LEAN * Math.PI) / 180;
  for (const row of rows) {
    row.style.setProperty('--fit', '10');
    const words = row.querySelector('b')!, em = innerWidth / 10;
    row.style.setProperty('--fit', String(Math.min(MOST, (FILL * 100) / ((words.offsetWidth / em + 0.12) * Math.cos(rad) + 0.8 * Math.sin(rad)))));
  }
  const middle = card.offsetHeight / 2;
  for (const row of rows) row.style.setProperty('--mid', `${(-(row.offsetTop + row.offsetHeight / 2 - middle) * Math.tan(rad)).toFixed(1)}px`);
}
function Card({ n }: { readonly n: number }) {
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(CARD_CSS);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    if (innerHeight <= innerWidth) return;
    const fit = () => { if (root.current) fitted(root.current); };
    fit();
    void document.fonts.ready.then(fit);
  }, []);
  const card = CARDS[n]!, tall = innerHeight > innerWidth;
  return (
    <div ref={root} className="kb-deck-end ad-card">
      <PageTitle page="Divided World" />
      {(card.lines as [number, string][]).flatMap(([at, said]) => (tall ? said.split('|') : [said.replace('|', ' ')]).map((words, row) => [at + row * 0.08, words] as const)).map(([at, words]) => (
        <div key={words} style={{ '--wait': `${Math.round((at - card.at) * 1000) + 60 * Number(at < card.at + 0.1)}ms` } as CSSProperties}>
          <i className="kb-deck-slab kb-deck-back" /><i className="kb-deck-slab kb-deck-front" /><b><span>{words}</span></b>
        </div>
      ))}
    </div>
  );
}

/** The thread of FanGaME's move: the one on Staff Announcements, where every move's thread is made. */
function MoveThread() {
  const { api } = useKayfa();
  const [id, setId] = useState<string | null>(null);
  useEffect(() => { void storyWork((async () => { const board = (await api.boards()).find((b) => b.isSystem)!; setId((await api.threads(board.id, { offset: 0, limit: 5 })).threads[0]!.id); })()); }, [api]);
  return id ? <LoadedThread thread={id} /> : <div aria-busy="true" />;
}

function Staged() {
  const { api, ui, instance } = useKayfa();
  const [ready, setReady] = useState(false);
  const [dressed, setDressed] = useState(0);
  const [shown, setShown] = useState({ view: VIEW, epoch: 0 });
  useLayoutEffect(() => {
    allowSoftwareMotion(true); allowSoftware(true);
    return () => { allowSoftwareMotion(false); allowSoftware(false); };
  }, []);
  useEffect(() => stageSound({ gameSound: 'on' }), []);
  useLayoutEffect(() => takeHouseOff(document), []);
  useEffect(() => {
    const fake = api as Fake;
    void storyWork((async () => {
      await rested;
      for (const { by, act, card } of hidden) {
        fake.signInAs(made!.cast[by]!.account);
        const played = await fake.playCard(card, made!.cast[by]!.character, act, {}, '', 'post');
        if (!played.ok) throw new Error(`${by}'s ${card} on the run was refused: ${played.error}`);
      }
      for (const { play, by, marks } of walls) {
        fake.signInAs(made!.cast[by]!.account);
        const drawn = await fake.draw(play, made!.cast[by]!.character, drawnOn(marks));
        if (!drawn.ok) throw new Error(`${by}'s drawing on the run was refused: ${drawn.error}`);
      }
      if (walls.length > 0) fake.signInAs(made!.cast[made!.as]!.account);
      await dress(fake, LOOK, MODE);
      for (const card of instance.cards) await api.closeCue(card.key);
      setReady(true);
    })());
  }, [api, instance]);
  useEffect(() => {
    if (!ready || !made) return;
    void storyWork(api.preferences()).then((p) => {
      applyAppearance(document, p, ui.themes, ui.glass);
      const sheet = document.querySelector('link#kb-theme');
      if (sheet) document.head.append(sheet);
    });
    const fake = api as Fake, stage = made;
    const seat = (name: string) => { const s = stage.cast[name]; if (!s) throw new Error(`there is no character "${name}"`); return s; };
    window.__adStage = {
      ...stage, fake,
      react: async (name, seq, key) => {
        const act = stage.posts[seq - 1]!, by = seat(name);
        /* The backend reads who is signed in as the call is made, so the page's own player is signed back in before it is answered. */
        fake.signInAs(by.account);
        const asked = fake.react(act, by.character, key);
        fake.signInAs(seat(stage.as).account);
        const done = await asked;
        if (!done.ok) throw new Error(`${name}'s ${key} on post ${seq} was refused: ${done.error}`);
      },
      warn: (name, points) => { file(name, points); },
      ban: (name) => { bar(name); },
      play: async (name, seq, card, { id = crypto.randomUUID(), config = {}, message = '', drawn } = {}) => {
        const act = stage.posts[seq - 1]!;
        const layer = 1 + (await fake.postPlays([act])).plays.filter((a) => a.kind === 'card' && a.payload.card === card).length;
        return fake.seed.card(seat(name).character, act, card, { id, config, message, layer, live: true, ...(drawn === undefined ? {} : { drawn }) });
      },
      show: (view) => { setShown((s) => ({ view, epoch: s.epoch + 1 })); },
      look: async (key, mode) => { await dress(api as Fake, key, mode ?? null); setDressed((n) => n + 1); },
    };
  }, [api, ui, ready, dressed]);
  if (!made || !ready) return <Frame><div aria-busy="true" /></Frame>;
  const [view = '', of = ''] = shown.view.split(':');
  if (view === 'card') return <><HazeLoop /><Page surface={(CARDS[Number(of)]?.surface ?? 'rankings') as GlassSurface} menu={false}><Card key={shown.epoch} n={Number(of)} /></Page></>;
  const glass = view === 'new' || view === 'characters' ? <LoadedCharacters /> : view === 'season' ? <LoadedSeason /> : view === 'settled' ? <LoadedLog /> : null;
  return (
    <div style={{ display: 'contents' }}>
      <HazeLoop />
      {glass ? <Page key={shown.epoch} surface={view === 'season' ? 'rankings' : view === 'settled' ? 'settlement' : 'characters'} menu={view !== 'settled'}>{glass}</Page> : (
        <Frame key={shown.epoch}>
          {view === 'move' ? <MoveThread /> : view === 'profile' ? <LoadedProfile id={made.cast[of]?.character ?? ''} /> : <LoadedThread thread={made.threads[shown.view] ?? made.threads['thread']!} />}
        </Frame>
      )}
    </div>
  );
}

const meta: Meta<typeof Staged> = { title: 'Boards/Short ad', component: Staged, parameters: { world, path: PATHS[VIEW.split(':')[0]!] ?? '/t/ad', layout: 'fullscreen' } };
export default meta;

export const Stage: StoryObj<typeof Staged> = {};
