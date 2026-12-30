/**
 * The eye on a post a persona read and did not answer (docs/plans/2026-12-29-summoned-staff-plan.md, Task 6), drawn as a story for the owner, on the thread
 * screen itself, signed in as the post's player. `OneReader` and `ThreeReaders` are a thread whose second post was passed over, by one persona and by three;
 * the third post, passed over by nobody, wears a card's mark beside its number, and so does the second in `ThreeReaders`, so the eye and the marks strip are seen
 * side by side. Each has its dark board and its phone (390 by 844). `Pressed` shows the tooltip. `Origin` is a thread spun from the post that was passed over, with
 * the eye on the box's byline. The personas are the instance's first posting staff after its Boss.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { userEvent, waitFor, within } from 'storybook/test';
import { useKayfa } from '../context.tsx';
import { LoadedThread } from '../loaded.tsx';
import { cardOf, type World } from '../story.tsx';
import { storyWait, storyWork, useStoryMove } from '../story-moves.ts';

const T0 = Date.UTC(2026, 9, 20, 12);
const MIN = 60_000;
const TITLE = 'Is anybody there?';
const SPUN = 'About that silence';
/** The card played on the third post, for its mark. */
const MARK = '4d-chess';

const world = (readers: number, spun = false): World => (fake, instance) => {
  const me = fake.seed.account('story-player');
  const mine = fake.seed.character(me, 'Pipewrench', instance.classes[0]!.key, { at: T0 });
  const other = fake.seed.account('story-other');
  const spritey = fake.seed.character(other, 'Spritey', (instance.classes[1] ?? instance.classes[0]!).key, { at: T0 });
  fake.seed.settle({ at: T0, standings: { [mine]: 650, [spritey]: 120 } });
  const general = instance.boards.find((b) => !b.system)!.slug;
  const t = fake.seed.thread(general, spritey, TITLE, 'Post your best theory about the vending machine.', { at: T0 + MIN });
  const passed = fake.seed.post(t.thread, mine, 'It only sells what it wants you to have.', { at: T0 + 2 * MIN });
  const marked = fake.seed.post(t.thread, mine, 'Hello? Anyone?', { at: T0 + 3 * MIN });
  if (readers > 1) fake.seed.card(spritey, passed, cardOf(instance.cards, MARK).key, { at: T0 + 4 * MIN });
  fake.seed.card(spritey, marked, cardOf(instance.cards, MARK).key, { at: T0 + 4 * MIN });
  instance.system.roster.filter((p) => p.key !== instance.system.firstBoss).slice(0, readers).forEach((p, i) => {
    fake.seed.seen(fake.seed.staff(p.key, p.name, i === 2 ? 'member' : 'mod'), passed, { at: T0 + (5 + i) * MIN });
  });
  fake.signInAs(me);
  if (spun) void storyWork(fake.spin(passed, mine, SPUN, 'Somebody has to talk about it.'));
};

interface Args { readonly mode: 'light' | 'dark'; readonly title: string }

/** Scrolls the eye to the middle of the window once the thread has drawn it. */
function Look() {
  useStoryMove(() => {
    const el = document.querySelector('.kb-seen');
    if (!el) return false;
    el.scrollIntoView?.({ block: 'center' });
    return true;
  }, [], 100);
  return null;
}

function Thread({ mode, title }: Args) {
  const { api } = useKayfa();
  const [thread, setThread] = useState<string | null>(null);
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-kb-mode', mode);
    return () => root.removeAttribute('data-kb-mode');
  }, [mode]);
  useEffect(() => {
    let live = true;
    void storyWork((async () => {
      /* The world's spin may still be under way when the story first reads: look again a few times. */
      for (let attempt = 0; attempt < 20 && live; attempt++) {
        for (const board of await api.boards()) {
          const found = (await api.threads(board.id, { offset: 0, limit: 50 })).threads.find((x) => x.title === title);
          if (found) { if (live) setThread(found.id); return; }
        }
        await storyWait(25);
      }
    })());
    return () => { live = false; };
  }, [api, title]);
  return thread ? <><Look /><LoadedThread thread={thread} /></> : <div aria-busy="true" />;
}

const meta: Meta<typeof Thread> = { title: 'Boards/37 Seen mark', component: Thread, parameters: { path: '/t/x', layout: 'fullscreen' }, args: { mode: 'light', title: TITLE } };
export default meta;

type Story = StoryObj<typeof Thread>;

const phone = { viewport: { value: 'glassPhone390', isRotated: false } } as const;
const one = world(1);
const three = world(3);

export const OneReader: Story = { parameters: { world: one } };
export const OneReaderDark: Story = { args: { mode: 'dark' }, parameters: { world: one } };
export const OneReaderPhone: Story = { parameters: { world: one }, globals: phone };
export const OneReaderPhoneDark: Story = { args: { mode: 'dark' }, parameters: { world: one }, globals: phone };
export const ThreeReaders: Story = { parameters: { world: three } };
export const ThreeReadersDark: Story = { args: { mode: 'dark' }, parameters: { world: three } };
export const ThreeReadersPhone: Story = { parameters: { world: three }, globals: phone };
export const ThreeReadersPhoneDark: Story = { args: { mode: 'dark' }, parameters: { world: three }, globals: phone };

const press: Story['play'] = async ({ canvasElement }) => {
  const button = await waitFor(() => within(canvasElement).getByRole('button', { name: /^Seen by /u }), { timeout: 5_000 });
  await userEvent.click(button);
};
export const Pressed: Story = { parameters: { world: three }, play: press };
export const PressedPhoneDark: Story = { args: { mode: 'dark' }, parameters: { world: three }, globals: phone, play: press };

export const Origin: Story = { args: { title: SPUN }, parameters: { world: world(1, true) } };
export const OriginDark: Story = { args: { mode: 'dark', title: SPUN }, parameters: { world: world(1, true) } };
