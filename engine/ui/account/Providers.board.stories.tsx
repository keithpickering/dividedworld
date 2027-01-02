/**
 * Signing in and registering with a connected account (the connected accounts plan, Task 7): Bluesky's handle step on Sign in, the
 * account nobody here holds (with registration open and closed), a claim that waits on Sign in and on Register, and a refusal carried
 * back from `/connect`. The buttons at rest are in Sign in's and the application's own stories. No drawn board holds any of these.
 */
import type { Decorator, Meta, StoryObj } from '@storybook/react-vite';
import { useEffect } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import type { KayfaApi } from '../data/api.ts';
import { Page } from '../glass/Page.tsx';
import { LoadedConnect } from '../loaded.tsx';
import { useLocation } from '../router.tsx';
import type { World } from '../story.tsx';
import { Application } from './Application.tsx';
import { ConnectHandProvider } from './providers/hand.tsx';
import { noteTrip } from './providers/trip.ts';
import { forgetWaiting, writeWaiting } from './providers/waiting.ts';
import { SignInScreen } from './SignIn.tsx';

/* The claim and the trip are this browser's, so each story starts without the last one's. The page reads its own clock. */
const page = { now: () => Date.now() } as KayfaApi;

const visitor: World = () => { forgetWaiting(page); };
const waiting: World = () => { writeWaiting(page, 'story-claim', 'discord'); };
/* A sign-in this browser began, canceled at the provider: `/connect` carries the refusal back to Sign in. */
const canceled: World = (fake) => {
  forgetWaiting(page);
  noteTrip(localStorage, { hold: 'story-hold', provider: 'discord', purpose: 'sign-in', page: '/sign-in', next: null, at: page.now() });
  fake.finishProvider = () => Promise.resolve({ ok: false, error: 'Signing in with Discord was canceled.' });
};

/* A claim written by one story is not left for the next. */
const forgetAfter: Decorator = (Story) => {
  useEffect(() => () => forgetWaiting(page), []);
  return <Story />;
};

function SignInStory() {
  return <Page surface="account"><SignInScreen mode="sign-in" /></Page>;
}
const onRegister = () => <Page surface="account"><Application /></Page>;
const onConnect = () => <Page surface="account"><LoadedConnect /></Page>;

/* `/connect` and Sign in under the hand that carries a sentence between them, as the app has them. */
function Routed() {
  return useLocation().path === '/connect' ? onConnect() : <SignInStory />;
}

const meta: Meta<typeof SignInStory> = {
  title: 'Boards/00 Signing in with a connected account',
  component: SignInStory,
  decorators: [forgetAfter],
  parameters: { world: visitor, path: '/sign-in', settings: { registrationMode: 'open' }, layout: 'fullscreen' },
};
export default meta;

type Story = StoryObj<typeof SignInStory>;

const handleStep = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
  await userEvent.click(await within(canvasElement).findByRole('button', { name: 'Continue with Bluesky / atproto' }, { timeout: 8_000 }));
  await expect(await within(canvasElement).findByRole('textbox', { name: 'Your handle' })).toBeInTheDocument();
};

export const HandleStep: Story = { play: handleStep };
export const UnknownAccount: Story = { render: onConnect, parameters: { world: waiting, path: '/connect' } };
export const UnknownAccountClosed: Story = { name: 'Unknown account, registration closed', render: onConnect, parameters: { world: waiting, path: '/connect', settings: { registrationMode: 'closed' } } };
export const WaitingOnSignIn: Story = { name: 'Waiting, Sign in', parameters: { world: waiting } };
export const WaitingOnRegister: Story = { name: 'Waiting, Register', render: onRegister, parameters: { world: waiting, path: '/register' } };
export const CarriedRefusal: Story = {
  render: () => <ConnectHandProvider><Routed /></ConnectHandProvider>,
  parameters: { world: canceled, path: '/connect?state=story&error=access_denied' },
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByRole('alert', {}, { timeout: 8_000 })).toHaveTextContent('Signing in with Discord was canceled.');
  },
};
