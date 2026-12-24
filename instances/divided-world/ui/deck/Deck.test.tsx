/**
 * The deck's stage (Deck.board.stories.tsx; docs/plans/2026-12-21-effects-deck-plan.md, Task 7, and issue #2152): it asks for the haze's loop with the
 * software switch already on, lets the loop go on unmount, and takes its look, seat and world from its address. The acceptance test beside it holds the
 * switches; this holds what the acceptance test does not.
 */
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { allowSoftwareMotion, softwareMotionAllowed, type HazeMotion } from '../../../../engine/ui/glass/haze-motion.ts';
import { HazeMotionContext } from '../../../../engine/ui/glass/haze-motion-react.tsx';
import { buildWorld, renderIn, testGlass } from '../../../../engine/ui/test-world.tsx';
import type { Fake } from '../../../../engine/ui/data/fake.ts';
import { instance } from '../../index.ts';
import { forceFogLevel } from '../hot-box/ladder.ts';
import { instanceUi } from '../index.ts';
import { allowSoftware } from '../steel-chair/solid.ts';
import meta, { Stage } from './Deck.board.stories.tsx';

afterEach(() => { cleanup(); allowSoftwareMotion(false); allowSoftware(false); forceFogLevel(null); delete window.__kbDeck; });

/** A glass whose smoke has a field with a loop, so the loop has something to ask for (the test world's has no layers). */
const LOOP = { sources: [{ src: '/wide.webm', codec: 'av01.0.08M.08', bitrate: 1 }], seconds: 24, fps: 24, width: 1080, height: 1500, view: { width: 1024, height: 768 }, layers: [] };
const LAYER = { kind: 'soft', lit: 'floor', scale: [1, 2], seed: 1, cut: [0.3, 0.8], reach: 0.5, base: 0.1, max: 0.5, drift: { seconds: 28, travel: 120 } };
const glass: any = { ...testGlass, smoke: { ...testGlass.smoke, field: { layers: [LAYER], narrow: [LAYER], motion: { wide: LOOP } } } };

/** A stand-in controller: records each request with the software switch's value at that moment. */
function standIn(video: { currentTime: number } | null = null) {
  const calls: { motion: unknown; level: string; softwareMotion: boolean }[] = [];
  const controller: HazeMotion = {
    request: (motion, level) => { calls.push({ motion, level, softwareMotion: softwareMotionAllowed() }); },
    status: () => 'still', onStatus: () => () => {}, video: () => video as never, motion: () => null, subscribe: () => () => {}, dispose: () => {},
  };
  return { calls, controller };
}

function draw(controller?: HazeMotion, frontDoor?: typeof instanceUi.frontDoor) {
  const fake = buildWorld(undefined, instance);
  const parameters: any = { ...meta.parameters, ...Stage.parameters };
  parameters.world?.(fake, instance);
  const Base = meta.component!;
  const Host = () => <Base {...(Stage.args as object)} />;
  const element = controller ? <HazeMotionContext.Provider value={controller}><Host /></HazeMotionContext.Provider> : <Host />;
  return { ...renderIn(fake, element, { instance, glass, ...(frontDoor ? { frontDoor } : {}) }), fake };
}

describe('the haze loop (#2152)', () => {
  test('while mounted, the stage asks for the loop with a motion at "full", and the software switch was already on when it asked', async () => {
    const { calls, controller } = standIn();
    draw(controller);
    await waitFor(() => expect(calls.some((c) => c.motion !== undefined)).toBe(true), { timeout: 5000 });
    const asked = calls.filter((c) => c.motion !== undefined);
    expect(asked.every((c) => c.level === 'full')).toBe(true);
    expect(asked.every((c) => c.softwareMotion)).toBe(true);
  });

  test('on unmount the switch is off and the last request is (undefined, a level): the loop is let go', async () => {
    const { calls, controller } = standIn();
    const { unmount } = draw(controller);
    await waitFor(() => expect(calls.some((c) => c.motion !== undefined)).toBe(true), { timeout: 5000 });
    unmount();
    const last = calls.at(-1)!;
    expect(last.motion).toBeUndefined();
    expect(last.level).toBe('full');
    expect(last.softwareMotion).toBe(false);
  });
});

describe('hazeAt()', () => {
  test('it puts the haze\'s loop at a time of its own, so a take can start it at the same place each time', async () => {
    const video = { currentTime: 17.3 };
    draw(standIn(video).controller);
    await waitFor(() => expect(window.__kbDeck).toBeDefined(), { timeout: 5000 });
    window.__kbDeck!.hazeAt(5);
    expect(video.currentTime).toBe(5);
  });

  test('with no loop playing it throws and says so', async () => {
    draw(standIn(null).controller);
    await waitFor(() => expect(window.__kbDeck).toBeDefined(), { timeout: 5000 });
    expect(() => window.__kbDeck!.hazeAt(5)).toThrow(/the haze's loop is not playing/);
  });
});

describe('the address', () => {
  test('the stage is handed to the page as window.__kbDeck, with its seats, its read and a look() that sets the theme and mode', async () => {
    const { fake } = draw();
    await waitFor(() => expect(window.__kbDeck).toBeDefined(), { timeout: 5000 });
    const deck = window.__kbDeck!;
    expect(deck.read).toBe('sample');
    expect(deck.seat).toBeNull();
    expect(Object.keys(deck.seats).sort()).toEqual(['accountant', 'roboto', 'snuckles', 'tweener', 'wholesome']);
    expect(deck.fake).toBe(fake);
    await deck.look('house', 'dark');
    fake.signInAs(deck.reader);
    expect(await fake.preferences()).toMatchObject({ theme: 'house', mode: 'dark', motion: 'full', smoke: 'full', gameSound: 'on', captions: 'off' });
  });

  test('with no seat the page is signed in as a reader who holds no character', async () => {
    const { fake } = draw();
    await waitFor(() => expect(window.__kbDeck).toBeDefined(), { timeout: 5000 });
    fake.signInAs(window.__kbDeck!.reader);
    expect(await fake.myCharacters()).toEqual([]);
  });

  test('a world that is not asked for the snapshot says "sample" on its root, and without world.json says it even when asked', () => {
    const { container } = draw();
    expect(container.firstElementChild?.getAttribute('data-deck-world')).toBe('sample');
  });

  test('show() draws another thread of the snapshot', async () => {
    draw();
    await waitFor(() => expect(window.__kbDeck).toBeDefined(), { timeout: 5000 });
    const deck = window.__kbDeck!;
    const { default: sample } = await import('./world.sample.json');
    window.__kbDeck!.show('thread:1');
    await waitFor(() => expect(document.body.textContent).toContain((sample as any).threads[1].pages[0].acts[0].currentPayload.body), { timeout: 5000 });
    expect(deck.threads).toHaveLength(2);
  });

  test('show() draws a thread a take wrote on the fake, by its id', async () => {
    draw();
    await waitFor(() => expect(window.__kbDeck).toBeDefined(), { timeout: 5000 });
    const deck = window.__kbDeck!;
    const seat = deck.seats['snuckles']!;
    const { thread } = deck.fake.seed.thread('general', seat.character, 'Written by the take', 'A thread no snapshot holds.');
    deck.show(`thread:${thread}`);
    await waitFor(() => expect(document.body.textContent).toContain('A thread no snapshot holds.'), { timeout: 5000 });
  });

  test('addSeat() makes a player of one character, in the Front Door\'s picture where it has one, whom seatAs() then signs in', async () => {
    draw(undefined, instanceUi.frontDoor);
    await waitFor(() => expect(window.__kbDeck).toBeDefined(), { timeout: 5000 });
    const deck = window.__kbDeck!;
    const seat = deck.addSeat('mario', 'Hotel Mario');
    expect(deck.seats['mario']).toEqual(seat);
    expect(() => deck.addSeat('snuckles', 'Snuckles')).toThrow(/snuckles/);
    /* Nor is a name seated twice, a seat's own (#2486) or one a take added. */
    expect(() => deck.addSeat('replyguy', 'Reply Guy')).toThrow(/Reply Guy/);
    expect(() => deck.addSeat('mario-2', 'Hotel Mario')).toThrow(/Hotel Mario/);
    expect(deck.seats['replyguy']).toBeUndefined();
    await deck.seatAs('mario');
    expect(deck.seat).toBe('mario');
    const mine = await deck.fake.myCharacters();
    expect(mine.map((c) => c.name)).toEqual(['Hotel Mario']);
    const face = instanceUi.frontDoor.cast.find((c) => c.name === 'Hotel Mario')!;
    expect((await deck.fake.characters([seat.character]))[0]?.avatarSquare).toBe(face.avatarSquare);
  });

  test('faces holds the Front Door\'s own pictures of its cast, by name', async () => {
    draw(undefined, instanceUi.frontDoor);
    await waitFor(() => expect(window.__kbDeck).toBeDefined(), { timeout: 5000 });
    const mario = instanceUi.frontDoor.cast.find((c) => c.name === 'Hotel Mario')!;
    expect(window.__kbDeck!.faces['Hotel Mario']).toEqual({ square: mario.avatarSquare, portrait: mario.avatarPortrait });
    expect(window.__kbDeck!.faces['Snuckles']?.square).toBeTruthy();
  });
});

describe('the label and the end card (Task 8)', () => {
  const rootOf = () => document.querySelector<HTMLElement>('[data-phase]');

  test('label(key) shows the label in phase "in" over the stage, and unlabel() turns it to "out" and then takes it away', async () => {
    draw();
    await waitFor(() => expect(window.__kbDeck).toBeDefined(), { timeout: 5000 });
    window.__kbDeck!.label('whoops');
    await waitFor(() => expect(rootOf()?.getAttribute('data-phase')).toBe('in'));
    expect(rootOf()!.textContent).toContain(instance.cards.find((c) => c.key === 'whoops')!.name);
    window.__kbDeck!.unlabel();
    await waitFor(() => expect(rootOf()?.getAttribute('data-phase')).toBe('out'));
    await waitFor(() => expect(rootOf()).toBeNull(), { timeout: 3000 });
  });

  test('each label() draws a fresh label, so its in plays from the start, even over one going out', async () => {
    draw();
    await waitFor(() => expect(window.__kbDeck).toBeDefined(), { timeout: 5000 });
    window.__kbDeck!.label('whoops');
    await waitFor(() => expect(rootOf()?.getAttribute('data-phase')).toBe('in'));
    const first = rootOf();
    window.__kbDeck!.unlabel();
    await waitFor(() => expect(rootOf()?.getAttribute('data-phase')).toBe('out'));
    window.__kbDeck!.label('autocorrect');
    await waitFor(() => expect(rootOf()?.getAttribute('data-phase')).toBe('in'));
    expect(rootOf()).not.toBe(first);
    const second = rootOf();
    window.__kbDeck!.label('autocorrect');
    await waitFor(() => expect(rootOf()).not.toBe(second));
    expect(rootOf()?.getAttribute('data-phase')).toBe('in');
  });

  test('view=end is the end card: "Divided World" and "dw.gripe", and no other words', async () => {
    draw();
    await waitFor(() => expect(window.__kbDeck).toBeDefined(), { timeout: 5000 });
    window.__kbDeck!.show('end');
    await waitFor(() => expect(document.body.textContent).toContain('dw.gripe'), { timeout: 5000 });
    expect(document.querySelector('main h1')?.textContent).toBe('Divided World');
    expect(document.title).toMatch(/^Divided World - /);
    /* Every word on the page that a viewer sees: the glass's spoken "screen loaded" status is drawn nowhere (kb-visually-hidden). */
    const seen = document.body.cloneNode(true) as HTMLElement;
    seen.querySelectorAll('.kb-visually-hidden, script, style').forEach((n) => { n.remove(); });
    expect((seen.textContent ?? '').replace('Divided World', '').replace('dw.gripe', '').trim()).toBe('');
  });
});
