/**
 * The HUD with a full wallet and an estimate past the cap, drawn as stories against the backfill boards
 * `docs/research/2026-11-05-backfill/35-hud-cap.html` (1440 by 230, the HUD alone) and `36-account-phone.html` (its third screen, 390 by 844): the
 * signed-in HUD docked under an empty page, the wallet at its cap and the player's estimate wholly past it, so the Aura notch says the figure once
 * and the way out under it (engine/ui/orbs/Orbs.tsx). The player is seasoned, so no tip stands over the notch.
 *
 * Three more stories have no backfill board of their own: the same player with the wallet half full and nothing past the cap (`WithinTheCapPhone`, the
 * phone bar whose last row is the controls, so a focus ring on them has its own room at the foot), the HUD's mask banned, and its class made public.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { ReadFailure } from '../data/api.ts';
import { cardOf, type World } from '../story.tsx';
import { Frame } from './Frame.tsx';

/** A card the player holds, three of it; to the HUD it is only something in hand. */
const HELD = '4d-chess';

/** The ordinary player, with the wallet full: the seed's estimate (+0.85) then lies wholly past the cap. */
const seeded = (fake: Parameters<World>[0], instance: Parameters<World>[1]) => {
  const [a, b] = instance.classes;
  const me = fake.seed.account('story-player', { seasoned: true });
  const hoolie = fake.seed.character(me, 'Mrs. Hooligan', (b ?? a)!.key);
  const pipewrench = fake.seed.character(me, 'Pipewrench', a!.key);
  fake.seed.settle({ wallet: { [me]: instance.settings.walletCap } });
  fake.seed.cards(me, { [cardOf(instance.cards, HELD).key]: 3 });
  fake.seed.estimate(me, { entries: [{ character: 'x', reason: `${a!.key}.story`, amount: 85 }] });
  fake.signInAs(me);
  return { me, hoolie, pipewrench };
};
const full: World = (fake, instance) => { seeded(fake, instance); };

/** The same player with the wallet half full and no estimate: nothing is past the cap, so the controls' row is the bar's last. */
const within: World = (fake, instance) => {
  const { me } = seeded(fake, instance);
  fake.seed.settle({ wallet: { [me]: Math.floor(instance.settings.walletCap / 2) } });
  fake.seed.estimate(me, { entries: [] });
};

/** The HUD's own mask (the first acting character, Mrs. Hooligan) banned until a fixed far date (the page clock is the real one, so a ban seeded from the fake's start would have ended): the stamp over her avatar and the picked name's (banned). */
const banned: World = (fake, instance) => {
  const { hoolie } = seeded(fake, instance);
  const clerk = fake.seed.staff('clerk', 'The Clerk', 'mod');
  const post = fake.seed.thread('general', hoolie, 'A thread', 'Hello').act;
  const visit = fake.seed.visit(clerk, post, { at: fake.clock.now() - 3_600_000, endsInMs: 60_000 });
  const infraction = fake.seed.infraction(visit, { points: 10, band: 'severe' });
  fake.seed.ban(hoolie, Date.parse('2099-01-15T00:00:00Z'), { days: 3, infraction });
};

/** The same player with Pipewrench's class public: the HUD line reads Revealed beside an open lock, where the hidden one reads "Hidden". */
const revealed: World = (fake, instance) => {
  const { me, pipewrench } = seeded(fake, instance);
  const { thread } = fake.seed.thread('general', pipewrench, 'Who keeps reacting?', 'Somebody is.');
  fake.seed.reveal(pipewrench, thread);
  fake.signInAs(me);
};

/** The signed-in player whose characters are never answered: the HUD is held in its loading state, with no aura to stand a tab on. */
const loading: World = (fake, instance) => {
  seeded(fake, instance);
  /* This world's own fake, so the story alone holds the read out: it never answers, as a slow connection's would not yet. */
  fake.myCharacters = () => new Promise(() => {});
};

/** The signed-in player whose characters cannot be read: "Your characters couldn't be loaded", with its Try again, and no aura. */
const failed: World = (fake, instance) => {
  seeded(fake, instance);
  /* This world's own fake, so the story alone fails the read, every time, as a server that cannot answer would. */
  fake.myCharacters = () => Promise.reject(new ReadFailure('server'));
};

function HudStory() {
  return <Frame><p /></Frame>;
}

const meta: Meta<typeof HudStory> = {
  title: 'Boards/00 HUD past the cap',
  component: HudStory,
  parameters: { world: full, path: '/b/general', layout: 'fullscreen' },
};
export default meta;

type Story = StoryObj<typeof HudStory>;

/** The HUD on the Main board's layout, at 1440 wide. */
export const PastTheCap: Story = {};
/** The same HUD on the Phone board's layout, at 390 by 844. */
export const PastTheCapPhone: Story = {
  name: 'Past the cap, phone 390 × 844',
  globals: { viewport: { value: 'glassPhone390', isRotated: false } },
};

/** The HUD on the Phone board's layout with the wallet within its cap, at 390 by 844: the controls' row is the bar's last, so a focus ring on them must clear the bar's cut. */
export const WithinTheCapPhone: Story = {
  name: 'Within the cap, phone 390 × 844',
  parameters: { world: within },
  globals: { viewport: { value: 'glassPhone390', isRotated: false } },
};

/** The HUD on the banned mask, on the Main board's layout, at 1440 wide. */
export const Banned: Story = { parameters: { world: banned } };
/** The same on the Phone board's layout, at 390 by 844. */
export const BannedPhone: Story = {
  name: 'Banned, phone 390 × 844',
  parameters: { world: banned },
  globals: { viewport: { value: 'glassPhone390', isRotated: false } },
};

/** The HUD with the mask's class made public: "Revealed", with the lock open, and no button. */
export const Revealed: Story = { parameters: { world: revealed } };
/** The same on the Phone board's layout. */
export const RevealedPhone: Story = {
  name: 'Revealed, phone 390 × 844',
  parameters: { world: revealed },
  globals: { viewport: { value: 'glassPhone390', isRotated: false } },
};

/** The phone HUD while the player's characters load: no aura, so the controls take the top row and the seam runs flat along the band's top (the owner's decision on #1669). */
export const LoadingPhone: Story = {
  name: 'Loading, phone 390 × 844',
  parameters: { world: loading },
  globals: { viewport: { value: 'glassPhone390', isRotated: false } },
};

/** The same when the characters could not be loaded, with the way out beside the words. */
export const FailedPhone: Story = {
  name: 'Characters failed, phone 390 × 844',
  parameters: { world: failed },
  globals: { viewport: { value: 'glassPhone390', isRotated: false } },
};
