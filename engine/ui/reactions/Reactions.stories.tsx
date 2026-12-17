import type { Decorator, Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useRef, useState } from 'react';
import { KayfaProvider, useKayfa } from '../context.tsx';
import type { Id } from '../data/api.ts';
import type { World } from '../story.tsx';
import { ThreadScreen } from '../thread/Thread.tsx';
import { userEvent, within } from 'storybook/test';
import { LoadedThread } from '../loaded.tsx';
import { Picker } from './Picker.tsx';
import { codewordHash, localKey } from '../../rules/emoji.ts';

/* A made-up codeword and a plain circle for its picture: no real picture is used. */
const ART = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="14" fill="#fc0"/></svg>')}`;
const POOL = [{ hash: codewordHash(':example:'), name: 'a grinning face', art: ART }];

function ThreadTitled({ title }: { readonly title: string }) {
  const { api } = useKayfa();
  const [id, setId] = useState<Id | null>(null);
  useEffect(() => {
    void (async () => {
      for (const board of await api.boards()) {
        const found = (await api.threads(board.id, { offset: 0, limit: 200 })).threads.find((t) => t.title === title);
        if (found) { setId(found.id); return; }
      }
    })();
  }, [api, title]);
  return id ? <LoadedThread thread={id} /> : <div aria-busy="true" />;
}

const meta: Meta<typeof ThreadTitled> = { title: 'Reactions/Reactions', component: ThreadTitled, args: { title: 'Hot take' } };
export default meta;
type Story = StoryObj<typeof ThreadTitled>;

const cast = (fake: Parameters<World>[0], instance: Parameters<World>[1]) => {
  const me = fake.seed.account('story-player');
  const [a, b] = instance.classes;
  const pipe = fake.seed.character(me, 'Pipewrench', a!.key);
  const hooligan = fake.seed.character(me, 'Mrs. Hooligan', (b ?? a)!.key);
  const other = fake.seed.account('story-other');
  const spritey = fake.seed.character(other, 'Spritey', a!.key);
  const fans = [1, 2, 3].map((n) => { const f = fake.seed.account(`fan${n}`); return { f, c: fake.seed.character(f, `Fan ${n}`, a!.key) }; });
  fake.signInAs(me);
  return { me, pipe, hooligan, spritey, fans, kinds: instance.reactions.map((r) => r.key) };
};

const hot: World = (fake, instance) => {
  const w = cast(fake, instance);
  const t = fake.seed.thread(instance.boards.find((b) => !b.system)!.slug, w.spritey, 'Hot take', 'The Situation Room should be the Sitcom Room.');
  w.fans.forEach((x, i) => fake.seed.react(x.f, x.c, t.act, w.kinds[i]!));
  fake.seed.react(w.me, w.pipe, t.act, w.kinds[3]!);
};

/* A post whose chip is the codeword :example:, counted twice; its key is the same local key a card's reaction takes. */
const secret: World = (fake, instance) => {
  const w = cast(fake, instance);
  const t = fake.seed.thread(instance.boards.find((b) => !b.system)!.slug, w.spritey, 'Codeword chip', 'A chip for a codeword the pool draws.');
  fake.seed.tally(t.act, { [localKey(':example:')]: 2 });
};

/* The pool the instance would give; the decorator puts it in the context the preview fixed. */
const withPool: Decorator = (Story) => {
  const kayfa = useKayfa();
  return <KayfaProvider value={{ ...kayfa, ui: { ...kayfa.ui, secretEmoji: POOL } }}><Story /></KayfaProvider>;
};

/** Another player's post: each kind a tile (button), the player's own kind ringed and disabled, and React; one more tile is pressed. */
export const Tiles: Story = {
  parameters: { world: hot },
  play: async ({ canvasElement }) => { await userEvent.click((await within(canvasElement).findAllByRole('button', { name: /\. React as/u }))[0]!); },
};

/** The picker open on a desktop, with one of three reactions already left: the 4 by 4 in the popover, each quadrant's kinds two across at its outer side (docs/plans/2026-12-15-reaction-grid-design.md). */
export const PickerOpen: Story = {
  parameters: { world: hot },
  play: async ({ canvasElement }) => { await userEvent.click(await within(canvasElement).findByRole('button', { name: 'React' })); },
};

/** Overreactions on a post, one for each [emoji, quadrant] given: the picker lays each card's kind beside its quadrant's four (docs/plans/2026-12-16-picker-stretch-design.md). */
const overreacted = (cards: readonly (readonly [emoji: string, quadrant: string])[]): World => (fake, instance) => {
  const w = cast(fake, instance);
  const t = fake.seed.thread(instance.boards.find((b) => !b.system)!.slug, w.spritey, 'Hot take', 'The Situation Room should be the Sitcom Room.');
  fake.seed.react(w.me, w.pipe, t.act, w.kinds[3]!);
  for (const [emoji, quadrant] of cards) fake.seed.card(w.hooligan, t.act, 'overreaction', { config: { emoji, quadrant } });
};
const press = async ({ canvasElement }: { canvasElement: HTMLElement }) => { await userEvent.click(await within(canvasElement).findByRole('button', { name: 'React' })); };
const SHEET = { viewport: { value: 'glassPhone390', isRotated: false } } as const;
const ONE: World = overreacted([['🎉', 'excitedPositive']]);
const SPREAD: World = overreacted([['🎉', 'excitedPositive'], ['💀', 'boredNegative'], ['🤝', 'calmPositive']]);
const CROWDED: World = overreacted([['🎉', 'excitedPositive'], ['👀', 'excitedPositive'], ['🫠', 'excitedPositive']]);

/** The picker on a post an Overreaction was played on: the card's 🎉 is a fifth kind in Hype, a column of its own with a dashed edge, as tall as both rows, and Hype's four narrow to make room. */
export const PickerCardKind: Story = { parameters: { world: ONE }, play: press };

/** Three card kinds spread over three quadrants: each stands as a tall column on its quadrant's inner side, and Heat is left with its four. */
export const PickerCardKindsSpread: Story = { parameters: { world: SPREAD }, play: press };

/** Three card kinds in Hype: seven kinds in one quadrant, the card kinds in a stack of two and a stack of one beside the house block (a row of three on the 390px sheet); the other quadrants stay full. */
export const PickerCardKindsOneQuadrant: Story = { parameters: { world: CROWDED }, play: press };

/** One card kind on the phone's sheet at 390px: a column of its own, as tall as both rows, as in the popover (three columns of 47px fit the quadrant). */
export const PickerCardKindSheet: Story = { parameters: { world: ONE }, globals: SHEET, play: press };

/** Three card kinds spread over three quadrants on the sheet: each a tall column on its quadrant's inner side. */
export const PickerCardKindsSpreadSheet: Story = { parameters: { world: SPREAD }, globals: SHEET, play: press };

/** Three card kinds in Hype on the sheet: four columns would be narrower than a tile may be, so they share a row under Hype's four, each a third of the quadrant. */
export const PickerCardKindsOneQuadrantSheet: Story = { parameters: { world: CROWDED }, globals: SHEET, play: press };

/** The picker a card that draws the reactions opens (`onlyNew`), over the post's thread: only the kinds not yet on the post. Hype has three left, Heat one, Calm none, and Groan all four. */
function OnlyNewPicker() {
  const anchor = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(true);
  const onPost = ['laughing', 'cursing', 'tomato', 'vomiting', 'thumbs-up', 'folded-hands', 'light-bulb', 'salute'];
  return (
    <>
      <button ref={anchor} type="button" onClick={() => setOpen(true)}>React</button>
      {open && <Picker subject="Spritey's post" as={null} own={[]} pending={[]} onlyNew onPost={onPost} press={() => 'held'} undo={() => {}} anchor={anchor} onClose={() => setOpen(false)} />}
    </>
  );
}

export const PickerOnlyNew: Story = { parameters: { world: hot }, render: (args) => <><ThreadTitled {...args} /><OnlyNewPicker /></> };

/** The same on the phone's sheet. */
export const PickerOnlyNewSheet: Story = { parameters: { world: hot }, globals: SHEET, render: (args) => <><ThreadTitled {...args} /><OnlyNewPicker /></> };

/** The same picker on the phone's sheet, 390 by 844: the same 4 by 4, the kinds two across at their quadrant's outer side. */
export const PickerOpenSheet: Story = {
  parameters: { world: hot },
  globals: { viewport: { value: 'glassPhone390', isRotated: false } },
  play: async ({ canvasElement }) => { await userEvent.click(await within(canvasElement).findByRole('button', { name: 'React' })); },
};

/** All three reactions left: the picker offers nothing more and says so. */
export const NoneLeft: Story = {
  parameters: {
    world: ((fake, instance) => {
      const w = cast(fake, instance);
      const t = fake.seed.thread(instance.boards.find((b) => !b.system)!.slug, w.spritey, 'Hot take', 'The Situation Room should be the Sitcom Room.');
      w.kinds.slice(0, 3).forEach((k, i) => fake.seed.react(w.me, i % 2 ? w.pipe : w.hooligan, t.act, k));
    }) satisfies World,
  },
  play: async ({ canvasElement }) => { await userEvent.click(await within(canvasElement).findByRole('button', { name: 'React' })); },
};

/** A post by one of the player's own characters: its tiles, which are no buttons, and no React. */
export const OwnPost: Story = {
  args: { title: 'My take' },
  parameters: {
    world: ((fake, instance) => {
      const w = cast(fake, instance);
      const t = fake.seed.thread(instance.boards.find((b) => !b.system)!.slug, w.pipe, 'My take', 'Nobody asked, and here it is.');
      w.fans.forEach((x, i) => fake.seed.react(x.f, x.c, t.act, w.kinds[i * 4]!));
    }) satisfies World,
  },
};

/** A reaction just pressed: its chip counts one more, in the pending style, with the ring draining over the grace before it is sent. */
export const Pending: Story = {
  parameters: { world: hot },
  play: async ({ canvasElement }) => { await userEvent.click((await within(canvasElement).findAllByRole('button', { name: /\. React as/u }))[0]!); },
};

/** The same under reduced motion: no ring moves, and the tile shows the seconds left as text. */
export const PendingReducedMotion: Story = {
  name: 'Pending, reduced motion',
  parameters: { world: hot },
  decorators: [(Story) => {
    useEffect(() => {
      document.documentElement.setAttribute('data-kb-motion', 'reduce');
      return () => document.documentElement.removeAttribute('data-kb-motion');
    }, []);
    return <Story />;
  }],
  play: async ({ canvasElement }) => { await userEvent.click((await within(canvasElement).findAllByRole('button', { name: /\. React as/u }))[0]!); },
};

/** A post with a secret reaction chip: the codeword :example: is drawn as the pool's picture, counted, and named by its codeword. */
export const SecretChip: Story = {
  args: { title: 'Codeword chip' },
  parameters: { world: secret },
  decorators: [withPool],
};
