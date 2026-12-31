/**
 * The welcome page, drawn as stories against the boards `docs/research/2026-11-02-onboarding/01-welcome.html` (1440 wide) and `04-phone.html`
 * (the welcome stacked on the Phone board's layout, 390 by 844). The page is the screen itself (`WelcomeScreen`) in the glass's page shell,
 * as the route /welcome puts it (web/src/App.tsx), signed in. The letter and the picture it names are the instance's own (the preview builds
 * the backend and the words from the instance); the side column and the settings rows are the engine's. The boards draw the player with no
 * character; the two `WithCharacter` stories are the same page for one who has one.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Page } from '../glass/Page.tsx';
import type { World } from '../story.tsx';
import { PRONOUN_PRESETS } from '../../rules/pronouns.ts';
import { WelcomeScreen } from './Welcome.tsx';

/** A signed-in player with no character yet. */
const newcomer: World = (fake) => { fake.signInAs(fake.seed.account('newcomer')); };

/** A signed-in player with a character: what the page shows once their first sign-in has made it. */
const applied: World = (fake) => {
  const me = fake.seed.account('newcomer');
  fake.seed.character(me, 'Gloomba', 'heel');
  fake.signInAs(me);
};

/** A player whose applied name was taken: the read is answered outright, since the stories' registration takes an invite and a world is not awaited. */
const nameTaken: World = (fake, instance) => {
  newcomer(fake, instance);
  fake.myApplication = async () => ({ name: 'Gloomba', class: instance.classes[0]!.key, pronouns: PRONOUN_PRESETS.he });
};

function WelcomeStory() {
  return <Page surface="settings"><WelcomeScreen /></Page>;
}

const meta: Meta<typeof WelcomeStory> = {
  title: 'Boards/01 Welcome',
  component: WelcomeStory,
  parameters: { world: newcomer, path: '/welcome', layout: 'fullscreen' },
};
export default meta;

type Story = StoryObj<typeof WelcomeStory>;

/** The welcome on the Main board's layout, at 1440 wide. */
export const Welcome: Story = {};
/** The same page on the Phone board's layout, at 390 by 844. */
export const WelcomePhone: Story = {
  name: 'Welcome, phone 390 × 844',
  globals: { viewport: { value: 'glassPhone390', isRotated: false } },
};
/** A player with a character, on the Main board's layout. */
export const WithCharacter: Story = { parameters: { world: applied } };
/** The same on the Phone board's layout. */
export const WithCharacterPhone: Story = {
  name: 'With character, phone 390 × 844',
  parameters: { world: applied },
  globals: { viewport: { value: 'glassPhone390', isRotated: false } },
};
/** A player whose name was taken before they used their code. */
export const NameTaken: Story = { parameters: { world: nameTaken } };
