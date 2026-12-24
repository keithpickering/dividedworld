/**
 * The Pound's thread (the Pound's plan, Task 15), drawn as a story for the owner: a character given up and taken back, one adopted with the agency's line, and one nobody was chosen for, each a
 * plain line under the character's postbit and never a band. A second world holds the longest of what a line can carry, for a phone: a character's name at its limit with no space in it, a
 * 280-character line and a long unbroken word. The last story is the ORIGIN box of a thread spun from an adoption. The page is the thread screen itself, as the route /t/:thread draws it.
 * Compared with no manifest.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { NAME_MAX_LENGTH } from '../../rules/name-limit.ts';
import { useKayfa } from '../context.tsx';
import { LoadedThread } from '../loaded.tsx';
import type { World } from '../story.tsx';
import { storyWork } from '../story-moves.ts';

const SEASON = 1;
const HOUR = 3_600_000;
const SPUN = 'About that adoption';

/** A thread by its title, on any board: a story cannot know the id its world gives it. A world that made no such thread says so on the page. */
function Titled({ title }: { readonly title: (roster: string) => string }) {
  const { api, instance } = useKayfa();
  const [id, setId] = useState<string | null | 'missing'>(null);
  useEffect(() => {
    const wanted = title((instance.copy.poundThreadTitle ?? '').replace('{season}', String(SEASON)));
    void storyWork((async () => {
      for (const board of await api.boards()) {
        const found = (await api.threads(board.id, { offset: 0, limit: 200 })).threads.find((t) => t.title === wanted);
        if (found) { setId(found.id); return; }
      }
      setId('missing');
    })());
  }, [api, instance, title]);
  if (id === 'missing') return <p role="alert">The story&apos;s world has no such thread.</p>;
  return id ? <LoadedThread thread={id} /> : <div aria-busy="true" />;
}
const pound = (name: string) => name;
const spun = () => SPUN;

interface Words { readonly names: readonly [string, string, string]; readonly adopted: string; readonly nobody: string }

/** A reveal for each character, then: the first given up and taken back, the second adopted, the third left unchosen. The writer is the one who writes for both of the last two. */
const worldOf = (words: Words): World => (fake, instance) => {
  const cls = (i: number) => (instance.classes[i] ?? instance.classes[0]!).key;
  const { seed } = fake;
  const giver = seed.account('giver');
  const writer = seed.account('writer');
  const viewer = seed.account('viewer');
  for (const a of [giver, writer, viewer]) seed.wallet(a, 500);
  const long = Date.now() - 30 * 24 * HOUR;
  seed.season({ number: SEASON, startsAt: new Date(long).toISOString() });
  /* The agency signs a ruling; the fake's staff seed names no such office in its type, though it rules by it. */
  const agency = instance.system.agency;
  if (agency) seed.staff(agency.key, agency.name, 'agency' as 'member', { at: long });
  const [back, taken, left] = words.names.map((name, i) => seed.character(giver, name, cls(i), { at: long })) as [string, string, string];
  const viewing = seed.character(viewer, 'Gloomba', cls(1), { at: long });
  const board = instance.boards.find((b) => !b.system) ?? instance.boards[0]!;
  const talk = seed.thread(board.slug, viewing, 'Who is who', 'Say it, then.', { at: long });
  for (const c of [back, taken, left]) seed.reveal(c, talk.thread, { at: long + HOUR });
  const tick = () => fake.clock.advance(HOUR);
  fake.signInAs(giver);
  for (const c of [back, taken, left]) { void storyWork(fake.giveUp(c)); tick(); }
  fake.clock.advance(4 * 24 * HOUR);
  void storyWork(fake.reclaim(back));
  tick();
  fake.signInAs(writer);
  for (const c of [taken, left]) void storyWork(fake.writeLetter(c, cls(2), 'I would look after it.'));
  tick();
  fake.closeFile(taken, 'placed', writer, words.adopted);
  tick();
  fake.closeFile(left, 'nobody', undefined, words.nobody);
  tick();
  fake.signInAs(viewer);
};

const plain: Words = {
  names: ['Pipewrench', 'Spritey', 'Mrs. Hooligan'],
  adopted: 'The paperwork is in order. It goes home today, and it is not to be fed after midnight.',
  nobody: 'We read every letter twice. The kennel stays warm, and the light stays on.',
};
/** A line of 280 characters. */
const full = 'The agency has weighed every word of every letter and finds that this one, above all the others, showed the patience, the good humor and the sturdy pair of boots that a character of this temper needs, and so it goes home tonight with our blessing and a small bag of its own thing.'.slice(0, 280);
const extreme: Words = {
  names: ['W'.repeat(NAME_MAX_LENGTH), 'M'.repeat(NAME_MAX_LENGTH), 'Q'.repeat(NAME_MAX_LENGTH)],
  adopted: full,
  nobody: `${'Unbelievably'.repeat(12)} and that is all.`,
};

/** The plain world, with a thread spun from the adoption, for the ORIGIN box. */
const spunWorld: World = (fake, instance) => {
  worldOf(plain)(fake, instance);
  const board = instance.boards.find((b) => !b.system) ?? instance.boards[0]!;
  const me = fake.seed.account('spinner');
  const mask = fake.seed.character(me, 'Thwompson', (instance.classes[0]!).key);
  fake.signInAs(me);
  void storyWork((async () => {
    for (const b of await fake.boards()) {
      const found = (await fake.threads(b.id, { offset: 0, limit: 200 })).threads.find((t) => t.title === (instance.copy.poundThreadTitle ?? '').replace('{season}', String(SEASON)));
      if (!found) continue;
      const adoption = (await fake.acts(found.id, 1, 50)).find((a) => a.kind === 'placement' && a.payload.verdict === 'placed');
      if (adoption) await fake.spin(adoption.id, mask, SPUN, 'Did you see this?', undefined, undefined, board.slug);
      return;
    }
  })());
};

const meta: Meta<typeof Titled> = {
  title: 'Boards/16 The Pound',
  component: Titled,
  args: { title: pound },
  parameters: { world: worldOf(plain), path: '/t/x', layout: 'fullscreen' },
};
export default meta;

type Story = StoryObj<typeof Titled>;
const phone = { viewport: { value: 'glassPhone390', isRotated: false } };

/** The four lines, on the Main board's layout, at 1440 wide. */
export const Pound: Story = {};
/** The same thread on the Phone board's layout, at 390 by 844. */
export const PoundPhone: Story = { name: 'The Pound, phone 390 × 844', globals: phone };
/** The longest name, line and word a post can carry. */
export const Longest: Story = { parameters: { world: worldOf(extreme) } };
/** The same on a phone. */
export const LongestPhone: Story = { name: 'Longest, phone 390 × 844', parameters: { world: worldOf(extreme) }, globals: phone };
/** The ORIGIN box of a thread spun from the adoption. */
export const Spun: Story = { args: { title: spun }, parameters: { world: spunWorld } };
