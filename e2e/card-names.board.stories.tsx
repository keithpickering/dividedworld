/**
 * Every card of the instance at every size, and at each fixed width a face is drawn at, for e2e/card-names.spec.ts, which reads each name against its plate. The
 * story is the end-to-end build's alone, as e2e/late-room.board.stories.tsx is.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { facesOf } from '../engine/ui/cards/faces.ts';
import { Postcard } from '../engine/ui/cards/Postcard.tsx';
import { SIZES, type PostcardSize } from '../engine/ui/cards/template.ts';
import { useKayfa } from '../engine/ui/context.tsx';
import { ART_WIDTH } from '../engine/ui/trading/names.tsx';

/** The width Present For You's gift picker draws a slot's face at (3rem, instances/divided-world/ui/present-for-you/present.css). */
const GIFT_TILE = 48;

/** The four sizes at their own widths, and the slot's face at the smaller ones it is drawn at: the Trading Post's and the gift picker's. */
const DRAWN: readonly { readonly size: PostcardSize; readonly width: number }[] = [
  ...(Object.keys(SIZES) as PostcardSize[]).map((size) => ({ size, width: SIZES[size] })),
  ...[...Object.values(ART_WIDTH), GIFT_TILE].map((width) => ({ size: 'slot' as const, width })),
];

function Names() {
  const { instance, ui } = useKayfa();
  return (
    <div style={{ display: 'grid', gap: 'var(--kb-glass-space-m)', padding: 'var(--kb-glass-space-m)' }}>
      {facesOf(instance.cards, ui.cards, instance.settings, ui.copy.cardKinds).map((face) => (
        <div key={face.key} style={{ display: 'flex', alignItems: 'flex-end', flexWrap: 'wrap', gap: 'var(--kb-glass-space-m)' }}>
          {DRAWN.map(({ size, width }) => <Postcard key={`${size}-${width}`} face={face} size={size} width={width} role="img" aria-label={`${face.name}, ${size}, ${width}px`} data-drawn={`${size} ${width}`} />)}
        </div>
      ))}
    </div>
  );
}

const meta: Meta<typeof Names> = { title: 'E2E/Card Names', component: Names, parameters: { path: '/', layout: 'fullscreen' } };
export default meta;

export const Every: StoryObj<typeof Names> = {};
