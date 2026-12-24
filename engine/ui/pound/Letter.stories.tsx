import { userEvent, within } from 'storybook/test';
import { useEffect, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useKayfa } from '../context.tsx';
import type { PoundMask } from '../data/api.ts';
import { Page } from '../glass/Page.tsx';
import type { World } from '../story.tsx';
import { Letter } from './Letter.tsx';

/** The dialog for the character last given up, on the glass page it opens over, as the Pound page passes its row. */
function InPage() {
  const { api } = useKayfa();
  const [mask, setMask] = useState<PoundMask | null>(null);
  useEffect(() => { void api.poundPage(null).then((p) => setMask(p.masks[0] ?? null)); }, [api]);
  return <Page surface="characters">{mask && <Letter character={mask.id} mask={mask} onClose={() => {}} />}</Page>;
}

const meta: Meta<typeof Letter> = { title: 'Pound/Letter', component: Letter, parameters: { path: '/pound' }, render: () => <InPage /> };
export default meta;
type Story = StoryObj<typeof Letter>;

/** The page clock is the real one, so a file that must be open is seeded far ahead of it, and one that must have closed from the fake's start. */
const FAR = Date.parse('2099-01-15T12:00:00Z');

/** Spritey in the Pound, with as many letters already in as `letters` says, `own` characters of the reader's, and the reader signed in with the Aura for one more. */
const waiting = (letters: number, own = 0, far = true): World => (fake, instance) => {
  if (far) fake.clock.advance(FAR - fake.clock.now());
  const cls = instance.classes[0]!.key;
  const giver = fake.seed.account('story-giver');
  const spritey = fake.seed.character(giver, 'Spritey', cls);
  fake.signInAs(giver);
  void fake.giveUp(spritey);
  for (let i = 0; i < letters; i += 1) {
    const writer = fake.seed.account(`story-writer-${i}`);
    fake.seed.wallet(writer, 500);
    fake.signInAs(writer);
    void fake.writeLetter(spritey, cls, 'I would look after it.');
  }
  const me = fake.seed.account('story-player');
  fake.seed.wallet(me, 500);
  for (let i = 0; i < own; i += 1) fake.seed.character(me, `Goomba ${'ABCDEF'[i]}`, cls);
  fake.signInAs(me);
};

export const LetterForm: Story = { parameters: { world: waiting(0) } };

export const LetterFileOpen: Story = { parameters: { world: waiting(1) } };

/** As many letters as a file holds. */
export const LetterFull: Story = { parameters: { world: ((fake, instance) => waiting(instance.settings.pound.lettersMost)(fake, instance)) satisfies World } };

/** The file's close has passed, and nobody has ruled. */
export const LetterClosed: Story = { parameters: { world: ((fake, instance) => waiting(1, 0, false)(fake, instance)) satisfies World } };

/** The reader has no slot for one more. */
export const LetterNoSlot: Story = { parameters: { world: ((fake, instance) => waiting(0, instance.settings.charactersPerPlayer)(fake, instance)) satisfies World } };

/** A letter written and sent. */
export const LetterSent: Story = {
  parameters: { world: waiting(0) },
  play: async () => {
    const page = within(document.body);
    await userEvent.type(await page.findByRole('textbox', { name: 'Your letter' }), 'I would look after it.');
    await userEvent.click(page.getAllByRole('radio')[0]!);
    await userEvent.click(page.getByRole('button', { name: 'Send the letter' }));
  },
};
