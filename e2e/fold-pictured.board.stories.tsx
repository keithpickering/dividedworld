/**
 * A folded post with pictures in it, for e2e/fold.spec.ts (issue #1880): the middle post of three, under a Below the Fold played by another mask, written by a
 * mask with an avatar, a portrait, worn gear and chosen trophies, and with an `[img]` in its words. Every picture under the fold is one the engine draws, so the
 * spec can ask whether they have loaded while the row is shut and whether the row opens to its real height. The `[img]` is on `PICTURE_HOST`, which the spec
 * serves; the avatar and portrait are a file of this build's, fetched from the server as an uploaded avatar is, so the spec asks of a real fetch whether it
 * happens under the shut fold (a data: URL is no shortcut either way: a lazy one under a hidden row is not loaded, as the gear's and trophy's were not in
 * #1880's red run). The story is the end-to-end
 * build's alone: web/src/data/fixtures/stories.tsx adds `e2e/*.board.stories.tsx` to its globs, and Storybook's own catalogue never reads this folder.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import type { Piece } from '../engine/rules/cosmetics.ts';
import { useKayfa } from '../engine/ui/context.tsx';
import { Frame } from '../engine/ui/frame/Frame.tsx';
import { LoadedThread } from '../engine/ui/loaded.tsx';
import { storyWait, storyWork } from '../engine/ui/story-moves.ts';
import { cardOf, type World } from '../engine/ui/story.tsx';
import cup from '../engine/ui/postbit/test-cup.png?url';
import { PICTURE_HOST } from './fold-pictured.ts';


const DAY = 86_400_000;
const PIECES: readonly Piece[] = [
  { gear: 'baseball-cap', x: 0.5, y: 0.055, w: 0.76, turn: -8, layer: 0, view: null },
  { gear: 'mustache', x: 0.5, y: 0.38, w: 0.4, turn: 0, layer: 1, view: null },
];

let made: string | null = null;

const world: World = (fake, instance) => {
  const cls = instance.classes[0]!.key;
  const board = instance.boards.find((b) => !b.system)!.slug;
  const reader = fake.seed.account('story-reader', { seasoned: true });
  const wrench = fake.seed.account('story-wrench', { seasoned: true });
  const caster = fake.seed.character(fake.seed.account('story-caster', { seasoned: true }), 'Kooper Trooper', cls);
  const pipewrench = fake.seed.character(wrench, 'Pipewrench', cls);
  /* The fake's clock is brought to the page's: a play's end is read against it. */
  fake.clock.advance(Date.now() - fake.clock.now());
  const now = fake.clock.now();
  const thread = fake.seed.thread(board, caster, 'Show me your setup', 'Post your desk.', { at: now - 4 * DAY });
  const target = fake.seed.post(thread.thread, pipewrench, `Here is mine, cup and all.\n[img]${PICTURE_HOST}/desk.png[/img]\nThe cup is load-bearing.`, { at: now - 3 * DAY });
  fake.seed.post(thread.thread, caster, 'Nobody needed to see that.', { at: now - 2 * DAY });
  fake.seed.avatar(pipewrench, { square: cup, portrait: cup });
  fake.seed.gear(wrench, { 'baseball-cap': 1, mustache: 1 });
  const month = fake.seed.award(pipewrench, 'employee-of-the-month', { at: now - 10 * DAY, by: 'admin' });
  fake.signInAs(wrench);
  void storyWork(fake.setOutfit(pipewrench, PIECES));
  void storyWork(fake.showTrophies(pipewrench, [month]));
  fake.seed.card(caster, target, cardOf(instance.cards, 'below-the-fold').key, { layer: 1, live: true, config: {}, message: 'Below the fold' });
  fake.signInAs(reader);
  made = thread.thread;
};

function Pictured() {
  const { api, instance } = useKayfa();
  const [thread, setThread] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void storyWork((async () => {
      /* Every card is met, so no one-line tip hangs off the bar. */
      for (const c of instance.cards) await api.closeCue(c.key);
      for (let i = 0; i < 40 && made === null; i++) await storyWait(50);
      if (made === null) throw new Error('the pictured story has no thread');
      if (live) setThread(made);
    })());
    return () => { live = false; };
  }, [api, instance]);
  return <Frame>{thread === null ? <div aria-busy="true" /> : <LoadedThread thread={thread} />}</Frame>;
}

const meta: Meta<typeof Pictured> = {
  title: 'E2E/Fold Pictured',
  component: Pictured,
  parameters: { layout: 'fullscreen', world },
};
export default meta;

export const Folded: StoryObj<typeof Pictured> = {};
