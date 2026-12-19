/**
 * AdFlock's gallery (docs/plans/2026-12-19-adflock-toys-design.md, section 6; plan Task 3): every ad of `ADS` and `TOY_ADS`, each in a layer of its own as a live window (its title
 * bar, its decoy, its call to action and its toy), with its key, look, size, alert, music, toy and decoy written under it. Press a window's × or its call to action to try its decoy;
 * the first press of anything in the page is what lets the browser play a sound. `All` is the page the owner opens to see an ad they have just written (ads.ts's header says how
 * to write one). `DealAFlock` runs the effect itself over a post of sample words, dealt from the pool a lit build deals (`dealt`), as a load of a post deals it.
 *
 * Stories run lit (a story's build is a dev build, `engine/ui/where.ts`), so the pool is the fourteen. The gallery draws windows through the effect with a pool of one ad, so
 * the deal, the decoys and the spawns are the ones a post's flock has.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { AdFlock, AdFlockEffect } from './Effect.tsx';
import { ADS, TOY_ADS, alertOf, type Ad } from './ads.ts';
import { NO_INK } from '../../../../engine/ui/cards/claims.ts';
import type { EffectProps } from '../../../../engine/ui/cards/types.ts';
import { playerWorld } from '../../../../engine/ui/story.tsx';

const post = { id: 'story-post', character: 'author', kind: 'post', thread: 't', payload: { body: 'Hello.' }, currentPayload: { body: 'Hello.' }, targetActId: null, seq: 1, createdAt: '2026-12-19T10:00:00.000Z', editedAt: null };

/** The props the engine gives an effect, for a story that draws it on its own: nothing is sent, saved or shown to the Lens. */
const propsOf = (children: EffectProps['children']): EffectProps => ({
  post, plays: [], states: {}, released: new Set<string>(), written: new Map(), reader: { author: false, caster: false }, place: 'thread', reach: 'post', still: false, moment: null,
  show: () => {}, followed: () => {}, ink: NO_INK, holdScreen: () => {}, marks: null, save: async () => ({ ok: false as const, error: 'no' }), release: async () => ({ ok: false as const, error: 'no' }),
  nameOf: () => 'Spritey', give: async () => ({ ok: false as const, error: 'no' }), moreGifts: async () => {}, wallet: null, covered: false, children,
}) as unknown as EffectProps;

/** What is written under a window: the ad's own fields, as ads.ts's header names them. */
function Label({ ad }: { readonly ad: Ad }) {
  const toy = ad.toy ? (ad.toy.kind === 'catch' ? `catch (${ad.toy.motion}, ${ad.toy.hits} hits${ad.toy.seconds === null ? ', no limit' : `, ${ad.toy.seconds} s`})` : ad.toy.kind) : 'none';
  return (
    <figcaption style={{ marginTop: 8, fontSize: 12, lineHeight: 1.45 }}>
      <b>{ad.key}</b> · look {ad.look} · size {ad.size ?? 'normal'} · alert {alertOf(ad)}{ad.alert ? '' : ' (its look\'s)'} · music {ad.music ?? 'none'} · toy {toy} · decoy {ad.decoy ?? 'none'}
    </figcaption>
  );
}

const CELL = '.dw-gallery-cell .dw-adflock { width: 360px; height: 340px; background: #dbe8f5; outline: 1px solid #99a; }';

function Gallery() {
  const all: readonly Ad[] = [...ADS, ...TOY_ADS];
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, 380px)', gap: '28px 24px', padding: 24, color: '#111' }}>
      <style>{CELL}</style>
      {all.map((ad) => (
        <figure key={ad.key} className="dw-gallery-cell" style={{ margin: 0 }}>
          <AdFlock {...propsOf(null)} ads={[ad]} />
          <Label ad={ad} />
        </figure>
      ))}
    </div>
  );
}

const WORDS = Array.from({ length: 6 }, (_, i) => `Paragraph ${i + 1} of a post. It runs on for a couple of lines so that a flock has some words to cover and a reader has some words to uncover.`);

function DealAFlock() {
  return (
    <div style={{ width: 760, margin: 24, padding: 12, background: '#fff', color: '#111', minHeight: 420 }}>
      <AdFlockEffect {...propsOf(<div>{WORDS.map((w, i) => <p key={i}>{w}</p>)}</div>)} />
    </div>
  );
}

const meta: Meta = {
  title: 'Divided World/AdFlock',
  parameters: { world: playerWorld, layout: 'fullscreen' },
};
export default meta;
type Story = StoryObj;

/** Every ad, live, one in a layer of its own. */
export const All: Story = { render: () => <Gallery /> };
/** The effect over a post of sample words: a load's deal, with its decoys and spawns. Reload the story to deal again. */
export const DealAFlockStory: Story = { name: 'Deal a flock', render: () => <DealAFlock /> };
