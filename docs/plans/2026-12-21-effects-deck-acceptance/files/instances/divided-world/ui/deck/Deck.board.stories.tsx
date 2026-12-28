/** Stub (acceptance pack): the deck's stage story draws nothing and sets nothing. */
import type { Meta, StoryObj } from '@storybook/react-vite';

function Staged() { return null; }

const meta: Meta<typeof Staged> = { title: 'Boards/Deck', component: Staged, parameters: { layout: 'fullscreen' } };
export default meta;

export const Stage: StoryObj<typeof Staged> = {};
