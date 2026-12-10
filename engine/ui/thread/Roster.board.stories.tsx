/**
 * The Roster Report thread (the season-end design, sections 4 and 5; the staff board's threads design), drawn as a story for the owner: the season's thread on The System's board, where
 * each character's announce Act reads as a line in the characters' own words, with the reactions every Act can take. The six lines are the
 * design's table: a new face that names no class, a new face as a class, a Turn from one class to another, a Turn leaving a class, a Turn to a class,
 * and a Turn that names neither. The classes are the instance's, by their place in its list. The page is the thread screen itself, as the route
 * /t/:thread draws it, signed in as the player. Compared with no manifest.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { useKayfa } from '../context.tsx';
import { LoadedThread } from '../loaded.tsx';
import type { World } from '../story.tsx';
import { storyWork } from '../story-moves.ts';

const SEASON = 2;
const T0 = Date.UTC(2026, 10, 2, 8, 17);
const MIN = 60_000;

/**
 * The season's Roster Report thread on The System's board, by the title the instance's copy gives it: a story cannot know the id its world gives it.
 * A world that made no such thread says so on the page, never a page left loading.
 */
function RosterThread() {
  const { api, instance } = useKayfa();
  const [id, setId] = useState<string | null | 'missing'>(null);
  useEffect(() => {
    const title = instance.copy.rosterThreadTitle.replace('{season}', String(SEASON));
    void storyWork((async () => {
      for (const board of await api.boards()) {
        const found = (await api.threads(board.id, { offset: 0, limit: 200 })).threads.find((t) => t.title === title);
        if (found) { setId(found.id); return; }
      }
      setId('missing');
    })());
  }, [api, instance]);
  if (id === 'missing') return <p role="alert">The story's world has no thread titled for Season {SEASON}'s Roster Report.</p>;
  return id ? <LoadedThread thread={id} /> : <div aria-busy="true" />;
}

const roster: World = (fake, instance) => {
  const cls = (i: number) => (instance.classes[i] ?? instance.classes[0]!).key;
  const { seed } = fake;
  const player = seed.account('player');
  const kind = (i: number) => (instance.reactions[i] ?? instance.reactions[0]!).key;
  const names = ['Thwompson', 'Gloomba', 'Pipewrench', 'Mrs. Hooligan', 'Spritey', 'Ringside 1'] as const;
  const owners = [player, seed.account('rival'), player, player, seed.account('reader'), seed.account('ringside')];
  const made = names.map((name, i) => seed.character(owners[i]!, name, cls(i % 4), { at: T0 - 60 * MIN }));
  seed.season({ number: 2, startsAt: new Date(T0 - 60 * MIN).toISOString() });
  seed.settle({ at: T0 - 30 * MIN, standings: { [made[0]!]: 100 } });
  const acts = [
    seed.debutHistory(made[0]!, { at: T0 }),
    seed.debutHistory(made[1]!, { at: T0 + MIN, class: cls(1) }),
    seed.announce(made[2]!, 'turn', { at: T0 + 2 * MIN, was: cls(0), class: cls(2) }),
    seed.announce(made[3]!, 'turn', { at: T0 + 3 * MIN, was: cls(0) }),
    seed.announce(made[4]!, 'turn', { at: T0 + 4 * MIN, class: cls(3) }),
    seed.announce(made[5]!, 'turn', { at: T0 + 5 * MIN }),
  ];
  seed.tally(acts[0]!, { [kind(0)]: 4, [kind(1)]: 2 });
  seed.tally(acts[1]!, { [kind(1)]: 7, [kind(9)]: 1 });
  seed.tally(acts[2]!, { [kind(0)]: 3, [kind(5)]: 2 });
  seed.tally(acts[4]!, { [kind(2)]: 5 });
  fake.signInAs(player);
};

const meta: Meta<typeof RosterThread> = {
  title: 'Boards/14 Roster Report',
  component: RosterThread,
  parameters: { world: roster, path: '/t/x', layout: 'fullscreen' },
};
export default meta;

type Story = StoryObj<typeof RosterThread>;

/** The six lines, with reactions, on the Main board's layout, at 1440 wide. */
export const Roster: Story = {};
/** The same thread on the Phone board's layout, at 390 by 844. */
export const RosterPhone: Story = {
  name: 'Roster Report, phone 390 × 844',
  globals: { viewport: { value: 'glassPhone390', isRotated: false } },
};
