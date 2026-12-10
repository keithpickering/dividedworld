/**
 * The panes, drawn for the owner and read by the checks (the glass look plan, Task 3; the glass language design, section 5): each of the four
 * kinds on the page's own smoke, in flow, with the words each holds (a body line and a heading on a pane, a title on the slab, a label on a
 * bar and on a resting control), and the three cuts a pane takes. The air behind a pane is blurred, saturated and dimmed by the kind's numbers
 * (`glass.json` `panes`), and the light's highlight and the edge are drawn on it; narrow the canvas below 600px to see the narrow layers
 * behind them. The glass text measurement reads this story twice, the second with the page marked `data-kb-pane-solid` (where the browser
 * cannot blur), so the solid fill is held to the same ratios; the chamfer measurement reads the edge on the cut.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { playerWorld } from '../story.tsx';
import type { GlassPaneKind } from '../types.ts';
import { Page } from './Page.tsx';
import { PageHead } from './PageHead.tsx';
import { Pane, type PaneCut } from './Pane.tsx';

const WORDS: Readonly<Record<GlassPaneKind, { readonly title: string; readonly line: string }>> = {
  pane: { title: 'A pane', line: 'The air behind it is blurred and dimmed, and the light picks out its face and its edge. These words stand on the worst pixel the guard reads.' },
  bar: { title: 'The menu bar', line: 'Sticky under the page, the bar is a pane of its own over a window of the same field.' },
  slab: { title: 'The title slab', line: 'The slab is thin, and holds the title and nothing smaller.' },
  control: { title: 'A resting control', line: 'A control at rest is the control pane, identified by its label.' },
};

const KINDS = ['pane', 'bar', 'slab', 'control'] as const;
const CUTS = ['panel', 'dialog', 'none'] as const satisfies readonly PaneCut[];

const pad = { padding: 'var(--kb-glass-space-l)', margin: 0 } as const;
const line = { ...pad, paddingTop: 0, color: 'var(--kb-glass-text-2)', font: 'var(--kb-glass-type-body)' } as const;
const head = { ...pad, paddingBottom: 'var(--kb-glass-space-xs)', color: 'var(--kb-glass-text-hi)', font: 'var(--kb-glass-type-heading)' } as const;

function Panes() {
  return (
    <Page surface="settings">
      <PageHead title="Panes" eyebrow="Glass look" lead="Each kind of pane on the page's own smoke: the air behind each is blurred, dimmed and lit." />
      <div style={{ display: 'grid', gap: 'var(--kb-glass-space-l)', marginTop: 'var(--kb-glass-space-xl)' }}>
        {KINDS.map((kind) => (
          <Pane key={kind} as="section" kind={kind} aria-label={WORDS[kind].title}>
            {kind === 'slab' ? <h2 style={{ ...head, paddingBottom: 'var(--kb-glass-space-l)' }}>{WORDS[kind].title}</h2> : (
              <>
                <h2 style={head}>{WORDS[kind].title}</h2>
                <p style={line}>{WORDS[kind].line}</p>
              </>
            )}
          </Pane>
        ))}
        {CUTS.map((cut) => (
          <Pane key={cut} as="section" cut={cut} aria-label={`The ${cut} cut`}>
            <h2 style={head}>The {cut} cut</h2>
            <p style={line}>{cut === 'none' ? 'No corner is cut; the edge is a plain ring.' : 'The edge is drawn along the cut.'}</p>
          </Pane>
        ))}
      </div>
    </Page>
  );
}

const meta: Meta<typeof Panes> = {
  title: 'Boards/Glass pane',
  component: Panes,
  parameters: { world: playerWorld, path: '/settings', layout: 'fullscreen' },
};
export default meta;

type Story = StoryObj<typeof Panes>;

/** The Main layout, with the drift running (Off in Settings stops it). */
export const Main: Story = {};
/** The Phone layout, 390 wide: the narrow layers behind the panes. */
export const Phone390: Story = {
  name: 'Phone, 390 × 844',
  globals: { viewport: { value: 'glassPhone390', isRotated: false } },
};
