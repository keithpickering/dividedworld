/**
 * For the owner's review (the period-themes plan, Task 2): every board-button glyph, bare and on a disc, at both sizes. "Bare" is the
 * glyph in the button as the engine draws it with a theme's tokens left at their defaults but the glyph switched on; "on a disc" sets
 * the disc tokens a theme would (a round, filled box the glyph sits in).
 */
import type { CSSProperties } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { BoardButton } from './BoardButton.tsx';
import { GLYPH_NAMES } from './glyphs.tsx';

const BARE = { '--kb-button-glyph': 'inline-grid' } as CSSProperties;
const DISC = {
  '--kb-button-glyph': 'inline-grid',
  '--kb-button-disc-size': '1.5em',
  '--kb-button-disc-radius': '999px',
  '--kb-button-disc-bg': 'var(--kb-button-fg, #222)',
  '--kb-button-disc-fg': 'var(--kb-button-bg, #fff)',
  '--kb-button-disc-edge': 'transparent',
} as CSSProperties;

function Row({ label, style, small }: { readonly label: string; readonly style: CSSProperties; readonly small: boolean }) {
  return (
    <section aria-label={label}>
      <h2>{label}</h2>
      <div style={{ ...style, display: 'flex', flexWrap: 'wrap', gap: '0.5em', padding: '0.5em' }}>
        {GLYPH_NAMES.map((name) => (
          <BoardButton key={name} as="span" glyph={name} size={small ? 'small' : undefined}>{name}</BoardButton>
        ))}
      </div>
    </section>
  );
}

function Glyphs() {
  return (
    <div>
      <Row label="Bare, normal" style={BARE} small={false} />
      <Row label="Bare, small" style={BARE} small />
      <Row label="On a disc, normal" style={DISC} small={false} />
      <Row label="On a disc, small" style={DISC} small />
    </div>
  );
}

const meta: Meta<typeof Glyphs> = {
  title: 'Boards/Board button glyphs',
  component: Glyphs,
  parameters: { path: '/', layout: 'fullscreen' },
};
export default meta;

type Story = StoryObj<typeof Glyphs>;

/** Every glyph, four ways. */
export const EveryGlyph: Story = {};
