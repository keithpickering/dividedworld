/**
 * The glass's one field of clouds, for the owner's review and for the frame-time measurement the
 * glass polish design (section 6) asks of the build. The page's smoke is the field; under the
 * heading stand windows of other surfaces (a log's, a character page's, the settings', the hand's),
 * each a box of its own smoke at its own place. The clouds run on through every window where the
 * page's are, in the window's own colors, so the windows line up. The button crosses the page to
 * its next surface: the clouds stay where they are and the colors fade (over the motion feel's
 * screen duration, and at once under Off). Narrow the canvas below 600px to see the field's narrow
 * layers, and turn Settings > Accessibility > Smoke to Low or Off to see the layers thin and go.
 *
 * The windows are decoration and say nothing to a screen reader; the heading, the lead and the
 * button are the page's.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { playerWorld } from '../story.tsx';
import type { GlassSurface } from '../types.ts';
import { GlassButton } from './Button.tsx';
import { CalmRegion } from './Calm.tsx';
import { Page } from './Page.tsx';
import { PageHead } from './PageHead.tsx';
import { Pane } from './Pane.tsx';
import { Smoke } from './Smoke.tsx';

/** The surfaces the page crosses through, and the windows beneath it. */
const SURFACES: readonly GlassSurface[] = ['vending', 'log', 'characters', 'settings', 'rankings'];
const WINDOWS: readonly GlassSurface[] = ['log', 'characters', 'settings', 'hand'];

function Field() {
  const [at, setAt] = useState(0);
  return (
    <Page surface={SURFACES[at]!}>
      <PageHead
        title="One field of clouds"
        eyebrow="Glass polish"
        lead="Every surface is a window onto the same clouds. Cross to the next surface and the clouds stay where they are while their colors change."
        actions={<GlassButton kind="primary" onClick={() => setAt((at + 1) % SURFACES.length)}>Cross to the next surface</GlassButton>}
      />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--kb-glass-space-l)', marginTop: 'var(--kb-glass-space-xl)' }} aria-hidden="true">
        {WINDOWS.map((surface) => (
          <div key={surface} className="kb-glass" style={{ position: 'relative', isolation: 'isolate', width: 260, height: 160, overflow: 'hidden', border: '1px solid var(--kb-glass-pale)' }}>
            <Smoke surface={surface} />
          </div>
        ))}
      </div>
    </Page>
  );
}

const meta: Meta<typeof Field> = {
  title: 'Boards/Glass field',
  component: Field,
  parameters: { world: playerWorld, path: '/settings', layout: 'fullscreen' },
};
export default meta;

type Story = StoryObj<typeof Field>;

/** The Main layout, with the drift running (Off in Settings stops it). */
export const Main: Story = {};
/** The Phone layout, 390 wide: the field's narrow layers. */
export const Phone390: Story = {
  name: 'Phone, 390 × 844',
  globals: { viewport: { value: 'glassPhone390', isRotated: false } },
};

/**
 * The air in each of the nine recipes' inks, for the owner's review of them (the glass look plan, Task 2; the design's section 17): a bare window of
 * the field at the size of the canvas with a line of body text in a calm. Open each at 1440 by 900 and at 390 by 844 (the narrow layers), and set
 * Settings > Accessibility > Smoke to Low or Off to see it thin. A pane stands in each as well (the glass look plan, Task 3), to see the air
 * through it: blurred, dimmed and lit by the kind's numbers.
 */
function Air({ surface }: { readonly surface: GlassSurface }) {
  return (
    <div className="kb-glass" style={{ position: 'relative', isolation: 'isolate', width: '100%', minHeight: '100vh' }}>
      <Smoke surface={surface}>
        <div style={{ position: 'relative', padding: 'var(--kb-glass-space-xl)', maxWidth: 640 }}>
          <CalmRegion as="p" style={{ margin: 0, color: 'var(--kb-glass-text)', font: 'var(--kb-glass-type-body)' }}>
            The middle of the screen, where the content stands, is the darkest part of the air. This line stands in a calm.
          </CalmRegion>
          <Pane as="section" aria-label="A pane on the air" style={{ marginTop: 'var(--kb-glass-space-l)' }}>
            <p style={{ margin: 0, padding: 'var(--kb-glass-space-l)', color: 'var(--kb-glass-text-2)', font: 'var(--kb-glass-type-body)' }}>
              This line stands in a pane: the air behind it is blurred and dimmed by the pane's own numbers.
            </p>
          </Pane>
        </div>
      </Smoke>
    </div>
  );
}

const air = (surface: GlassSurface, recipe: string): StoryObj<typeof Air> => ({
  name: `Air, the ${recipe} recipe (owner review)`,
  render: () => <Air surface={surface} />,
  parameters: { world: playerWorld, path: '/settings', layout: 'fullscreen' },
});
export const AirPage = air('rankings', 'page');
export const AirCharacters = air('characters', 'characters');
export const AirTurn = air('turn', 'turn');
export const AirEffect = air('effect', 'effect');
export const AirReact = air('react', 'react');
export const AirCards = air('hand', 'cards');
export const AirVending = air('vending', 'vending');
export const AirSettlement = air('settlement', 'settlement');
export const AirHud = air('hud', 'hud');
