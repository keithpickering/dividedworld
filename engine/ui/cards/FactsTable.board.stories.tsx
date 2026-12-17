/**
 * The card info dialog's facts table (FactsTable.tsx) on its own, with a stand-in card's facts (no instance card): the rarity row, a face-down
 * "Can set" row whose "(?)" opens its explanation as a line under the row, and the effect. Open it at 1440 by 1120, and its `Phone` twin at 390 by 844,
 * where each row stacks its label over its value. The table is closed, as the dialog first draws it.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Page } from '../glass/Page.tsx';
import { playerWorld } from '../story.tsx';
import { FactsTable } from './FactsTable.tsx';
import type { CardFacts } from './facts.ts';

const FACTS: CardFacts = {
  rows: [
    { key: 'rarity', label: 'Rarity', value: 'Common', gem: '◆' },
    { key: 'faceDown', label: 'Face down', value: 'Can set', explain: 'Set it face down and it waits on a post, hidden, until a reader trips it.' },
  ],
  effect: 'Splats a post in your ink.',
};

function Table() {
  return (
    <Page surface="settings">
      <div style={{ maxWidth: 420, padding: 'var(--kb-glass-space-m)' }}>
        <FactsTable facts={FACTS} />
      </div>
    </Page>
  );
}

const meta: Meta<typeof Table> = {
  title: 'Boards/Card facts',
  component: Table,
  parameters: { world: playerWorld, path: '/settings', layout: 'fullscreen' },
};
export default meta;

type Story = StoryObj<typeof Table>;
const phone = { globals: { viewport: { value: 'glassPhone390', isRotated: false } } } as const;

/** The table with its "(?)" closed. */
export const Closed: Story = {};
export const ClosedPhone: Story = { ...phone };
