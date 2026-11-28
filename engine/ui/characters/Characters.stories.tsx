import type { Meta, StoryObj } from '@storybook/react-vite';
import type { World } from '../story.tsx';
import { Characters } from './Characters.tsx';
import { LoadedCharacters } from '../loaded.tsx';
import { NewCharacter } from './NewCharacter.tsx';
import { Page } from '../glass/Page.tsx';

/** The screen as the app draws it: on the glass page (`.kb-glass`, the characters' smoke), which is where the glass's text, notices and buttons get their colors. */
function InPage() {
  return <Page surface="characters"><LoadedCharacters /></Page>;
}

const meta: Meta<typeof Characters> = { title: 'Characters/My characters', component: Characters, parameters: { path: '/characters' }, render: () => <InPage /> };
export default meta;
type Story = StoryObj<typeof Characters>;

const seeded = (fake: Parameters<World>[0], instance: Parameters<World>[1]) => {
  const [a, b, c] = instance.classes;
  const me = fake.seed.account('story-player');
  const t0 = Date.parse('2026-10-01T12:00:00Z');
  const pipe = fake.seed.character(me, 'Pipewrench', a!.key, { at: t0 });
  const hoolie = fake.seed.character(me, 'Mrs. Hooligan', (b ?? a)!.key, { at: t0 });
  fake.seed.character(me, 'Spritey', (c ?? a)!.key, { at: t0 });
  fake.seed.settle({ at: t0 + 86_400_000, standings: { [pipe]: 1420, [hoolie]: 685 } });
  fake.signInAs(me);
  return { me, pipe };
};
const full: World = (fake, instance) => { seeded(fake, instance); };

/** Three masks: one free to Turn. */
export const WithCharacters: Story = { parameters: { world: full } };

/** A Turn that is waiting, with Change and Withdraw. */
const pending: World = (fake, instance) => {
  full(fake, instance);
  const [, b] = instance.classes;
  void fake.myCharacters().then((mine) => fake.turn(mine.find((c) => c.name === 'Pipewrench')!.id, (b ?? instance.classes[0]!).key, 'announced', true, false));
};
export const PendingTurn: Story = { parameters: { world: pending } };

/** Pipewrench banned until a fixed far date (the page clock is the real one, so a ban seeded from the fake's start would have ended), by the seed a full bar writes: the stamp on her card, her panel's note and an Appeal button. */
const banned: World = (fake, instance) => {
  const { pipe } = seeded(fake, instance);
  const clerk = fake.seed.staff('clerk', 'The Clerk', 'mod');
  const post = fake.seed.thread('general', pipe, 'A thread', 'Hello').act;
  const visit = fake.seed.visit(clerk, post, { at: fake.clock.now() - 3_600_000, endsInMs: 60_000 });
  const infraction = fake.seed.infraction(visit, { points: 10, band: 'severe' });
  fake.seed.ban(pipe, Date.parse('2099-01-15T00:00:00Z'), { days: 3, infraction });
};
export const Banned: Story = { parameters: { world: banned } };

/** No characters yet. */
export const Empty: Story = {
  parameters: { world: ((fake) => { fake.signInAs(fake.seed.account('story-player')); }) satisfies World },
};

export const NewCharacterForm: StoryObj<typeof NewCharacter> = {
  render: () => <Page surface="characters"><NewCharacter /></Page>,
  parameters: { path: '/characters/new', world: ((fake, instance) => { const me = fake.seed.account('story-player'); fake.seed.character(me, 'Pipewrench', instance.classes[0]!.key); fake.signInAs(me); }) satisfies World },
};
