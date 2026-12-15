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
 * A band's entrance plays once it has been framed for a moment; under reduced motion (the specs' own) it is drawn at rest from its first frame, which is how the pictures are taken.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { useKayfa } from '../context.tsx';
import { LoadedThread } from '../loaded.tsx';
import type { World } from '../story.tsx';
import { storyWait, storyWork } from '../story-moves.ts';

const T0 = Date.UTC(2026, 11, 14, 12);
const MIN = 60_000;

const FIVE = 'Five Acts that change a face';
const SIX = 'Every class, revealed';
const LANDED = 'A Turn, and the settlement after it';
const THREE = 'Three bands on one page';
const ORIGIN = 'Spun from a reveal';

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
