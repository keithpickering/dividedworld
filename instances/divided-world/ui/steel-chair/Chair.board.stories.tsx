/**
 * Steel Chair as stories for the owner's word (docs/plans/2026-11-15-steel-chair-plan.md, Task 7): a post of a thread with one chair thrown at it
 * (`OneLight`, `OneDark`), three chairs from three characters (`Three`), a post of one line of words (`ShortPost`, the worst case for the room under
 * the words), the same one line with three chairs from three characters (`ShortThree`, where the dents must leave the line readable) and the
 * one chair with motion reduced (`Reduced`, `data-kb-motion="reduce"`, where the chair is at rest and the dent drawn at once), and Steel Chair with Feelin' Fab on the same three paragraphs (`WithFab`, where the shading lies over a foil, issue #768), and the same two played the other way round (`FabAfter`).
 * Each throw is drawn on the reader's own screen when the post's middle has been in view for 300 ms, and differs every time; e2e/steel-chair.spec.ts
 * waits for it to rest. Open them at 1440 by 1120.
 *
 * `ExtinguisherLands` (issue #2376) is a fire extinguisher played live on the framed post: the card is thrown, its flood opens on the post not yet hit, and only then is the
 * extinguisher thrown, dents the post and puffs. `ExtinguisherLandsOnChair` is the same on a post that already wears a chair, which lies where it fell until
 * the extinguisher is thrown.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useLayoutEffect } from 'react';
import { useKayfa } from '../../../../engine/ui/context.tsx';
import { Frame } from '../../../../engine/ui/frame/Frame.tsx';
import { LoadedThread } from '../../../../engine/ui/loaded.tsx';
import { cardOf, type World } from '../../../../engine/ui/story.tsx';
import { objectOf, type ThrownObject } from './objects.ts';
import { allowSoftware, forcePieces } from './solid.ts';
import { storyWait, storyWork, useStoryMove } from '../../../../engine/ui/story-moves.ts';

/** The thread the world seeded: a story's world is made before it renders. */
let thread = '';

const WORDS = [
  'The best driver in the entire series is Luigi. I will not be taking questions. He has the death stare, he has the moustache, and he has the quiet confidence of a man who knows he is better than his brother.',
  'Some people will tell you Luigi is a meme. Those people have never lost a race to him on Rainbow Road at two in the morning, with a blue shell on the way and nobody left to blame.',
  'Anyway, Double Dash is still the greatest game ever made, and I would die on that hill. That is all. Thank you for coming to my talk.',
].join('\n\n');

/** A play's id that rolls a chair (objects.ts), so that a story is the chairs it says it is however the table rolls: nine ids in ten already do. */
const chairId = (n: number): string => { let id = `story-chair-${n}`; while (objectOf(id) !== 'chair') id += 'c'; return id; };
/** Ids that roll each of the other objects (objects.ts; its test holds them to what they roll). */
const ID = { chair: 'play-0', can: 'play-6', ladder: 'play-2', extinguisher: 'play-93' } as const;

/**
 * A thread with a post by a character, and `throwers` characters (one to three) who each play Steel Chair on it. Each play's id is `ids[i]`,
 * and a chair's where there are none: what the play throws is rolled from its id.
 */
const worldOf = (words: string, throwers: number, fab: false | 'chair-first' | 'fab-first' = false, ids: readonly string[] = []): World => (fake, instance) => {
  const rules = cardOf(instance.cards, 'steel-chair');
  const [first, second] = instance.classes;
  const player = fake.seed.account('story-player', { seasoned: true });
  const board = instance.boards.find((b) => !b.system)!.slug;
  const kooperAccount = fake.seed.account('kooper');
  const kooper = fake.seed.character(kooperAccount, 'Kooper Trooper', first!.key);
  const made = fake.seed.thread(board, kooper, 'Ranking every Mario Kart', 'Ranking every Mario Kart, worst to best. Number one is Double Dash.');
  const post = fake.seed.post(made.thread, kooper, words);
  const names = ['Spritey', 'Gloomba', 'Bob-omb Bill'];
  /* Feelin' Fab on the same post: its foil fills the content area as the chair's shading does (issue #768). The later play is the outer effect
     (`nestOrder`), so `fab-first` is a chair played over a foil, and `chair-first` a foil over a chair. */
  const fabAt = () => fake.seed.card(fake.seed.character(fake.seed.account('fab-caster'), 'Glimmer', (second ?? first)!.key), post, cardOf(instance.cards, 'feelin-fab').key, { layer: 1, live: true, config: {}, message: 'Fab' });
  if (fab === 'fab-first') fabAt();
  for (let i = 0; i < throwers; i++) {
    const account = i === 0 ? player : fake.seed.account(`thrower-${i}`);
    const who = fake.seed.character(account, names[i]!, (i % 2 === 0 ? first : (second ?? first))!.key);
    fake.seed.card(who, post, rules.key, { layer: 1, live: true, config: {}, message: 'Steel Chair', id: ids[i] ?? chairId(i) });
  }
  if (fab === 'chair-first') fabAt();
  /* The signature lies under the reactions, in the content area, over a foil that bleeds under everything (e2e/steel-chair.spec.ts). */
  if (fab) { fake.signInAs(kooperAccount); void storyWork(fake.setProfile(kooper, '', 'Luigi forever. Do not @ me.', instance.pipStyles[0]?.key ?? 'default')); }
  fake.signInAs(player);
  thread = made.thread;
};

/**
 * `drawing` is which drawing the story asks for: `solid` lets a software renderer draw the meshes (a story runs headless on SwiftShader, which a reader's page never lets,
 * solid.ts `allowSoftware`), and `pieces` forces the flat pieces whatever the browser has (solid.ts `forcePieces`: even a real GPU draws none). A story that says neither is the page as it is.
 */
interface Args { readonly mode: 'light' | 'dark'; readonly reduced?: boolean; readonly drawing?: 'solid' | 'pieces' }

function Chaired({ mode, reduced = false, drawing }: Args) {
  useLayoutEffect(() => {
    if (drawing === undefined) return;
    allowSoftware(drawing === 'solid');
    forcePieces(drawing === 'pieces');
    return () => { allowSoftware(false); forcePieces(false); };
  }, [drawing]);
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-kb-mode', mode);
    if (reduced) root.setAttribute('data-kb-motion', 'reduce');
    return () => { root.removeAttribute('data-kb-mode'); root.removeAttribute('data-kb-motion'); };
  }, [mode, reduced]);
  return <Frame><LoadedThread thread={thread} /></Frame>;
}

const meta: Meta<typeof Chaired> = {
  title: 'Boards/25 Steel Chair',
  component: Chaired,
  parameters: { world: worldOf(WORDS, 1), layout: 'fullscreen' },
  args: { mode: 'light' },
};
export default meta;

type Story = StoryObj<typeof Chaired>;

export const OneLight: Story = { args: { mode: 'light' } };
export const OneDark: Story = { args: { mode: 'dark' } };
export const Three: Story = { args: { mode: 'light' }, parameters: { world: worldOf(WORDS, 3) } };
export const ShortPost: Story = { args: { mode: 'light' }, parameters: { world: worldOf('Luigi wins.', 1) } };
/** One line of words, three plays by three characters: the hard case for the dents, which must leave the line readable (e2e/steel-chair.spec.ts). */
export const ShortThree: Story = { args: { mode: 'light' }, parameters: { world: worldOf('Luigi wins.', 3) } };
export const Reduced: Story = { args: { mode: 'light', reduced: true } };
/** The three-paragraph post with Steel Chair and Feelin' Fab both on it: the shading is an image with its own alpha and takes nothing from what is behind it (issue #768). */
export const WithFab: Story = { args: { mode: 'light' }, parameters: { world: worldOf(WORDS, 1, 'fab-first') } };
/** The same post with the order turned: Steel Chair played first, then Feelin' Fab (Fab is the outer effect, and the chair's dents are under its foil). */
export const FabAfter: Story = { args: { mode: 'light' }, parameters: { world: worldOf(WORDS, 1, 'chair-first') } };

/**
 * Each object on the three-paragraph post, alone: at rest (`...AtRest`, motion reduced, so it is drawn lying where it settled) and in flight
 * (`...InFlight`, thrown on the reader's own screen when the post's middle has been in view for 300 ms). The ladder, the can and the fire
 * extinguisher are the rare rolls (objects.ts), so each story names the id that rolls it.
 */
export const LadderAtRest: Story = { args: { mode: 'light', reduced: true }, parameters: { world: worldOf(WORDS, 1, false, [ID.ladder]) } };
export const LadderInFlight: Story = { args: { mode: 'light' }, parameters: { world: worldOf(WORDS, 1, false, [ID.ladder]) } };
export const CanAtRest: Story = { args: { mode: 'light', reduced: true }, parameters: { world: worldOf(WORDS, 1, false, [ID.can]) } };
export const CanInFlight: Story = { args: { mode: 'light' }, parameters: { world: worldOf(WORDS, 1, false, [ID.can]) } };
export const ExtinguisherAtRest: Story = { args: { mode: 'light', reduced: true }, parameters: { world: worldOf(WORDS, 1, false, [ID.extinguisher]) } };
export const ExtinguisherInFlight: Story = { args: { mode: 'light' }, parameters: { world: worldOf(WORDS, 1, false, [ID.extinguisher]) } };
/** A chair, a ladder and a can on the one post, at rest: the room is the tallest of the three's. */
export const MixedAtRest: Story = { args: { mode: 'light', reduced: true }, parameters: { world: worldOf(WORDS, 3, false, [ID.chair, ID.ladder, ID.can]) } };
/** A chair, a can and a fire extinguisher from three characters on the one post, at rest: the room is the tallest of the three's (chair.ts `roomHeightOf`), and the Lens names all three. */
export const MixedThreeAtRest: Story = { args: { mode: 'light', reduced: true }, parameters: { world: worldOf(WORDS, 3, false, [ID.chair, ID.can, ID.extinguisher]) } };
/** The same three, thrown on the reader's own screen: the extinguisher's puff starts at its first floor contact. */
export const MixedThree: Story = { args: { mode: 'light' }, parameters: { world: worldOf(WORDS, 3, false, [ID.chair, ID.can, ID.extinguisher]) } };

/**
 * The solids (docs/plans/2026-12-13-steel-chair-solids-design.md): each object drawn as a mesh with a shadow, in flight and at rest, `allowSoftware(true)` so that
 * the headless browser's software renderer draws them. `Pieces` is the same throw with the fallback forced, as the page draws it where there is no WebGL.
 * e2e/steel-chair.spec.ts holds the tile to hold drawn pixels where the group's box is and none above the room.
 */
export const SolidChairInFlight: Story = { args: { mode: 'light', drawing: 'solid' } };
export const SolidChairAtRest: Story = { args: { mode: 'light', reduced: true, drawing: 'solid' } };
export const SolidLadderInFlight: Story = { args: { mode: 'light', drawing: 'solid' }, parameters: { world: worldOf(WORDS, 1, false, [ID.ladder]) } };
export const SolidLadderAtRest: Story = { args: { mode: 'light', reduced: true, drawing: 'solid' }, parameters: { world: worldOf(WORDS, 1, false, [ID.ladder]) } };
export const SolidCanInFlight: Story = { args: { mode: 'light', drawing: 'solid' }, parameters: { world: worldOf(WORDS, 1, false, [ID.can]) } };
export const SolidCanAtRest: Story = { args: { mode: 'light', reduced: true, drawing: 'solid' }, parameters: { world: worldOf(WORDS, 1, false, [ID.can]) } };
export const SolidExtinguisherInFlight: Story = { args: { mode: 'light', drawing: 'solid' }, parameters: { world: worldOf(WORDS, 1, false, [ID.extinguisher]) } };
export const SolidExtinguisherAtRest: Story = { args: { mode: 'light', reduced: true, drawing: 'solid' }, parameters: { world: worldOf(WORDS, 1, false, [ID.extinguisher]) } };
export const Pieces: Story = { args: { mode: 'light', drawing: 'pieces' } };
export const PiecesAtRest: Story = { args: { mode: 'light', reduced: true, drawing: 'pieces' } };

/** What a landing story's world made: the post the play is made on, the character that makes it, and the way to spend the fake's ids until the next play rolls the object the story names. */
let lands: { readonly post: string; readonly mask: string; /** How long the post is framed before the play, ms: long enough for a landing to start at once, and for a chair it already wears to lie still. */ readonly wait: number; readonly roll: () => void } | null = null;

/** A post by another character, wearing `under` chairs already, and a reader whose hand holds a Steel Chair; the play made next throws `object`. */
const landsOf = (object: ThrownObject, under = 0): World => (fake, instance) => {
  const key = cardOf(instance.cards, 'steel-chair').key;
  const board = instance.boards.find((b) => !b.system)!.slug;
  const first = instance.classes[0]!.key;
  const reader = fake.seed.account('story-reader', { seasoned: true });
  const mask = fake.seed.character(reader, 'Pipewrench', first);
  const kooper = fake.seed.character(fake.seed.account('kooper', { seasoned: true }), 'Kooper Trooper', first);
  const other = fake.seed.character(fake.seed.account('thrower', { seasoned: true }), 'Gloomba', first);
  const made = fake.seed.thread(board, kooper, 'Ranking every Mario Kart', 'Ranking every Mario Kart, worst to best. Number one is Double Dash.');
  const post = fake.seed.post(made.thread, kooper, WORDS);
  for (let i = 0; i < under; i++) fake.seed.card(other, post, key, { layer: 1, live: true, config: {}, message: 'Steel Chair', id: chairId(i) });
  fake.seed.cards(reader, { [key]: 1 });
  fake.seed.wallet(reader, 100_000);
  fake.signInAs(reader);
  thread = made.thread;
  /* The fake's ids count up, so the id after a spare character's is the play's: spares are made until that one rolls the object. */
  const next = (id: string): string => id.slice(0, 24) + (parseInt(id.slice(24), 16) + 1).toString(16).padStart(12, '0');
  const spares = fake.seed.account('story-spares');
  lands = { post, mask, wait: under > 0 ? 4000 : 1000, roll: () => { for (let i = 0; i < 2000; i++) if (objectOf(next(fake.seed.character(spares, `Spare ${i}`, first))) === object) return; } };
};

/** The story's play, made once the post has been framed for the world's `wait`; the document is busy until the landing is over and the object is thrown. */
function Landed({ mode }: Args) {
  const { api, instance } = useKayfa();
  useStoryMove(() => {
    const rows = document.querySelectorAll('[data-kb-post-row]');
    const m = lands;
    if (m === null || rows.length < 2) return false;
    rows[1]!.scrollIntoView?.({ block: 'center' });
    void storyWork((async () => {
      for (const c of instance.cards) await api.closeCue(c.key);
      /* The card's code is on the page before the play, as it is once any post there has worn a chair: a landing is drawn against an effect that is ready. */
      await import('./Effect.tsx');
      await storyWait(m.wait);
      m.roll();
      const answer = await api.playCard(cardOf(instance.cards, 'steel-chair').key, m.mask, m.post, {}, '', 'post');
      if (!answer.ok) throw new Error(`the play was refused: ${answer.error}`);
      await storyWait(3000);
    })());
    return true;
  }, [api, instance]);
  return <Chaired mode={mode} drawing="solid" />;
}

export const ExtinguisherLands: Story = { args: { mode: 'light' }, parameters: { world: landsOf('extinguisher') }, render: (args) => <Landed {...args} /> };
export const ExtinguisherLandsOnChair: Story = { args: { mode: 'light' }, parameters: { world: landsOf('extinguisher', 1) }, render: (args) => <Landed {...args} /> };
