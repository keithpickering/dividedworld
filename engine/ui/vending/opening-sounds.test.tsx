/**
 * What a pack's reveal sounds (issue #3071), through the real `useCue` path and Motion's own clock: each cue on the beat it belongs to, one sound for one
 * press, nothing for a beat an input skipped or that Off does not draw, and nothing of a card before its face is toward the reader.
 */
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { StrictMode, useState } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { CardRules } from '../../rules/cards.ts';
import { facesOf, unknownFace, type CardFace } from '../cards/faces.ts';
import { Hand } from '../cards/Hand.tsx';
import type { CardUi } from '../cards/types.ts';
import { resetSound, setSoundPreference } from '../audio/sound.ts';
import { CUE_WORLD, heard, heardAt, recorded, warmed } from '../glass/cue-recorder.ts';
import { DEFAULT_FEELS } from '../glass/motion-tokens.ts';
import { Layers } from '../glass/layer.tsx';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { PackOpening, useWarmOpening } from './PackOpening.tsx';
import { Vending } from './Vending.tsx';

vi.mock('../audio/mixer.ts', async (orig) => (await import('../glass/cue-recorder.ts')).wrapMixer(await orig<typeof import('../audio/mixer.ts')>()));
/* A tick more than `FILL_LATE_MS` late is dropped by design (Page.test.tsx holds that), so on a loaded machine's real clock a count of ticks would be luck: here none is too late. */
vi.mock('../glass/cues.ts', async (orig) => ({ ...(await orig<typeof import('../glass/cues.ts')>()), FILL_LATE_MS: Number.POSITIVE_INFINITY }));

const ok = { ok: true as const, value: undefined };
const rule = (key: string, name: string, rarity: CardRules['rarity'], alignment: CardRules['alignment'] = 'sweet'): CardRules => ({
  key, name, alignment, rarity, playPrice: () => 0, canApply: () => ok, validateConfig: (c) => ({ ok: true, value: c }),
});
const rules = [rule('stick', 'Stick Around', 'common'), rule('whoops', 'Whoops!', 'common', 'salty'), rule('dud', 'Dud', 'common', 'pepperoni'), rule('main', 'Main Event', 'rare')];
const art = { color: '#2ee6ff', ink: '#03141a', canvas: '', mark: '', credit: 'Test' };
const uis: CardUi[] = rules.map((r) => ({ key: r.key, art, summary: 'x', lasts: () => 'Until it ends', effect: () => `${r.name} does a thing.` }));
const faces = facesOf(rules, uis, testInstance.settings);
/* Salty, sweet, pepperoni, sweet, then the hit, which is sweet. */
const pulled = ['whoops', 'stick', 'dud', 'stick', 'main'].map((k) => faces.find((f) => f.key === k)!);

const root = document.documentElement;
const motion = (feel: 'smooth' | 'snappy' | 'off') => {
  root.setAttribute('data-kb-motion', feel === 'off' ? 'reduce' : 'full');
  if (feel !== 'off') root.setAttribute('data-kb-motion-feel', feel);
};

beforeEach(() => {
  setSoundPreference({ gameSound: 'on', gameVolume: 100, interfaceSound: 'on', interfaceVolume: 100, captions: 'important' });
  /* jsdom lays nothing out: with boxes of no size the pack's scale is infinite, and Snappy's spring never settles. */
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ x: 100, y: 100, width: 150, height: 225, left: 100, top: 100, right: 250, bottom: 325, toJSON: () => ({}) } as DOMRect);
  heard();
  warmed();
});
afterEach(async () => {
  cleanup();
  /* A reveal removed with no exit says its close a tick later (useDialogCues): let it, so the next case does not hear it. */
  await new Promise((r) => setTimeout(r, 0));
  resetSound();
  for (const a of ['data-kb-motion', 'data-kb-motion-feel', 'data-kb-layout']) root.removeAttribute(a);
  vi.restoreAllMocks();
});

function Host({ hit, cards }: { readonly hit: boolean; readonly cards: readonly CardFace[] }) {
  const [on, setOn] = useState(true);
  return <Layers>{on && <PackOpening hit={hit} name="Booster" art={{ color: '#ffd93d', ink: '#1a1403', canvas: '', mark: '' }} cards={cards} note={null} onClose={() => setOn(false)} />}</Layers>;
}
const open = ({ hit = true, cards = pulled, strict = false }: { hit?: boolean; cards?: readonly CardFace[]; strict?: boolean } = {}) =>
  renderIn(buildWorld(), strict ? <StrictMode><Host hit={hit} cards={cards} /></StrictMode> : <Host hit={hit} cards={cards} />, CUE_WORLD);
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const space = () => fireEvent.keyDown(screen.getByRole('dialog'), { key: ' ' });
const ready = () => waitFor(() => expect(screen.getByRole('dialog')).toHaveAttribute('data-kb-stage', 'ready'), { timeout: 5000 });
const rest = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
/** Waits until `n` sounds were asked for and then `more` ms, so an extra one is caught, and answers them all. */
async function hear(n: number, more = 150): Promise<string[]> {
  await waitFor(() => expect(recorded.length).toBeGreaterThanOrEqual(n), { timeout: 5000 });
  await rest(more);
  return heard();
}
const turnOf = (i: number) => Number(/rotateY\((-?[\d.]+)deg\)/u.exec(document.querySelector<HTMLElement>(`[data-kb-pull="${i}"] .kb-opening-flip`)?.style.transform ?? '')?.[1] ?? 0);

/** The deal's five ticks, the hand's four taking turns. */
const TICKS = ['fill.text:0', 'fill.text:1', 'fill.text:2', 'fill.text:3', 'fill.text:0'];

describe('the entrance', () => {
  test('opens as the pack rises, and the top tears away when the rise is over, to the right as it is drawn', async () => {
    motion('smooth');
    open();
    expect(recorded.map((r) => r.key)).toEqual(['dialog.open:smooth']);
    await ready();
    const [first, tear] = heardAt();
    expect(tear?.key).toBe('pane.strip:smooth:right');
    /* The rise is one `screen`: the tear is heard as it ends, not with the opening. */
    expect(tear!.at - first!.at).toBeGreaterThanOrEqual(DEFAULT_FEELS.smooth.screen * 0.8);
  });

  test('is heard once under StrictMode, in the feel the glass has', async () => {
    motion('snappy');
    open({ strict: true });
    await ready();
    expect(heard()).toEqual(['dialog.open:snappy', 'pane.strip:snappy:right', 'pane.open:snappy', 'pane.close:snappy', ...TICKS]);
  });

  test('a press that ends it drops the tear, and is heard as the turn alone', async () => {
    motion('snappy');
    open();
    press('Turn the next card');
    expect(await hear(2, 600)).toEqual(['dialog.open:snappy', 'card.arm:salty']);
  });

  test.each(['the row', 'a phone\'s pile'])('the backs fan out with the hand\'s opening air and are dealt into %s with its closing air and a tick as each lands', async (where) => {
    if (where !== 'the row') root.setAttribute('data-kb-layout', 'phone');
    motion('smooth');
    open();
    await ready();
    const run = heardAt().slice(2);
    expect(run.map((r) => r.key)).toEqual(['pane.open:smooth', 'pane.close:smooth', ...TICKS]);
    const [, deal, ...ticks] = run;
    /* The first card lands well into its move, never as it leaves; each next is three staggers (90ms) after it, so the last is 360ms on, less what a busy machine closes. */
    expect(ticks[0]!.at - deal!.at).toBeGreaterThanOrEqual(DEFAULT_FEELS.smooth.enter * 0.4);
    expect(ticks[0]!.at - deal!.at).toBeLessThan(DEFAULT_FEELS.smooth.enter * 1.5);
    expect(ticks[4]!.at - ticks[0]!.at).toBeGreaterThan(100);
  });

  test('a pack of six ticks for each of the six', async () => {
    motion('snappy');
    open({ cards: [pulled[0]!, ...pulled] });
    await ready();
    expect(heard().filter((k) => k.startsWith('fill.'))).toEqual([...TICKS, 'fill.text:1']);
  });

  test('a press in the middle of the deal drops the ticks it skipped', async () => {
    motion('smooth');
    open();
    await waitFor(() => expect(recorded.map((r) => r.key)).toContain('fill.text:0'), { timeout: 5000, interval: 5 });
    press('Turn the next card');
    const ticked = heard().filter((k) => k.startsWith('fill.')).length;
    expect(ticked).toBeLessThan(5);
    expect(await hear(1, 700)).toEqual(['card.arm:salty']);
  });

  test('a reveal removed in the middle of the deal ticks no more', async () => {
    motion('smooth');
    const view = open();
    await waitFor(() => expect(recorded.map((r) => r.key)).toContain('fill.text:0'), { timeout: 5000, interval: 5 });
    view.unmount();
    heard();
    expect(await hear(1, 500)).toEqual(['dialog.close:smooth']);
  });

  test('closing in the middle of the deal ticks no more', async () => {
    motion('smooth');
    open();
    await waitFor(() => expect(recorded.map((r) => r.key)).toContain('fill.text:0'), { timeout: 5000, interval: 5 });
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    const ticked = heard().filter((k) => k.startsWith('fill.')).length;
    expect(ticked).toBeLessThan(5);
    /* The close is heard at the press, or just after it; no tick follows. */
    expect((await hear(0, 700)).filter((k) => k.startsWith('fill.'))).toEqual([]);
  });

  test('closing during it is the opening and the closing, with no tear after', async () => {
    motion('snappy');
    open();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(await hear(2, 600)).toEqual(['dialog.open:snappy', 'dialog.close:snappy']);
  });
});

describe('a turn', () => {
  test('sounds in the card\'s flavor, once, and not before its face is toward the reader', async () => {
    motion('smooth');
    open();
    await ready();
    heard();
    const at: number[] = [];
    const push = recorded.push.bind(recorded);
    /* Motion writes a frame's styles after its callbacks and before the paint: read once the frame is drawn. */
    vi.spyOn(recorded, 'push').mockImplementation((...r) => { setTimeout(() => at.push(turnOf(0)), 0); return push(...r); });
    press('Turn the next card');
    expect(recorded).toEqual([]);
    expect(await hear(1, 600)).toEqual(['card.arm:salty']);
    expect(at[0]).toBeGreaterThanOrEqual(90);
    /* At the moment it shows, not at the turn's end. */
    expect(at[0]).toBeLessThan(180);
  });

  test.each(['the button', 'Space', 'the card'])('by %s is one sound', async (by) => {
    motion('snappy');
    open();
    await ready();
    heard();
    if (by === 'the button') press('Turn the next card'); else if (by === 'Space') space(); else press('Turn card 1');
    expect(await hear(1, 300)).toEqual(['card.arm:salty']);
  });

  test('of a reveal removed with no exit, just before the face shows, is dropped', async () => {
    motion('smooth');
    const view = open();
    await ready();
    heard();
    press('Turn the next card');
    /* Motion runs a removed element's animation for one frame more: the frame in which the card would pass its edge. */
    await new Promise<void>((resolve) => {
      const look = () => { if (turnOf(0) > 60) resolve(); else requestAnimationFrame(look); };
      look();
    });
    view.unmount();
    expect(await hear(1, 300)).toEqual(['dialog.close:smooth']);
  });

  test('hurried by the next one is dropped, and only the next is heard', async () => {
    motion('snappy');
    open();
    await ready();
    heard();
    space();
    space();
    expect(await hear(1, 500)).toEqual(['card.arm:sweet']);
  });

  test('of a card with no flavor to show says none: it is a plain press', async () => {
    motion('snappy');
    open({ hit: false, cards: [unknownFace('gone', undefined), ...pulled.slice(0, 2)] });
    await ready();
    heard();
    space();
    expect(await hear(1, 300)).toEqual(['btn.primary']);
  });

  test('of the hit is its flavor as it shows and the big landing once it has turned', async () => {
    motion('smooth');
    open({ cards: pulled.slice(-2) });
    await ready();
    press('Turn the next card');
    await rest(700);
    heard();
    press('Turn the next card');
    await waitFor(() => expect(recorded.map((r) => r.key)).toEqual(['card.arm:sweet', 'menu.open']), { timeout: 5000 });
    expect(document.querySelector('.kb-opening-tag')).not.toBeNull();
    const [face, land] = heardAt();
    expect(land!.at - face!.at).toBeGreaterThan(100);
  });

  test('of the last card of a pack with no hit has no landing', async () => {
    motion('snappy');
    open({ hit: false, cards: pulled.slice(0, 1) });
    await ready();
    heard();
    press('Turn the next card');
    expect(await hear(1, 500)).toEqual(['card.arm:salty']);
  });
});

describe('Turn all', () => {
  test('runs the turns in the pack\'s order, apart from each other as they are drawn, then the hit and its landing', async () => {
    motion('smooth');
    open();
    await ready();
    heard();
    press('Turn all');
    await waitFor(() => expect(recorded).toHaveLength(6), { timeout: 6000 });
    await rest(150);
    const plays = recorded.map((r) => r.opts as { group: string; voices: number });
    const run = heardAt();
    expect(run.map((r) => r.key)).toEqual(['card.arm:salty', 'card.arm:sweet', 'card.arm:pepperoni', 'card.arm:sweet', 'card.arm:sweet', 'menu.open']);
    /* Each is three staggers (90ms) after the one before, so the first and the fourth are about 270ms apart; a slow machine's long frame may close most of that, never all of it. */
    expect(run[3]!.at - run[0]!.at).toBeGreaterThan(50);
    /* One voice: each takes over from the last, so the run never piles up. */
    expect(new Set(plays.map((p) => `${p.group} ${p.voices}`))).toEqual(new Set(['glass.hand 1']));
  });

  test('hurried by Done drops the rest of the run and closes', async () => {
    motion('smooth');
    open();
    await ready();
    heard();
    press('Turn all');
    press('Done');
    expect(await hear(1, 900)).toEqual(['dialog.close:smooth']);
  });

  test('on a phone, where only the last card is drawn turning, it is that card\'s turn and landing', async () => {
    root.setAttribute('data-kb-layout', 'phone');
    motion('snappy');
    open();
    await ready();
    heard();
    press('Turn all');
    expect(await hear(2, 300)).toEqual(['card.arm:sweet', 'menu.open']);
  });
});

describe('the close', () => {
  test.each(['Close', 'Escape'])('by %s is one sound', async (by) => {
    motion('snappy');
    open();
    await ready();
    heard();
    if (by === 'Close') press('Close'); else fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(await hear(1, 500)).toEqual(['dialog.close:snappy']);
  });
});

describe('under Off', () => {
  beforeEach(() => motion('off'));

  test('each press sounds at once, with no tear and no wait, and the hit\'s press is its landing alone', async () => {
    open({ cards: pulled.slice(-2) });
    expect(heard()).toEqual(['dialog.open:still']);
    press('Turn the next card');
    expect(heard()).toEqual(['card.arm:sweet']);
    press('Turn the next card');
    expect(heard()).toEqual(['menu.open']);
    press('Done');
    expect(await hear(1)).toEqual(['dialog.close:still']);
  });

  test('Turn all is one sound: the landing, or the last card\'s flavor where the pack has no hit', () => {
    open();
    heard();
    press('Turn all');
    expect(heard()).toEqual(['menu.open']);
    cleanup();
    open({ hit: false, cards: pulled.slice(0, 3) });
    heard();
    press('Turn all');
    expect(heard()).toEqual(['card.arm:pepperoni']);
  });
});

test('no sound of the reveal says a caption', async () => {
  motion('snappy');
  open({ cards: pulled.slice(-1) });
  await ready();
  press('Turn the next card');
  await waitFor(() => expect(recorded.map((r) => r.key)).toContain('menu.open'), { timeout: 5000 });
  expect(recorded.map((r) => (r.opts as { caption?: unknown }).caption)).toEqual(recorded.map(() => null));
});

test('a screen that can open a pack has the reveal\'s sounds ready before it is opened', () => {
  function Screen({ when }: { readonly when: boolean }) { useWarmOpening(when); return null; }
  renderIn(buildWorld(), <Screen when={false} />, CUE_WORLD);
  expect(warmed()).toEqual([]);
  cleanup();
  renderIn(buildWorld(), <Screen when />, CUE_WORLD);
  expect(warmed()).toEqual(expect.arrayContaining(['dialog.open:smooth', 'dialog.close:smooth', 'pane.strip:smooth:right', 'card.arm:sweet', 'menu.open', 'btn.primary', 'pane.open:smooth', 'pane.close:smooth', 'fill.text:0']));
});

test('the Vending Machine has them ready while nothing is bought', () => {
  renderIn(buildWorld(), <Vending />, CUE_WORLD);
  expect(warmed()).toEqual(expect.arrayContaining(['dialog.open:smooth', 'pane.strip:smooth:right', 'card.arm:sweet', 'menu.open']));
});

test('the hand has them ready while it holds a sealed pack, and asks for none of their files with no pack to open', () => {
  const draw = (sealed: readonly { pack: string; kind: string; at: string }[]) => {
    renderIn(buildWorld(), <Hand held={[]} faces={faces} sealed={sealed} vendingHref="/vending" onClose={() => {}} />, CUE_WORLD);
    const got = warmed();
    cleanup();
    return got;
  };
  expect(draw([])).not.toContain('pane.strip:smooth:right');
  expect(draw([{ pack: 'p1', kind: 'starter', at: '2026-12-01T00:00:00Z' }])).toContain('pane.strip:smooth:right');
});
