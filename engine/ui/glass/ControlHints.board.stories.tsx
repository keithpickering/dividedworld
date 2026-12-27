/**
 * The control hints (ControlHints.tsx) with a screen's arrows and Enter and the caps other screens may use, so the a11y sweep reads
 * the line read out for the drawing.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { playerWorld } from '../story.tsx';
import { ControlHints } from './ControlHints.tsx';
import { Page } from './Page.tsx';

function Shown() {
  return (
    <Page surface="settings">
      <ControlHints hints={[{ keys: ['arrows'], label: 'Move' }, { keys: ['enter'], label: 'React' }]} />
      <ControlHints
        hints={[
          { keys: [{ key: 'Escape', cap: 'Esc' }], label: 'Back' },
          { keys: [{ key: '+', cap: '+', name: 'Plus' }, { key: '-', cap: '\u2212', name: 'Minus' }], label: 'Resize' },
          { keys: [{ key: ' ', cap: 'Space' }], label: 'Flip' },
        ]}
      />
    </Page>
  );
}

const meta: Meta<typeof Shown> = {
  title: 'Boards/Glass control hints',
  component: Shown,
  parameters: { world: playerWorld, path: '/t/3f2a9c1e', layout: 'fullscreen' },
};
export default meta;

type Story = StoryObj<typeof Shown>;

/** At rest; a held key lights. */
export const Keys: Story = {};
