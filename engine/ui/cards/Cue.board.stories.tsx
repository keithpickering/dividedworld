/**
 * The cue (Cue.tsx) with each of its seven gestures, for the owner's word (docs/plans/2026-12-11-effect-cues-plan.md, Task 4): the
 * drawing picked on the bench, its motion at 24px, and the cue as it stands beside a mark. Open each at 1440 by 1120, and its `Phone`
 * twin at 390 by 844. `Light` and `Dark` are the board match's two modes. `Still` marks the root Motion Off, as the account setting does:
 * every gesture stands on its last frame. `Above` shows the tail pointing down. Forced colors cannot be set from a story: switch it on in
 * the browser's rendering tools (emulate forced-colors) to see the `CanvasText` cue.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect } from 'react';
import { Page } from '../glass/Page.tsx';
import { playerWorld } from '../story.tsx';
import { Cue, CUE_GESTURES } from './Cue.tsx';

const WORDS: Record<(typeof CUE_GESTURES)[number], string> = {
  scrub: 'Scrub the goop!',
  peel: 'Peel the tape!',
  tap: 'Close the ads!',
  sweep: 'Sweep it away!',
  turn: 'Turn it up!',
  type: 'Type it out!',
  catch: 'Catch it!',
};

interface Args {
  readonly mode: 'light' | 'dark';
  readonly still: boolean;
  readonly side: 'left' | 'above';
}

/** The root's marks for the story, put back on leaving: the mode, and Motion Off as applyAppearance marks it. */
function useRoot({ mode, still }: Args): void {
  useEffect(() => {
    const root = document.documentElement;
    const before = { mode: root.getAttribute('data-kb-mode'), motion: root.getAttribute('data-kb-motion') };
    const put = (name: string, value: string | null) => (value === null ? root.removeAttribute(name) : root.setAttribute(name, value));
    root.setAttribute('data-kb-mode', mode);
    if (still) root.setAttribute('data-kb-motion', 'reduce');
    return () => {
      put('data-kb-mode', before.mode);
      put('data-kb-motion', before.motion);
    };
  }, [mode, still]);
}

function Gestures(args: Args) {
  useRoot(args);
  return (
    <Page surface="settings">
      <div style={{ display: 'grid', gap: 'var(--kb-glass-space-l)', justifyItems: 'start', padding: 'var(--kb-glass-space-m)' }}>
        {CUE_GESTURES.map((gesture) => (
          <div key={gesture} style={{ paddingRight: 'var(--kb-glass-space-m)', paddingBottom: args.side === 'above' ? 'var(--kb-glass-space-s)' : 0 }}>
            <Cue id={`cue-${gesture}`} words={WORDS[gesture]} gesture={gesture} side={args.side} onClose={() => {}} />
          </div>
        ))}
      </div>
    </Page>
  );
}

const meta: Meta<typeof Gestures> = {
  title: 'Boards/Cue',
  component: Gestures,
  args: { mode: 'dark', still: false, side: 'left' },
  parameters: { world: playerWorld, path: '/settings', layout: 'fullscreen' },
};
export default meta;

type Story = StoryObj<typeof Gestures>;
const phone = { globals: { viewport: { value: 'glassPhone390', isRotated: false } } } as const;

/** All seven gestures, looping, the tail pointing right at a mark. */
export const Gesturing: Story = {};
export const GesturingPhone: Story = { ...phone };
export const Light: Story = { args: { mode: 'light' } };
export const LightPhone: Story = { args: { mode: 'light' }, ...phone };
export const Dark: Story = { args: { mode: 'dark' } };
export const DarkPhone: Story = { args: { mode: 'dark' }, ...phone };
/** Motion Off: each gesture stands on its last frame. */
export const Still: Story = { args: { still: true } };
export const StillPhone: Story = { args: { still: true }, ...phone };
/** The tail pointing down at a mark below, where the date row has no room. */
export const Above: Story = { args: { side: 'above' } };
export const AbovePhone: Story = { args: { side: 'above' }, ...phone };
