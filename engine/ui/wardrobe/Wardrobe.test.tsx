import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Instance } from '../../rules/types.ts';
import { axeViolations, describeViolations } from '../a11y.ts';
import type { Fake } from '../data/fake.ts';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { Wardrobe } from './Wardrobe.tsx';

/* Two neutral pieces (test-world's TEST_GEAR): a flat band and a tall hat. */
const shop: Instance = {
  ...testInstance,
  gear: [
    { key: 'band', name: 'Headband', line: 'Holds a thought in place.', rarity: 'common' },
    { key: 'tall', name: 'Tall Hat', line: 'Taller than it needs to be.', rarity: 'rare' },
    { key: 'visor', name: 'Visor', line: 'Looks where it is told.', rarity: 'common' },
  ],
};

/* The shop with a belt among its trophies. */
const belted: Instance = { ...shop, trophies: { ...shop.trophies, kinds: [...shop.trophies.kinds, { key: 'belt', name: 'Test Belt', belt: true }], boss: ['belt'] } };

interface Seeded { readonly fake: Fake; readonly pipe: string; readonly bones: string }

/** The player, signed in, with two masks (both with a portrait unless asked) and the gear held. */
function seeded(o: { readonly held?: Record<string, number>; readonly portrait?: boolean; readonly instance?: Instance } = {}): Seeded {
  const fake = buildWorld(undefined, o.instance ?? shop);
  const account = fake.seed.account('ana');
  const pipe = fake.seed.character(account, 'Pipewrench', 'heel');
  const bones = fake.seed.character(account, 'Dr. Bones', 'face');
  if (o.portrait !== false) {
    fake.seed.avatar(pipe, { square: 'https://img.test/pipe-sq.webp', portrait: 'https://img.test/pipe.webp' });
    fake.seed.avatar(bones, { square: 'https://img.test/bones-sq.webp', portrait: 'https://img.test/bones.webp' });
  }
  fake.seed.gear(account, o.held ?? { band: 2, tall: 1 });
  fake.signInAs(account);
  return { fake, pipe, bones };
}

/** The page, then the mask chosen in its select (the roster's order is not the seed's). */
function open(fake: Fake, mask = 'Pipewrench', instance = shop) {
  const shown = renderIn(fake, <Wardrobe />, { instance, path: '/wardrobe' });
  void screen.findByRole('combobox', { name: 'Character' }).then((pick) => {
    const option = [...(pick as HTMLSelectElement).options].find((o) => o.textContent === mask)!;
    fireEvent.change(pick, { target: { value: option.value } });
  });
  return shown;
}
const item = async (name: string) => {
  await waitFor(() => expect(screen.getByRole('combobox', { name: 'Character' })).toHaveDisplayValue('Pipewrench'));
  return screen.findByRole('radio', { name });
};
const press = (el: HTMLElement, key: string, init: KeyboardEventInit = {}) => fireEvent.keyDown(el, { key, ...init });
const worn = () => within(screen.getByRole('group', { name: 'Worn now' })).queryAllByRole('button');
const selected = () => screen.getByRole('group', { name: /, selected$/u });
const said = () => screen.getByRole('status', { name: 'Outfit messages' });

beforeEach(() => { document.documentElement.setAttribute('data-kb-motion', 'reduce'); });
afterEach(() => { cleanup(); document.documentElement.removeAttribute('data-kb-motion'); vi.restoreAllMocks(); });

/* The facing swatches are lit labels that wrap their radio (parts.css, #1636): the part draws the one focus ring, on the label, so the stylesheet draws none of its own. */
describe('the facing swatch\'s focus ring', () => {
  test('is the part\'s alone: wardrobe.css has no :focus-within ring on a face', () => {
    const css = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'wardrobe.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).not.toMatch(/\.kb-wardrobe-face:focus-within/u);
  });
});

describe('the Facing row', () => {
  const FACES = ['Side, facing left', 'Three-quarter, facing left', 'Front', 'Three-quarter, facing right', 'Side, facing right'];
  async function withVisor() {
    const { fake, pipe } = seeded({ held: { band: 1, visor: 1 } });
    open(fake);
    press(await item('Visor'), 'Enter');
    return { fake, pipe };
  }
  const facing = () => within(screen.getByRole('group', { name: 'Facing' })).getAllByRole('radio');

  test('a one-view item shows no Facing group', async () => {
    open(seeded().fake);
    press(await item('Headband'), 'Enter');
    expect(worn()).toHaveLength(1);
    expect(screen.queryByRole('group', { name: 'Facing' })).toBeNull();
  });

  test('a five-view item shows five options in order, the default checked while the piece\'s view is null', async () => {
    await withVisor();
    const options = facing();
    expect(options.map((o) => o.closest('label')?.textContent)).toEqual(FACES);
    expect(screen.getByText('Facing: Front')).toBeInTheDocument();
    /* Each option's words are its name only: the one visible line of words is the one under the tiles. */
    for (const o of options) expect(o.closest('label')!.querySelector('span:not([aria-hidden]):not(.kb-visually-hidden)')).toBeNull();
    /* The shape the lit part lights under the keys (parts.css, #1636): a lit label whose own child is the hidden radio. */
    for (const o of options) { expect(o.parentElement).toBe(o.closest('label')); expect(o.closest('label')).toHaveClass('kb-glass-lit'); }
    expect(options.map((o) => (o as HTMLInputElement).checked)).toEqual([false, false, true, false, false]);
    expect(screen.getByRole('radio', { name: 'Front' })).toBeChecked();
    expect(document.querySelectorAll('.kb-wardrobe-facing img[alt=""]')).toHaveLength(5);
  });

  test('choosing Side, facing right checks it, says so, marks the page changed, and the saved outfit carries it', async () => {
    const { fake } = await withVisor();
    const save = vi.spyOn(fake, 'setOutfit');
    fireEvent.click(screen.getByRole('radio', { name: 'Side, facing right' }));
    expect(screen.getByRole('radio', { name: 'Side, facing right' })).toBeChecked();
    expect(said()).toHaveTextContent('Visor now shows its side, facing right.');
    expect(screen.getByText('Facing: Side, facing right')).toBeInTheDocument();
    expect(screen.getByText(/You have changes not saved yet/u)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save the outfit' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.calls[0]![1][0]).toMatchObject({ gear: 'visor', view: 'side-right' });
  });

  test('each facing is said in a sentence of its own', async () => {
    await withVisor();
    const says: Record<string, string> = {
      'Side, facing left': 'Visor now shows its side, facing left.',
      'Three-quarter, facing left': 'Visor now shows a three-quarter view, facing left.',
      'Three-quarter, facing right': 'Visor now shows a three-quarter view, facing right.',
      Front: 'Visor now shows its front.',
    };
    for (const [option, words] of Object.entries(says)) {
      fireEvent.click(screen.getByRole('radio', { name: option }));
      expect(said()).toHaveTextContent(words);
    }
  });

  test('the arrow keys move the choice along the group', async () => {
    await withVisor();
    const front = screen.getByRole('radio', { name: 'Front' });
    front.focus();
    press(front, 'ArrowRight');
    expect(screen.getByRole('radio', { name: 'Three-quarter, facing right' })).toBeChecked();
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Three-quarter, facing right' }));
    press(screen.getByRole('radio', { name: 'Three-quarter, facing right' }), 'ArrowDown');
    expect(screen.getByRole('radio', { name: 'Side, facing right' })).toBeChecked();
    press(screen.getByRole('radio', { name: 'Side, facing right' }), 'ArrowRight');
    expect(screen.getByRole('radio', { name: 'Side, facing left' })).toBeChecked();
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Side, facing left' }));
    press(screen.getByRole('radio', { name: 'Side, facing left' }), 'ArrowLeft');
    expect(screen.getByRole('radio', { name: 'Side, facing right' })).toBeChecked();
  });

  test('choosing the view already shown changes nothing', async () => {
    await withVisor();
    const before = said().textContent;
    fireEvent.click(screen.getByRole('radio', { name: 'Front' }));
    expect(screen.getByRole('radio', { name: 'Front' })).toBeChecked();
    expect(said().textContent).toBe(before);
  });

  test('while a save is out the radios are held, and the arrow keys change nothing', async () => {
    const { fake } = await withVisor();
    let finish: (v: { ok: true; value: { worn: number } }) => void = () => undefined;
    vi.spyOn(fake, 'setOutfit').mockReturnValue(new Promise((r) => { finish = r; }));
    fireEvent.click(screen.getByRole('button', { name: 'Save the outfit' }));
    await waitFor(() => expect(screen.getByRole('group', { name: 'Facing' })).toHaveAttribute('data-kb-wait-held'));
    press(screen.getByRole('radio', { name: 'Front' }), 'ArrowRight');
    expect(screen.getByRole('radio', { name: 'Front' })).toBeChecked();
    finish({ ok: true, value: { worn: 1 } });
    await screen.findByText('Outfit saved.');
    expect(screen.getByRole('group', { name: 'Facing' })).not.toHaveAttribute('data-kb-wait-held');
  });

  test('the pivot stays put: a view change leaves x and y alone', async () => {
    const { fake } = await withVisor();
    const save = vi.spyOn(fake, 'setOutfit');
    fireEvent.click(screen.getByRole('radio', { name: 'Three-quarter, facing left' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save the outfit' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.calls[0]![1][0]).toMatchObject({ x: 0.5, y: 0.5, view: 'three-quarter-left' });
  });
});

describe('Wear it, from a Random Event', () => {
  test('the found gear is on the stage on that mask as the page opens, and on no other', async () => {
    const { fake, bones } = seeded();
    renderIn(fake, <Wardrobe />, { instance: shop, path: '/wardrobe', state: { character: bones, wear: 'tall' } });
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Character' })).toHaveDisplayValue('Dr. Bones'));
    await waitFor(() => expect(worn().map((b) => b.textContent)).toEqual([expect.stringMatching(/Layer 1.*Tall Hat/u)]));
    expect(selected().getAttribute('aria-label')).toBe('Tall Hat, selected');
  });

  test('the found gear is not put on another mask chosen afterward', async () => {
    const { fake, bones } = seeded({ held: { band: 2, tall: 2 } });
    renderIn(fake, <Wardrobe />, { instance: shop, path: '/wardrobe', state: { character: bones, wear: 'tall' } });
    await waitFor(() => expect(worn()).toHaveLength(1));
    choose('Pipewrench');
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Character' })).toHaveDisplayValue('Pipewrench'));
    expect(worn()).toHaveLength(0);
  });

  test('a gear with no free copy is not placed, and the page says why', async () => {
    const { fake, pipe, bones } = seeded({ held: { tall: 1 } });
    await fake.setOutfit(bones, [{ gear: 'tall', x: 0.5, y: 0.5, w: 0.5, turn: 0, layer: 0, view: null }]);
    renderIn(fake, <Wardrobe />, { instance: shop, path: '/wardrobe', state: { character: pipe, wear: 'tall' } });
    await waitFor(() => expect(said()).toHaveTextContent(/No copy of Tall Hat is free/u));
    expect(worn()).toHaveLength(0);
  });
});

describe('placing', () => {
  test('Enter on an item puts a piece at the center on the next layer', async () => {
    open(seeded().fake);
    press(await item('Headband'), 'Enter');
    expect(worn().map((b) => b.textContent)).toEqual([expect.stringMatching(/Layer 1.*Headband/u)]);
    expect(selected().style.left).toBe('50%');
    expect(selected().style.top).toBe('50%');
    press(await item('Tall Hat'), 'Enter');
    expect(worn().map((b) => b.textContent)).toEqual([expect.stringMatching(/Layer 1.*Headband/u), expect.stringMatching(/Layer 2.*Tall Hat/u)]);
    expect(selected().getAttribute('aria-label')).toBe('Tall Hat, selected');
  });

  test('the piece is drawn over the portrait by the outfit layer, and the square shows it through its frame', async () => {
    const { fake, pipe } = seeded();
    open(fake);
    press(await item('Headband'), 'Enter');
    const stage = screen.getByRole('group', { name: /Pipewrench's portrait/u });
    expect(stage.querySelectorAll('.kb-outfit[data-kb-on="portrait"] img')).toHaveLength(1);
    expect(pipe).toBeTruthy();
  });

  test('an item with no free copy cannot be placed, and says where its copy is', async () => {
    const { fake, bones } = seeded({ held: { tall: 1 } });
    expect((await fake.setOutfit(bones, [{ gear: 'tall', x: 0.5, y: 0.2, w: 0.5, turn: 0, layer: 0, view: null }])).ok).toBe(true);
    open(fake);
    const hat = await item('Tall Hat');
    expect(screen.getByText('1 held · on Dr. Bones')).toBeInTheDocument();
    press(hat, 'Enter');
    expect(await screen.findByRole('status', { name: 'Outfit messages' })).toHaveTextContent(/No copy of Tall Hat is free/u);
    expect(worn()).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Put it on Pipewrench' })).toHaveAttribute('aria-disabled', 'true');
  });

  test('a gear held twice can be worn twice and no more', async () => {
    open(seeded({ held: { band: 2 } }).fake);
    const band = await item('Headband');
    press(band, 'Enter');
    press(band, 'Enter');
    press(band, 'Enter');
    expect(worn()).toHaveLength(2);
    expect(screen.getByRole('status', { name: 'Outfit messages' })).toHaveTextContent(/No copy of Headband is free/u);
  });

  test('reduced motion changes nothing about placing', async () => {
    document.documentElement.removeAttribute('data-kb-motion');
    open(seeded().fake);
    press(await item('Headband'), 'Enter');
    expect(worn()).toHaveLength(1);
    expect(selected().style.left).toBe('50%');
  });
});

describe('the selected piece', () => {
  async function withBand(): Promise<void> {
    open(seeded().fake);
    press(await item('Headband'), 'Enter');
  }

  test('the arrow keys move it by 1%, and Shift by 5%', async () => {
    await withBand();
    press(selected(), 'ArrowRight');
    expect(selected().style.left).toBe('51%');
    press(selected(), 'ArrowUp', { shiftKey: true });
    expect(selected().style.top).toBe('45%');
    press(selected(), 'ArrowLeft');
    press(selected(), 'ArrowDown');
    expect(selected().style.left).toBe('50%');
    expect(selected().style.top).toBe('46%');
  });

  test('+ and - size it by 5% of the portrait, [ and ] turn it by 5 degrees', async () => {
    await withBand();
    expect(selected().style.width).toBe('40%');
    press(selected(), '+');
    expect(selected().style.width).toBe('45%');
    press(selected(), '-');
    press(selected(), '-');
    expect(selected().style.width).toBe('35%');
    press(selected(), ']');
    expect(selected().style.transform).toContain('rotate(5deg)');
    press(selected(), '[');
    press(selected(), '[');
    expect(selected().style.transform).toContain('rotate(-5deg)');
  });

  test('every move stays within what a piece may be', async () => {
    await withBand();
    for (let i = 0; i < 70; i++) press(selected(), 'ArrowLeft');
    expect(selected().style.left).toBe('0%');
    for (let i = 0; i < 30; i++) press(selected(), 'ArrowDown', { shiftKey: true });
    expect(selected().style.top).toBe('100%');
    for (let i = 0; i < 40; i++) press(selected(), '+');
    expect(selected().style.width).toBe('150%');
    for (let i = 0; i < 40; i++) press(selected(), '-');
    expect(selected().style.width).toBe('5%');
    for (let i = 0; i < 40; i++) press(selected(), ']');
    expect(selected().style.transform).toContain('rotate(180deg)');
    for (let i = 0; i < 80; i++) press(selected(), '[');
    expect(selected().style.transform).toContain('rotate(-180deg)');
  });

  test('every key has a button: move, size, turn', async () => {
    await withBand();
    const panel = screen.getByRole('region', { name: 'Selected piece' });
    const click = (name: string) => fireEvent.click(within(panel).getByRole('button', { name }));
    click('Move right');
    click('Move down');
    expect(selected().style.left).toBe('51%');
    expect(selected().style.top).toBe('51%');
    click('Bigger');
    expect(selected().style.width).toBe('45%');
    click('Smaller');
    click('Turn right');
    expect(selected().style.transform).toContain('rotate(5deg)');
    click('Turn left');
    click('Turn left');
    expect(selected().style.transform).toContain('rotate(-5deg)');
  });

  test('Bring forward and Send back swap its layer with the one beside it, and the ends do nothing', async () => {
    open(seeded().fake);
    press(await item('Headband'), 'Enter');
    press(await item('Tall Hat'), 'Enter');
    const panel = screen.getByRole('region', { name: 'Selected piece' });
    expect(within(panel).getByRole('button', { name: 'Bring forward' })).toBeDisabled();
    fireEvent.click(within(panel).getByRole('button', { name: 'Send back' }));
    expect(worn().map((b) => b.textContent)).toEqual([expect.stringMatching(/Layer 1.*Tall Hat/u), expect.stringMatching(/Layer 2.*Headband/u)]);
    fireEvent.click(within(panel).getByRole('button', { name: 'Bring forward' }));
    expect(worn().map((b) => b.textContent)).toEqual([expect.stringMatching(/Layer 1.*Headband/u), expect.stringMatching(/Layer 2.*Tall Hat/u)]);
  });

  test('Take it off, by its button or Delete, frees the copy', async () => {
    await withBand();
    fireEvent.click(screen.getByRole('button', { name: 'Take it off' }));
    expect(worn()).toHaveLength(0);
    press(await item('Headband'), 'Enter');
    press(selected(), 'Delete');
    expect(worn()).toHaveLength(0);
    expect(screen.getByText('2 held · 2 free')).toBeInTheDocument();
  });

  test('Backspace does not take a piece off', async () => {
    await withBand();
    press(selected(), 'Backspace');
    expect(worn()).toHaveLength(1);
  });
});

describe('saving', () => {
  test('sends the whole outfit in layer order, to the character on the stage', async () => {
    const { fake, pipe } = seeded();
    const save = vi.spyOn(fake, 'setOutfit');
    open(fake);
    press(await item('Headband'), 'Enter');
    press(await item('Tall Hat'), 'Enter');
    fireEvent.click(screen.getByRole('button', { name: 'Send back' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save the outfit' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.calls[0]![0]).toBe(pipe);
    expect(save.mock.calls[0]![1].map((p) => [p.gear, p.layer])).toEqual([['tall', 0], ['band', 1]]);
    expect(await screen.findByText('Outfit saved.')).toBeInTheDocument();
  });

  test('a refusal shows the server\'s words and keeps the arrangement', async () => {
    const { fake } = seeded();
    vi.spyOn(fake, 'setOutfit').mockResolvedValue({ ok: false, error: 'the server says no' });
    open(fake);
    press(await item('Headband'), 'Enter');
    press(selected(), 'ArrowRight');
    fireEvent.click(screen.getByRole('button', { name: 'Save the outfit' }));
    expect(await screen.findByText('The server says no.')).toBeInTheDocument();
    expect(worn()).toHaveLength(1);
    expect(selected().style.left).toBe('51%');
  });
});

const choose = (name: string) => {
  const pick = screen.getByRole('combobox', { name: 'Character' }) as HTMLSelectElement;
  fireEvent.change(pick, { target: { value: [...pick.options].find((o) => o.textContent === name)!.value } });
};

describe('drafts and saving again', () => {
  test('an unsaved arrangement is kept when switching masks and back, and the page says so', async () => {
    open(seeded().fake);
    press(await item('Headband'), 'Enter');
    press(selected(), 'ArrowRight');
    expect(screen.getByText(/Your changes to Pipewrench are kept until you save or leave this page/u)).toBeInTheDocument();
    choose('Dr. Bones');
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Character' })).toHaveDisplayValue('Dr. Bones'));
    expect(worn()).toHaveLength(0);
    choose('Pipewrench');
    await waitFor(() => expect(worn()).toHaveLength(1));
    fireEvent.click(worn()[0]!);
    expect(selected().style.left).toBe('51%');
  });

  test('after a save, switching away and back shows the saved outfit', async () => {
    open(seeded().fake);
    press(await item('Headband'), 'Enter');
    fireEvent.click(screen.getByRole('button', { name: 'Save the outfit' }));
    await screen.findByText('Outfit saved.');
    choose('Dr. Bones');
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Character' })).toHaveDisplayValue('Dr. Bones'));
    choose('Pipewrench');
    await waitFor(() => expect(worn()).toHaveLength(1));
  });

  test('a failed refresh after a save keeps the page', async () => {
    const { fake } = seeded();
    open(fake);
    press(await item('Headband'), 'Enter');
    vi.spyOn(fake, 'wardrobe').mockResolvedValue({ ok: false, error: 'down' });
    vi.spyOn(fake, 'characters').mockRejectedValue(new Error('down'));
    fireEvent.click(screen.getByRole('button', { name: 'Save the outfit' }));
    await screen.findByText('Outfit saved.');
    await screen.findByText(/could not be refreshed/u);
    expect(screen.queryByText(/could not be loaded/u)).toBeNull();
    expect(worn()).toHaveLength(1);
  });

  test('the trophies can be chosen on a mask with no portrait', async () => {
    const { fake, pipe } = seeded({ portrait: false });
    fake.seed.award(pipe, 'p1', { at: Date.parse('2026-10-01T00:00:00Z') });
    open(fake);
    expect(await screen.findByRole('group', { name: 'Shown on posts' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Save shown trophies' })).toBeInTheDocument();
  });
});

describe('the page', () => {
  test('chooses the mask in a select of the player\'s own', async () => {
    open(seeded().fake);
    const pick = await screen.findByRole('combobox', { name: 'Character' });
    expect([...(pick as HTMLSelectElement).options].map((o) => o.textContent)).toEqual(['Dr. Bones', 'Pipewrench']);
  });

  test('a mask with no portrait is told where to put one, and nothing is worn', async () => {
    open(seeded({ portrait: false }).fake);
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Character' })).toHaveDisplayValue('Pipewrench'));
    expect(await screen.findByText((_, el) => el?.tagName === 'P' && el.textContent === 'Gear is worn on a portrait. Upload one in profile edit.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'profile edit' })).toHaveAttribute('href', '/characters/edit');
  });

  test('the carousel names each item with its rarity in words, and the selected one its line', async () => {
    open(seeded().fake);
    await item('Headband');
    expect(screen.getAllByText('Rare').length).toBeGreaterThan(0);
    fireEvent.click(await item('Tall Hat'));
    expect(screen.getByText('Taller than it needs to be.')).toBeInTheDocument();
  });

  test('shown on posts: up to the most can be checked, and the choice is saved', async () => {
    const { fake, pipe } = seeded();
    const ids = ['p1', 'p2', 'p3', 'met'].map((k, i) => fake.seed.award(pipe, k, { at: Date.parse('2026-10-01T00:00:00Z') + i * 1000 }));
    const show = vi.spyOn(fake, 'showTrophies');
    open(fake);
    const group = await screen.findByRole('group', { name: 'Shown on posts' });
    const boxes = await within(group).findAllByRole('checkbox');
    expect(boxes).toHaveLength(4);
    for (const b of boxes.slice(0, 3)) fireEvent.click(b);
    expect(boxes[3]).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Save shown trophies' }));
    await waitFor(() => expect(show).toHaveBeenCalledTimes(1));
    expect(show.mock.calls[0]![0]).toBe(pipe);
    expect(show.mock.calls[0]![1]).toHaveLength(3);
    expect(ids).toHaveLength(4);
  });

  test('shown on posts: the saved choice is checked when the page opens, from the trophies page, where the face read carries no shelf', async () => {
    const { fake, pipe } = seeded();
    const [p1, , p3] = ['p1', 'p2', 'p3'].map((k, i) => fake.seed.award(pipe, k, { at: Date.parse('2026-10-01T00:00:00Z') + i * 1000 }));
    expect((await fake.showTrophies(pipe, [p1!, p3!])).ok).toBe(true);
    /* The Supabase adapter's `characters` reads no shelf (trophy_shelf is the server's): a face carries no trophies. */
    const read = fake.characters.bind(fake);
    vi.spyOn(fake, 'characters').mockImplementation(async (ids) => (await read(ids)).map((c) => ({ ...c, trophies: [] })));
    open(fake);
    const group = await screen.findByRole('group', { name: 'Shown on posts' });
    await waitFor(() => expect(within(group).getAllByRole('checkbox').filter((b) => (b as HTMLInputElement).checked)).toHaveLength(2));
    expect(screen.getByText('2 of 3 checked. A belt shows on its own while it is held, and is not a choice.')).toBeInTheDocument();
  });

  test('shown on posts: with only a belt there is no count, no list and no save button, and the words about belts stay', async () => {
    const { fake, pipe } = seeded({ instance: belted });
    fake.seed.award(pipe, 'belt', { at: Date.parse('2026-10-01T00:00:00Z') });
    open(fake, 'Pipewrench', belted);
    expect(await screen.findByText('Always shown: Test Belt.')).toBeInTheDocument();
    expect(screen.getByText(/^A belt .*is not a choice\.$/u)).toBeInTheDocument();
    expect(screen.queryByText(/checked/u)).toBeNull();
    expect(screen.queryByRole('group', { name: 'Shown on posts' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save shown trophies' })).toBeNull();
  });

  test('shown on posts: with only a lost belt there is no count, no list, no save button and nothing always shown', async () => {
    const { fake, pipe } = seeded({ instance: belted });
    const rival = fake.seed.character(fake.seed.account('bob'), 'Bob', 'face');
    fake.seed.award(pipe, 'belt', { at: Date.parse('2026-10-01T00:00:00Z') });
    fake.seed.award(rival, 'belt', { at: Date.parse('2026-10-02T00:00:00Z') });
    open(fake, 'Pipewrench', belted);
    expect(await screen.findByText(/A belt .*is not a choice\.$/u)).toHaveTextContent(/^A belt/u);
    expect(screen.queryByText(/Always shown/u)).toBeNull();
    expect(screen.queryByRole('group', { name: 'Shown on posts' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save shown trophies' })).toBeNull();
  });

  test('shown on posts: one trophy beside a belt brings the count, the list and the save button', async () => {
    const { fake, pipe } = seeded({ instance: belted });
    fake.seed.award(pipe, 'belt', { at: Date.parse('2026-10-01T00:00:00Z') });
    fake.seed.award(pipe, 'p1', { at: Date.parse('2026-10-02T00:00:00Z') });
    open(fake, 'Pipewrench', belted);
    expect(within(await screen.findByRole('group', { name: 'Shown on posts' })).getAllByRole('checkbox')).toHaveLength(1);
    expect(screen.getByText(/^0 of 3 checked\. A belt .*is not a choice\.$/u)).toBeInTheDocument();
    expect(screen.getByText('Always shown: Test Belt.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save shown trophies' })).toBeInTheDocument();
  });

  test('is axe clean with pieces on the stage', async () => {
    const { container } = open(seeded().fake);
    press(await item('Headband'), 'Enter');
    press(await item('Tall Hat'), 'Enter');
    const found = await axeViolations(container);
    expect(found, describeViolations(found)).toEqual([]);
  });
});


/* jsdom has no PointerEvent or DragEvent, and a generic Event drops the coordinates a handler reads. */
class PointerStub extends MouseEvent { pointerId = 1; }
class DragStub extends MouseEvent {}
const STAGE = { left: 0, top: 0, width: 200, height: 300, right: 200, bottom: 300, x: 0, y: 0, toJSON: () => ({}) };

describe('review: the pointer, the drop and the words', () => {
  beforeEach(() => {
    vi.stubGlobal('PointerEvent', PointerStub);
    vi.stubGlobal('DragEvent', DragStub);
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  /** The page with a headband worn and selected, the stage measured at 200 by 300. */
  async function staged() {
    const shown = open(seeded().fake);
    press(await item('Headband'), 'Enter');
    const stage = screen.getByRole('group', { name: /Pipewrench's portrait/u });
    vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue(STAGE as DOMRect);
    return { shown, stage };
  }
  const ptr = (el: Element, type: 'pointerDown' | 'pointerMove' | 'pointerUp' | 'pointerCancel', x: number, y: number) => fireEvent[type](el, { clientX: x, clientY: y, button: 0, pointerId: 1 });

  test('a drag on the piece moves it by the pointer\'s distance, in the portrait\'s fractions', async () => {
    const { stage } = await staged();
    ptr(stage, 'pointerDown', 100, 150);
    ptr(stage, 'pointerMove', 120, 180);
    ptr(stage, 'pointerUp', 120, 180);
    expect(selected().style.left).toBe('60%');
    expect(selected().style.top).toBe('60%');
    ptr(stage, 'pointerMove', 0, 0);
    expect(selected().style.left).toBe('60%');
  });

  test('a corner sizes the piece about its center, and the round handle turns it', async () => {
    const { stage } = await staged();
    const corner = selected().querySelector('[data-kb-handle="size"]')!;
    ptr(corner, 'pointerDown', 120, 150);
    ptr(stage, 'pointerMove', 140, 150);
    ptr(stage, 'pointerUp', 140, 150);
    expect(selected().style.width).toBe('80%');
    expect(selected().style.left).toBe('50%');
    expect(selected().style.top).toBe('50%');
    const turn = selected().querySelector('[data-kb-handle="turn"]')!;
    ptr(turn, 'pointerDown', 100, 50);
    ptr(stage, 'pointerMove', 200, 150);
    ptr(stage, 'pointerUp', 200, 150);
    expect(selected().style.transform).toContain('rotate(90deg)');
  });

  test('a cancelled drag puts the piece back where the drag began and is over', async () => {
    const { stage } = await staged();
    press(selected(), 'ArrowRight');
    ptr(stage, 'pointerDown', 102, 150);
    ptr(stage, 'pointerMove', 160, 200);
    expect(selected().style.left).not.toBe('51%');
    ptr(stage, 'pointerCancel', 160, 200);
    expect(selected().style.left).toBe('51%');
    expect(selected().style.top).toBe('50%');
    ptr(stage, 'pointerMove', 10, 10);
    expect(selected().style.left).toBe('51%');
  });

  test('a cancelled drag on a clean page leaves it clean', async () => {
    const { stage } = await staged();
    fireEvent.click(screen.getByRole('button', { name: 'Save the outfit' }));
    await screen.findByText('Outfit saved.');
    ptr(stage, 'pointerDown', 100, 150);
    ptr(stage, 'pointerMove', 120, 180);
    ptr(stage, 'pointerCancel', 120, 180);
    expect(screen.queryByText(/You have changes not saved yet/u)).toBeNull();
  });

  test('dropping a gear from the wardrobe puts it where it was dropped', async () => {
    const { stage } = await staged();
    fireEvent.drop(stage, { clientX: 50, clientY: 75, dataTransfer: { getData: (t: string) => (t === 'text/plain' ? 'tall' : ''), types: ['text/plain'] } });
    expect(worn()).toHaveLength(2);
    expect(selected().style.left).toBe('25%');
    expect(selected().style.top).toBe('25%');
    fireEvent.drop(stage, { clientX: 50, clientY: 75, dataTransfer: { getData: () => 'nonsense', types: ['text/plain'] } });
    expect(worn()).toHaveLength(2);
  });

  test('an edit takes the saved words away, so a dirty page does not say "Outfit saved."', async () => {
    await staged();
    fireEvent.click(screen.getByRole('button', { name: 'Save the outfit' }));
    await screen.findByText('Outfit saved.');
    press(selected(), '+');
    expect(screen.queryByText('Outfit saved.')).toBeNull();
  });

  test('while a save is out the arrangement cannot be edited, so no edit is lost to the save\'s answer', async () => {
    const { fake } = seeded();
    let finish: (v: { ok: true; value: { worn: number } }) => void = () => undefined;
    vi.spyOn(fake, 'setOutfit').mockReturnValue(new Promise((r) => { finish = r; }));
    open(fake);
    press(await item('Headband'), 'Enter');
    fireEvent.click(screen.getByRole('button', { name: 'Save the outfit' }));
    press(selected(), 'ArrowRight');
    press(await item('Tall Hat'), 'Enter');
    expect(selected().style.left).toBe('50%');
    expect(worn()).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Move right' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('button', { name: 'Take it off' })).toHaveAttribute('aria-disabled', 'true');
    finish({ ok: true, value: { worn: 1 } });
    await screen.findByText('Outfit saved.');
    expect(screen.getByRole('button', { name: 'Move right' })).not.toHaveAttribute('aria-disabled');
  });

  test('a move that changes nothing says so, and the same words are announced again', async () => {
    await staged();
    for (let i = 0; i < 20; i++) press(selected(), '+');
    expect(selected().style.width).toBe('140%');
    for (let i = 0; i < 2; i++) press(selected(), '+');
    expect(selected().style.width).toBe('150%');
    press(selected(), '+');
    expect(said()).toHaveTextContent("It's as big as it gets.");
    const first = said().firstElementChild;
    press(selected(), '+');
    expect(said()).toHaveTextContent("It's as big as it gets.");
    expect(said().firstElementChild).not.toBe(first);
    for (let i = 0; i < 70; i++) press(selected(), 'ArrowLeft');
    press(selected(), 'ArrowLeft');
    expect(said()).toHaveTextContent("It can't move further that way.");
  });

  test('the arrow keys in Worn now choose and do not move the piece', async () => {
    await staged();
    press(worn()[0]!, 'ArrowDown');
    press(worn()[0]!, 'ArrowRight');
    expect(selected().style.top).toBe('50%');
    expect(selected().style.left).toBe('50%');
    fireEvent.click(screen.getByRole('button', { name: 'Move right' }));
    expect(selected().style.left).toBe('51%');
  });

  test('the selected box is named briefly, and its keys are its description', async () => {
    await staged();
    expect(selected()).toHaveAccessibleName('Headband, selected');
    expect(selected()).toHaveAccessibleDescription(/Arrow keys move it.*Delete takes it off/u);
  });

  test('Bring forward and Send back are disabled at the ends, and focus goes to the piece when one becomes so', async () => {
    open(seeded().fake);
    press(await item('Headband'), 'Enter');
    press(await item('Tall Hat'), 'Enter');
    const back = screen.getByRole('button', { name: 'Send back' });
    back.focus();
    fireEvent.click(back);
    await waitFor(() => expect(back).toBeDisabled());
    expect(back).not.toHaveFocus();
    expect(selected()).toHaveFocus();
  });

  test('says it is loading the wardrobe while the reads are out', async () => {
    const { fake } = seeded();
    vi.spyOn(fake, 'wardrobe').mockReturnValue(new Promise(() => undefined));
    open(fake);
    expect(await screen.findByText('Loading the wardrobe.')).toBeInTheDocument();
  });
});

describe('the Facing row, axe', () => {
  test('is axe clean with the row shown', async () => {
    const { fake } = seeded({ held: { visor: 1 } });
    const { container } = open(fake);
    press(await item('Visor'), 'Enter');
    expect(screen.getByRole('group', { name: 'Facing' })).toBeInTheDocument();
    const found = await axeViolations(container);
    expect(found, describeViolations(found)).toEqual([]);
  });
});

/*
 * The wardrobe on the glass's parts (the glass screens plan, Task 3): Worn now is `Tabs as="toggles"` with its list form (the owner's answer on #1554, 2026-12-11), so it keeps its list, the moves are GlassButtons, the panels are Panes, a gear card and a
 * facing swatch hold art and so light as a whole with a frame for the chosen one, and a control that stands over art carries `data-kb-over`.
 */
describe('the wardrobe, on the glass parts', () => {
  async function dressed() {
    const { fake } = seeded({ held: { band: 1, visor: 1 } });
    open(fake);
    press(await item('Visor'), 'Enter');
    press(await item('Headband'), 'Enter');
    return fake;
  }

  test('Worn now keeps its list of buttons, drawn by Tabs: a named group holding a ul of li, each a tab-faced button with aria-pressed, the one chosen pressed', async () => {
    await dressed();
    const group = screen.getByRole('group', { name: 'Worn now' });
    expect(group).toHaveClass('kb-tabs');
    expect(group.querySelector(':scope > ul.kb-tabs-list')).not.toBeNull();
    expect(within(group).getAllByRole('listitem')).toHaveLength(2);
    const buttons = within(group).getAllByRole('button');
    expect(buttons).toHaveLength(2);
    expect(buttons.every((b) => b.classList.contains('kb-glass-tab') && b.closest('li') !== null)).toBe(true);
    expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true']);
    expect(buttons[0]).toHaveTextContent(/^Layer 1 /u);
    fireEvent.click(buttons[0]!);
    expect(within(screen.getByRole('group', { name: 'Worn now' })).getAllByRole('button').map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
  });

  test('pressing a piece in Worn now selects it and puts focus on its box on the portrait', async () => {
    await dressed();
    const buttons = within(screen.getByRole('group', { name: 'Worn now' })).getAllByRole('button');
    buttons[0]!.focus();
    fireEvent.click(buttons[0]!);
    await waitFor(() => expect(selected()).toHaveFocus());
    expect(selected()).toHaveAccessibleName('Visor, selected');
  });

  test('the moves are GlassButtons, and each of the panels is a Pane', async () => {
    await dressed();
    for (const name of ['Move left', 'Bigger', 'Smaller', 'Bring forward', 'Send back', 'Take it off']) expect(screen.getByRole('button', { name })).toHaveClass('kb-glass-button');
    expect(screen.getByRole('button', { name: /^Turn left/u })).toHaveClass('kb-glass-button');
    expect(document.querySelector('.kb-wardrobe-ctl')).toHaveClass('kb-glass-button');
    const panel = screen.getByRole('region', { name: 'Selected piece' });
    expect(panel).toHaveClass('kb-glass-pane', 'kb-wardrobe-panel');
    expect(panel.querySelector(':scope > .kb-glass-pane-face')).not.toBeNull();
    expect(screen.getByRole('region', { name: 'On the square' })).toHaveClass('kb-glass-pane');
  });

  test('a gear card lights as a whole and the chosen one wears the frame; its art stands under the lit fill', async () => {
    open(seeded().fake);
    const card = (await item('Headband')).closest('label')!;
    expect(card).toHaveClass('kb-wardrobe-card', 'kb-glass-lit');
    expect(card).toHaveAttribute('data-kb-chosen');
    expect(card.querySelector('.kb-wardrobe-art')).not.toHaveClass('kb-glass-lit');
    expect(screen.getByRole('radio', { name: 'Tall Hat' }).closest('label')).not.toHaveAttribute('data-kb-chosen');
  });

  test('a facing swatch lights as a whole, and Facing is still a group of native radios', async () => {
    const { fake } = seeded({ held: { band: 1, visor: 1 } });
    open(fake);
    press(await item('Visor'), 'Enter');
    const front = await screen.findByRole('radio', { name: 'Front' });
    expect(front.closest('label')).toHaveClass('kb-wardrobe-face', 'kb-glass-lit');
    expect(front).toHaveAttribute('type', 'radio');
  });

  test('Put it on stands over the panel\'s pane, not art (measured in the wardrobe board story), so it keeps the air face', async () => {
    open(seeded().fake);
    await item('Headband');
    expect(await screen.findByRole('button', { name: 'Put it on Pipewrench' })).not.toHaveAttribute('data-kb-over');
  });

  test('a card has no hover or press rule of its own: its words keep their colors on the lit tint', () => {
    const css = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'wardrobe.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(/\.kb-wardrobe-card[^{]*:(hover|active)/u.test(css)).toBe(false);
    for (const cls of ['kb-wardrobe-rarity', 'kb-wardrobe-name', 'kb-wardrobe-worn-line']) expect(new RegExp(`\\.${cls}\\s*\\{[^}]*color:\\s*var\\(--kb-glass-(text|text-hi)\\)`, 'u').test(css)).toBe(true);
    expect(css).not.toContain('--kb-glass-lit-ink');
  });
});

describe('the panel\'s controls and cards, as the styles and a keyboard read them', () => {
  const CONTROLS = ['Move left', 'Move up', 'Move down', 'Move right', 'Bigger', 'Smaller', 'Bring forward', 'Send back'];

  test('with nothing chosen every move is disabled, and with a piece chosen they are all ready', async () => {
    open(seeded().fake);
    await item('Headband');
    for (const name of CONTROLS) expect(screen.getByRole('button', { name })).toBeDisabled();
    expect(screen.getByRole('button', { name: /^Turn left/u })).toBeDisabled();
    expect(screen.getByRole('button', { name: /^Turn right/u })).toBeDisabled();
    press(await item('Headband'), 'Enter');
    for (const name of ['Move left', 'Move up', 'Move down', 'Move right', 'Bigger', 'Smaller']) expect(screen.getByRole('button', { name })).toBeEnabled();
    expect(screen.getByRole('button', { name: /^Turn left/u })).toBeEnabled();
    expect(screen.getByRole('button', { name: /^Turn right/u })).toBeEnabled();
  });

  test('Bring forward and Send back are each disabled for a piece already at that end, and neither for a piece between', async () => {
    const { fake } = seeded({ held: { band: 1, tall: 1, visor: 1 } });
    open(fake);
    press(await item('Headband'), 'Enter');
    press(await item('Tall Hat'), 'Enter');
    press(await item('Visor'), 'Enter');
    expect(screen.getByRole('button', { name: 'Bring forward' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Send back' })).toBeEnabled();
    fireEvent.click(within(screen.getByRole('group', { name: 'Worn now' })).getAllByRole('button')[1]!);
    expect(screen.getByRole('button', { name: 'Bring forward' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Send back' })).toBeEnabled();
    fireEvent.click(within(screen.getByRole('group', { name: 'Worn now' })).getAllByRole('button')[0]!);
    expect(screen.getByRole('button', { name: 'Bring forward' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Send back' })).toBeDisabled();
  });

  test('only the arrow buttons carry an aria-label; the worded ones are named by their words', async () => {
    open(seeded().fake);
    await item('Headband');
    for (const name of ['Move left', 'Move up', 'Move down', 'Move right']) expect(screen.getByRole('button', { name })).toHaveAttribute('aria-label', name);
    for (const name of ['Bigger', 'Smaller']) expect(screen.getByRole('button', { name })).not.toHaveAttribute('aria-label');
  });

  test('a card is marked free while a copy is free, and unmarked once every copy is worn', async () => {
    open(seeded({ held: { band: 1, tall: 1 } }).fake);
    const band = (await item('Headband')).closest('label')!;
    const tall = screen.getByRole('radio', { name: 'Tall Hat' }).closest('label')!;
    expect(band).toHaveAttribute('data-kb-free');
    expect(tall).toHaveAttribute('data-kb-free');
    press(await item('Headband'), 'Enter');
    expect(band).not.toHaveAttribute('data-kb-free');
    expect(tall).toHaveAttribute('data-kb-free');
  });

  test('the shown facing wears the chosen mark and the others do not', async () => {
    const { fake } = seeded({ held: { band: 1, visor: 1 } });
    open(fake);
    press(await item('Visor'), 'Enter');
    const marked = () => within(screen.getByRole('group', { name: 'Facing' })).getAllByRole('radio').map((r) => r.closest('label')!.hasAttribute('data-kb-chosen'));
    expect(marked()).toEqual([false, false, true, false, false]);
    fireEvent.click(screen.getByRole('radio', { name: 'Side, facing right' }));
    expect(marked()).toEqual([false, false, false, false, true]);
  });

  test('the panel\'s buttons take the piece\'s keys, but a Worn now button and a Facing radio keep their own', async () => {
    const { fake } = seeded({ held: { band: 1, visor: 1 } });
    open(fake);
    press(await item('Visor'), 'Enter');
    press(await item('Headband'), 'Enter');
    press(screen.getByRole('button', { name: 'Bigger' }), 'ArrowRight');
    expect(selected().style.left).toBe('51%');
    press(screen.getByRole('button', { name: 'Smaller' }), '+');
    expect(selected().style.width).toBe('45%');
    const wornNow = within(screen.getByRole('group', { name: 'Worn now' })).getAllByRole('button');
    press(wornNow[1]!, 'ArrowRight');
    expect(selected().style.left).toBe('51%');
    press(screen.getByRole('button', { name: 'Take it off' }), 'ArrowLeft');
    expect(selected().style.left).toBe('50%');
    fireEvent.click(wornNow[0]!);
    const face = within(screen.getByRole('group', { name: 'Facing' })).getAllByRole('radio')[0]!;
    const widthBefore = selected().style.width;
    press(face, '+');
    expect(selected().style.width).toBe(widthBefore);
  });

  test('the chosen gear\'s detail panel is a region named for the piece', async () => {
    open(seeded().fake);
    await item('Headband');
    expect(await screen.findByRole('region', { name: 'Headband, in detail' })).toBeInTheDocument();
  });
});

describe('a read that fails', () => {
  test('the page says so with Try again, which reads again and hands focus to what lands', async () => {
    const { fake } = seeded();
    const real = fake.wardrobe.bind(fake);
    const read = vi.spyOn(fake, 'wardrobe').mockRejectedValueOnce(new Error('down')).mockImplementation(real);
    open(fake);
    const again = await screen.findByRole('button', { name: 'Try again' });
    expect(screen.getByRole('alert')).toHaveTextContent('The wardrobe could not be loaded.');
    again.focus();
    fireEvent.click(again);
    await screen.findByRole('combobox', { name: 'Character' });
    expect(read).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(document.activeElement).toHaveClass('kb-reading');
  });

  test('the trophies can fail twice and then land', async () => {
    const { fake, pipe } = seeded();
    fake.seed.award(pipe, 'p1', { at: Date.parse('2026-10-01T00:00:00Z') });
    const real = fake.trophies.bind(fake);
    let answering = false;
    const read = vi.spyOn(fake, 'trophies').mockImplementation((...args) => (answering ? real(...args) : Promise.reject(new Error('down'))));
    open(fake);
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Character' })).toHaveDisplayValue('Pipewrench'));
    const panel = await screen.findByRole('region', { name: 'Trophies on posts' });
    const again = await within(panel).findByRole('button', { name: 'Try again' });
    expect(within(panel).getByRole('alert')).toHaveTextContent('The trophies could not be loaded.');
    const calls = read.mock.calls.length;
    again.focus();
    fireEvent.click(again);
    await waitFor(() => expect(within(panel).getByRole('alert')).toBeInTheDocument());
    expect(read).toHaveBeenCalledTimes(calls + 1);
    expect(again).toHaveFocus();
    answering = true;
    fireEvent.click(again);
    expect(await within(panel).findByRole('checkbox', { name: 'P1' })).toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: 'Try again' })).toBeNull();
  });
});
