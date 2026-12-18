/**
 * The move band (docs/plans/2026-12-17-move-band-plan.md, Task 9), drawn as stories for the owner. Each is the thread screen of a move's own thread in Staff Announcements, as the route /t/:thread
 * draws it, signed in as the player. Every move is made through the fake's own seed (`move`, `endMove`, `keepMove`), as the tick and `end_move` write them, never by setting a field.
 *
 *  - `InForce`: a move that has landed and not ended: the band in force, its meter part full.
 *  - `Met`, `Expired`, `Reversed`, `Overturned`, `Unmet`, `Superseded`, `Spent`: the thread after each ending (the plan's table: met, drain, struck, struck, short, handover, handover), the band in its ended
 *    look and the strip at the end. `Kept`: a move set aside at a handover and kept by the new Boss, with its keep's strip. `Bundle`: three moves of one bundle in one thread.
 *  - Each has its phone's (390 by 844), and `InForceHighContrast` and `MetHighContrast` are under high contrast, and `InForceSmokeOff` has the smoke off.
 *
 * A band's entrance plays once it has been framed for a moment; under reduced motion (the specs' own) it is drawn at rest from its first frame, which is how the pictures are taken.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { useKayfa } from '../context.tsx';
import { LoadedThread } from '../loaded.tsx';
import type { Id } from '../data/api.ts';
import type { World } from '../story.tsx';
import { storyWork } from '../story-moves.ts';

const DAY = 86_400_000;
const HOUR = 3_600_000;

type Ending = 'inForce' | 'met' | 'expired' | 'reversed' | 'overturned' | 'unmet' | 'superseded' | 'spent' | 'kept' | 'bundle';

/** The thread each story's world made, found by the move's Act: the title of a move's thread is the instance's, so a story names the Act and not the words. */
const threads = new Map<Ending, Promise<Id>>();

/** The move's thread, when the world has made it; a world that made none says so on the page. */
function MoveThread({ ending }: { readonly ending: Ending }) {
  const { api } = useKayfa();
  const [id, setId] = useState<string | null | 'missing'>(null);
  useEffect(() => {
    let live = true;
    void storyWork((threads.get(ending) ?? Promise.resolve('missing' as const)).then((t) => { if (live) setId(t); }));
    return () => { live = false; };
  }, [api, ending]);
  if (id === 'missing') return <p role="alert">The story's world made no move's thread.</p>;
  return id ? <LoadedThread thread={id} /> : <div aria-busy="true" />;
}

/** A move on the first open board that asks four different characters to post, two of whom have, landed two days ago, in a world signed in as the player. */
function world(ending: Ending): World {
  return (fake, instance) => {
    const now = fake.clock.now();
    const ago = (ms: number) => now - ms;
    const board = instance.boards.find((b) => !b.system)!;
    const cls = instance.classes[0]!.key;
    const me = fake.seed.account('move-story-player');
    const spritey = fake.seed.character(fake.seed.account('move-story-spritey'), 'Spritey', cls, { at: ago(40 * DAY) });
    fake.seed.character(me, 'Pipewrench', cls, { at: ago(40 * DAY) });
    fake.seed.staff('director', 'The Director', 'boss', { title: 'Head of Board Operations', at: ago(60 * DAY) });
    fake.seed.staff('successor', 'The Successor', 'boss', { title: 'Head of Board Operations, Acting', at: ago(60 * DAY) });
    const demand = { kind: 'distinctCharactersOnBoard', params: { board: board.slug, count: 4 } };
    const landed = ago(2 * DAY);
    const made = fake.seed.move('director', {
      board: board.slug, name: 'Pointless Toast Palace', premise: 'Toast, and only toast.', description: 'Welcome to the Pointless Toast Palace. Please butter responsibly.',
      body: 'This board has been IMPROVED. From now on we talk about toast. Show me four of you can handle it.',
      demand, at: landed, expiresAt: now + 5 * DAY,
      ...(ending === 'bundle' ? { bundle: { id: 'toast-bundle', name: 'The Toast Reforms', role: 'rename' } } : {}),
    });
    /* Two different characters have posted on the board since it landed. */
    const { thread } = fake.seed.thread(board.slug, spritey, 'toast is a sandwich and I can prove it', 'Hear me out.', { at: ago(DAY) });
    const poster = fake.seed.character(fake.seed.account('move-story-poster'), 'Poster', cls, { at: ago(40 * DAY) });
    fake.seed.post(thread, poster, 'Toast take.', { at: ago(DAY - HOUR) });
    const end = (why: 'met' | 'expired' | 'reversed' | 'overturned' | 'unmet' | 'superseded' | 'spent', by?: string) => fake.seed.endMove(made, { why, ...(by ? { by } : {}), at: ago(6 * HOUR) });
    switch (ending) {
      case 'met': end('met'); break;
      case 'expired': end('expired'); break;
      case 'reversed': end('reversed', 'admin'); break;
      case 'overturned': end('overturned', 'appeal'); break;
      case 'unmet': end('unmet', 'tick'); break;
      case 'superseded': end('superseded', 'boss'); break;
      case 'spent': end('spent', 'handover'); break;
      case 'kept': end('superseded', 'boss'); fake.seed.keepMove(made, 'successor', { at: ago(5 * HOUR) }); break;
      case 'bundle':
        fake.seed.move('director', { board: board.slug, name: 'Butter Lane', at: landed + HOUR, bundle: { id: 'toast-bundle', name: 'The Toast Reforms', role: 'lane' }, lasting: { kind: 'createBoard', params: { name: 'Butter Lane', description: 'Spread.' } } });
        fake.seed.move('director', { board: board.slug, name: 'Crumb Court', at: landed + 2 * HOUR, bundle: { id: 'toast-bundle', name: 'The Toast Reforms', role: 'court' }, lasting: { kind: 'createBoard', params: { name: 'Crumb Court', description: 'Crumbs.' } } });
        break;
      default: break;
    }
    threads.set(ending, fake.actsById([made]).then((a) => a[0]!.thread));
    fake.signInAs(me);
  };
}

/**
 * Every story's world. A browser plays a band's entrance (the owner's eye is on it, in Storybook); a document that cannot animate (the sweep's jsdom, web/a11y-stories.tsx, has no Web Animations) is given the
 * player's setting that draws every band at rest, which is how a reader who asks for reduced motion sees it, so the sweep reads the band and not an entrance it cannot play.
 */
const told = (ending: Ending, preferences: Parameters<Parameters<World>[0]['setPreferences']>[0] = {}): World => (fake, instance) => {
  world(ending)(fake, instance);
  const rest = typeof Element !== 'undefined' && typeof Element.prototype.animate !== 'function' ? { motion: 'reduce' as const } : {};
  void storyWork(fake.setPreferences({ ...rest, ...preferences }));
};

const phone = { viewport: { value: 'glassPhone390', isRotated: false } } as const;

const meta: Meta<typeof MoveThread> = {
  title: 'Boards/31 Move band',
  component: MoveThread,
  parameters: { path: '/t/x', layout: 'fullscreen' },
};
export default meta;

type Story = StoryObj<typeof MoveThread>;
const at = (ending: Ending, preferences?: Parameters<typeof told>[1]): Story => ({ args: { ending }, parameters: { world: told(ending, preferences) } });
const onPhone = (ending: Ending, name: string): Story => ({ name, args: { ending }, parameters: { world: told(ending) }, globals: phone });

/** A move in force: the band's own look, its meter part full, and the post under it. */
export const InForce: Story = at('inForce');
export const InForcePhone: Story = onPhone('inForce', 'In force, phone 390 × 844');
/** The same under high contrast, where the glass is an opaque pane with a plain edge. */
export const InForceHighContrast: Story = at('inForce', { contrast: 'high' });
/** The same with the smoke turned off. */
export const InForceSmokeOff: Story = at('inForce', { smoke: 'off' });
/** The demand was met (the `met` look), and the strip at its end. */
export const Met: Story = at('met');
export const MetPhone: Story = onPhone('met', 'Met, phone 390 × 844');
export const MetHighContrast: Story = at('met', { contrast: 'high' });
/** It ran out (the `drain` look). */
export const Expired: Story = at('expired');
export const ExpiredPhone: Story = onPhone('expired', 'Ran out, phone 390 × 844');
/** An admin reversed it (the `struck` look). */
export const Reversed: Story = at('reversed');
export const ReversedPhone: Story = onPhone('reversed', 'Reversed, phone 390 × 844');
/** It was overturned on appeal (the `struck` look). */
export const Overturned: Story = at('overturned');
export const OverturnedPhone: Story = onPhone('overturned', 'Overturned, phone 390 × 844');
/** Its demand was not met by its check (the `short` look). */
export const Unmet: Story = at('unmet');
export const UnmetPhone: Story = onPhone('unmet', 'Unmet, phone 390 × 844');
/** It ended at a handover (the `handover` look), set aside. */
export const Superseded: Story = at('superseded');
export const SupersededPhone: Story = onPhone('superseded', 'Set aside, phone 390 × 844');
/** It was used up at a handover (the `handover` look). */
export const Spent: Story = at('spent');
export const SpentPhone: Story = onPhone('spent', 'Used up, phone 390 × 844');
/** Set aside at a handover and kept by the new Boss: the keep's strip. */
export const Kept: Story = at('kept');
export const KeptPhone: Story = onPhone('kept', 'Kept, phone 390 × 844');
/** Three moves of one bundle in one thread. */
export const Bundle: Story = at('bundle');
export const BundlePhone: Story = onPhone('bundle', 'Bundle of three, phone 390 × 844');
