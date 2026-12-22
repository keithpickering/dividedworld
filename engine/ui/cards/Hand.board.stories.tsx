/**
 * The Cards board's hand sheet (docs/research/2026-10-29-two-worlds/05-cards.html, 1440 by 1080) as a
 * story, on the board's own canvas, so the board match (e2e/boards/05-cards.ts) reads it through the
 * end-to-end build's story route beside the board. It is the left of the board: the heading, the
 * player's cards as the sheet draws them (large, rotated a few degrees, each with its name, its
 * price, its rules in plain words and its state tag), the sealed slot, the three state chips, and
 * "On the board, the same card reads like this", a 2003 post carrying the card's tag. The play form
 * on the board's right is the app's, not this story's (cards Task 3).
 *
 * The cards are the signed-in player's hand at the board's moment (the boards fixture's `05-cards`:
 * one Stick Around and two Whoops!), drawn from the instance's own cards and prices. The second card
 * is the armed one, as the board draws it; the story names no card, so which that is falls to the
 * instance's order. Nothing here acts: it is a specimen for the board match and the owner's review.
 *
 * `PhoneSalty` is no board's: it is the HUD's own sheet at 390 by 844 (engine/ui/frame/Hud.tsx) on a hand of every type and flavor, with the finder's Salty chip
 * pressed (docs/plans/2026-12-18-hand-finder-design.md). The story route runs no `play`, so there it is the page with the hand closed.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo, type CSSProperties } from 'react';
import { userEvent, within } from 'storybook/test';
import { useKayfa } from '../context.tsx';
import { Frame } from '../frame/Frame.tsx';
import { Smoke, useSurfaceStyle } from '../glass/Smoke.tsx';
import { usePlayer } from '../player.tsx';
import { bigHand } from '../story.tsx';
import { Postcard } from './Postcard.tsx';
import { facesOf } from './faces.ts';
import type { CardPlay } from './types.ts';
import '../glass/meta-tile.css';
import './marks.css';
import './hand-board.css';
import { CalmRegion } from '../glass/Calm.tsx';

/** Where the board stands each card, by its place in the hand: its left, its top and how far it turns; the sealed slot stands after the last. */
const PLACES = [{ left: 64, top: 204, turn: -4 }, { left: 372, top: 178, turn: 2 }, { left: 668, top: 204, turn: 5 }] as const;

function HandSheet({ playing = false }: { readonly playing?: boolean }) {
  const { instance, ui } = useKayfa();
  const { cards } = usePlayer();
  const calm = useSurfaceStyle('hand');
  const faces = useMemo(() => facesOf(instance.cards, ui.cards, instance.settings, ui.copy.cardKinds), [instance, ui.cards, ui.copy.cardKinds]);
  const held = faces.filter((f) => (cards.find((c) => c.card === f.key)?.held ?? 0) > 0);
  const count = cards.reduce((n, c) => n + c.held, 0);
  /* The armed card is the second in the hand, as the board draws it. */
  const armed = held[1] ?? null;
  const shown = armed ?? held[0] ?? null;
  /* The play whose mark the board's post carries: the armed card's, by Mrs. Hooligan. */
  const play: CardPlay | null = shown && {
    id: 'play-41', card: shown.key, layer: 1, caster: null, message: 'you dropped your ink', config: {}, playedAt: '2026-10-29T21:16:00Z', post: 'post-41',
  };
  return (
    <div className="kb-glass kb-hand-board" style={calm}>
      <Smoke surface="hand">
      <header className="kb-hand-board-head">
        <CalmRegion as="p" className="kb-hand-board-eyebrow">Your hand · {count} {count === 1 ? 'card' : 'cards'}</CalmRegion>
        <h1 className="kb-hand-board-title kb-glass-display">Postcards</h1>
      </header>

      {held.map((face, i) => {
        const isArmed = armed?.key === face.key;
        const at = PLACES[Math.min(i, 1)]!;
        const says = `kb-hand-board-says-${face.key}`;
        return (
          <div key={face.key} className="kb-hand-board-card" style={{ left: at.left, top: at.top, transform: `rotate(${at.turn}deg)` }}>
            <Postcard as="article" face={face} size="sheet" armed={isArmed} aria-label={`${face.name}, a ${face.tag} postcard${isArmed ? (playing ? ', playing on post 41' : ', armed') : ''}`} aria-describedby={says} />
            <span id={says} className="kb-visually-hidden">{face.says}{face.art.credit ? ` Art by ${face.art.credit}.` : ''}</span>
          </div>
        );
      })}

      <article className="kb-hand-board-sealed" aria-label="An empty slot for a future postcard" style={{ left: PLACES[2].left, top: PLACES[2].top, transform: `rotate(${PLACES[2].turn}deg)` }}>
        <span className="kb-hand-board-mark" aria-hidden="true">?</span>
        <CalmRegion as="h2" className="kb-hand-board-sealed-head kb-glass-display">Sealed</CalmRegion>
        <CalmRegion as="p" className="kb-hand-board-sealed-says">A slot in the Vending Machine waiting for the next postcard.</CalmRegion>
      </article>

      <CalmRegion className="kb-hand-board-chips">
        <span className="kb-hand-board-chip" data-kb-chip="held">In hand</span>
        <span className="kb-hand-board-chip" data-kb-chip="armed">{playing ? 'Playing · post #41' : 'Armed · pick a post'}</span>
        <span className="kb-hand-board-chip" data-kb-chip="later">Coming later</span>
      </CalmRegion>

      <section className="kb-hand-board-onboard" aria-label="How it reads on the board">
        <CalmRegion as="p" className="kb-hand-board-onboard-head">On the board, the same card reads like this</CalmRegion>
        <div className="kb-hand-board-post">
          <div className="kb-hand-board-post-bar"><span>Spritey · #41</span><span>who keeps splatting my posts</span></div>
          {play && (
            <div className="kb-hand-board-tags">
              {/* The play as the post's mark (cards/Marks.tsx), drawn here as the specimen it is: it acts on nothing. */}
              <span className="kb-mark kb-meta-tile" aria-disabled="true" data-kb-card={play.card} style={shown ? { '--kb-mark-color': shown.art.color } as CSSProperties : undefined}>
                <span className="kb-meta-tile-in" aria-hidden="true"><span className="kb-mark-swatch" /></span>
              </span>
            </div>
          )}
          <div className="kb-hand-board-post-foot">
            <span className="kb-hand-board-chipline">🔥 4</span><span className="kb-hand-board-chipline">🙄 2</span>
            {shown && <span className="kb-hand-board-play"><span className="kb-hand-board-swatch" aria-hidden="true" />Play {shown.name} here</span>}
          </div>
        </div>
      </section>
      </Smoke>
    </div>
  );
}

const meta: Meta<typeof HandSheet> = {
  title: 'Boards/05 Cards',
  component: HandSheet,
  parameters: { layout: 'fullscreen' },
};
export default meta;

type Story = StoryObj<typeof HandSheet>;

/** The board's own moment: the player at 21:51 on Oct 29, with three cards in hand. Each of the board's stories names it, since a story cannot take its meta's back. */
const board = { moment: '05-cards' } as const;

/** The hand sheet at the board's size: 1440 by 1080. */
export const Sheet: Story = { parameters: board };

/** The same hand while the armed card is being played on a post: the chip and the card's name say where (cards/Hand.tsx). */
export const Playing: Story = { args: { playing: true }, parameters: board };

/** The phone's sheet holding cards of every type and flavor, narrowed to the Salty ones: the chips under the heading, the first Salty card in the middle. */
export const PhoneSalty: Story = {
  globals: { viewport: { value: 'glassPhone390', isRotated: false } },
  parameters: { world: bigHand },
  render: () => <Frame><p /></Frame>,
  play: async ({ canvasElement }) => {
    await userEvent.click(await within(canvasElement).findByRole('button', { name: /^Hand, \d+ postcards?/ }));
    const hand = await within(canvasElement).findByRole('dialog', { name: 'Your hand' });
    await userEvent.click(await within(hand).findByRole('button', { name: 'Salty' }));
  },
};
