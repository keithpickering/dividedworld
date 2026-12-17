/**
 * The paper confetti as stories for the owner's word (docs/plans/2026-12-13-paper-confetti-plan.md, Task 2): the throw as a card makes it, on a bordered box standing in for a post's content area, with no
 * board around it, so what is looked at is the paper. Open them at 1440 by 1120; each `Phone` twin is the same at 390 by 844. Each throws as it is drawn, and its Throw again button throws it once more.
 *
 * - `Curtain`: a curtain's throw (from both bottom corners, in the fabric's light shade) in three fabrics at once: Red, Royal Blue and Gold. Look for paper that turns and shows a paler back, foil that flashes,
 *   pieces that flutter and do not sway on a rail, streamers that pay out, fall and lie down, and what lands lying on the box's bottom border and fading.
 * - `Fountain`: a gift's throw, from the mouth of a box at the bottom of the post, in the wrapping's paper and ribbon (Grape and Sky).
 * - `Tall`: a post 1400 px tall: the throw is worked out against at most 900 px of it, so it does not climb a mile, and it comes down at the foot of the post.
 * - `Two`: two throws at once, a curtain's and a gift's, on one canvas and one frame loop; neither wipes the other.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useRef, useState } from 'react';
import { FABRICS } from '../../cards/its-curtains.ts';
import { __stopConfetti, throwConfetti } from './canvas.ts';
import { colorsOf, confettiThrow, seedOf, type From } from './paper.ts';

interface Box {
  readonly id: string;
  readonly width: number;
  readonly height: number;
  readonly colors: readonly string[];
  readonly source: 'corners' | 'mouth';
}

/** Where a gift's mouth is in its box: the middle, a little above the foot. */
const mouthOf = (b: Box): From => (b.source === 'corners' ? { kind: 'corners' } : { kind: 'mouth', x: b.width / 2, y: b.height - 60 });

function Post({ box, again }: { readonly box: Box; readonly again: number }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const at = el.current;
    if (!at) return;
    /* The throw is sized, and anchored, against the padding box inside the 2px border, as a post's body is (engine/ui/cards/body.ts, `bodyBox`). */
    throwConfetti(at, confettiThrow(seedOf(`${box.id}:${again}`), { w: at.clientWidth, h: at.clientHeight }, colorsOf(box.colors), mouthOf(box)));
  }, [box, again]);
  return (
    <div ref={el} data-testid={`confetti-box-${box.id}`} style={{ width: box.width, height: box.height, border: '2px solid #444', borderRadius: 4, background: 'Canvas', color: 'CanvasText', padding: 12, boxSizing: 'border-box', flex: '0 0 auto' }}>
      <p style={{ margin: 0 }}>The box the paper is thrown in: its borders are the frame it lands on.</p>
    </div>
  );
}

function Scene({ boxes }: { readonly boxes: readonly Box[] }) {
  /* A button that throws again, by a new seed; the canvas is let go when the story is. */
  const [again, setAgain] = useState(0);
  useEffect(() => () => { __stopConfetti(); }, []);
  return (
    <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <button type="button" onClick={() => setAgain((n) => n + 1)} style={{ alignSelf: 'flex-start' }}>Throw again</button>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'flex-start' }}>
        {boxes.map((b) => <Post key={b.id} box={b} again={again} />)}
      </div>
    </div>
  );
}

const fabric = (key: keyof typeof FABRICS, width = 300): Box => ({ id: key, width, height: 320, colors: [FABRICS[key].light], source: 'corners' });
const gift: Box = { id: 'gift', width: 360, height: 420, colors: ['#7a3fb0', '#4aa8e8'], source: 'mouth' };

const CURTAINS = [fabric('red'), fabric('royal-blue'), fabric('gold')];
const PHONE_CURTAINS = [fabric('red', 340)];

const meta: Meta<typeof Scene> = {
  title: 'Boards/32 Confetti',
  component: Scene,
  parameters: { layout: 'fullscreen' },
};
export default meta;

type Story = StoryObj<typeof Scene>;
const phone = { viewport: { value: 'glassPhone390', isRotated: false } } as const;

export const Curtain: Story = { args: { boxes: CURTAINS } };
export const CurtainPhone: Story = { args: { boxes: PHONE_CURTAINS }, globals: phone };
export const Fountain: Story = { args: { boxes: [gift] } };
export const FountainPhone: Story = { args: { boxes: [{ ...gift, width: 340 }] }, globals: phone };
export const Tall: Story = { args: { boxes: [{ ...fabric('emerald', 420), id: 'tall', height: 1400 }] } };
export const TallPhone: Story = { args: { boxes: [{ ...fabric('emerald', 340), id: 'tall', height: 1400 }] }, globals: phone };
export const Two: Story = { args: { boxes: [fabric('purple'), gift] } };
export const TwoPhone: Story = { args: { boxes: [{ ...fabric('purple', 340), id: 'purple' }, { ...gift, width: 340 }] }, globals: phone };
