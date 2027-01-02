/**
 * Present For You's settings in the play form (docs/plans/2026-11-27-season-two-cards-plan.md, Task 12; design sections 1.4 and 6; the wrap form's grid, 2026-11-29): what a present can hold, as two tabs,
 * "Your hand (n)" and "Your wardrobe (n)", each a grid of tiles (one native radio set, its arrow keys the grid's own), one detail row under it for the chosen item, and a filter by name over a tab of more
 * than twenty. The chosen card's own form for this post, and what the giver pays and loses, are said before anything is paid (#1274). The gift goes to the play form through `wrap.onGift`, apart from the box's `config`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { act, useState } from 'react';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { axeViolations } from '../../../../engine/ui/a11y.ts';
import type { Act } from '../../../../engine/ui/data/api.ts';
import type { CardRules, Gift } from '../../../../engine/rules/cards.ts';
import type { ConfigFormProps } from '../../../../engine/ui/cards/types.ts';
import { renderInWorld } from '../../../../engine/ui/test-world.tsx';
import { seededChance, type Chance } from '../../../../engine/ui/chance.ts';
import { instance } from '../../index.ts';
import { cardsUi } from '../cards.ts';
import { PAPERS, RIBBONS } from '../../cards/present-wrapping.ts';
import { ConfigForm, FILTER_AT } from './ConfigForm.tsx';

vi.mock('./sheets.ts', () => ({ decodedSheet: async () => {}, tintedSheet: vi.fn(async (sheet: string) => `blob:${sheet}`), releaseSheet: vi.fn() }));

const post = { id: 'p', currentPayload: { body: 'Hello there.' } } as unknown as Act;
const rulesOf = (key: string) => instance.cards.find((c) => c.key === key)!;
const HAND = ['whoops', 'force-field', 'glitter-bomb', 'graffiti', 'hot-box', 'you-were-saying', 'present-for-you'].map(rulesOf);
type Wardrobe = NonNullable<ConfigFormProps['wrap']>['wardrobe'];
const CAPS: Wardrobe = [{ gear: 'baseball-cap', free: 2 }, { gear: 'baseball-cap-blue', free: 1 }];

/** The play form's part: it holds the gift the form chooses, as the engine's play form does, and reports each choice. */
function Host({ onGift, onRetryWardrobe = () => {}, hand = HAND, gimmicks, wardrobe = [], heldGear, config, onChange = () => {}, random }: { readonly config?: Record<string, unknown>; readonly onChange?: (c: Readonly<Record<string, unknown>>) => void; readonly random?: () => number; readonly wardrobe?: Wardrobe; readonly heldGear?: boolean; readonly gimmicks?: ConfigFormProps['gimmicks']; readonly onGift: (gift: Gift | null) => void; readonly onRetryWardrobe?: () => void; readonly hand?: readonly CardRules[] }) {
  const [gift, setGift] = useState<Gift | null>(null);
  return <ConfigForm config={config} onChange={onChange} {...(random ? { random } : {})} post={post} id="play" faceDown="no" {...(gimmicks ? { gimmicks } : {})} wrap={{ hand, wardrobe, ...(heldGear === undefined ? {} : { heldGear }), gift, onGift: (next) => { setGift(next); onGift(next); }, onRetryWardrobe }} />;
}
const form = (onGift = vi.fn(), hand: readonly CardRules[] = HAND, gimmicks?: ConfigFormProps['gimmicks'], extra: { wardrobe?: Wardrobe; heldGear?: boolean; onRetryWardrobe?: () => void } = {}) => ({ onGift, ...renderInWorld(<Host onGift={onGift} hand={hand} {...(gimmicks ? { gimmicks } : {})} {...extra} />, { instance, cards: cardsUi }) });
const panel = () => screen.getByRole('tabpanel');
/** A tile in the open tab: one radio, named by the item's name. */
const tile = (name: string) => within(panel()).getByRole('radio', { name });
const tiles = () => within(panel()).getAllByRole('radio');
/** The detail row's way for a card that goes both ways: its group is named by the card. */
const way = (name: string, option: RegExp | string) => within(screen.getByRole('group', { name })).getByRole('radio', { name: option });
/** A Move chosen to play on the post: its tile, then "Play it on the post" in the detail row. */
const spring = (name: string) => { fireEvent.click(tile(name)); fireEvent.click(way(name, 'Play it on the post')); };
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

/** The wrapping row, held as the play form holds a box's configuration. */
function Wrapped({ start, onChange, onGift = () => {}, random }: { readonly start?: Record<string, unknown>; readonly onChange: (c: Readonly<Record<string, unknown>>) => void; readonly onGift?: (g: Gift | null) => void; readonly random?: () => number }) {
  const [config, setConfig] = useState<Record<string, unknown> | undefined>(start);
  return <Host onGift={onGift} {...(config ? { config } : {})} {...(random ? { random } : {})} onChange={(c) => { setConfig({ ...c }); onChange(c); }} />;
}
const wrapped = (props: Parameters<typeof Wrapped>[0]) => renderInWorld(<Wrapped {...props} />, { instance, cards: cardsUi });
const group = (name: 'Paper' | 'Ribbon') => screen.getByRole('group', { name });

describe('Present For You\'s wrapping row', () => {
  test('a Wrapping heading after the detail row, a Paper and a Ribbon group of ten radios each, named by the palette, and a preview', () => {
    const { container } = wrapped({ onChange: vi.fn(), random: () => 0 });
    const heading = screen.getByRole('heading', { name: 'Wrapping' });
    fireEvent.click(tile('Whoops!'));
    const detail = container.querySelector('.dw-present-detail')!;
    expect(detail.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(group('Paper')).getAllByRole('radio').map((r) => r.getAttribute('aria-label'))).toEqual(PAPERS.map((p) => p.name));
    expect(within(group('Ribbon')).getAllByRole('radio').map((r) => r.getAttribute('aria-label'))).toEqual(RIBBONS.map((r) => r.name));
    expect(container.querySelector('.dw-present-wrap-preview')).not.toBeNull();
  });

  test('with no random given, the pair is drawn from the context\'s chance: a chance that draws 0 picks the first of each, one near 1 the last, and one seed picks the same twice', () => {
    const pairOf = (chance: Chance) => {
      const onChange = vi.fn();
      renderInWorld(<Wrapped onChange={onChange} />, { instance, cards: cardsUi, chance });
      cleanup();
      return onChange.mock.calls[0]![0];
    };
    expect(pairOf({ random: () => 0, seed: () => 0 })).toEqual({ paper: 'cherry', ribbon: 'gold' });
    expect(pairOf({ random: () => 0.999, seed: () => 0 })).toEqual({ paper: 'snow', ribbon: 'black' });
    expect(pairOf(seededChance('same'))).toEqual(pairOf(seededChance('same')));
  });

  test('with no config the form sends a paper and a ribbon from the palette once on mount, chosen by the injected random', () => {
    const onChange = vi.fn();
    wrapped({ onChange, random: () => 0 });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith({ paper: 'cherry', ribbon: 'gold' });
    expect(within(group('Paper')).getByRole('radio', { name: 'Cherry' })).toBeChecked();
    cleanup();
    const last = vi.fn();
    wrapped({ onChange: last, random: () => 0.999 });
    expect(last).toHaveBeenCalledWith({ paper: 'snow', ribbon: 'black' });
  });

  test('choosing Grape sends it with the ribbon as before, and the label beside Paper says Grape', () => {
    const onChange = vi.fn();
    wrapped({ onChange, random: () => 0 });
    fireEvent.click(within(group('Paper')).getByRole('radio', { name: 'Grape' }));
    expect(onChange).toHaveBeenLastCalledWith({ paper: 'grape', ribbon: 'gold' });
    expect(within(group('Paper').querySelector('legend') as HTMLElement).getByText('Grape')).toBeInTheDocument();
    expect(within(group('Ribbon').querySelector('legend') as HTMLElement).getByText('Gold')).toBeInTheDocument();
  });

  test('a config already given sends nothing on mount and its choices are checked', () => {
    const onChange = vi.fn();
    wrapped({ onChange, start: { paper: 'teal', ribbon: 'violet' }, random: () => 0 });
    expect(onChange).not.toHaveBeenCalled();
    expect(within(group('Paper')).getByRole('radio', { name: 'Teal' })).toBeChecked();
    expect(within(group('Ribbon')).getByRole('radio', { name: 'Violet' })).toBeChecked();
  });

  test('the arrow keys move within a group, and Tab leaves it from the checked radio', async () => {
    wrapped({ onChange: vi.fn(), start: { paper: 'forest', ribbon: 'gold' } });
    const user = userEvent.setup();
    within(group('Paper')).getByRole('radio', { name: 'Forest' }).focus();
    await user.keyboard('{ArrowRight}');
    expect(within(group('Paper')).getByRole('radio', { name: 'Royal' })).toHaveFocus();
    expect(within(group('Paper')).getByRole('radio', { name: 'Royal' })).toBeChecked();
    await user.tab();
    expect(within(group('Ribbon')).getByRole('radio', { name: 'Gold' })).toHaveFocus();
  });

  test('the gift\'s own choice is unchanged by the wrapping', () => {
    const onGift = vi.fn();
    wrapped({ onChange: vi.fn(), onGift, random: () => 0 });
    expect(onGift).not.toHaveBeenCalled();
    fireEvent.click(within(group('Ribbon')).getByRole('radio', { name: 'Red' }));
    expect(onGift).not.toHaveBeenCalled();
    fireEvent.click(tile('Graffiti'));
    expect(onGift).toHaveBeenLastCalledWith({ kind: 'card', card: 'graffiti', config: {}, how: 'give' });
  });

  test('has no accessibility violations', async () => {
    const { container } = wrapped({ onChange: vi.fn(), start: { paper: 'forest', ribbon: 'gold' } });
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe('Present For You\'s play form', () => {
  test('says what a present is before anything is chosen', () => {
    form();
    expect(screen.getByText("Choose what to wrap: a Move to play on the post when it's opened, a card to give, or a piece of gear. Only the post's author can open it. Until then no other player sees what's inside; once it's opened, everyone can.")).toBeInTheDocument();
  });

  test('two tabs, "Your hand (n)" and "Your wardrobe (n)", with the hand open first and one list shown at a time', () => {
    form(vi.fn(), HAND, undefined, { wardrobe: CAPS, heldGear: true });
    const list = screen.getByRole('tablist', { name: 'What to wrap' });
    expect(within(list).getAllByRole('tab').map((t) => t.textContent)).toEqual(['Your hand (7)', 'Your wardrobe (2)']);
    expect(within(list).getByRole('tab', { name: 'Your hand (7)' })).toHaveAttribute('aria-selected', 'true');
    expect(panel()).toHaveAccessibleName('Your hand (7)');
    expect(tiles()).toHaveLength(7);
    expect(within(panel()).queryByRole('radio', { name: 'Baseball Cap' })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Your wardrobe (2)' }));
    expect(screen.getByRole('tab', { name: 'Your wardrobe (2)' })).toHaveAttribute('aria-selected', 'true');
    expect(tiles()).toEqual([tile('Baseball Cap'), tile('Blue Baseball Cap')]);
    expect(within(panel()).queryByRole('radio', { name: 'Whoops!' })).toBeNull();
  });

  test('the tabs follow the tabs pattern: arrow keys move between them, and only the open tab is a Tab stop', () => {
    form(vi.fn(), HAND, undefined, { wardrobe: CAPS });
    const [hand, wardrobe] = screen.getAllByRole('tab') as [HTMLElement, HTMLElement];
    expect(hand.tabIndex).toBe(0);
    expect(wardrobe.tabIndex).toBe(-1);
    hand.focus();
    fireEvent.keyDown(hand, { key: 'ArrowRight' });
    expect(wardrobe).toHaveFocus();
    expect(wardrobe).toHaveAttribute('aria-selected', 'true');
    expect(wardrobe.tabIndex).toBe(0);
    fireEvent.keyDown(wardrobe, { key: 'Home' });
    expect(hand).toHaveFocus();
  });

  test('the tabs are the engine\'s compact Tabs: glass tab faces, the current one marked, a disabled one aria-disabled and not lit, and each tab named for the panel', () => {
    form(vi.fn(), HAND, undefined, { wardrobe: 'reading' });
    const list = screen.getByRole('tablist', { name: 'What to wrap' });
    expect(list).toHaveClass('kb-tabs');
    expect(list).toHaveAttribute('data-kb-compact', '');
    const [hand, wardrobe] = within(list).getAllByRole('tab') as [HTMLElement, HTMLElement];
    expect(hand).toHaveClass('kb-glass-tab', 'kb-glass-lit');
    expect(wardrobe).toHaveClass('kb-glass-tab');
    expect(wardrobe).not.toHaveClass('kb-glass-lit');
    expect(hand).toHaveAttribute('aria-controls', 'play-panel');
    expect(panel()).toHaveAttribute('id', 'play-panel');
  });

  test('a click on the disabled wardrobe tab opens nothing, and the arrow keys stay on the hand', () => {
    form(vi.fn(), HAND, undefined, { wardrobe: 'reading' });
    const [hand, wardrobe] = screen.getAllByRole('tab') as [HTMLElement, HTMLElement];
    fireEvent.click(wardrobe);
    expect(hand).toHaveAttribute('aria-selected', 'true');
    hand.focus();
    fireEvent.keyDown(hand, { key: 'ArrowRight' });
    expect(hand).toHaveAttribute('aria-selected', 'true');
    expect(hand).toHaveFocus();
  });

  test('the wardrobe opens first when the hand holds nothing a present can hold and the wardrobe does', () => {
    form(vi.fn(), [], undefined, { wardrobe: CAPS });
    expect(screen.getByRole('tab', { name: 'Your wardrobe (2)' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Your hand (0)' })).toHaveAttribute('aria-disabled', 'true');
  });

  test('while the wardrobe is read its tab has no count and cannot open, and the form says so; a read that failed offers Try again; neither says nothing is free', async () => {
    const { unmount } = form(vi.fn(), HAND, undefined, { wardrobe: 'reading' });
    expect(await screen.findByText('Loading your wardrobe.')).toHaveAttribute('role', 'status');
    expect(screen.getByRole('tab', { name: 'Your wardrobe' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.queryByText('You hold nothing a present can hold.')).toBeNull();
    unmount();
    const onRetryWardrobe = vi.fn();
    form(vi.fn(), [], undefined, { wardrobe: 'failed', onRetryWardrobe });
    expect(screen.getByRole('alert')).toHaveTextContent(/^Your wardrobe couldn't be read\.$/u);
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetryWardrobe).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('You hold nothing a present can hold.')).toBeNull();
    expect(screen.queryByRole('tablist')).toBeNull();
  });

  test('a hand and wardrobe with nothing a present can hold say so, and offer no choice', () => {
    form(vi.fn(), []);
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.queryByRole('tabpanel')).toBeNull();
    expect(screen.getByText('You hold nothing a present can hold.')).toHaveAttribute('role', 'status');
  });

  test('gear held but all worn is not listed, and the form says why; no gear held at all says nothing about worn gear', () => {
    const { unmount } = form(vi.fn(), HAND, undefined, { wardrobe: [], heldGear: true });
    expect(screen.getByRole('tab', { name: 'Your wardrobe (0)' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText("Gear your masks wear can't be wrapped: take it off on the dress-up page first.")).toBeInTheDocument();
    unmount();
    form(vi.fn(), HAND, undefined, { wardrobe: [], heldGear: false });
    expect(screen.queryByText(/take it off on the dress-up page/u)).toBeNull();
  });

  test('a tile is one radio named by its card, and choosing a card that goes both ways shows its two ways in one detail row, with nothing sent until a way is chosen', () => {
    const { onGift } = form();
    expect(screen.queryByRole('group', { name: 'Whoops!' })).toBeNull();
    fireEvent.click(tile('Whoops!'));
    expect(tile('Whoops!')).toBeChecked();
    expect(onGift).not.toHaveBeenCalled();
    const row = screen.getByRole('group', { name: 'Whoops!' });
    expect(within(row).getAllByRole('radio').map((r) => (r as HTMLInputElement).labels?.[0]?.textContent)).toEqual(['Play it on the post', 'Give it to the author']);
    expect(within(row).getAllByRole('radio').some((r) => (r as HTMLInputElement).checked)).toBe(false);
    /* One detail row: choosing another card replaces it. */
    fireEvent.click(tile('Hot Box'));
    expect(screen.queryByRole('group', { name: 'Whoops!' })).toBeNull();
    expect(screen.getAllByRole('group', { name: 'Hot Box' })).toHaveLength(1);
  });

  test('the two ways are the engine\'s Choice (a group named by the card, native radios drawn as tab faces); a tile is a lit radio card, and a swatch is no lit plate', () => {
    form();
    fireEvent.click(tile('Whoops!'));
    const row = screen.getByRole('group', { name: 'Whoops!' });
    expect(row).toHaveClass('kb-glass-choice');
    expect(row.tagName).toBe('FIELDSET');
    /* A column: an across row scrolls sideways on a phone with no cue, and "Give it to ..." could sit off the edge. */
    expect(row).toHaveAttribute('data-kb-direction', 'down');
    expect(within(row).getAllByRole('radio')).toHaveLength(2);
    expect(tile('Whoops!').closest('label')).toHaveClass('dw-present-tile', 'kb-glass-lit');
    expect(tile('Whoops!').closest('label')).toHaveAttribute('data-kb-chosen', '');
    expect(tile('Hot Box').closest('label')).not.toHaveAttribute('data-kb-chosen');
    expect(within(screen.getByRole('group', { name: 'Paper' })).getAllByRole('radio')[0]!.closest('label')).not.toHaveClass('kb-glass-lit');
  });

  /* present.css is read as the rules it holds: the chosen tile and swatch are a frame, never a wash or a glow, and a swatch (not lit, since its color is its ground) keeps a hover that does not recolor it. */
  test('the chosen tile and swatch are a neon frame with no shadow, and a swatch hovers in an edge token', () => {
    const css = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'present.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const rule = (sel: string) => css.match(new RegExp(`${sel.replace(/[[\]().]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'u'))?.[1] ?? '';
    expect(rule('.dw-present-tile[data-kb-chosen]')).toContain('border: var(--kb-glass-line-frame) solid var(--kb-glass-neon)');
    expect(rule('.dw-present-tile[data-kb-chosen]')).not.toMatch(/shadow|background/u);
    expect(rule('.dw-present-swatch[data-kb-chosen]')).not.toMatch(/shadow/u);
    expect(rule('.dw-present-swatch:hover')).toContain('border-color: var(--kb-glass-edge-hi)');
    expect(css).not.toContain('.dw-present-detail-name { grid-column');
  });

  test('the ways of one card show no choice of another: with Whoops! given, Hot Box\'s two ways are both unchecked', () => {
    form();
    fireEvent.click(tile('Whoops!'));
    fireEvent.click(way('Whoops!', /^Give it to/u));
    expect(way('Whoops!', /^Give it to/u)).toBeChecked();
    fireEvent.click(tile('Hot Box'));
    const row = screen.getByRole('group', { name: 'Hot Box' });
    expect(within(row).getAllByRole('radio').map((r) => (r as HTMLInputElement).checked)).toEqual([false, false]);
  });

  test('choosing to give a card sends it with how give and no form of its own', () => {
    const { onGift } = form();
    fireEvent.click(tile('Whoops!'));
    fireEvent.click(way('Whoops!', /^Give it to/u));
    expect(onGift).toHaveBeenLastCalledWith({ kind: 'card', card: 'whoops', config: {}, how: 'give' });
    expect(screen.getByText('Whoops! leaves your hand now and goes to the author when they open the box. If an admin ends the box first, it comes back to you.')).toBeInTheDocument();
    expect(screen.queryByText(/is paid for now/u)).toBeNull();
  });

  test('a card that can only be given is sent as given when its tile is chosen, and its row says "Given to" the author', () => {
    const { onGift } = form();
    fireEvent.click(tile('Force Field'));
    expect(onGift).toHaveBeenLastCalledWith({ kind: 'card', card: 'force-field', config: {}, how: 'give' });
    expect(screen.getByText('Given to the author')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Force Field' })).toBeNull();
    expect(screen.getByText(/Force Field leaves your hand now/u)).toBeInTheDocument();
  });

  test('choosing a card to play on the post sends it with no settings yet, and shows that card\'s own form for the post', () => {
    const { onGift } = form();
    spring('Hot Box');
    expect(onGift).toHaveBeenNthCalledWith(1, { kind: 'card', card: 'hot-box', config: {}, how: 'spring' });
    /* The chosen card's own form then gives its first settings (Hot Box's first swatch), as the gift's. */
    expect(onGift).toHaveBeenLastCalledWith({ kind: 'card', card: 'hot-box', config: { color: expect.stringMatching(/^#[0-9a-f]{6}$/u) }, how: 'spring' });
    expect(way('Hot Box', 'Play it on the post')).toBeChecked();
    expect(tile('Hot Box')).toBeChecked();
    expect(screen.getByRole('group', { name: /color/iu })).toBeInTheDocument();
  });

  test('says what is paid now and not given back for any gift, and that a writing card\'s words are paid for now too (#1274)', () => {
    form();
    spring('Hot Box');
    expect(screen.getByText("Hot Box is paid for now, with the box. That Aura is not refunded if the box is never opened or an admin ends it. If it is opened and the card can't land, the card comes back and its price is refunded; the box's price is not.")).toBeInTheDocument();
    expect(screen.queryByText(/writes words/u)).toBeNull();
    spring('You Were Saying?');
    expect(screen.getByText('You Were Saying? writes words when it lands, and you pay for those words now too.')).toBeInTheDocument();
  });

  test('a wrapped Buzzkill is given the Gimmicks the post carries, so it can name what it ends', () => {
    const { onGift } = form(vi.fn(), ['buzzkill', 'whoops'].map(rulesOf), [{ play: '3f1c2a54-8d1e-4b0a-9a56-0c6d1b7e2f10', card: 'force-field', caster: 'c2' }]);
    spring('Buzzkill');
    const ends = screen.getByRole('group', { name: 'The Gimmick it ends' });
    fireEvent.click(within(ends).getAllByRole('radio')[0]!);
    expect(onGift).toHaveBeenLastCalledWith({ kind: 'card', card: 'buzzkill', config: { play: '3f1c2a54-8d1e-4b0a-9a56-0c6d1b7e2f10' }, how: 'spring' });
  });

  test('a gear tile is named by the gear and described by its free copies; choosing it sends the gear, and the row says how many are free', () => {
    const { onGift } = form(vi.fn(), HAND, undefined, { wardrobe: CAPS });
    fireEvent.click(screen.getByRole('tab', { name: 'Your wardrobe (2)' }));
    const cap = tile('Baseball Cap');
    expect(cap).toHaveAccessibleDescription('2 free');
    fireEvent.click(cap);
    expect(onGift).toHaveBeenLastCalledWith({ kind: 'gear', gear: 'baseball-cap' });
    expect(cap).toBeChecked();
    expect(within(document.querySelector<HTMLElement>('.dw-present-detail')!).getByText('2 free')).toBeInTheDocument();
    expect(screen.getByText('Baseball Cap leaves your wardrobe now and goes to the author when they open the box. If an admin ends the box first, it comes back to you.')).toBeInTheDocument();
  });

  test('the choice stays across a change of tab: the chosen item stays sent, its row stays, and its tile is checked on return', () => {
    const { onGift } = form(vi.fn(), HAND, undefined, { wardrobe: CAPS });
    fireEvent.click(tile('Force Field'));
    fireEvent.click(screen.getByRole('tab', { name: 'Your wardrobe (2)' }));
    expect(onGift).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Given to the author')).toBeInTheDocument();
    expect(tiles().some((t) => (t as HTMLInputElement).checked)).toBe(false);
    fireEvent.click(screen.getByRole('tab', { name: 'Your hand (7)' }));
    expect(tile('Force Field')).toBeChecked();
  });

  test('every tile in both tabs is one native radio set, inside the tab\'s labelled panel, with no radiogroup role', () => {
    form(vi.fn(), HAND, undefined, { wardrobe: CAPS });
    expect(screen.queryByRole('radiogroup')).toBeNull();
    const names = new Set(tiles().map((r) => (r as HTMLInputElement).name));
    fireEvent.click(screen.getByRole('tab', { name: 'Your wardrobe (2)' }));
    tiles().forEach((r) => names.add((r as HTMLInputElement).name));
    expect(names).toEqual(new Set(['play-gift']));
  });

  test('the keyboard: arrow keys move the choice through the grid, only one tile is a Tab stop, and Tab leaves the grid', async () => {
    const user = userEvent.setup();
    const { onGift } = form();
    const all = tiles() as HTMLInputElement[];
    expect(all.filter((t) => t.tabIndex === 0)).toHaveLength(1);
    expect(all[0]!.tabIndex).toBe(0);
    all[0]!.focus();
    await user.keyboard('{ArrowRight}');
    expect(all[1]).toHaveFocus();
    expect(all[1]).toBeChecked();
    expect(onGift).toHaveBeenLastCalledWith({ kind: 'card', card: 'force-field', config: {}, how: 'give' });
    await user.keyboard('{ArrowLeft}');
    expect(all[0]).toHaveFocus();
    expect(all[0]).toBeChecked();
    await user.keyboard('{End}');
    expect(all.at(-1)).toHaveFocus();
    await user.keyboard('{Home}');
    expect(all[0]).toHaveFocus();
    expect((tiles() as HTMLInputElement[]).filter((t) => t.tabIndex === 0)).toEqual([all[0]]);
    await user.tab();
    expect(tiles()).not.toContain(document.activeElement);
  });

  test(`a filter by name shows only over a tab of more than ${FILTER_AT} items, and narrows the tiles`, () => {
    const { unmount } = form();
    expect(screen.queryByRole('searchbox')).toBeNull();
    unmount();
    form(vi.fn(), instance.cards);
    const find = screen.getByRole('searchbox', { name: 'Find by name' });
    expect(tiles().length).toBeGreaterThan(FILTER_AT);
    fireEvent.change(find, { target: { value: 'happy' } });
    const shown = tiles().map((t) => (t as HTMLInputElement).labels?.[0]?.querySelector('.dw-present-tile-name')?.textContent);
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.every((n) => /happy/iu.test(n ?? ''))).toBe(true);
    fireEvent.change(find, { target: { value: 'zzzz' } });
    expect(within(panel()).queryAllByRole('radio')).toHaveLength(0);
    expect(screen.getByText('Nothing here matches “zzzz”.')).toBeInTheDocument();
  });

  test('has no accessibility violations on the hand, a Move chosen to play', async () => {
    const { container } = form(vi.fn(), HAND, undefined, { wardrobe: CAPS, heldGear: true });
    spring('Hot Box');
    expect(await axeViolations(container)).toEqual([]);
  });

  test('has no accessibility violations on the wardrobe, a gear chosen, and on a full hand with its filter', async () => {
    const { container, unmount } = form(vi.fn(), HAND, undefined, { wardrobe: CAPS, heldGear: true });
    fireEvent.click(screen.getByRole('tab', { name: 'Your wardrobe (2)' }));
    fireEvent.click(tile('Baseball Cap'));
    expect(await axeViolations(container)).toEqual([]);
    unmount();
    const full = form(vi.fn(), instance.cards, undefined, { wardrobe: CAPS });
    fireEvent.click(tile('Whoops!'));
    expect(await axeViolations(full.container)).toEqual([]);
  });
});

test('after a failed wardrobe read is tried again, the part that takes focus holds what the read brought', async () => {
  let land!: (w: Wardrobe) => void;
  function Retrying() {
    const [wardrobe, setWardrobe] = useState<Wardrobe>('failed');
    land = setWardrobe;
    return <Host onGift={() => {}} wardrobe={wardrobe} onRetryWardrobe={() => setWardrobe('reading')} />;
  }
  renderInWorld(<Retrying />, { instance, cards: cardsUi });
  const again = screen.getByRole('button', { name: 'Try again' });
  again.focus();
  fireEvent.click(again);
  expect(screen.getByRole('tab', { name: /^Your hand/u })).toBeEnabled();
  act(() => land(CAPS));
  await waitFor(() => expect(document.activeElement).toHaveClass('kb-reading'));
  expect(document.activeElement).toHaveTextContent('Your wardrobe (2)');
});
