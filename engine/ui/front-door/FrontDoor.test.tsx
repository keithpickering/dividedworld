import { lazy, useEffect } from 'react';
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { applyAppearance } from '../appearance.ts';
import { resetSound, setSoundPreference } from '../audio/sound.ts';
import type { MixerDeps } from '../audio/mixer.ts';
import { boardClick } from '../audio/test-sound.ts';
import { BoardButton } from '../button/BoardButton.tsx';
import type { EffectProps, CardUi } from '../cards/types.ts';
import { ok, refuse, type CardRules } from '../../rules/cards.ts';
import { cellsOf, count, type SurfaceStroke } from '../../rules/surface.ts';
import { KayfaProvider, useKayfa } from '../context.tsx';
import type { FrontDoorPost } from '../types.ts';
import { buildWorld, renderIn, renderInWorld, testInstance } from '../test-world.tsx';
import { FrontDoor } from './FrontDoor.tsx';
import { CUE_WORLD, heard } from '../glass/cue-recorder.ts';
import { localKey } from '../../rules/emoji.ts';
import { QUADRANTS } from '../../rules/types.ts';
import { REACTION_GRACE_MS } from '../reactions/mine.ts';

/** Every mixer the page's sound makes, so a test reads the game bus the door left it. */
const mixers = vi.hoisted(() => ({ calls: [] as { bus: string; on: boolean }[] }));
vi.mock('../audio/mixer.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('../audio/mixer.ts')>();
  const { wrapMixer } = await import('../glass/cue-recorder.ts');
  return {
    ...real,
    createMixer: (deps: Parameters<typeof real.createMixer>[0]) => {
      /* The cue recorder sees every play too (a door's reactions row is heard through it). */
      const mixer = wrapMixer(real).createMixer(deps);
      const setBus = mixer.setBus.bind(mixer);
      return { ...mixer, setBus: (bus: 'game' | 'interface', s: { on: boolean; volume: number }) => { mixers.calls.push({ bus, on: s.on }); setBus(bus, s); } };
    },
  };
});
const gameBus = () => mixers.calls.filter((c) => c.bus === 'game').at(-1)?.on;
/** Deps whose context reads 'suspended' until a resume has resolved, as a browser's does: a press on the door's button unlocks it. */
const unlockingDeps = (): MixerDeps => {
  const makeContext = () => {
    let running = false;
    const param = () => ({ value: 1, cancelScheduledValues: vi.fn(), setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), setTargetAtTime: vi.fn() });
    return {
      currentTime: 0, destination: {}, get state() { return running ? 'running' : 'suspended'; },
      resume: vi.fn(async () => { running = true; }), suspend: vi.fn(async () => {}), decodeAudioData: vi.fn(async () => ({ duration: 1 })),
      createGain: () => ({ gain: param(), connect: vi.fn(), disconnect: vi.fn() }),
      createBufferSource: () => ({ buffer: null, loop: false, onended: null, connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn() }),
    };
  };
  return { makeContext, fetchBytes: async () => new ArrayBuffer(8), now: () => 0 } as unknown as MixerDeps;
};
const settled = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const fakeDeps = { makeContext: () => { throw new Error('no audio in a test'); }, fetchBytes: async () => new ArrayBuffer(8) } as unknown as MixerDeps;

/* A card of the test's own with an effect: it wraps the words, says one control, and reports what save and release answer. */
let seen: EffectProps | null = null;
const test_card: CardUi = {
  key: 'whoops',
  Effect: (props) => {
    seen = props;
    const { show } = props;
    useEffect(() => { show({ progress: 0, state: 'inked', yours: true, controls: [{ kind: 'hold', label: 'Hold to scrub', start: () => {}, stop: () => {} }], notes: {} }); }, [show]);
    return <div data-testid="effect">{props.children}</div>;
  },
  summary: 'x',
  lasts: () => 'Until it ends', effect: () => 'A test card.',
  art: { color: 'currentColor', ink: 'currentColor', canvas: '', mark: '', credit: 'Test' },
};

/* A card that keeps a state (`validateState`), and one with a surface; each says what its effect was handed. */
const rulesOf = (key: string, extra: Partial<CardRules>): CardRules => ({ ...testInstance.cards[0]!, key, name: key, stack: 1, reaches: ['post' as const], ...extra } as CardRules);
const stroke = (y: number): SurfaceStroke => ({ width: 0.1, aspect: 1, points: [[0.1, y], [0.9, y]] });
const checkDraw = (input: unknown) => (typeof input === 'object' && input !== null && Array.isArray((input as { strokes?: unknown }).strokes)
  ? ok({ strokes: (input as { strokes: SurfaceStroke[] }).strokes, payload: { strokes: (input as { strokes: unknown[] }).strokes, ...((input as { groups?: unknown }).groups === undefined ? {} : { groups: (input as { groups: unknown }).groups }) } }) : refuse('strokes'));
const noted = rulesOf('noted', { validateState: (s: unknown) => ok(s) });
const noWash = () => refuse('a staged wall is never washed');
const slab = rulesOf('slab', { surface: { limitKey: 'slab.limit', mostLive: 48, coats: { line: 20, most: 40 }, validateDraw: checkDraw, validateWash: noWash } });
const doorInstance = { ...testInstance, cards: [...testInstance.cards, noted, slab], settings: { ...testInstance.settings, cardSettings: { 'slab.limit': 40 } } };
let notedSeen: EffectProps | null = null;
let wallSeen: EffectProps | null = null;
const plain = (key: string, keep: (p: EffectProps) => void): CardUi => ({ key, Effect: (props) => { keep(props); return <div>{props.children}</div>; }, summary: 'x', lasts: () => 'Until it ends', effect: () => key, art: { color: 'currentColor', ink: 'currentColor', canvas: '', mark: '', credit: 'Test' } });
const notedUi = plain('noted', (p) => { notedSeen = p; });
const slabUi = plain('slab', (p) => { wallSeen = p; });
const wallPost = (strokes: readonly SurfaceStroke[], extra: readonly { by: string; draw: unknown }[] = []): FrontDoorPost => ({
  by: 'bo', body: 'A wall.', reactions: {}, plays: [{ card: 'slab', by: 'ann', config: {}, draws: [...strokes.map((s, i) => ({ by: i === 0 ? 'ann' : 'bo', draw: { strokes: [s] } })), ...extra] }],
});
/** The front door with posts of the test's own, on an instance that has the two cards. */
function WithDoor({ posts, after = [] }: { readonly posts?: readonly FrontDoorPost[]; readonly after?: readonly FrontDoorPost[] }) {
  const k = useKayfa();
  return <KayfaProvider value={{ ...k, instance: doorInstance, ui: { ...k.ui, frontDoor: { ...k.ui.frontDoor, posts: [...(posts ?? k.ui.frontDoor.posts), ...after] } } }}><FrontDoor /></KayfaProvider>;
}
const drawWith = (posts: readonly FrontDoorPost[]) => renderInWorld(<WithDoor posts={posts} />, { cards: [test_card, notedUi, slabUi], instance: doorInstance });
const draw = () => renderInWorld(<FrontDoor />, { cards: [test_card] });
const noisy: CardUi = { ...test_card, sounds: ['thud'] };
const sounds = { slots: [{ key: 'thud', src: '/thud.mp3', bus: 'game' as const, caption: 'A thud', captionKind: 'incidental' as const }] };
const drawNoisy = () => renderInWorld(<FrontDoor />, { cards: [noisy], sounds });

/** A `matchMedia` whose two queries the test flips, telling the listeners as a browser does. */
function fakeMedia(initial: readonly string[] = []) {
  const on = new Set(initial);
  const listeners = new Map<string, Set<() => void>>();
  window.matchMedia = ((q: string) => ({
    get matches() { return on.has(q); }, media: q,
    addEventListener: (_t: string, l: () => void) => { (listeners.get(q) ?? listeners.set(q, new Set()).get(q)!).add(l); },
    removeEventListener: (_t: string, l: () => void) => { listeners.get(q)?.delete(l); },
  })) as unknown as typeof window.matchMedia;
  return (q: string, matches: boolean) => { if (matches) on.add(q); else on.delete(q); act(() => { listeners.get(q)?.forEach((l) => l()); }); };
}
const original = window.matchMedia;
beforeEach(() => { mixers.calls.length = 0; resetSound(fakeDeps); });
const themes = [{ key: 'house', name: 'House', href: '/house.css', modes: 'both' as const, preview: {} }];
const account = (effects: 'standard' | 'bright') => applyAppearance(document, { theme: 'default', motion: 'system', effects }, themes);
afterEach(() => {
  cleanup();
  window.matchMedia = original; resetSound();
  /* The account's own mark is module state a test may have set; with it standard, a stage a door leaked is the only thing that can be left. */
  account('standard');
  expect(document.documentElement.hasAttribute('data-kb-effects'), 'a mounted door left its effects staged').toBe(false);
});

describe('the front door\'s impact', () => {
  test('mounting with a card that has sounds turns the game bus on, and unmounting puts it back to the preference', () => {
    const { unmount } = drawNoisy();
    expect(gameBus()).toBe(true);
    unmount();
    expect(gameBus()).toBe(false);
  });

  test('with no card that has sounds there is no toggle and the game bus is never turned on', () => {
    const { unmount } = draw();
    expect(screen.queryByRole('button', { name: /^Sound: (on|off)$/ })).toBeNull();
    expect(mixers.calls.some((c) => c.bus === 'game' && c.on)).toBe(false);
    expect(document.documentElement.getAttribute('data-kb-effects')).toBe('bright');
    unmount();
  });

  test('the door stages bright effects, and the root loses them when it unmounts', () => {
    fakeMedia();
    const { unmount } = draw();
    expect(document.documentElement.getAttribute('data-kb-effects')).toBe('bright');
    unmount();
    expect(document.documentElement.hasAttribute('data-kb-effects')).toBe(false);
  });

  test.each(['(prefers-contrast: more)', '(forced-colors: active)'])('with %s the door stages no bright effects, and a change moves it either way', (q) => {
    const flip = fakeMedia([q]);
    draw();
    expect(document.documentElement.hasAttribute('data-kb-effects')).toBe(false);
    flip(q, false);
    expect(document.documentElement.getAttribute('data-kb-effects')).toBe('bright');
    flip(q, true);
    expect(document.documentElement.hasAttribute('data-kb-effects')).toBe(false);
  });

  test('the effects are on the root before a card\'s own effect reads them at mount', () => {
    let seenAtMount: string | null = null;
    const reader: CardUi = { ...test_card, Effect: (props) => { useEffect(() => { seenAtMount = document.documentElement.getAttribute('data-kb-effects'); }, []); return <div>{props.children}</div>; } };
    renderInWorld(<FrontDoor />, { cards: [reader] });
    expect(seenAtMount).toBe('bright');
  });

  test('an account\'s sound preference told while the door is mounted is what the bus is after it unmounts, whatever the toggle did', async () => {
    resetSound(unlockingDeps());
    const { unmount } = drawNoisy();
    const button = screen.getByRole('button', { name: /^Sound: (on|off)$/ });
    await userEvent.click(button);
    await settled();
    await userEvent.click(button);
    expect(button).toHaveTextContent('Sound: off');
    setSoundPreference({ gameSound: 'on', gameVolume: 80, interfaceSound: 'off', interfaceVolume: 80, captions: 'important' });
    expect(gameBus(), 'the toggle is off and the door holds the bus').toBe(false);
    unmount();
    expect(gameBus()).toBe(true);
  });

  test('a press abandoned before its click is forgotten: the next press mutes a door that reads on', async () => {
    resetSound(unlockingDeps());
    drawNoisy();
    const button = screen.getByRole('button', { name: /^Sound: (on|off)$/ });
    fireEvent.pointerDown(button);
    await settled();
    await userEvent.click(screen.getByRole('heading', { level: 1 }));
    await settled();
    expect(button).toHaveTextContent('Sound: on');
    await userEvent.click(button);
    expect(button).toHaveTextContent('Sound: off');
  });

  test('Space turns the door on in one press, and a held Space\'s repeats do not turn it back off', async () => {
    resetSound(unlockingDeps());
    drawNoisy();
    const button = screen.getByRole('button', { name: /^Sound: (on|off)$/ });
    button.focus();
    fireEvent.keyDown(button, { key: ' ' });
    await settled();
    fireEvent.keyDown(button, { key: ' ', repeat: true });
    fireEvent.click(button);
    expect(button).toHaveTextContent('Sound: on');
  });

  test('a key other than Space begins no press: a later click with no press of its own reads the button as it is', async () => {
    resetSound(unlockingDeps());
    drawNoisy();
    const button = screen.getByRole('button', { name: /^Sound: (on|off)$/ });
    fireEvent.keyDown(button, { key: 'a' });
    fireEvent.click(screen.getByRole('heading', { level: 1 }));
    await settled();
    expect(button).toHaveTextContent('Sound: on');
    fireEvent.click(button);
    expect(button).toHaveTextContent('Sound: off');
  });

  test('a press abandoned and blurred is forgotten, so a click with no press of its own sets the opposite of what the button reads', async () => {
    resetSound(unlockingDeps());
    drawNoisy();
    const button = screen.getByRole('button', { name: /^Sound: (on|off)$/ });
    fireEvent.pointerDown(button);
    fireEvent.blur(button);
    await userEvent.click(screen.getByRole('heading', { level: 1 }));
    await settled();
    expect(button).toHaveTextContent('Sound: on');
    fireEvent.click(button);
    expect(button).toHaveTextContent('Sound: off');
  });

  test('only a staged play\'s own card counts: a card with sounds that no post plays draws no button', () => {
    const unstaged: CardUi = { ...test_card, key: 'unstaged', sounds: ['thud'] };
    renderInWorld(<FrontDoor />, { cards: [unstaged, test_card], sounds });
    expect(screen.queryByRole('button', { name: /^Sound: (on|off)$/ })).toBeNull();
  });

  test('one interface slot among game slots is enough to draw the button', () => {
    renderInWorld(<FrontDoor />, { cards: [test_card], sounds: { slots: [...sounds.slots, { key: 'chime', src: '/chime.mp3', bus: 'interface' as const, caption: 'A chime', captionKind: 'incidental' as const }] } });
    expect(screen.getByRole('button', { name: /^Sound: (on|off)$/ })).toBeInTheDocument();
  });

  test('an account\'s bright effects applied while the door stages standard are on after it unmounts', () => {
    fakeMedia(['(prefers-contrast: more)']);
    const { unmount } = draw();
    account('bright');
    expect(document.documentElement.hasAttribute('data-kb-effects')).toBe(false);
    unmount();
    expect(document.documentElement.getAttribute('data-kb-effects')).toBe('bright');
  });

  test('the toggle is named by its visible text and shows what is heard: off until the audio is unlocked, and a press then turns the game bus off and on', async () => {
    resetSound(unlockingDeps());
    drawNoisy();
    const button = screen.getByRole('button', { name: /^Sound: (on|off)$/ });
    expect(button, 'nothing is heard before a gesture').toHaveTextContent('Sound: off');
    expect(button).toHaveAttribute('aria-pressed', 'false');
    expect(button, 'the visible text is its name').not.toHaveAttribute('aria-label');
    await userEvent.click(button);
    await settled();
    expect(button, 'the press is the gesture that unlocks').toHaveTextContent('Sound: on');
    expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(gameBus()).toBe(true);
    await userEvent.click(button);
    expect(button).toHaveTextContent('Sound: off');
    expect(button).toHaveAttribute('aria-pressed', 'false');
    expect(gameBus()).toBe(false);
    await userEvent.click(button);
    expect(button).toHaveTextContent('Sound: on');
    expect(gameBus()).toBe(true);
  });

  test('the visitor\'s mute outlives the door: a door drawn again after a trip to a signed-out screen reads off and holds the buses off', async () => {
    resetSound(unlockingDeps());
    const first = drawNoisy();
    const button = screen.getByRole('button', { name: /^Sound: (on|off)$/ });
    await userEvent.click(button);
    await settled();
    await userEvent.click(button);
    expect(button).toHaveTextContent('Sound: off');
    first.unmount();
    drawNoisy();
    expect(screen.getByRole('button', { name: /^Sound: (on|off)$/ })).toHaveTextContent('Sound: off');
    expect(gameBus()).toBe(false);
  });

  test('a card with no sounds but a theme\'s interface slot draws the toggle', () => {
    renderInWorld(<FrontDoor />, { cards: [test_card], sounds: { slots: [{ key: 'chime', src: '/chime.mp3', bus: 'interface' as const, caption: 'A chime', captionKind: 'incidental' as const }] } });
    expect(screen.getByRole('button', { name: /^Sound: (on|off)$/ })).toBeInTheDocument();
  });
});

describe('the front door', () => {
  test('each post is drawn like a thread\'s: one .kb-act-grid under the article holds the postbit, meta and main', () => {
    draw();
    const articles = [...document.querySelectorAll('article.kb-act')];
    expect(articles).toHaveLength(2);
    for (const a of articles) {
      const grids = [...a.children].filter((c) => c.classList.contains('kb-act-grid'));
      expect(grids).toHaveLength(1);
      const kids = [...grids[0]!.children];
      expect(kids.some((c) => c.classList.contains('kb-act-meta'))).toBe(true);
      expect(kids.some((c) => c.classList.contains('kb-act-main'))).toBe(true);
      expect(kids.some((c) => c.classList.contains('kb-postbit'))).toBe(true);
      expect([...a.children].filter((c) => c.classList.contains('kb-act-meta') || c.classList.contains('kb-act-main'))).toHaveLength(0);
    }
  });

  test('the title is the h1, the label is the crumb\'s last step after the site\'s name, and the whole is a region named by the label', () => {
    draw();
    expect(screen.getByRole('heading', { level: 1, name: 'How do we explain this' })).toBeInTheDocument();
    const crumb = document.querySelector('.kb-front-door-top > .kb-crumb')!;
    expect(crumb.textContent).toBe('Test » Sample thread, made up');
    expect(screen.getByRole('region', { name: 'Sample thread, made up' })).toBeInTheDocument();
    /* The label is said once, in the crumb: no tag beside it repeats it. */
    expect(screen.getAllByText('Sample thread, made up')).toHaveLength(1);
  });

  test('each post shows its author as text, not a link', () => {
    draw();
    expect(screen.getAllByText('Ann').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Bo').length).toBeGreaterThan(0);
    const bits = screen.getAllByRole('group', { name: /^About / });
    expect(bits).toHaveLength(2);
    for (const bit of bits) expect(within(bit).queryByRole('link')).toBeNull();
    expect(screen.getByText('Test Talent')).toBeInTheDocument();
  });

  test('the reactions are the thread\'s meta tiles, each post with React, and nothing in the post\'s foot', () => {
    draw();
    expect(screen.queryByRole('listitem', { name: /./ })).toBeNull();
    expect(document.querySelectorAll('.kb-chip')).toHaveLength(0);
    expect(screen.getAllByRole('button', { name: 'React' })).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Tomato, 3. React' })).toHaveClass('kb-meta-tile');
    expect(screen.getByRole('button', { name: 'Fire, 2. React' })).toBeInTheDocument();
    expect(document.querySelector('.kb-act-foot')).toBeNull();
  });

  test('a reaction the visitor leaves lands on their screen: its count grows and it is theirs', async () => {
    draw();
    await userEvent.click(screen.getByRole('button', { name: 'Fire, 2. React' }));
    expect(await screen.findByRole('button', { name: 'Fire, 3, including yours, can\'t be taken back' })).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole('button', { name: 'React' })[1]!);
    await userEvent.click(within(screen.getByRole('dialog', { name: /^React to Bo/ })).getByRole('button', { name: /^Tea, / }));
    expect(await screen.findByRole('button', { name: 'Tea, 2, including yours, can\'t be taken back' })).toBeInTheDocument();
  });

  test('a post with a play has its mark on the date row, and the mark opens the Lens with the card\'s controls, no Spin and no Go to post, but As it landed', async () => {
    draw();
    const mark = within(document.querySelector('[data-kb-seq="2"] .kb-act-meta') as HTMLElement).getByRole('button', { name: /Whoops/ });
    expect(document.querySelectorAll('.kb-mark')).toHaveLength(1);
    await userEvent.click(mark);
    const lens = await screen.findByRole('dialog', { name: 'Cards on this post' });
    expect(within(lens).getByRole('button', { name: 'Hold to scrub' })).toBeInTheDocument();
    expect(within(lens).queryByRole('button', { name: 'Spin thread' })).toBeNull();
    expect(within(lens).queryByRole('link', { name: 'Go to post' })).toBeNull();
    expect(within(lens).getByRole('button', { name: 'As it landed' })).toBeInTheDocument();
    expect(within(lens).getByRole('button', { name: 'Fire, 1. React' })).toBeInTheDocument();
  });

  test('a play\'s message is the caster\'s words on it, as a thread\'s play carries them', () => {
    drawWith([{ by: 'bo', body: 'Words.', reactions: {}, plays: [{ card: 'noted', by: 'ann', config: {}, message: 'Nice one' }] }]);
    expect(notedSeen!.plays[0]!.message).toBe('Nice one');
  });

  test('the Lens shows each caster with their own picture, as a thread\'s does', async () => {
    function Faces() {
      const k = useKayfa();
      const cast = k.ui.frontDoor.cast.map((c) => (c.key === 'ann' ? { ...c, avatarSquare: '/x/ann.png' } : c));
      return <KayfaProvider value={{ ...k, ui: { ...k.ui, frontDoor: { ...k.ui.frontDoor, cast } } }}><FrontDoor /></KayfaProvider>;
    }
    renderInWorld(<Faces />, { cards: [test_card] });
    await userEvent.click(within(document.querySelector('[data-kb-seq="2"] .kb-act-meta') as HTMLElement).getByRole('button', { name: /Whoops/ }));
    const lens = await screen.findByRole('dialog', { name: 'Cards on this post' });
    expect(lens.querySelector('.kb-lens-face img')?.getAttribute('src')).toBe('/x/ann.png');
  });

  test('a post with a play of a card draws that card\'s effect around its words, once, and not on the other post', () => {
    draw();
    const effect = screen.getByTestId('effect');
    expect(effect).toHaveTextContent('It plays up to three characters.');
    expect(screen.getAllByTestId('effect')).toHaveLength(1);
    expect(seen!.plays).toHaveLength(1);
    expect(seen!.plays[0]).toMatchObject({ card: 'whoops', layer: 1, config: { seed: 7 }, message: '' });
    expect(seen!.reader).toEqual({ author: false, caster: false });
    expect(seen!.place).toBe('thread');
    expect(seen!.still).toBe(false);
    expect(seen!.nameOf(seen!.plays[0]!.caster)).toBe('Ann');
  });

  test('a play the instance names keeps that id, under the door\'s own prefix, so a card that rolls from its play\'s id rolls what the instance chose', () => {
    drawWith([{ by: 'ann', body: 'Named.', reactions: {}, plays: [{ id: 'pile-on-1', card: 'whoops', by: 'bo', config: { seed: 7 } }] }]);
    expect(seen!.plays[0]!.id).toBe('front-door:play:pile-on-1');
  });

  test('the card\'s controls are never drawn under the post', () => {
    draw();
    expect(screen.queryByRole('button', { name: 'Hold to scrub' })).toBeNull();
  });

  test('save and release refuse without asking anyone', async () => {
    draw();
    const saved = await seen!.save(seen!.plays[0]!.id, {});
    const released = await seen!.release(seen!.plays[0]!.id);
    expect(saved).toMatchObject({ ok: false, error: 'this is a sample post' });
    expect(released).toMatchObject({ ok: false, error: 'this is a sample post' });
  });

  test('a card with no effect draws the words alone', () => {
    renderInWorld(<FrontDoor />);
    expect(screen.queryByTestId('effect')).toBeNull();
    expect(screen.getByText('It plays up to three characters.')).toBeInTheDocument();
  });

  test('a setting marker in a post is filled from the settings', () => {
    draw();
    expect(screen.queryByText(/\{\{setting/)).toBeNull();
    expect(screen.getByText(/plays up to three characters/)).toBeInTheDocument();
  });

  test('the persona\'s note is a glass post with a hidden heading, and shows its filled text', () => {
    draw();
    expect(screen.getByRole('heading', { level: 2, name: /^A note from / })).toBeInTheDocument();
    expect(screen.getByText('A note. It is by invite.')).toBeInTheDocument();
  });

  test('the note is a solid Pane cut as a dialog (it stands on the board, not the air), in the glass world, and no retired cut piece', () => {
    draw();
    const note = screen.getByRole('heading', { level: 2, name: /^A note from / }).closest('section')!;
    expect(note).toHaveClass('kb-glass', 'kb-glass-pane', 'kb-front-door-note');
    expect(note).toHaveAttribute('data-kb-pane', 'pane');
    expect(note).toHaveAttribute('data-kb-cut', 'dialog');
    expect(note).toHaveAttribute('data-kb-solid');
    expect(note).not.toHaveClass('kb-glass-cut-dialog');
  });

  test('an icon in the note is the instance\'s prose icon, hidden from a screen reader, and marks its list item; one the instance lacks draws nothing', () => {
    function Iconed() {
      const k = useKayfa();
      const note = '- {{icon:mask}} Masked words.\n- {{icon:ghost}} Haunted words.\n- Plain words.';
      return <KayfaProvider value={{ ...k, ui: { ...k.ui, proseIcons: { mask: <svg data-testid="mask-icon" /> }, frontDoor: { ...k.ui.frontDoor, note } } }}><FrontDoor /></KayfaProvider>;
    }
    renderInWorld(<Iconed />, { cards: [test_card] });
    const icon = screen.getByTestId('mask-icon');
    expect(icon.closest('[aria-hidden="true"]')).not.toBeNull();
    const masked = screen.getByText(/Masked words\./).closest('li')!;
    expect(masked).toContainElement(icon);
    expect(masked).toHaveClass('kb-prose-icon-item');
    const haunted = screen.getByText(/Haunted words\./).closest('li')!;
    expect(haunted.querySelector('.kb-prose-icon')).toBeNull();
    expect(haunted).not.toHaveClass('kb-prose-icon-item');
    expect(screen.getByText(/Plain words\./).closest('li')).not.toHaveClass('kb-prose-icon-item');
    expect(screen.queryByText(/\{\{icon/)).toBeNull();
  });

  test('the screen calls no API method of its own, now or later', async () => {
    /* Every method the backend has is wrapped and named when called; what the frame's providers call around a bare
       element is the baseline, and the front door may add none, even calls made after the first render settles. */
    const called = async (element: React.ReactElement, use: () => Promise<void> = async () => {}) => {
      const fake = buildWorld();
      const names = new Set<string>();
      for (const [key, value] of Object.entries(fake)) {
        if (typeof value === 'function' && key !== 'now') (fake as unknown as Record<string, unknown>)[key] = (...a: unknown[]) => { names.add(key); return (value as (...x: unknown[]) => unknown)(...a); };
      }
      const { unmount } = renderIn(fake, element, { cards: [noisy, slabUi], sounds });
      await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
      await use();
      await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
      unmount();
      return names;
    };
    const baseline = await called(<p>nothing</p>);
    const withDoor = await called(<WithDoor after={[wallPost([stroke(0.2), stroke(0.6)])]} />, async () => {
      /* A reaction, a pick and an open Lens with a reaction to the play in it: none of them asks anyone. */
      await userEvent.click(screen.getByRole('button', { name: /^Sound: (on|off)$/ }));
      await userEvent.click(screen.getByRole('button', { name: 'Fire, 2. React' }));
      await userEvent.click(screen.getAllByRole('button', { name: 'React' })[1]!);
      await userEvent.click(within(screen.getByRole('dialog', { name: /^React to Bo/ })).getByRole('button', { name: /^Tea, / }));
      await userEvent.click(screen.getByRole('button', { name: /Whoops/ }));
      const lens = await screen.findByRole('dialog', { name: 'Cards on this post' });
      await userEvent.click(within(lens).getByRole('button', { name: 'Fire, 1. React' }));
      await within(lens).findByRole('button', { name: 'Fire, 2, including yours, can\'t be taken back' });
      /* The wall's `near`, as an effect calls it when the wall comes into view: the staged page reads nothing. */
      await act(async () => { wallSeen!.surface!.near(); });
    });
    expect([...withDoor].filter((n) => !baseline.has(n))).toEqual([]);
  });

  test('a cast member the front door reveals carries the postbit\'s own class bar, and one it does not carries none', () => {
    draw();
    expect(screen.getByRole('group', { name: 'About Bo' }).querySelector('.kb-group-bar[data-kb-class]')).toHaveTextContent(/^Heel$/u);
    expect(screen.getByRole('group', { name: 'About Ann' }).querySelector('.kb-group-bar[data-kb-class]')).toBeNull();
  });

  test("each cast member's postbit shows the rank the front door gives it", () => {
    draw();
    expect(within(screen.getByRole('group', { name: 'About Ann' })).getByText('Jobber')).toBeInTheDocument();
    expect(within(screen.getByRole('group', { name: 'About Bo' })).getByText('Main Eventer')).toBeInTheDocument();
  });
});

describe('the front door\'s saved states and surface draws', () => {
  test('a play with a state hands it to its effect under the play\'s id', () => {
    drawWith([{ by: 'ann', body: 'Hi.', reactions: {}, plays: [{ card: 'noted', by: 'bo', config: {}, state: { note: 'kept' } }] }]);
    const id = notedSeen!.plays[0]!.id;
    expect(notedSeen!.states[id]).toMatchObject({ state: { note: 'kept' } });
  });

  test('a surface play with two draws hands its effect the draws in order, with their drawers, and the cells they cover', () => {
    drawWith([wallPost([stroke(0.2), stroke(0.6)])]);
    const s = wallSeen!.surface!;
    expect(s.acts).toHaveLength(2);
    expect(s.acts!.map((a) => a.kind)).toEqual(['draw', 'draw']);
    expect(s.acts![0]!.character).toBe('front-door:ann');
    expect(s.acts![1]!.character).toBe('front-door:bo');
    expect(s.acts![0]!.payload).toEqual({ strokes: [stroke(0.2)] });
    expect(s.covered).toBe(count(cellsOf([stroke(0.2)])) + count(cellsOf([stroke(0.6)])));
    expect(s.covered).toBeGreaterThan(0);
  });

  test('overlapping draws each carry the cells they paint (ink over ink is paid for again, as a thread\'s wall counts it), and the shares sum to the cells covered', () => {
    drawWith([wallPost([stroke(0.2), stroke(0.25), stroke(0.6)])]);
    const s = wallSeen!.surface!;
    const [a, b, c] = [cellsOf([stroke(0.2)]), cellsOf([stroke(0.25)]), cellsOf([stroke(0.6)])];
    const shares = s.acts!.map((x) => (x as { share: number }).share);
    expect(shares).toEqual([count(a), count(b), count(c)]);
    expect(shares.reduce((x, y) => x + y, 0)).toBe(s.covered);
    expect(s.acts!.map((x) => (x as { places?: unknown }).places)).toEqual([[], [], []]);
  });

  test('a staged draw\'s groups are placed where they were drawn, as the server writes a draw on the post\'s current version (an empty list would drop every one to its box spot)', () => {
    const text = { kind: 'text', version: 'front-door:0', at: 2, len: 3, dx: 1, dy: 0.5 };
    const box = { kind: 'box' };
    const grouped = (anchor: unknown) => ({ strokes: [stroke(0.2)], groups: [{ anchor }] });
    drawWith([{ by: 'bo', body: 'A wall.', reactions: {}, plays: [{ card: 'slab', by: 'ann', config: {}, draws: [{ by: 'ann', draw: grouped(text) }, { by: 'bo', draw: grouped(box) }, { by: 'bo', draw: { strokes: [stroke(0.6)] } }] }] }]);
    const places = wallSeen!.surface!.acts!.map((x) => (x as { places?: unknown }).places);
    expect(places).toEqual([[{ grp: 0, place: text }], [], []]);
  });

  test('a draw painted over wholly by a later one stays live, as a thread\'s would: only a wash takes a tag off', () => {
    const wide: SurfaceStroke = { width: 0.4, aspect: 1, points: [[0.0, 0.2], [1.0, 0.2]] };
    drawWith([wallPost([stroke(0.2), wide])]);
    const s = wallSeen!.surface!;
    expect(s.acts).toHaveLength(2);
    expect(s.covered).toBe(count(cellsOf([stroke(0.2)])) + count(cellsOf([wide])));
  });

  test('a draw that paints nothing is not staged as a live Act, and costs the wall nothing', () => {
    drawWith([wallPost([stroke(0.2)], [{ by: 'bo', draw: { strokes: [] } }])]);
    const s = wallSeen!.surface!;
    expect(s.acts).toHaveLength(1);
    expect(s.covered).toBe(count(cellsOf([stroke(0.2)])));
  });

  test('a draw the card\'s rules refuse is not staged, and the others are', () => {
    drawWith([wallPost([stroke(0.2)], [{ by: 'bo', draw: 'not a draw' }, { by: 'bo', draw: { strokes: [stroke(0.6)] } }])]);
    const s = wallSeen!.surface!;
    expect(s.acts).toHaveLength(2);
    expect(s.covered).toBe(count(cellsOf([stroke(0.2)])) + count(cellsOf([stroke(0.6)])));
  });
});

describe('the front door with an effect that loads on first use', () => {
  test('the post shows its words before the effect lands, and inside it after', async () => {
    let land!: () => void;
    const gate = new Promise<void>((resolve) => { land = resolve; });
    const Effect = lazy(async () => { await gate; return { default: (props: EffectProps) => <div data-testid="effect">{props.children}</div> }; });
    renderInWorld(<FrontDoor />, { cards: [{ ...test_card, Effect }] });
    expect(screen.getByText('It plays up to three characters.')).toBeInTheDocument();
    expect(screen.queryByTestId('effect')).toBeNull();
    await act(async () => { land(); await gate; });
    expect(screen.getByTestId('effect')).toHaveTextContent('It plays up to three characters.');
  });
});

describe('the front door\'s pictures', () => {
  test('a staged wall\'s mark on a root-relative picture names it by the address the page draws it from, and the other marks are as written', () => {
    const anchor = { kind: 'image', version: 'front-door:0', n: 0, src: '/x/sheet.gif', nth: 0, x: 0.5, y: 0.5 };
    const text = { kind: 'text', version: 'front-door:0', at: 0, len: 2, dx: 1, dy: 0 };
    drawWith([{ by: 'ann', body: '[img]/x/sheet.gif[/img] Hi', reactions: {}, plays: [{ card: 'slab', by: 'ann', config: {}, draws: [{ by: 'ann', draw: { strokes: [stroke(0.2)], groups: [{ anchor }, { anchor: text }, { anchor: { kind: 'box' } }] } }] }] }]);
    const groups = (wallSeen!.surface!.acts![0]!.payload as { groups: { anchor: unknown }[] }).groups;
    expect(groups.map((g) => g.anchor)).toEqual([{ ...anchor, src: `${window.location.origin}/x/sheet.gif` }, text, { kind: 'box' }]);
  });

  test('a root-relative picture in a staged post is drawn from the page\'s own origin', () => {
    drawWith([{ by: 'ann', body: '[img]/x/sheet.gif[/img]', reactions: {} }]);
    /* Over https it is an img; over http (this test's origin) the renderer shows the same address as a link. */
    const el = document.querySelector('article.kb-act img, article.kb-act a[href$="sheet.gif"]');
    expect(el?.getAttribute('src') ?? el?.getAttribute('href')).toBe(`${window.location.origin}/x/sheet.gif`);
  });

  test('a protocol-relative picture is not rewritten, and the parser treats it as it does anywhere', () => {
    drawWith([{ by: 'ann', body: '[img]//evil.example/a.gif[/img]', reactions: {} }]);
    const srcs = [...document.querySelectorAll('article.kb-act img, article.kb-act a')].map((i) => i.getAttribute('src') ?? i.getAttribute('href'));
    expect(srcs.some((s) => s?.includes('evil.example'))).toBe(false);
    expect(srcs.some((s) => s?.startsWith(window.location.origin))).toBe(false);
  });

  describe('a post wearing a card that folds the row', () => {
    let folded: EffectProps | null = null;
    const foldUi: CardUi = { ...plain('folder', (p) => { folded = p; }), foldsRow: true };
    const folder = rulesOf('folder', {});
    const foldInstance = { ...doorInstance, cards: [...doorInstance.cards, folder] };
    const foldPosts: readonly FrontDoorPost[] = [
      { by: 'bo', body: 'Folded words.', reactions: {}, plays: [{ card: 'folder', by: 'ann', config: {} }] },
      { by: 'ann', body: 'Plain words.', reactions: {}, plays: [{ card: 'noted', by: 'bo', config: {}, state: {} }] },
    ];
    function Fold() {
      const k = useKayfa();
      return <KayfaProvider value={{ ...k, instance: foldInstance, ui: { ...k.ui, frontDoor: { ...k.ui.frontDoor, posts: foldPosts } } }}><FrontDoor /></KayfaProvider>;
    }
    const drawFold = () => renderInWorld(<Fold />, { cards: [foldUi, notedUi, test_card], instance: foldInstance });
    const article = (seq: number) => document.querySelector<HTMLElement>(`#front-door-post-${seq}`)!;

    test('the post is folded behind a bar: the effect is given the fold, the article says so, and the grid is hidden', () => {
      drawFold();
      expect(folded!.fold).toMatchObject({ open: false });
      expect(article(1)).toHaveAttribute('data-kb-fold', 'folded');
      const bar = article(1).querySelector('.kb-fold-bar') as HTMLElement;
      expect(within(bar).getByRole('button', { name: /^Show post #1 by Bo/u })).toHaveAttribute('aria-expanded', 'false');
      expect(article(1).querySelector('.kb-act-grid')).toHaveAttribute('hidden');
    });

    test('the press opens the row, and the effect is told', async () => {
      drawFold();
      const grid = article(1).querySelector('.kb-act-grid') as HTMLElement;
      const press = within(article(1)).getByRole('button', { name: /^Show post #1/u });
      expect(press).toHaveAttribute('aria-controls', grid.id);
      expect(grid.id).not.toBe('');
      await userEvent.click(press);
      expect(press).toHaveAttribute('aria-expanded', 'true');
      expect(grid).not.toHaveAttribute('hidden');
      expect(article(1)).toHaveAttribute('data-kb-fold', 'open');
      expect(folded!.fold).toMatchObject({ open: true });
    });

    test('the marks sit in the bar, not on the date row', () => {
      drawFold();
      expect(article(1).querySelector('.kb-fold-bar .kb-mark')).not.toBeNull();
      expect(article(1).querySelector('.kb-act-meta .kb-mark')).toBeNull();
    });

    test('a post whose card does not fold has no bar and no mark of a fold, and its marks stay on its date row', () => {
      drawFold();
      expect(article(2).querySelector('.kb-fold-bar')).toBeNull();
      expect(article(2)).not.toHaveAttribute('data-kb-fold');
      expect(article(2).querySelector('.kb-act-grid')).not.toHaveAttribute('hidden');
      expect(article(2).querySelector('.kb-act-meta .kb-mark')).not.toBeNull();
    });
  });
});

/* The door's post has the whole row (docs/plans/2026-11-29-origin-row-design.md, decision 5): a card that covers or fills the row is drawn over it as a thread does. */
describe('a post wearing a card that covers or fills the row', () => {
  const art = { color: 'currentColor', ink: 'currentColor', canvas: '', mark: '', credit: 'Test' };
  const curtainUi: CardUi = { key: 'curtain', art, summary: 'x', lasts: () => 'Until it ends', effect: () => 'curtain', Effect: (p) => <div>{p.children}</div>, coversRow: true, Cover: ({ cover }) => <div data-testid="door-cover"><button type="button" onClick={cover.open}>open the curtain</button></div> };
  const inkerUi: CardUi = { key: 'inker', art, summary: 'x', lasts: () => 'Until it ends', effect: () => 'inker', Effect: (p) => <div data-testid="door-ink">{p.children}</div>, fillsRow: true };
  const inst = { ...doorInstance, cards: [...doorInstance.cards, rulesOf('curtain', {}), rulesOf('inker', {})] };
  const rowPosts: readonly FrontDoorPost[] = [
    { by: 'bo', body: 'Covered words.', reactions: {}, plays: [{ card: 'curtain', by: 'ann', config: {} }] },
    { by: 'ann', body: 'Inked words.', reactions: {}, plays: [{ card: 'inker', by: 'bo', config: {} }] },
  ];
  function Row() {
    const k = useKayfa();
    return <KayfaProvider value={{ ...k, instance: inst, ui: { ...k.ui, frontDoor: { ...k.ui.frontDoor, posts: rowPosts } } }}><FrontDoor /></KayfaProvider>;
  }
  const draw = () => renderInWorld(<Row />, { cards: [curtainUi, inkerUi, test_card], instance: inst });
  const article = (seq: number) => document.querySelector<HTMLElement>(`#front-door-post-${seq}`)!;

  test('a Cover is drawn over the door\'s row until the visitor opens it', async () => {
    draw();
    const row = article(1).querySelector<HTMLElement>('[data-kb-post-row]')!;
    expect(within(row).getByTestId('door-cover')).toBeInTheDocument();
    await userEvent.click(within(row).getByRole('button', { name: 'open the curtain' }));
    expect(within(row).queryByTestId('door-cover')).toBeNull();
  });

  test('a card that fills the row mounts its effect in the door\'s row layer', () => {
    draw();
    const layer = article(2).querySelector('[data-kb-post-row] .kb-row-layer[data-kb-card="inker"]');
    expect(layer).not.toBeNull();
    expect(layer!.querySelector('[data-testid="door-ink"]')).not.toBeNull();
  });
});

/* A card that adds an emoji to the post's row (Overreaction) is heard on the door as it is in a thread: the play's chosen quadrant says what a press and the landing sound (#1857). */
describe('a door post wearing a reaction card', () => {
  const SKULL = '\u{1F480}';
  const QUADRANT_CUES = Object.fromEntries(['react.press', 'react.land'].flatMap((c) => QUADRANTS.map((q) => [`${c}:${q}`, `${c}:${q}`])));
  const world = {
    sounds: { slots: [...CUE_WORLD.sounds.slots, ...Object.keys(QUADRANT_CUES).map((key) => ({ key, src: `/${key}.mp3`, bus: 'interface' as const, caption: key, captionKind: 'incidental' as const }))] },
    glassSounds: { cues: { ...CUE_WORLD.glassSounds.cues, ...QUADRANT_CUES } },
  };
  const inst = { ...doorInstance, cards: [...doorInstance.cards, rulesOf('overreaction', { reaction: true })] };
  const posts: readonly FrontDoorPost[] = [{ by: 'bo', body: 'Skulls.', reactions: { [localKey(SKULL)]: 2 }, plays: [{ card: 'overreaction', by: 'ann', config: { emoji: SKULL, quadrant: 'excitedPositive' } }] }];
  function Reacting() {
    const k = useKayfa();
    return <KayfaProvider value={{ ...k, instance: inst, ui: { ...k.ui, frontDoor: { ...k.ui.frontDoor, posts } } }}><FrontDoor /></KayfaProvider>;
  }

  test('its emoji chip is named by the play\'s quadrant, and a press sounds that quadrant\'s press and landing', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      heard();
      renderInWorld(<Reacting />, { cards: [test_card], instance: inst, ...world });
      const chip = await screen.findByRole('button', { name: new RegExp(`^${SKULL}, Hype, added by a card`, 'u') });
      heard();
      await act(async () => { fireEvent.click(chip); await Promise.resolve(); });
      expect(heard()).toContain('react.press:excitedPositive');
      await act(async () => { await vi.advanceTimersByTimeAsync(REACTION_GRACE_MS + 400); });
      expect(heard()).toContain('react.land:excitedPositive');
    } finally { vi.useRealTimers(); }
  });
});

describe('the sound switch and the board\'s click', () => {
  test('turns the door\'s sound on without one', async () => {
    const click = boardClick();
    renderInWorld(<><FrontDoor /><BoardButton type="button">Control</BoardButton></>, { ...click.world, cards: [noisy], sounds: { slots: [...sounds.slots, ...click.world.sounds.slots] } });
    const button = screen.getByRole('button', { name: /^Sound: (on|off)$/ });
    await userEvent.click(button);
    expect(button).toHaveTextContent('Sound: on');
    expect(await click.heard()).toBe(0);
    await userEvent.click(screen.getByRole('button', { name: 'Control' }));
    expect(await click.heard()).toBe(1);
  });
});
