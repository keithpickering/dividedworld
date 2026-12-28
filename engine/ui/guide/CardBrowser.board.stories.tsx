/**
 * The Cards page (CardBrowser.tsx), drawn as stories against the bench's layout B (docs/research/2026-12-17-card-browser/): the grid on the Main
 * board's layout, the swipe row on the Phone board's at 390 by 844, and the dialog open on a card. The page is the screen itself in the glass's page
 * shell, as the route /guide/cards puts it, signed in, over the instance's own cards and the preview's machine, so every card, name and price on it is
 * the instance's. The dialog is opened as a player opens it, by pressing the first card, through `useStoryMove` so the end-to-end route waits for it.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Page } from '../glass/Page.tsx';
import type { World } from '../story.tsx';
import { useStoryMove } from '../story-moves.ts';
import { CardBrowser } from './CardBrowser.tsx';

/** A signed-in player, so the menu bar has its tabs. A signed-out visitor sees the same cards under a bar with Back alone. */
const player: World = (fake) => { fake.signInAs(fake.seed.account('player')); };

/** Presses the card in the middle of the phone's row, or the first card of the grid, once the page has drawn its cards. */
function Pressed() {
  useStoryMove(() => {
    const card = document.querySelector<HTMLElement>('ul[aria-label="The cards"] li:first-child > button');
    if (!card) return false;
    card.click();
    return true;
  }, []);
  return null;
}

function CardsStory({ open = false }: { readonly open?: boolean }) {
  return <Page surface="settings"><CardBrowser />{open && <Pressed />}</Page>;
}

const meta: Meta<typeof CardsStory> = {
  title: 'Boards/02 Cards page',
  component: CardsStory,
  parameters: { world: player, path: '/guide/cards', layout: 'fullscreen' },
};
export default meta;

type Story = StoryObj<typeof CardsStory>;

/** The grid of every card at the hand's fan size, under the finder, on the Main board's layout at 1440 wide. */
export const Grid: Story = {};
/** The phone's row: the card in the middle standing up, its name, kicker and summary under it, with the previous and next buttons and the slider. */
export const Phone: Story = {
  name: 'Phone 390 × 844',
  globals: { viewport: { value: 'glassPhone390', isRotated: false } },
};
/** The dialog open on the first card, on the Main board's layout: its face, its price line, its words and the steps to its neighbors. */
export const Dialog: Story = { args: { open: true } };
/** The same dialog on the Phone board's layout, a sheet with the face above its words. */
export const DialogPhone: Story = {
  name: 'Dialog, phone 390 × 844',
  args: { open: true },
  globals: { viewport: { value: 'glassPhone390', isRotated: false } },
};
