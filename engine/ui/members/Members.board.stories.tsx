/**
 * The member list (docs/research/2027-01-01-profiles-and-people/members.png): a cast of eighteen, with staff among them, one character in
 * the Pound, one that has never done anything and one with a long name. The classes are the instance's, by their place in its list, and
 * the characters are seeded onto the fake, so the story names no instance.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { LoadedMembers } from '../loaded.tsx';
import type { World } from '../story.tsx';
import { storyWork } from '../story-moves.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** [name, month joined (0 is January 2026), posts, hours since the last one]; null for a character that has done nothing. */
const CAST: readonly (readonly [string, number, number, number | null])[] = [
  ['Gloomba', 9, 12, 51], ['Gravy Knight', 9, 31, 1], ['Mrs. Hooligan', 11, 8, 0.3], ['Spritey', 9, 24, 3], ['Toadette Prime', 11, 3, 26],
  ['Pipewrench', 9, 19, 7], ['Thwompson', 9, 5, 200], ['Lakitu Larry', 10, 14, 11], ['Warp Zone Wendy', 10, 9, 96], ['aardvark', 8, 2, 700],
  ['Quiet Koopa', 11, 0, null], ['Professor Bartholomew Underpipe-Featherington', 10, 6, 400], ['Shy Gal', 8, 11, 30], ['Boo Radley', 9, 4, 72],
];

const membersWorld: World = (fake, instance) => {
  const cls = (i: number) => instance.classes[i % instance.classes.length]!.key;
  const now = fake.clock.now();
  const general = instance.boards.find((b) => !b.system)!.slug;
  const me = fake.seed.account('story-player');
  const host = fake.seed.character(me, 'Goombario', cls(0), { at: Date.UTC(2026, 8, 2) });
  const { thread } = fake.seed.thread(general, host, 'Roll call', 'Say hello.', { at: now - 40 * DAY });
  CAST.forEach(([name, month, posts, ago], n) => {
    const id = fake.seed.character(fake.seed.account(`story-${n}`), name, cls(n), { at: Date.UTC(2026, month, 3) });
    for (let i = 0; i < posts; i++) fake.seed.post(thread, id, `Post ${i + 1}`, { at: now - (ago ?? 0) * HOUR - (posts - 1 - i) * 60_000 });
  });
  for (const [key, name, office, ago] of [['story-boss', 'The Director', 'boss', 5], ['story-mod', 'Warp Bot', 'mod', 14]] as const) {
    const id = fake.seed.staff(key, name, office, { at: Date.UTC(2026, 9, 1) });
    fake.seed.staffPost(id, thread, 'Noted.', { at: now - ago * HOUR });
  }
  const rival = fake.seed.account('story-pound');
  const pounded = fake.seed.character(rival, 'Bob-omb Bill', cls(1), { at: Date.UTC(2026, 9, 9) });
  fake.seed.post(thread, pounded, 'Tick.', { at: now - 60 * DAY });
  fake.signInAs(rival);
  void storyWork(fake.giveUp(pounded));
  fake.signInAs(me);
};

const meta: Meta<typeof LoadedMembers> = { title: 'Boards/Members', component: LoadedMembers, parameters: { world: membersWorld, path: '/members' } };
export default meta;

type Story = StoryObj<typeof LoadedMembers>;

/** The list by name on the board, at 1440 wide. */
export const List: Story = {};
/** The same on a phone, at 390 by 844: the name, the posts and the last active. */
export const ListPhone: Story = { name: 'List, phone 390 × 844', globals: { viewport: { value: 'glassPhone390', isRotated: false } } };
