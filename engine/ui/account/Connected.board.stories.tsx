/**
 * Connected accounts (the connected accounts plan, Task 6): the row in Settings › Account with nothing connected, with one account and
 * with its read failed, Bluesky's handle step, and `/connect` while it finishes and once it did not. No drawn board holds them.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { Page } from '../glass/Page.tsx';
import type { World } from '../story.tsx';
import { LoadedConnect, LoadedSettings } from '../loaded.tsx';
import { noteTrip } from './providers/trip.ts';

const signedIn = (fake: Parameters<World>[0]) => {
  const me = fake.seed.account('story-player', { email: 'demo-player@example.test' });
  fake.signInAs(me);
  return me;
};
const nothing: World = (fake) => { signedIn(fake); };
const one: World = (fake) => { fake.seed.connection(signedIn(fake), 'discord', 'story-discord'); };
const unread: World = (fake) => {
  signedIn(fake);
  fake.myConnections = () => Promise.reject(new Error('the read failed'));
};
/* A trip this browser began, whose answer does not come. */
const waiting: World = (fake) => {
  signedIn(fake);
  noteTrip(localStorage, { hold: 'story-hold', provider: 'discord', purpose: 'connect', page: '/settings?section=account', next: null, at: fake.now() });
  fake.finishProvider = () => new Promise(() => {});
};

function SettingsStory() {
  return <Page surface="account"><LoadedSettings /></Page>;
}

const meta: Meta<typeof SettingsStory> = {
  title: 'Boards/00 Connected accounts',
  component: SettingsStory,
  parameters: { world: nothing, path: '/settings?section=account', layout: 'fullscreen' },
};
export default meta;

type Story = StoryObj<typeof SettingsStory>;

const press = async (canvasElement: HTMLElement) => userEvent.click(await within(canvasElement).findByRole('button', { name: 'Connect Bluesky / atproto' }, { timeout: 8_000 }));
const onConnect = () => <Page surface="account"><LoadedConnect /></Page>;

export const NothingConnected: Story = {};
export const OneConnected: Story = { parameters: { world: one } };
export const Unread: Story = { parameters: { world: unread } };
export const HandleEmpty: Story = { play: ({ canvasElement }) => press(canvasElement) };
export const HandleRefused: Story = {
  play: async ({ canvasElement }) => {
    await press(canvasElement);
    const page = within(canvasElement);
    await userEvent.type(await page.findByRole('textbox', { name: 'Your handle' }), 'name{Enter}');
    await expect(await page.findByRole('alert')).toBeInTheDocument();
  },
};
export const Finishing: Story = { render: onConnect, parameters: { world: waiting, path: '/connect?state=story&code=story' } };
export const NotFinished: Story = { render: onConnect, parameters: { path: '/connect' } };
