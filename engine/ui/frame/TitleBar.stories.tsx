import type { Meta, StoryObj } from '@storybook/react-vite';
import { TitleBar } from './TitleBar.tsx';

const meta: Meta<typeof TitleBar> = {
  title: 'Frame/TitleBar',
  parameters: { layout: 'fullscreen' },
  component: TitleBar,
  /* The bar sits over a window's page, as it does in the frame; the page's words are what the story shows besides the bar. */
  decorators: [(Story) => (
    <>
      <Story />
      <p style={{ padding: '1em' }}>The page the window shows sits under its title bar, as it does in the frame.</p>
    </>
  )],
  args: { title: 'Divided World', active: true, canMaximize: true, onMaximize: () => {}, onClose: () => {} },
};
export default meta;

type Story = StoryObj<typeof TitleBar>;

/* Active: the navy gradient, Minimize dimmed, Maximize and Close. */
export const Active: Story = {};

/* Inactive: Windows' gray, as while a modal is open or the tab is in the background. */
export const Inactive: Story = { args: { active: false } };

/* Maximized: the button is Restore, with the two-box glyph. */
export const Maximized: Story = { args: { maximized: true } };

/* Where Maximize is unavailable and there is no Close (signed out): Minimize alone. */
export const Bare: Story = { args: { canMaximize: false, onClose: undefined } };

/* A long title is cut with an ellipsis. */
export const LongTitle: Story = { args: { title: 'A very long thread title that runs on far past the width of the window it is shown in and is cut short' } };
