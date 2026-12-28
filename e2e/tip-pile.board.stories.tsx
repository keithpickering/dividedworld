/**
 * The front door with one post wearing a pile, for e2e/tip-order.spec.ts (issue #2410). The door because its page is the memory of its tips: an account's end after two followed cards, and a
 * pile teaches more than two. The story is the end-to-end build's alone, as e2e/late-room.board.stories.tsx is.
 *
 * `Pile` is the owner's: Graffiti, then It's Curtains, then Tune It Out, in the order they were played. `Inks` has no cover: Graffiti, then Whoops!, whose ink is drawn
 * on top of the wall. `Aired` and `Washed` are a pile whose top effect its author has cleared for everyone: Hot Box aired out, and Whoops! washed clean (issue #2441).
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo } from 'react';
import { Frame } from '../engine/ui/frame/Frame.tsx';
import { KayfaProvider, useKayfa } from '../engine/ui/context.tsx';
import { frontDoorId } from '../engine/ui/front-door/ids.ts';
import { LoadedIndex } from '../engine/ui/loaded.tsx';
import type { FrontDoorPost } from '../engine/ui/types.ts';
import { drawOver, heart, onWords, ring, scribble, type Facts } from '../instances/divided-world/ui/front-door/marks.ts';

const BODY = [
  'I have been drawing these every night for a month and I think this is the one. The feet are finally on the same line as the ground.',
  'Tell me what you think, and be nice about the hat. The hat took the longest, and I am not doing the hat again.',
].join('\n\n');
const facts: Facts = { version: frontDoorId('0'), body: BODY, box: { w: 60, h: 12 }, images: [], words: () => [2, 2] };
const wall = drawOver(facts,
  onWords(BODY.indexOf('every night'), 11, [3, 0.7], 'red', 'fat', ring([0, 0], 4, 1.4, 3)),
  onWords(BODY.indexOf('the hat'), 7, [2, 0.7], 'pink', 'fat', heart([0, 0], 3, 7), scribble({ x0: 4, y0: -0.6, x1: 14, y1: 0.8 }, 6)),
);

type Play = NonNullable<FrontDoorPost['plays']>[number];
const graffiti: Play = { id: 'pile-wall', card: 'graffiti', by: 'snuckles', config: {}, draws: [{ by: 'snuckles', draw: wall }] };
const PILES: Readonly<Record<'covered' | 'inks' | 'aired' | 'washed', readonly Play[]>> = {
  covered: [graffiti, { id: 'pile-curtain', card: 'its-curtains', by: 'replyguy', config: { fabric: 'red' } }, { id: 'pile-set', card: 'tune-it-out', by: 'deer', config: {} }],
  inks: [graffiti, { id: 'pile-ink', card: 'whoops', by: 'chadluminum', config: { color: '#19e3ff', seed: 1 } }],
  aired: [graffiti, { id: 'pile-smoke', card: 'hot-box', by: 'chadluminum', config: { color: '#19e3ff' }, state: { clean: true } }],
  washed: [graffiti, { id: 'pile-ink', card: 'whoops', by: 'chadluminum', config: { color: '#19e3ff', seed: 1 }, state: { strokes: [], clean: true } }],
};

function Piled({ pile }: { readonly pile: keyof typeof PILES }) {
  const kayfa = useKayfa();
  const piled = useMemo(() => {
    const { frontDoor } = kayfa.ui;
    const plain = (body: string): FrontDoorPost => ({ by: 'deer', body, reactions: {} });
    const posts: readonly FrontDoorPost[] = [{ by: 'hotelmario', body: BODY, reactions: {}, plays: PILES[pile] }, plain('The hat is fine.'), plain('I have looked at the hat again, and it is still fine.')];
    return { ...kayfa, ui: { ...kayfa.ui, frontDoor: { ...frontDoor, posts } } };
  }, [kayfa, pile]);
  return <KayfaProvider value={piled}><Frame><LoadedIndex /></Frame></KayfaProvider>;
}

const meta: Meta<typeof Piled> = { title: 'E2E/Tip Pile', component: Piled, parameters: { world: () => {}, path: '/', layout: 'fullscreen' } };
export default meta;

export const Pile: StoryObj<typeof Piled> = { args: { pile: 'covered' } };
export const Inks: StoryObj<typeof Piled> = { args: { pile: 'inks' } };
export const Aired: StoryObj<typeof Piled> = { args: { pile: 'aired' } };
export const Washed: StoryObj<typeof Piled> = { args: { pile: 'washed' } };
