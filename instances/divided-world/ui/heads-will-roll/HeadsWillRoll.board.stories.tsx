/**
 * Heads Will Roll's sky and its heads as stories for the owner's word (docs/plans/2026-12-13-heads-will-roll-gravity-plan.md, Task 3; design, sections 5 to 8). The card's effect is drawn on its own in a
 * bordered content area, with a hand-made reaction deck whose counts the story holds, so a count can fall (a real post's counts never do) and a press is counted at once. Open them at 1440 by 1120.
 *
 * - `Busy`: counts 9, 5, 3, 2 (an Overreaction), 1, 1, 1: a planet with its rivals and moons. Look for no bobbing and no sharp turn, and a head that visibly speeds up near the middle.
 * - `Quiet`: counts 3 and 1.
 * - `Rivals`: counts 9 and 8, so the two share the middle; the button makes it 9 and 4, and the heads should glide to their new paths.
 * - `Phone`: the same crowd in a box 320 wide.
 * - `ReducedMotion`: motion reduced (`data-kb-motion="reduce"`): the heads do not glide, they are set down in a new place every 10 seconds, a cut and not a slide, and the sky stands still.
 * - `WithFab`: a Feelin' Fab and a Heads Will Roll on one post (issue #2204), in each play order, in a post's body and lifted out of it as Stick Around does. The foil shows in all four, and the words
 *   wear the foil's ink. The last two are a Heads Will Roll in an ORIGIN box inside a post that wears a Fab, and the other way round: each has its own backdrop and its own ink. Look at it on both boards and under Brighter effects.
 *
 * The stories draw the live effect. In jsdom, where they are swept for accessibility (web/a11y.test.tsx), they are at rest because the box has no area; the moving post is held in a browser by e2e/season-two-cards.spec.ts.
 *
 * Pressing a head catches it at once (one more on its count); the planet's loop clears every word of the post, so read the words as it passes.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useMemo, useState } from 'react';
import type { CardView, EffectProps } from '../../../../engine/ui/cards/types.ts';
import type { Act } from '../../../../engine/ui/data/api.ts';
import type { Chip, ReactionDeck } from '../../../../engine/ui/reactions/deck.ts';
import { NO_INK } from '../../../../engine/ui/cards/claims.ts';
import { localKey } from '../../../../engine/rules/emoji.ts';
import { FeelinFabEffect } from '../feelin-fab/Effect.tsx';
import { HeadsWillRollEffect } from './Effect.tsx';

interface Kind { readonly key: string; readonly emoji: string; readonly count: number; readonly local?: boolean }

const BUSY: readonly Kind[] = [
  { key: 'fire', emoji: '🔥', count: 9 },
  { key: 'heart', emoji: '❤️', count: 5 },
  { key: 'thumbs-up', emoji: '👍', count: 3 },
  { key: localKey('🦄'), emoji: '🦄', count: 2, local: true },
  { key: 'laughing', emoji: '😂', count: 1 },
  { key: 'tomato', emoji: '🍅', count: 1 },
  { key: 'salute', emoji: '🫡', count: 1 },
];
const QUIET: readonly Kind[] = [{ key: 'fire', emoji: '🔥', count: 3 }, { key: 'heart', emoji: '❤️', count: 1 }];
const RIVALS: readonly Kind[] = [{ key: 'fire', emoji: '🔥', count: 9 }, { key: 'heart', emoji: '❤️', count: 8 }];

const WORDS = [
  'The physics in the original engine were never the problem, and I will say so again.',
  'I played forty of the contest entries last weekend, and the ones that felt good all used the default settings.',
  'Anyway the new level editor is fine. Stop asking for slopes. That is all, and I will not be taking questions.',
];

const post = { id: 'story-post', character: 'author', kind: 'post', thread: 't', payload: { body: WORDS[0] }, currentPayload: { body: WORDS[0] }, targetActId: null, seq: 1, createdAt: '2026-12-13T10:00:00.000Z', editedAt: null, shownEditedAt: null } as unknown as Act;

interface Args {
  readonly kinds: readonly Kind[];
  readonly width?: number;
  readonly reduced?: boolean;
  /** The Rivals story's button: sets the second kind to this count. */
  readonly fall?: { readonly key: string; readonly to: number };
}

/** The effect's props over a hand-made deck of `kinds`, a press counted at once. */
function useHeads(kinds: readonly Kind[]) {
  const [counts, setCounts] = useState<Readonly<Record<string, number>>>(() => Object.fromEntries(kinds.map((k) => [k.key, k.count])));
  const [, setView] = useState<CardView | null>(null);
  const deck = useMemo<ReactionDeck>(() => {
    const chips: Chip[] = kinds.map((k) => ({ key: k.key, name: k.key, emoji: k.emoji, quadrant: null, count: counts[k.key] ?? k.count, open: true, pending: null, local: k.local === true, retired: false }));
    return {
      chips, own: [], pending: [], canReact: true, refusal: null, landed: null, undo: () => {},
      press: (kind: string) => { setCounts((c) => ({ ...c, [kind]: (c[kind] ?? 0) + 1 })); return 'held' as const; },
      picker: { isOpen: false, open: () => {}, close: () => {} },
    } as unknown as ReactionDeck;
  }, [kinds, counts]);
  const props = {
    post, plays: [], states: {}, released: new Set<string>(), written: new Map(), reader: { author: false, caster: false }, place: 'thread', reach: 'post', still: false, moment: null,
    show: setView, followed: () => {}, ink: NO_INK, holdScreen: () => {}, marks: null, save: async () => ({ ok: false as const, error: 'no' }), release: async () => ({ ok: false as const, error: 'no' }),
    nameOf: () => 'Spritey', give: async () => ({ ok: false as const, error: 'no' }), moreGifts: async () => {}, wallet: null, covered: false, reactions: deck, redrawn: false,
    children: WORDS.map((w, i) => <p key={i}>{w}</p>),
  } as unknown as EffectProps;
  return { props, setCounts };
}

function useMotion(reduced: boolean): void {
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-kb-motion', reduced ? 'reduce' : 'full');
    return () => root.removeAttribute('data-kb-motion');
  }, [reduced]);
}

function Heads({ kinds, width = 640, reduced = false, fall }: Args) {
  const { props, setCounts } = useHeads(kinds);
  useMotion(reduced);
  return (
    <div style={{ padding: 16 }}>
      <div className="kb-act-main" data-kb-content-area="" style={{ width, maxWidth: '100%', minHeight: 360, boxSizing: 'border-box', border: '3px solid #444', padding: 12 }}>
        <HeadsWillRollEffect {...props} />
      </div>
      {fall ? <p><button type="button" onClick={() => setCounts((c) => ({ ...c, [fall.key]: fall.to }))}>Make it 9 and {fall.to}</button></p> : null}
    </div>
  );
}

const playAt = (id: string, minute: number) => ({ id, playedAt: `2026-12-13T10:0${minute}:00.000Z` });
/** Three Fabs, and a Heads Will Roll played before them or after. */
const FABS = [playAt('fab-1', 3), playAt('fab-2', 4), playAt('fab-3', 5)] as unknown as EffectProps['plays'];
const HEADS = { before: [playAt('heads', 1)], after: [playAt('heads', 9)] } as unknown as Readonly<Record<'before' | 'after', EffectProps['plays']>>;
const AREA = { width: 640, maxWidth: '100%', minHeight: 240, boxSizing: 'border-box', border: '3px solid #444', padding: 12, marginBottom: 16 } as const;

/** One post wearing both cards, the later play wrapped outermost, as the engine wraps them. */
function Both({ heads }: { readonly heads: 'before' | 'after' }) {
  const { props } = useHeads(QUIET);
  const words = <>{props.children}<p><a href="#slopes">The slopes thread</a></p></>;
  return heads === 'after'
    ? <HeadsWillRollEffect {...props} plays={HEADS.after}><FeelinFabEffect {...props} plays={FABS}>{words}</FeelinFabEffect></HeadsWillRollEffect>
    : <FeelinFabEffect {...props} plays={FABS}><HeadsWillRollEffect {...props} plays={HEADS.before}>{words}</HeadsWillRollEffect></FeelinFabEffect>;
}

function WithFabs() {
  const { props } = useHeads(QUIET);
  useMotion(true);
  return (
    <div style={{ padding: 16 }}>
      {(['after', 'before'] as const).map((heads) => <div key={heads} className="kb-act-main" data-kb-content-area="" data-story-box={`body-${heads}`} style={AREA}><Both heads={heads} /></div>)}
      {(['after', 'before'] as const).map((heads) => <div key={heads} data-story-box={`lifted-${heads}`} style={AREA}><Both heads={heads} /></div>)}
      <div className="kb-act-main" data-kb-content-area="" style={AREA}>
        <div className="kb-origin-area" data-kb-content-area="" data-story-box="origin" style={AREA}><HeadsWillRollEffect {...props} plays={HEADS.before} /></div>
        <FeelinFabEffect {...props} plays={FABS} />
      </div>
      <div className="kb-act-main" data-kb-content-area="" data-story-box="around" style={AREA}>
        <div className="kb-origin-area" data-kb-content-area="" style={AREA}><FeelinFabEffect {...props} plays={FABS} /></div>
        <HeadsWillRollEffect {...props} plays={HEADS.before} />
      </div>
    </div>
  );
}

const meta: Meta<typeof Heads> = {
  title: 'Boards/31 Heads Will Roll',
  component: Heads,
  parameters: { world: () => {}, layout: 'fullscreen' },
  args: { kinds: BUSY },
};
export default meta;

type Story = StoryObj<typeof Heads>;

export const Busy: Story = { args: { kinds: BUSY } };
export const Quiet: Story = { args: { kinds: QUIET } };
export const Rivals: Story = { args: { kinds: RIVALS, fall: { key: 'heart', to: 4 } } };
export const Phone: Story = { args: { kinds: BUSY, width: 320 } };
export const ReducedMotion: Story = { args: { kinds: BUSY, reduced: true } };
export const WithFab: Story = { render: () => <WithFabs /> };
