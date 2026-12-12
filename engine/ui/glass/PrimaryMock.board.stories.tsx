/**
 * A mockup for the owner (2026-12-12), not a design: candidate resting faces for the glass's primary button, each beside a text field so the two can be told
 * apart. Every variant overrides only the resting face; the lit state (hover, focus, press) stays the shared neon fill.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { playerWorld } from '../story.tsx';
import { ButtonRow, GlassButton } from './Button.tsx';
import { Page } from './Page.tsx';
import { Pane } from './Pane.tsx';
import '../characters/characters.css';

const VARIANTS = [
  { id: 'current', name: 'A. Current', note: '2px neon outline, neon ink, no fill.' },
  { id: 'react', name: 'B. Like React', note: 'The React tile: 2px sweet edge over an 18% cyan wash, white ink.' },
  { id: 'deep', name: 'C. Deep fill', note: 'A dark cyan fill (neon 32% into the field), neon edge, white ink. Filled, but far from the bright lit fill.' },
  { id: 'glow', name: 'D. Charged', note: 'Wash and edge as B, plus a faint outer bloom. Reads as powered, not lit.' },
  { id: 'caps', name: 'E. End caps', note: 'Hairline top and bottom, thick neon bars on the slanted ends, light wash. A shape no field has.' },
  { id: 'duo', name: 'F. Two-tone edge', note: 'Neon-to-violet gradient edge over a violet wash. No field has a two-color ring.' },
] as const;

const CSS = `
.mock-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--kb-glass-space-l); margin-top: var(--kb-glass-space-l); }
.mock-pane { padding: var(--kb-glass-space-l); display: flex; flex-direction: column; gap: var(--kb-glass-space-m); }
.mock-pane h2 { margin: 0; font-size: var(--kb-glass-type-lead-size); color: var(--kb-glass-text-hi); }
.mock-pane p { margin: 0; color: var(--kb-glass-text-2); }

/* Each variant's resting face; lit states are excluded so the shared neon fill still draws. */
[data-mock="react"] .kb-glass-button[data-kb-kind="primary"]:not(:disabled, [aria-disabled="true"], :hover, :focus-visible, :active) {
  border-color: var(--kb-glass-sweet);
  background: color-mix(in srgb, var(--kb-glass-sweet) 18%, var(--kb-glass-field));
  color: var(--kb-glass-text-hi);
}
[data-mock="deep"] .kb-glass-button[data-kb-kind="primary"]:not(:disabled, [aria-disabled="true"], :hover, :focus-visible, :active) {
  border-color: var(--kb-glass-neon);
  background: color-mix(in srgb, var(--kb-glass-neon) 32%, var(--kb-glass-field));
  color: var(--kb-glass-text-hi);
}
[data-mock="glow"] .kb-glass-button[data-kb-kind="primary"]:not(:disabled, [aria-disabled="true"], :hover, :focus-visible, :active) {
  border-color: var(--kb-glass-neon);
  background: color-mix(in srgb, var(--kb-glass-neon) 18%, var(--kb-glass-field));
  color: var(--kb-glass-text-hi);
  box-shadow: 0 0 14px color-mix(in srgb, var(--kb-glass-neon) 35%, transparent), inset 0 0 10px color-mix(in srgb, var(--kb-glass-neon) 25%, transparent);
}
[data-mock="caps"] .kb-glass-button[data-kb-kind="primary"]:not(:disabled, [aria-disabled="true"], :hover, :focus-visible, :active) {
  border-style: solid;
  border-width: 1px 6px;
  border-color: var(--kb-glass-neon);
  background: color-mix(in srgb, var(--kb-glass-neon) 10%, var(--kb-glass-field));
  color: var(--kb-glass-text-hi);
}
[data-mock="duo"] .kb-glass-button[data-kb-kind="primary"]:not(:disabled, [aria-disabled="true"], :hover, :focus-visible, :active) {
  border-color: transparent;
  background:
    linear-gradient(color-mix(in srgb, var(--kb-glass-violet) 22%, var(--kb-glass-field)), color-mix(in srgb, var(--kb-glass-violet) 22%, var(--kb-glass-field))) padding-box,
    linear-gradient(100deg, var(--kb-glass-neon), var(--kb-glass-violet)) border-box;
  color: var(--kb-glass-text-hi);
}
`;

function Variant({ id, name, note }: (typeof VARIANTS)[number]) {
  return (
    <Pane className="mock-pane" data-mock={id} aria-label={name}>
      <h2>{name}</h2>
      <p>{note}</p>
      <label className="kb-glass-field">
        <span>Name</span>
        <input className="kb-glass-input" defaultValue="Mrs. Hooligan" />
      </label>
      <ButtonRow align="end">
        <GlassButton>Cancel</GlassButton>
        <GlassButton kind="primary" data-mock-primary="">Make the character</GlassButton>
      </ButtonRow>
      <ButtonRow align="end">
        <GlassButton kind="primary" size="s" data-mock-hover="">Hover me</GlassButton>
        <GlassButton kind="primary" size="s" disabled>Disabled</GlassButton>
      </ButtonRow>
    </Pane>
  );
}

function PrimaryMock() {
  return (
    <Page surface="characters">
      <style>{CSS}</style>
      <div className="mock-grid">
        {VARIANTS.map((v) => <Variant key={v.id} {...v} />)}
      </div>
    </Page>
  );
}

const meta: Meta<typeof PrimaryMock> = {
  title: 'Boards/Primary button mock',
  component: PrimaryMock,
  parameters: { world: playerWorld, path: '/characters/new', layout: 'fullscreen' },
};
export default meta;

export const Main: StoryObj<typeof PrimaryMock> = {};
