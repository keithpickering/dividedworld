/**
 * A staff character's profile, drawn as a story against board 14 of the board look design (`docs/research/2026-11-06-board-look/14-staff.html`, 1440 by
 * 1000; its phone is the second screen of `15-phone.html`): the Boss's "About" table (the badges, title, interests, favorite members, mood, career, posts
 * and joined as label rows, the signature and the plain note closing it) and its moderation log as one full-width table under it
 * (e2e/boards/2026-11-06-board-look/14-staff.ts compares it). The world is the move world's. Its Crowd Response (`docs/research/2026-11-26-crowd-response/crowd-response.html`) has its own stories below.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { seedMoves } from '../board/move-world.ts';
import { Frame } from '../frame/Frame.tsx';
import { LoadedProfile } from '../loaded.tsx';
import type { World } from '../story.tsx';

/** The id the world made: story worlds run before the render, and the route is set to it. */
const world: World = (fake, instance) => {
  const w = seedMoves(fake, instance);
  fake.seed.character(w.me, 'Mrs. Hooligan', instance.classes[0]!.key);
  window.history.replaceState(null, '', `/c/${w.director}`);
};

/** The move world plus a week of crowd response for the Director: Pressing on at the latest meeting, a quiet day and a failed recap among the rest. */
const crowdWorld: World = (fake, instance) => {
  const w = seedMoves(fake, instance);
  fake.seed.character(w.me, 'Mrs. Hooligan', instance.classes[0]!.key);
  const day = 86_400_000;
  const at = (d: number) => fake.clock.now() - d * day;
  const t = fake.seed.thread(w.general, w.spritey, 'The fangame rule', 'Closed to anything but fangames.');
  const counts = (hype: number, heat: number, calm: number, groan: number) => ({ excitedPositive: hype, excitedNegative: heat, calmPositive: calm, boredNegative: groan });
  fake.seed.crowdDay('director', { slot: at(0), counts: counts(4, 19, 2, 11), stance: 'doubleDown', about: { act: t.act, thread: t.thread, seq: 1 }, reason: 'You booed the fangame rule. I cannot process why. My programming says the answer is more fangames.' });
  fake.seed.crowdDay('director', { slot: at(1), counts: counts(7, 14, 3, 9), stance: 'doubleDown' });
  fake.seed.crowdDay('director', { slot: at(2), counts: counts(10, 9, 4, 6), stance: 'listen' });
  fake.seed.crowdDay('director', { slot: at(3), outcome: 'quiet' });
  fake.seed.crowdDay('director', { slot: at(4), counts: counts(12, 8, 5, 3), outcome: 'failed' });
  fake.seed.crowdDay('director', { slot: at(5), counts: counts(14, 6, 6, 4), stance: 'shrug' });
  fake.seed.crowdDay('director', { slot: at(6), counts: counts(14, 8, 3, 1), stance: 'listen', about: { act: t.act, thread: t.thread, seq: 1 } });
  window.history.replaceState(null, '', `/c/${w.director}`);
};

function StaffStory() {
  return <Frame><LoadedProfile id={window.location.pathname.split('/').pop() ?? ''} /></Frame>;
}

const meta: Meta<typeof StaffStory> = {
  title: 'Boards/14 Staff',
  component: StaffStory,
  parameters: { world, layout: 'fullscreen' },
};
export default meta;

type Story = StoryObj<typeof StaffStory>;

/** The Director's profile on the Main board's layout. */
export const Staff: Story = {};

/** The Director's profile with its Crowd Response week: the compass, the counts, the stance, the history and the note. */
export const StaffCrowdResponse: Story = { parameters: { world: crowdWorld, layout: 'fullscreen' } };
