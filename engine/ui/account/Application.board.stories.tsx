/**
 * The fighter application, drawn as stories against the screen brief `docs/research/2026-12-05-fighter-application/mock.html` (board C: the
 * board's form framed by the glass, 1180 wide in the brief, the placement in a glass dialog): the screen itself (`Application`) in the glass's
 * page shell, as the route /register puts it (web/src/App.tsx), signed out, for an instance that declares a form. The dialog's story answers the
 * four placement questions as a player does and waits out the first analysis, which opens it.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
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
  parameters: { world: visitor, path: '/register?invite=ab12cd34', layout: 'fullscreen' },
};
export default meta;

type Story = StoryObj<typeof ApplicationStory>;

/** The sheet in the glass, at 1440 wide, before anything is answered: the placement row is sealed. */
export const Sheet: Story = {};
/** The same page on the Phone board's layout, at 390 by 844. */
export const SheetPhone: Story = { name: 'Sheet, phone 390 × 844', globals: { viewport: { value: 'glassPhone390', isRotated: false } } };

/** The four placement answers given, the first analysis run, and the placement dialog open on the placed class. */
export const PlacementDialog: Story = {
  play: async ({ canvasElement }) => {
    const sheet = within(canvasElement);
    for (const group of await sheet.findAllByRole('group')) {
      const first = within(group).queryAllByRole('radio')[0];
      if (first && /^A\)/u.test(first.closest('label')?.textContent ?? '')) await userEvent.click(first);
    }
    await expect(await within(document.body).findByRole('dialog', {}, { timeout: 5000 })).toBeInTheDocument();
  },
};
