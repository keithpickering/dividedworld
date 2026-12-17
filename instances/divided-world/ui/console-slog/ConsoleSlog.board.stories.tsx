/**
 * Console Slog's terminal in its monitor as stories for the owner's word (docs/plans/2026-12-13-console-slog-monitor-plan.md, Task 3): the post's content area as a terminal in a beige case, with its dark corners, glow, glass, bezel and drive
 * lamp. Open them at 1440 by 1120; `Phone` is the same at 390 by 844. Each is a thread whose post carries the card, on the light board and on the dark one (`mode`).
 *
 * - `Empty`: the prompt, the cursor and the case round them. Press a key, or tap the terminal, and the drive lamp flickers with each press.
 * - `Typing`: part-way through a long post (the place is the reader's own, kept before the page is drawn).
 * - `Done`: the whole post typed out, the cursor still at the end (the release is refused, as in the specs, so the terminal stays up).
 * - `WithImage`: a post with a picture, which loads in green phosphor a band a press inside the screen, part-way through.
 * - `Phone`: `Typing` at 390 px: the case and the words clear of it at a phone's width.
 * - `Reduced`: motion reduced (`data-kb-motion="reduce"`): the cursor holds still and the drive lamp stays lit for 400 ms a press, where it flickers for 90.
 * - `ForcedColors`: the same post to open with forced colors emulated (the browser's DevTools, Rendering, "Emulate CSS forced-colors"; Storybook has no switch for it, the specs use Playwright's `emulateMedia`): today's terminal, with no corners, glow, glass, bezel or lamp, and the words with today's padding.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { Frame } from '../../../../engine/ui/frame/Frame.tsx';
import { useKayfa } from '../../../../engine/ui/context.tsx';
import { LoadedThread } from '../../../../engine/ui/loaded.tsx';
import type { Fake } from '../../../../engine/ui/data/fake.ts';
import { cardOf, type World } from '../../../../engine/ui/story.tsx';
import { storyWork } from '../../../../engine/ui/story-moves.ts';

const PLAY = '00000000-0000-4000-8000-0000000003a1';
const LONG = [
  'The physics in the original engine were never the problem, and I will say so again.',
  'I played forty of the contest entries last weekend, and the ones that felt good all used the default settings.',
  'Anyway the new level editor is fine. Stop asking for slopes. That is all, and I will not be taking questions.',
  'Second, the soundtrack: every track after the third world loops at the wrong point, and nobody has ever said so out loud.',
  'Third, a quote for the record:\n[quote=Kooper Trooper]The best driver in the series is Luigi.[/quote]\nand a link: [url=https://example.com/levels]the level list[/url].',
].join('\n\n');
const PICTURE = 'Here is the screenshot I mentioned:\n\n[img]/apple-touch-icon.png[/img]\n\nAnd the words that go with it, so the picture is not the whole post.';

interface Spec {
  readonly body: string;
  /** How many of the post's units the reader has typed before the page is drawn. */
  readonly shown: number;
  /** The release is refused, so a finished terminal stays up. */
  readonly stay?: boolean;
}

let made: Promise<string> = Promise.resolve('');

const worldOf = (spec: Spec): World => (fake, instance) => {
  const [first, second] = instance.classes;
  const board = instance.boards.find((b) => !b.system)!.slug;
  const author = fake.seed.character(fake.seed.account('story-author', { seasoned: true }), 'Kooper Trooper', first!.key);
  const caster = fake.seed.character(fake.seed.account('story-caster', { seasoned: true }), 'Spritey', (second ?? first)!.key);
  const thread = fake.seed.thread(board, author, 'Ranking every Mario Kart', 'Ranking every Mario Kart, worst to best.');
  fake.seed.card(caster, fake.seed.post(thread.thread, author, spec.body), cardOf(instance.cards, 'console-slog').key, { layer: 1, live: true, config: {}, message: 'Season Two', id: PLAY });
  /* The reader's own place is in the browser's memory, read as the terminal mounts. */
  try { localStorage.setItem(`kb-reader:${PLAY}`, JSON.stringify({ shown: spec.shown })); } catch { /* storage is off: the terminal starts empty */ }
  if (spec.stay) (fake as Fake).releaseEffect = async () => ({ ok: false as const, error: 'refused' });
  made = storyWork(Promise.resolve(thread.thread));
};

interface Args {
  readonly mode?: 'light' | 'dark';
  readonly reduced?: boolean;
}

function Terminal({ mode = 'light', reduced = false }: Args) {
  const { api, instance } = useKayfa();
  const [thread, setThread] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void made.then(async (id) => {
      /* Every card is met, so no one-line tip hangs off a mark over the post. */
      for (const c of instance.cards) await api.closeCue(c.key);
      if (live) setThread(id);
    });
    return () => { live = false; };
  }, [api, instance]);
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-kb-mode', mode);
    root.setAttribute('data-kb-motion', reduced ? 'reduce' : 'full');
    return () => { root.removeAttribute('data-kb-mode'); root.removeAttribute('data-kb-motion'); };
  }, [mode, reduced]);
  return <Frame>{thread === null ? <div aria-busy="true" /> : <LoadedThread thread={thread} />}</Frame>;
}

const meta: Meta<typeof Terminal> = {
  title: 'Boards/33 Console Slog',
  component: Terminal,
  parameters: { world: worldOf({ body: LONG, shown: 0 }), layout: 'fullscreen' },
  args: { mode: 'light' },
};
export default meta;

type Story = StoryObj<typeof Terminal>;
const phone = { viewport: { value: 'glassPhone390', isRotated: false } } as const;
const of = (spec: Spec, args: Args = {}): Story => ({ args, parameters: { world: worldOf(spec) } });

export const Empty: Story = of({ body: LONG, shown: 0 });
export const Typing: Story = of({ body: LONG, shown: 190 });
export const TypingDark: Story = of({ body: LONG, shown: 190 }, { mode: 'dark' });
export const Done: Story = of({ body: LONG, shown: 100_000, stay: true });
export const WithImage: Story = of({ body: PICTURE, shown: 60 });
export const Phone: Story = { ...of({ body: LONG, shown: 190 }), globals: phone };
export const Reduced: Story = of({ body: LONG, shown: 190 }, { reduced: true });
export const ForcedColors: Story = of({ body: LONG, shown: 190 });
