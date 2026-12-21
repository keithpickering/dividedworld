/**
 * Gabe's Polaroid alone (docs/plans/2026-12-20-guide-polaroid-plan.md, Task 3) at the two widths the guide gives it, for the owner's word: 389px
 * on the desktop (the sprite's pixels three points each) and 259px on a phone (two), on the glass's ground. Each stands in a figure named by
 * the guide's own alt text, as the engine places an aside, so a screen reader finds one image and the sweep reads it so.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import type { ReactElement } from 'react';
import { Page } from '../../../../engine/ui/glass/Page.tsx';
import { guideAsides } from './asides.tsx';

const aside = guideAsides['gabe-beach']!;

function Alone({ width }: { readonly width: number }): ReactElement {
  return (
    <Page surface="settings">
      <p>Gabe&apos;s Polaroid at {width}px wide, as the Strategy Guide draws it, on the glass&apos;s ground. A screen reader finds the one image below.</p>
      <figure role="img" aria-label={aside.alt} style={{ width, margin: '3em auto' }}>
        <div aria-hidden="true">{aside.draw}</div>
      </figure>
    </Page>
  );
}

const meta: Meta<typeof Alone> = {
  title: 'Glass/Gabe\'s Polaroid',
  component: Alone,
  parameters: { path: '/settings', layout: 'fullscreen' },
};
export default meta;

/** The desktop's Polaroid, 389px wide: the window is 357px, three points to a sprite pixel. */
export const Desktop: StoryObj<typeof Alone> = { args: { width: aside.width.desktop } };

/** The phone's Polaroid, 259px wide: the window is about 238px, two points to a sprite pixel. */
export const Phone: StoryObj<typeof Alone> = { args: { width: aside.width.phone } };
