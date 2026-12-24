/**
 * The event band (docs/plans/2026-12-14-event-band-plan.md, Task 7; the design's sections 4, 8 and 9), drawn as stories for the owner. Each is the thread screen itself, as the route /t/:thread
 * draws it, signed in as the player; a thread's page is found by its title, as the Roster Report's is, and a world that made none says so on the page.
 *
 *  - `Five`: one band for each of the five stories, in the order of the bench: a reveal (unseal), a Turn from one class to another (cut and slam), a Turn leaving a class (cut and mount), a Turn to a class
 *    (slam) and a Turn that names neither (scan). `FivePhone` is the same thread on the phone board's layout, 390 by 844.
 *  - `Landed`: a Turn announced ahead and then settled, so the band says when it took effect. `ThreeBands`: a page with three bands, which play one after the other.
 *  - `SixClasses`: a reveal for each class of the instance, so each class's tint of the air is drawn once (the specs read each under it). `FiveHighContrast`: the five under high contrast.
 *  - `OriginBox`: a thread spun from a reveal, opened on its ORIGIN box, which keeps its one line (the design's section 9).
 *
 *  - The debut band (docs/plans/2026-12-15-debut-band-plan.md, Task 8): `DebutReply`, a new character's first post, which is a reply, makes its entrance before it; `DebutOpening`, a new character's first post
 *    that opens the thread; `DebutMixed`, a debut, a reveal and a Turn on one page. Each has its phone's (390 by 844), and `DebutReplyHighContrast` is the first under high contrast. Each character's entrance is
 *    its first post, written by the fake's own posting; the characters who are to have none have each posted before, in a thread of their own.
 *
 *  - The re-debut (docs/plans/2026-12-21-the-pound-re-debut-plan.md, Task 2): `RedebutReply`, an adopted character's first post for its new player, a reply, with the band before it reading "Re-debut";
 *    `RedebutMixed`, a first debut and a re-debut on one page. Each has its phone's, and `RedebutReplyStill` is the first with motion off. Gloomba is given up, adopted by another player through the Pound, and posts.
 *
 * A band's entrance plays once it has been framed for a moment; under reduced motion (the specs' own) it is drawn at rest from its first frame, which is how the pictures are taken.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { useKayfa } from '../context.tsx';
import { LoadedThread } from '../loaded.tsx';
import type { Id } from '../data/api.ts';
import type { World } from '../story.tsx';
import { storyWait, storyWork } from '../story-moves.ts';

const T0 = Date.UTC(2026, 11, 14, 12);
const MIN = 60_000;

const FIVE = 'Five Acts that change a face';
const SIX = 'Every class, revealed';
const LANDED = 'A Turn, and the settlement after it';
const THREE = 'Three bands on one page';
const ORIGIN = 'Spun from a reveal';
const DEBUT_REPLY = 'A newcomer replies';
const DEBUT_OPENING = 'A newcomer opens a thread';
const DEBUT_MIXED = 'A debut, a reveal and a Turn';
const REDEBUT_REPLY = 'Under new management';
const REDEBUT_MIXED = 'One new face, one old face in new hands';

/** The thread with this title, wherever the world put it. A world with none says so, never a page left loading. */
function ThreadTitled({ title }: { readonly title: string }) {
  const { api } = useKayfa();
  const [id, setId] = useState<string | null | 'missing'>(null);
  useEffect(() => {
    let live = true;
    void storyWork((async () => {
      /* A spin is made in the world's seed and may still be under way when the story first reads: look again a few times. */
      for (let attempt = 0; attempt < 20 && live; attempt++) {
        for (const board of await api.boards()) {
          const found = (await api.threads(board.id, { offset: 0, limit: 200 })).threads.find((t) => t.title === title);
          if (found) { if (live) setId(found.id); return; }
        }
        await storyWait(25);
      }
      if (live) setId('missing');
    })());
    return () => { live = false; };
  }, [api, title]);
  if (id === 'missing') return <p role="alert">The story's world has no thread titled {title}.</p>;
  return id ? <LoadedThread thread={id} /> : <div aria-busy="true" />;
}

/** The cast: the player's Pipewrench and the other characters, by the instance's classes in their order. */
function cast(fake: Parameters<World>[0], instance: Parameters<World>[1]) {
  const cls = (i: number) => (instance.classes[i % instance.classes.length] ?? instance.classes[0]!).key;
  const { seed } = fake;
  const me = seed.account('story-player');
  const names = ['Pipewrench', 'Spritey', 'Thwompson', 'Gloomba', 'Mrs. Hooligan'] as const;
  const owners = [me, seed.account('story-other'), seed.account('story-third'), me, seed.account('story-fourth')];
  const made = names.map((name, i) => seed.character(owners[i]!, name, cls(i), { at: T0 - 60 * MIN }));
  seed.settle({ at: T0 - 30 * MIN, standings: { [made[0]!]: 300, [made[1]!]: 120 } });
  const general = instance.boards.find((b) => !b.system)!.slug;
  return { cls, seed, me, general, pipe: made[0]!, spritey: made[1]!, thwomp: made[2]!, gloomba: made[3]!, hooligan: made[4]! };
}

/** One band for each of the five stories, with a post between to read them against. */
const five: World = (fake, instance) => {
  const c = cast(fake, instance);
  const t = c.seed.thread(c.general, c.spritey, FIVE, 'Somebody keeps changing faces on this board.', { at: T0 });
  c.seed.reveal(c.spritey, t.thread, { class: c.cls(1), message: 'It was me all along.', at: T0 + MIN });
  c.seed.post(t.thread, c.pipe, 'I knew it. I just knew it.', { at: T0 + 2 * MIN });
  c.seed.announceTurn(c.pipe, t.thread, { was: c.cls(0), class: c.cls(2), at: T0 + 3 * MIN });
  c.seed.announceTurn(c.thwomp, t.thread, { was: c.cls(3), at: T0 + 4 * MIN });
  c.seed.post(t.thread, c.spritey, 'Now you tell me.', { at: T0 + 5 * MIN });
  c.seed.announceTurn(c.gloomba, t.thread, { class: c.cls(4), at: T0 + 6 * MIN });
  c.seed.announceTurn(c.hooligan, t.thread, { at: T0 + 7 * MIN });
  fake.signInAs(c.me);
};

/** A reveal for each class of the instance, so each class's tint of the air is drawn. */
const six: World = (fake, instance) => {
  const c = cast(fake, instance);
  const t = c.seed.thread(c.general, c.spritey, SIX, 'Every mask, in its own color.', { at: T0 });
  instance.classes.forEach((k, i) => c.seed.reveal(c.spritey, t.thread, { class: k.key, message: i === 0 ? 'First.' : '', at: T0 + (i + 1) * MIN }));
  fake.signInAs(c.me);
};

/** A Turn announced ahead, then the settlement that makes it take effect: the band says when. */
const landed: World = (fake, instance) => {
  const c = cast(fake, instance);
  const t = c.seed.thread(c.general, c.spritey, LANDED, 'Pipewrench has something to say about his class.', { at: T0 });
  c.seed.post(t.thread, c.pipe, 'Watch this.', { at: T0 + MIN });
  fake.signInAs(c.me);
  /* The fake does its work before it answers: the announce is written (ahead of its Turn) and then the settlement lands it, so the thread's list of Turns holds its Act. */
  void storyWork(fake.turn(c.pipe, c.cls(2), 'announced', true, true, t.thread));
  fake.clock.advance(60 * MIN);
  fake.seed.settle({ standings: { [c.pipe]: 320 } });
};

/** A page with three bands among its posts: they play one after the other. */
const three: World = (fake, instance) => {
  const c = cast(fake, instance);
  const t = c.seed.thread(c.general, c.spritey, THREE, 'A busy night on the board.', { at: T0 });
  c.seed.reveal(c.spritey, t.thread, { class: c.cls(1), message: 'Surprise.', at: T0 + MIN });
  c.seed.post(t.thread, c.pipe, 'Oh, come on.', { at: T0 + 2 * MIN });
  c.seed.announceTurn(c.gloomba, t.thread, { class: c.cls(4), at: T0 + 3 * MIN });
  c.seed.post(t.thread, c.spritey, 'Everybody is changing.', { at: T0 + 4 * MIN });
  c.seed.announceTurn(c.hooligan, t.thread, { at: T0 + 5 * MIN });
  fake.signInAs(c.me);
};

/** A thread spun from a reveal: its ORIGIN box keeps the one line. */
const origin: World = (fake, instance) => {
  const c = cast(fake, instance);
  const t = c.seed.thread(c.general, c.spritey, 'Where the reveal was', 'Hold on to your hats.', { at: T0 });
  const reveal = c.seed.reveal(c.spritey, t.thread, { class: c.cls(1), message: 'It was me.', at: T0 + MIN });
  fake.signInAs(c.me);
  void storyWork(fake.spin(reveal, c.pipe, ORIGIN, 'I have things to say about that.'));
};

/**
 * The cast for the debut stories, in which the player's Pipewrench, Spritey, Gloomba and Mrs. Hooligan have each posted before in a thread of their own (so none makes an entrance in the thread
 * a story is about) and Thwompson has not: his first post, written by the story, is his debut.
 */
function veterans(c: ReturnType<typeof cast>) {
  const old = (who: Id, title: string, n: number) => c.seed.thread(c.general, who, title, 'Before the story.', { at: T0 - (60 - n) * MIN });
  old(c.spritey, 'An older thread', 1);
  old(c.pipe, 'Another older thread', 2);
  old(c.gloomba, 'A third older thread', 3);
  old(c.hooligan, 'A fourth older thread', 4);
}

/** A new character's first post is a reply: the band stands before it, in a thread whose opening post is an old hand's. */
const debutReply: World = (fake, instance) => {
  const c = cast(fake, instance);
  veterans(c);
  const t = c.seed.thread(c.general, c.spritey, DEBUT_REPLY, 'Anybody new around here?', { at: T0 });
  c.seed.post(t.thread, c.pipe, 'Only the usual faces.', { at: T0 + MIN });
  c.seed.post(t.thread, c.thwomp, 'Hello. I am new, and I came to stomp.', { at: T0 + 2 * MIN });
  c.seed.post(t.thread, c.spritey, 'Welcome, I suppose.', { at: T0 + 3 * MIN });
  fake.signInAs(c.me);
};

/** A new character's first post opens the thread: the band stands before its opening post. */
const debutOpening: World = (fake, instance) => {
  const c = cast(fake, instance);
  veterans(c);
  const t = c.seed.thread(c.general, c.thwomp, DEBUT_OPENING, 'My first post, and it is a whole thread.', { at: T0 });
  c.seed.post(t.thread, c.pipe, 'Bold.', { at: T0 + MIN });
  fake.signInAs(c.me);
};

/** A debut, a reveal and a Turn on one page: the three kinds of band, one after the other. */
const debutMixed: World = (fake, instance) => {
  const c = cast(fake, instance);
  veterans(c);
  const t = c.seed.thread(c.general, c.pipe, DEBUT_MIXED, 'A busy night on the board.', { at: T0 });
  c.seed.post(t.thread, c.thwomp, 'First post. Be gentle.', { at: T0 + MIN });
  c.seed.reveal(c.spritey, t.thread, { class: c.cls(1), message: 'It was me all along.', at: T0 + 2 * MIN });
  c.seed.announceTurn(c.gloomba, t.thread, { was: c.cls(3), class: c.cls(4), at: T0 + 3 * MIN });
  c.seed.post(t.thread, c.hooligan, 'What did I miss?', { at: T0 + 4 * MIN });
  fake.signInAs(c.me);
};

/**
 * Gloomba, the player's, who has posted before, is given up, and another player writes for it and is chosen: its next post is a re-debut. Every Act is written by the fake's own Pound, a few minutes
 * after the story's earlier posts, and the player is signed in at the end.
 */
function adoptGloomba(fake: Parameters<World>[0], c: ReturnType<typeof cast>) {
  const writer = c.seed.account('story-writer');
  c.seed.wallet(writer, 500);
  c.seed.season({ number: 1, startsAt: new Date(T0 - 60 * MIN).toISOString() });
  fake.clock.advance(T0 + 10 * MIN - fake.now());
  fake.signInAs(c.me);
  void storyWork(fake.giveUp(c.gloomba));
  fake.clock.advance(MIN);
  fake.signInAs(writer);
  void storyWork(fake.writeLetter(c.gloomba, c.cls(2), 'I would look after it.'));
  fake.clock.advance(MIN);
  fake.closeFile(c.gloomba, 'placed', writer, 'The paperwork is in order.');
  fake.clock.advance(MIN);
}

/** An adopted character's first post for its new player is a reply: the band before it reads "Re-debut". */
const redebutReply: World = (fake, instance) => {
  const c = cast(fake, instance);
  veterans(c);
  const t = c.seed.thread(c.general, c.spritey, REDEBUT_REPLY, 'Has anybody seen Gloomba?', { at: T0 });
  c.seed.post(t.thread, c.pipe, 'Not lately.', { at: T0 + MIN });
  adoptGloomba(fake, c);
  c.seed.post(t.thread, c.gloomba, 'Right here. I feel like a whole new person.');
  c.seed.post(t.thread, c.spritey, 'You sound like one.');
  fake.signInAs(c.me);
};

/** A first debut and a re-debut on one page. */
const redebutMixed: World = (fake, instance) => {
  const c = cast(fake, instance);
  veterans(c);
  const t = c.seed.thread(c.general, c.spritey, REDEBUT_MIXED, 'Roll call.', { at: T0 });
  c.seed.post(t.thread, c.thwomp, 'Hello. I am new, and I came to stomp.', { at: T0 + MIN });
  adoptGloomba(fake, c);
  c.seed.post(t.thread, c.gloomba, 'Present, under new management.');
  c.seed.post(t.thread, c.pipe, 'Two entrances in one night.');
  fake.signInAs(c.me);
};

/**
 * Every story's world. A browser plays a band's entrance (the owner's eye is on it, in Storybook); a document that cannot animate (the sweep's jsdom, web/a11y-stories.tsx, has no Web Animations) is given the
 * player's setting that draws every band at rest, which is how a reader who asks for reduced motion sees it, so the sweep reads the band and not an entrance it cannot play.
 */
const told = (make: World, preferences: Parameters<Parameters<World>[0]['setPreferences']>[0] = {}): World => (fake, instance) => {
  make(fake, instance);
  const rest = typeof Element !== 'undefined' && typeof Element.prototype.animate !== 'function' ? { motion: 'reduce' as const } : {};
  void storyWork(fake.setPreferences({ ...rest, ...preferences }));
};

const phone = { viewport: { value: 'glassPhone390', isRotated: false } } as const;

const meta: Meta<typeof ThreadTitled> = {
  title: 'Boards/30 Event band',
  component: ThreadTitled,
  parameters: { path: '/t/x', layout: 'fullscreen' },
};
export default meta;

type Story = StoryObj<typeof ThreadTitled>;

/** The five stories on the Main board's layout, at 1440 wide. */
export const Five: Story = { args: { title: FIVE }, parameters: { world: told(five) } };
/** The same thread on the Phone board's layout, at 390 by 844. */
export const FivePhone: Story = { name: 'Five, phone 390 × 844', args: { title: FIVE }, parameters: { world: told(five) }, globals: phone };
/** The five under high contrast, where the glass is an opaque pane with a plain edge. */
export const FiveHighContrast: Story = { args: { title: FIVE }, parameters: { world: told(five, { contrast: 'high' }) } };
/** A reveal for each class of the instance: each class's tint of the air. */
export const SixClasses: Story = { args: { title: SIX }, parameters: { world: told(six) } };
/** A Turn that has landed: the band says when it took effect. */
export const TurnLanded: Story = { args: { title: LANDED }, parameters: { world: told(landed) } };
/** A Turn that has landed, on the phone. */
export const TurnLandedPhone: Story = { name: 'Turn landed, phone 390 × 844', args: { title: LANDED }, parameters: { world: told(landed) }, globals: phone };
/** A page with three bands, which play one after the other. */
export const ThreeBands: Story = { args: { title: THREE }, parameters: { world: told(three) } };
/** A thread spun from a reveal, opened on its ORIGIN box, which keeps the one line and draws no band. */
export const OriginBox: Story = { args: { title: ORIGIN }, parameters: { world: told(origin) } };

/** A new character's first post, a reply: the debut band before it, at 1440 wide. */
export const DebutReply: Story = { args: { title: DEBUT_REPLY }, parameters: { world: told(debutReply) } };
/** The same, on the Phone board's layout, 390 by 844. */
export const DebutReplyPhone: Story = { name: 'Debut, a reply, phone 390 × 844', args: { title: DEBUT_REPLY }, parameters: { world: told(debutReply) }, globals: phone };
/** The same under high contrast, where the glass is an opaque pane with a plain edge. */
export const DebutReplyHighContrast: Story = { args: { title: DEBUT_REPLY }, parameters: { world: told(debutReply, { contrast: 'high' }) } };
/** A new character's first post opens the thread: the debut band before the opening post. */
export const DebutOpening: Story = { args: { title: DEBUT_OPENING }, parameters: { world: told(debutOpening) } };
/** The same, on the phone. */
export const DebutOpeningPhone: Story = { name: 'Debut, an opening post, phone 390 × 844', args: { title: DEBUT_OPENING }, parameters: { world: told(debutOpening) }, globals: phone };
/** A debut, a reveal and a Turn on one page. */
export const DebutMixed: Story = { args: { title: DEBUT_MIXED }, parameters: { world: told(debutMixed) } };
/** The same, on the phone. */
export const DebutMixedPhone: Story = { name: 'Debut, a reveal and a Turn, phone 390 × 844', args: { title: DEBUT_MIXED }, parameters: { world: told(debutMixed) }, globals: phone };
/** An adopted character's first post for its new player: the band reads "Re-debut". */
export const RedebutReply: Story = { args: { title: REDEBUT_REPLY }, parameters: { world: told(redebutReply) } };
/** The same, on the phone. */
export const RedebutReplyPhone: Story = { name: 'Re-debut, a reply, phone 390 × 844', args: { title: REDEBUT_REPLY }, parameters: { world: told(redebutReply) }, globals: phone };
/** The same with motion off: the band drawn at rest. */
export const RedebutReplyStill: Story = { name: 'Re-debut, a reply, motion off', args: { title: REDEBUT_REPLY }, parameters: { world: told(redebutReply, { motion: 'reduce' }) } };
/** A first debut and a re-debut on one page. */
export const RedebutMixed: Story = { args: { title: REDEBUT_MIXED }, parameters: { world: told(redebutMixed) } };
/** The same, on the phone. */
export const RedebutMixedPhone: Story = { name: 'Debut and re-debut, phone 390 × 844', args: { title: REDEBUT_MIXED }, parameters: { world: told(redebutMixed) }, globals: phone };
