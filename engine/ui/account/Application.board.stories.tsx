/**
 * The application page (Application.tsx) as stories, against the mock `docs/research/2026-12-30-fighter-application/mock.html`: in the glass's
 * page shell, as /register puts it, signed out and with registration open. The later stories get where they are as a player does.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { Page } from '../glass/Page.tsx';
import type { World } from '../story.tsx';
import { Application } from './Application.tsx';

/** No one signed in: who the door is for. */
const visitor: World = () => {};

function ApplicationStory() {
  return <Page surface="account"><Application /></Page>;
}

const meta: Meta<typeof ApplicationStory> = {
  title: 'Boards/00 Application',
  component: ApplicationStory,
  parameters: { world: visitor, path: '/register', settings: { registrationMode: 'open' }, layout: 'fullscreen' },
};
export default meta;

type Story = StoryObj<typeof ApplicationStory>;

const phone = { viewport: { value: 'glassPhone390', isRotated: false } } as const;
const ANALYSIS = { timeout: 5_000 };
const SENT = { timeout: 8_000 };

/** Fills the two fields, checks a set of pronouns and takes the first option of every question, which opens the placement. */
async function answer(canvasElement: HTMLElement): Promise<void> {
  const sheet = within(canvasElement);
  const [email, name] = await sheet.findAllByRole('textbox');
  await userEvent.type(email!, 'fighter@example.com');
  await userEvent.type(name!, 'Gloomba');
  await userEvent.click(sheet.getByRole('checkbox', { name: 'she/her' }));
  for (const group of sheet.getAllByRole('radiogroup')) await userEvent.click(within(group).getAllByRole('radio')[0]!);
  await expect(await within(document.body).findByRole('dialog', { name: 'Your placement' }, ANALYSIS)).toBeInTheDocument();
}
async function keep(canvasElement: HTMLElement): Promise<void> {
  await answer(canvasElement);
  await userEvent.click(within(document.body).getByRole('button', { name: /^Keep /u }));
  await waitFor(() => expect(within(document.body).queryByRole('dialog')).toBeNull());
}
async function send(canvasElement: HTMLElement): Promise<void> {
  await keep(canvasElement);
  const page = within(canvasElement);
  for (const name of [/I hereby certify/u, /18 or older/u, /code of conduct/u]) await userEvent.click(page.getByRole('checkbox', { name }));
  await userEvent.click(page.getByRole('button', { name: 'Submit application' }));
  await expect(await page.findByRole('textbox', { name: 'Code from the email' }, SENT)).toBeInTheDocument();
}

/** Nothing answered yet, at 1440 wide. */
export const Form: Story = {};
export const FormPhone: Story = { name: 'Form, phone 390 × 844', globals: phone };

/** By invite, with the link's invite filled in. */
export const FormInvite: Story = { name: 'Form, by invite', parameters: { path: '/register?invite=ab12cd34', settings: { registrationMode: 'invite' } } };

/** The four answers given: the placement, opened by itself. */
export const Placement: Story = { play: ({ canvasElement }) => answer(canvasElement) };
export const PlacementPhone: Story = { name: 'Placement, phone 390 × 844', globals: phone, play: ({ canvasElement }) => answer(canvasElement) };

/** The placement kept: the analysis is complete, and its row says the class. */
export const Analysis: Story = { play: ({ canvasElement }) => keep(canvasElement) };

/** Sent: the code's step. */
export const Code: Story = { name: 'Code', play: ({ canvasElement }) => send(canvasElement) };
export const CodePhone: Story = { name: 'Code, phone 390 × 844', globals: phone, play: ({ canvasElement }) => send(canvasElement) };

/** Registration closed. */
export const Closed: Story = { parameters: { settings: { registrationMode: 'closed' } } };
