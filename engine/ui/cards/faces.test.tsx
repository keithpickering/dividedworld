/* A `.test.tsx` file though it holds no JSX, because `test:engine` runs `engine/**\/*.test.ts` under plain node and this reads the UI's modules. */
import { describe, expect, test } from 'vitest';
import type { CardRules } from '../../rules/cards.ts';
import type { Settings } from '../../rules/types.ts';
import { render } from '@testing-library/react';
import { RARITIES } from '../../rules/cards.ts';
import { alignmentTag, faceOf, facesOf, gemOf, orbs, priceOf, refundedFace, saleOf, unknownFace, withCardEconomy } from './faces.ts';
import type { Slot } from '../data/api.ts';
import { cardLabel, Postcard } from './Postcard.tsx';
import { cardFacts, factsWords } from './facts.ts';
import type { CardUi } from './types.ts';

const ok = { ok: true as const, value: undefined };
const settings = { economy: { 'a.price': 100, 'b.price': 250 }, setLasts: { unit: 'day', count: 7 } } as unknown as Settings;
const plain: CardRules = { key: 'a', name: 'A card', alignment: 'sweet', rarity: 'common', playPrice: () => 0, canApply: () => ok, validateConfig: (c) => ({ ok: true, value: c }) };
const longer: CardRules = { ...plain, key: 'b', name: 'B card', alignment: 'salty', rarity: 'common', stack: 3, playPrice: (_s, t) => Math.min(200, t.reach === 'post' ? t.length : 0) };
const writer: CardRules = { ...plain, key: 'w', name: 'W card', rarity: 'rare', writes: { sampling: { temperature: 0.9, topP: 0.95 }, tokens: () => 40, frame: () => ({ prompt: '', stop: [] }) } };
const ui: CardUi = { key: 'b', art: { color: '#f00', ink: '#000', canvas: '', mark: '', tagline: 'Short.', credit: 'Test' }, summary: 'One sentence.', lasts: () => 'Until it ends', effect: () => 'In full.' };

describe('what every screen knows of a card', () => {
  test('its face has no buy price, and a price is said in orbs, with a plus where playing it on a long post costs more', () => {
    expect(faceOf(plain, undefined, settings)).toMatchObject({ extra: 0, stack: 1, tag: 'Sweet' });
    expect(faceOf(longer, ui, settings)).toMatchObject({ extra: 200, stack: 3, tag: 'Salty' });
    expect(faceOf(plain, undefined, settings)).not.toHaveProperty('price');
    expect(priceOf(100, faceOf(plain, undefined, settings).extra)).toBe('1.00');
    expect(priceOf(250, faceOf(longer, ui, settings).extra)).toBe('2.50+');
    expect(orbs(5)).toBe('0.05');
  });

  test('a card that writes is left out where the instance runs no old voice, and every other card stays', () => {
    const on = { ...settings, oldVoice: true } as Settings;
    const off = { ...settings, oldVoice: false } as Settings;
    expect(facesOf([plain, writer, longer], [], on).map((f) => f.key)).toEqual(['a', 'w', 'b']);
    expect(facesOf([plain, writer, longer], [], off).map((f) => f.key)).toEqual(['a', 'b']);
  });

  test('the instance\'s words and art come with it, and a card it drew nothing for still has a face and an empty line', () => {
    expect(faceOf(longer, ui, settings)).toMatchObject({ tagline: 'Short.', summary: 'One sentence.', art: { color: '#f00' } });
    const said = faceOf(longer, ui, settings);
    expect(said.facts?.effect).toBe('In full.');
    expect(said.says).toBe(factsWords(said.facts!));
    const bare = faceOf(plain, undefined, settings);
    expect(bare).toMatchObject({ tagline: '', summary: '', says: '' });
    expect(bare).not.toHaveProperty('describe');
    expect(bare.art.color).toBe('var(--kb-glass-neon)');
  });

  test('a card whose words give an effect carries its facts and says them; a function summary is called with the settings', () => {
    const withEffect = { ...ui, lasts: () => 'Until it ends', effect: () => 'Folds the post.', summary: (s: Settings) => `Folds for ${typeof s}.` } as unknown as CardUi;
    const face = faceOf({ ...longer, lasts: { unit: 'day', count: 1 } }, withEffect, { ...settings, setLasts: { unit: 'day', count: 7 } } as Settings);
    expect(face.facts?.effect).toBe('Folds the post.');
    expect(face.says).toMatch(/^Rarity: Common\./u);
    expect(face.says).toMatch(/Effect: Folds the post\.$/u);
    expect(face.summary).toBe('Folds for object.');
    expect(face).not.toHaveProperty('describe');
  });

  test('only an on-sale slot gives a card a price: none for no slot, a sold out slot, a hidden one (unlisted) or no look at the machine yet', () => {
    const slot = (card: string, availability: 'onSale' | 'soldOut', price: number): Slot => ({ id: `s-${card}`, position: 1, item: { card }, rarity: 'common', availability, price, move: null });
    const pack: Slot = { id: 's-p', position: 3, item: { pack: 'a' }, rarity: null, availability: 'onSale', price: 300, move: null };
    const machine = [slot('a', 'soldOut', 100), slot('b', 'onSale', 250), pack];
    expect(saleOf(machine, 'b')?.price).toBe(250);
    expect(saleOf(machine, 'a')).toBeNull();
    expect(saleOf(machine, 'hidden-one')).toBeNull();
    expect(saleOf(null, 'b')).toBeNull();
    expect(saleOf([], 'b')).toBeNull();
    expect(facesOf([plain, longer], [], settings).map((f) => f.key)).toEqual(['a', 'b']);
  });


  test('every card the instance sells, in its order, matched to its art by key', () => {
    expect(facesOf([plain, longer], [ui], settings).map((f) => [f.key, f.tagline])).toEqual([['a', ''], ['b', 'Short.']]);
    expect(alignmentTag('pepperoni')).toBe('Pepperoni');
  });
});

describe('a card\'s art on its face', () => {
  test('carries a CardUi\'s canvas, mark and credit; a card with no CardUi has the plain color and ink and none of them', () => {
    const art = { color: '#f00', ink: '#000', canvas: '/b.svg', mark: '/b-mark.svg', credit: 'Someone', tagline: 'Short.' };
    expect(faceOf(longer, { ...ui, art }, settings).art).toMatchObject({ canvas: '/b.svg', mark: '/b-mark.svg', credit: 'Someone' });
    const bare = faceOf(plain, undefined, settings).art;
    expect(bare).toEqual({ color: 'var(--kb-glass-neon)', ink: 'var(--kb-glass-ink-neon)' });
    expect(bare.canvas).toBeUndefined();
    expect(bare.mark).toBeUndefined();
    expect(bare.credit).toBeUndefined();
  });
});

describe('the economy a screen prices with', () => {
  test('is the compiled one with the server\'s numbers laid over it, a key the server did not give, or gave as no number, the compiled one\'s', () => {
    expect(withCardEconomy(settings, undefined)).toBe(settings);
    expect(withCardEconomy(settings, {})).toBe(settings);
    expect(withCardEconomy(settings, { 'b.price': 300 }).economy).toEqual({ 'a.price': 100, 'b.price': 300 });
    expect(withCardEconomy(settings, { 'a.price': 'cheap', 'b.price': Number.NaN, 'c.step': 5 }).economy).toEqual({ 'a.price': 100, 'b.price': 250, 'c.step': 5 });
  });
});

/* Rarity and play on a card's face (docs/plans/2026-11-01-card-plays-plan.md, Task 7): a corner gem shaped by rarity, and the play's word, neither by color alone. */
describe('a card\'s rarity and play on its face', () => {
  const sweet: CardRules = { ...plain, name: 'Sweetie' };
  test('the face carries the rarity and the play, and the postcard\'s name says both in words', () => {
    const set = { ...sweet, key: 'snare', name: 'Snare', rarity: 'uncommon' as const, play: 'set' as const };
    const face = faceOf(set, undefined, settings);
    expect([face.rarity, face.play]).toEqual(['uncommon', 'set']);
    expect(cardLabel(face, 'fan')).toBe('Snare, Sweet, Set, uncommon postcard');
    expect(cardLabel(faceOf(sweet, undefined, settings), 'fan')).toBe('Sweetie, Sweet, Cast, common postcard');
  });

  test('the gem has a text name, and a shape for each rarity', () => {
    render(<Postcard face={faceOf({ ...sweet, rarity: 'rare' }, undefined, settings)} size="sheet" />);
    const gem = document.querySelector('[data-kb-rarity]')!;
    expect(gem.getAttribute('data-kb-rarity')).toBe('rare');
    expect(gem.getAttribute('title')).toBe('Rare');
    expect(document.querySelector('.kb-postcard-play')?.textContent).toBe('Cast');
    expect(new Set(RARITIES.map((r) => gemOf(r))).size).toBe(4);
    // The legendary star is eight-pointed, far from the uncommon diamond, and carries the text selector so no phone draws it as an emoji.
    expect(gemOf('legendary')).toBe('\u2734\uFE0E');
  });
  test('every word on a face is art to the layout check: aria-hidden and marked data-kb-art, at every size', () => {
    for (const size of ['fan', 'sheet'] as const) {
      const { container, unmount } = render(<Postcard face={faceOf(longer, ui, settings)} size={size} />);
      const words = [...container.querySelectorAll('.kb-postcard > span')].filter((e) => e.textContent?.trim());
      expect(words.length).toBeGreaterThan(2);
      for (const w of words) {
        expect(w.getAttribute('aria-hidden'), w.className).toBe('true');
        expect(w.hasAttribute('data-kb-art'), w.className).toBe(true);
      }
      unmount();
    }
  });
});

/* The kind tag (docs/plans/2026-11-07-face-down-moves-design.md, section 4): the play's word in the instance's words, Cast, Set and Use where it gave none. */
describe('a card\'s kind word', () => {
  const kinds = { cast: 'Move', set: 'Reversal', use: 'Gimmick' } as const;
  test('is the instance\'s word for the play, and the face\'s spoken name says it', () => {
    const set = { ...plain, key: 'snare', name: 'Snare', play: 'set' as const };
    const use = { ...plain, key: 'shield', name: 'Shield', play: 'use' as const };
    expect([faceOf(plain, undefined, settings, kinds).kind, faceOf(set, undefined, settings, kinds).kind, faceOf(use, undefined, settings, kinds).kind]).toEqual(['Move', 'Reversal', 'Gimmick']);
    expect(cardLabel(faceOf(set, undefined, settings, kinds), 'fan')).toBe('Snare, Sweet, Reversal, common postcard');
    render(<Postcard face={faceOf(plain, undefined, settings, kinds)} size="sheet" />);
    expect(document.querySelector('.kb-postcard-play')?.textContent).toBe('Move');
    expect(facesOf([plain], [], settings, kinds)[0]?.kind).toBe('Move');
  });
  test('is the capitalized play where the instance gave no words', () => {
    const set = { ...plain, play: 'set' as const };
    expect([faceOf(plain, undefined, settings).kind, faceOf(set, undefined, settings).kind, facesOf([plain], [], settings)[0]?.kind]).toEqual(['Cast', 'Set', 'Cast']);
  });
});

describe('a span on the info rows', () => {
  test('seven days and one week are both said as a week, capitalized', () => {
    const lastsOf = (lasts: { unit: 'day' | 'week'; count: number }) => cardFacts({ ...plain, lasts } as unknown as CardRules, { key: 'a', effect: () => 'Does a thing.' } as unknown as CardUi, settings, { cast: 'Move', set: 'Reversal', use: 'Gimmick' }).rows.find((r) => r.key === 'lasts')?.value;
    expect(lastsOf({ unit: 'day', count: 7 })).toBe('A week');
    expect(lastsOf({ unit: 'week', count: 1 })).toBe('A week');
  });
});

describe('a card the machine no longer has', () => {
  const back = { mark: '/mark.svg', canvas: '/back.webp' };
  test('is the instance\'s card back with its words: no art borrowed from a real card, no rarity, alignment or play word', () => {
    const f = unknownFace('ghost', back);
    expect(f.name).toBe('A card this machine no longer has');
    expect(f.unknown).toBe(true);
    expect(f.says).toBe('A card this machine no longer has');
    expect(f.facts).toBeUndefined();
    expect(f).not.toHaveProperty('describe');
    expect(f.art.canvas).toBe('/back.webp');
    expect(f.art.mark).toBe('/mark.svg');
    expect(f.kind).toBe('');
    expect(f.tag).toBe('');
    expect(f.tagline).toBe('');
    expect(f.summary).toBe('');
    const { container } = render(<Postcard face={f} size="fan" />);
    expect(container.querySelector('.kb-postcard-back')).not.toBeNull();
    expect(container.querySelector('.kb-postcard-art')).toHaveAttribute('src', '/back.webp');
    expect(container.querySelector('.kb-postcard-gem, .kb-postcard-tag, .kb-postcard-play')).toBeNull();
  });
  test('a back with no picture draws the mark as its emblem, and with no back the glass\'s plain one', () => {
    const { container } = render(<Postcard face={unknownFace('ghost', { mark: '/mark.svg' })} size="fan" />);
    expect(container.querySelector('.kb-postcard-emblem img')).toHaveAttribute('src', '/mark.svg');
    expect(unknownFace('ghost', undefined).art).toEqual({ color: 'var(--kb-glass-neon)', ink: 'var(--kb-glass-ink-neon)' });
  });
  test('the back\'s picture brings its copies, and a back with no picture brings none', () => {
    const canvasSet = [{ src: '/b3.webp', width: 324 }];
    expect(refundedFace('bluff', { canvas: '/back.webp', canvasSet }, 100).art.canvasSet).toEqual(canvasSet);
    expect(refundedFace('bluff', { mark: '/mark.svg', canvasSet }, 100).art).not.toHaveProperty('canvasSet');
  });

  test('a refunded one says so, in the glass\'s plain voice: one orb is singular, any other amount plural', () => {
    expect(refundedFace('bluff', back, 100).name).toBe('Withdrawn: refunded 1.00 orb.');
    expect(refundedFace('bluff', back, 250).name).toBe('Withdrawn: refunded 2.50 orbs.');
    expect(refundedFace('bluff', back, 50).unknown).toBe(true);
    expect(refundedFace('bluff', back, 100).says).toBe('Withdrawn: refunded 1.00 orb.');
  });
});
