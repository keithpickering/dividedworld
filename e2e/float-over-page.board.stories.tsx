/**
 * A float over a glass page, for e2e/haze-motion.spec.ts (the haze in motion plan, Task 8): the glass page (the owner of the loop) with a long line of words
 * across its width, and a button that opens a float (engine/ui/glass/Float.tsx) docked over the right of it, as the Lens does on a thread. The Lens itself
 * stands on the boards' pages, which draw no glass page and so no loop; this puts the same Float over one that does. The end-to-end build's alone, as
 * e2e/late-room.board.stories.tsx is: web/src/data/fixtures/stories.tsx globs `e2e/*.board.stories.tsx`, and Storybook's catalogue never reads this folder.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useRef, useState } from 'react';
import { playerWorld } from '../engine/ui/story.tsx';
import { Float } from '../engine/ui/glass/Float.tsx';
import { HazeLoop } from '../engine/ui/glass/haze-motion-react.tsx';
import { Page } from '../engine/ui/glass/Page.tsx';
import { PageHead } from '../engine/ui/glass/PageHead.tsx';

const WORDS = 'The words that stand under the float run the width of the page, so that a popover docked at its right has some of them beneath it. '.repeat(6);

function Over() {
  const anchor = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <Page surface="settings">
      {/* The app's shell asks for the loop once (web/src/App.tsx); a story has no app around it. */}
      <HazeLoop />
      <PageHead title="A page under a popover" lead="A button opens a popover over the right of this page." />
      <button ref={anchor} type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}>{open ? 'Close the popover' : 'Open the popover'}</button>
      <p data-kb-under="" style={{ font: 'var(--kb-glass-type-body)', fontSize: 28, lineHeight: '36px', color: 'var(--kb-glass-text)' }}>{WORDS}</p>
      {open && (
        <Float label="A popover" surface="effect" onClose={() => setOpen(false)} anchor={anchor} sheet={false}>
          <p style={{ margin: 0, padding: 'var(--kb-glass-space-l)' }}>What the popover says.</p>
        </Float>
      )}
    </Page>
  );
}

const meta: Meta<typeof Over> = {
  title: 'E2E/Float over the page',
  component: Over,
  parameters: { world: playerWorld, path: '/settings', layout: 'fullscreen' },
};
export default meta;

export const Docked: StoryObj<typeof Over> = {};
