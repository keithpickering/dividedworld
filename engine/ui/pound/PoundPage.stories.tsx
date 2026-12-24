/** The Pound page (the Pound plan, Task 14) in each state a player reads, the letter form over it, and My characters under the strip that stands on both. */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { userEvent, within } from 'storybook/test';
import { KayfaProvider, useKayfa } from '../context.tsx';
import type { Id } from '../data/api.ts';
import type { Fake } from '../data/fake.ts';
import { Page } from '../glass/Page.tsx';
import { LoadedCharacters, LoadedPound } from '../loaded.tsx';
import { STORY_FACES } from '../story-faces.ts';
import { classOf, type World } from '../story.tsx';
import type { Instance } from '../../rules/types.ts';

/** `systemOff` lays the switch over the live settings, as the Strategy Guide's stories do. */
function PoundStory({ systemOff }: { readonly systemOff?: true }) {
  const kayfa = useKayfa();
  const page = <Page surface="settings"><LoadedPound /></Page>;
  return systemOff ? <KayfaProvider value={{ ...kayfa, settings: { ...kayfa.settings, systemEnabled: false } }}>{page}</KayfaProvider> : page;
}

const meta: Meta<typeof PoundStory> = { title: 'Pound/The page', component: PoundStory, parameters: { path: '/pound', layout: 'fullscreen' } };
export default meta;
type Story = StoryObj<typeof PoundStory>;

/** The page clock is the real one, so a file that must be open is seeded far ahead of it, and one that must have closed from the fake's start. */
const FAR = Date.parse('2099-01-15T12:00:00Z');
const HOUR = 3_600_000;

/** `face` is its picture; one with none draws its first letter. */
interface Waiting { readonly name: string; readonly tagline?: string; readonly standing?: number; readonly letters?: number; readonly face?: string }

/** Characters given up an hour apart, each with as many letters as it names, and the reader signed in with the Aura for one more. */
function pound(fake: Fake, instance: Instance, waiting: readonly Waiting[], far = true): void {
  if (far) fake.clock.advance(FAR - fake.clock.now());
  const cls = classOf(instance.classes, 'face').key;
  const standings: Record<Id, number> = {};
  let writers = 0;
  for (const w of waiting) {
    const giver = fake.seed.account(`story-giver-${w.name}`);
    const id = fake.seed.character(giver, w.name, cls);
    if (w.standing !== undefined) standings[id] = w.standing;
    if (w.face !== undefined) fake.seed.avatar(id, { square: w.face });
    fake.signInAs(giver);
    if (w.tagline !== undefined) void fake.setProfile(id, w.tagline, '', 'default');
    void fake.giveUp(id);
    for (let i = 0; i < (w.letters ?? 0); i += 1) {
      const writer = fake.seed.account(`story-writer-${writers++}`);
      fake.seed.wallet(writer, 500);
      fake.signInAs(writer);
      void fake.writeLetter(id, cls, 'I would look after it.');
    }
    fake.clock.advance(HOUR);
  }
  fake.seed.settle({ standings });
  const me = fake.seed.account('story-player');
  fake.seed.wallet(me, 500);
  fake.signInAs(me);
}

const holding = (...waiting: readonly Waiting[]): World => (fake, instance) => pound(fake, instance, waiting);
const spritey: Waiting = { name: 'Spritey', tagline: 'Seen things', standing: 1420, face: STORY_FACES.green };

export const NoFile: Story = { parameters: { world: holding(spritey) } };
export const FileOpen: Story = { parameters: { world: holding({ ...spritey, letters: 1 }) } };
/** As many letters as a file holds. */
export const FileFull: Story = { parameters: { world: ((fake, instance) => pound(fake, instance, [{ ...spritey, letters: instance.settings.pound.lettersMost }])) satisfies World } };
/** The file's close has passed, and nobody has ruled. */
export const FileClosed: Story = { parameters: { world: ((fake, instance) => pound(fake, instance, [{ ...spritey, letters: 1 }], false)) satisfies World } };
/** Every file state at once, with a long name and the longest taglines a profile holds (40 characters), one of them a single word. */
export const Several: Story = {
  parameters: {
    world: ((fake, instance) => pound(fake, instance, [
      spritey,
      { name: 'Pipewrench', letters: 1, standing: 305, face: STORY_FACES.gold },
      { name: 'Gloomba', tagline: 'Waited longer than anyone here can say', letters: instance.settings.pound.lettersMost },
      { name: 'Wigglerwigglerwigglerwiggler', tagline: 'Aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', standing: 99999 },
    ])) satisfies World,
  },
};
export const NobodyWaiting: Story = { parameters: { world: holding() } };
export const MoreThanAPage: Story = { parameters: { world: holding(...Array.from({ length: 27 }, (_, i): Waiting => ({ name: `Goomba ${i + 1}` }))) } };
export const SystemOff: Story = { args: { systemOff: true }, parameters: { world: holding(spritey, { name: 'Pipewrench', letters: 1 }) } };
export const ReadFailed: Story = {
  parameters: {
    world: ((fake) => {
      fake.signInAs(fake.seed.account('story-player'));
      fake.poundPage = () => Promise.reject(new Error('offline'));
    }) satisfies World,
  },
};
export const SignedOut: Story = { parameters: { world: ((fake) => fake.signInAs(null)) satisfies World } };

export const LetterOverIt: Story = {
  parameters: { world: holding(spritey) },
  play: async () => {
    await userEvent.click(await within(document.body).findByRole('button', { name: 'Write a letter for Spritey' }));
  },
};

export const MyCharactersUnderTheStrip: Story = {
  parameters: {
    path: '/characters',
    world: ((fake, instance) => {
      const me = fake.seed.account('story-player');
      fake.seed.character(me, 'Pipewrench', classOf(instance.classes, 'face').key);
      fake.signInAs(me);
    }) satisfies World,
  },
  render: () => <Page surface="characters"><LoadedCharacters /></Page>,
};
