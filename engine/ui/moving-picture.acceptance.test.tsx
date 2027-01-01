/**
 * Acceptance for Task 2 of docs/plans/2027-01-01-moving-avatars-plan.md: a moving avatar moves beside posts and on the
 * profile, once in view and with motion on, and is the still everywhere else (cases 1 to 7).
 */
import { useState, type ReactElement } from 'react';
import { act, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { Avatar as GlassAvatar } from './glass/Avatar.tsx';
import { Avatar as ProfileAvatar } from './profile/Avatar.tsx';
import { Postbit, SquareAvatar } from './postbit/Postbit.tsx';
import { buildWorld, renderIn } from './test-world.tsx';
import type { Character } from './data/api.ts';

const at = (name: string) => `https://avatars.fake.test/${name}`;
const SQUARE = at('sq.moves.webp');
const PORTRAIT = at('tall.moves.webp');
const moved = (still: string) => still.replace('.moves.webp', '.moving.webp');

/** A character of the world, wearing these two pictures. */
async function characterWith(square: string = SQUARE, portrait: string = PORTRAIT, name = 'Pipewrench') {
  const fake = buildWorld();
  const id = fake.seed.character(fake.seed.account('me'), name, 'face');
  fake.seed.avatar(id, { square, portrait });
  const [character] = await fake.characters([id]);
  return { fake, character: character! };
}

type Surface = readonly [string, (c: Character) => ReactElement, string, 'square' | 'portrait'];
const person = (character: Character) => ({ character, posts: 3, standing: null, revealed: null });
const SURFACES: readonly Surface[] = [
  ['the side postbit', (c) => <Postbit person={person(c)} layout="side" />, '.kb-postbit-avatar img', 'portrait'],
  ['the stacked postbit', (c) => <Postbit person={person(c)} layout="stacked" />, '.kb-postbit-avatar img', 'square'],
  ['the profile', (c) => <ProfileAvatar character={c} />, '.kb-profile-avatar img', 'portrait'],
];
const PROFILE = SURFACES[2]!;

/** Renders one surface and answers its picture's address, read afresh each time. */
async function show([, draw, selector]: Surface, square?: string, portrait?: string) {
  const { fake, character } = await characterWith(square, portrait);
  renderIn(fake, draw(character));
  const img = () => document.querySelector<HTMLImageElement>(selector)!;
  return { img, src: () => img().getAttribute('src') };
}
const stillOf = (surface: Surface) => (surface[3] === 'square' ? SQUARE : PORTRAIT);

/** An IntersectionObserver that says nothing until the test does. */
function observers() {
  const live = new Set<{ tell: (inView: boolean) => void }>();
  vi.stubGlobal('IntersectionObserver', class {
    readonly els = new Set<Element>();
    constructor(readonly callback: IntersectionObserverCallback) { live.add(this); }
    observe(el: Element) { this.els.add(el); }
    unobserve(el: Element) { this.els.delete(el); }
    disconnect() { this.els.clear(); live.delete(this); }
    takeRecords() { return []; }
    tell(inView: boolean) {
      const entries = [...this.els].map((target) => ({
        target, isIntersecting: inView, intersectionRatio: inView ? 1 : 0,
        intersectionRect: { height: inView ? 100 : 0 }, rootBounds: { height: 800 }, boundingClientRect: { height: 100 },
      }));
      if (entries.length) this.callback(entries as unknown as IntersectionObserverEntry[], this as unknown as IntersectionObserver);
    }
  });
  return { say: async (inView: boolean) => { await act(async () => { for (const o of live) o.tell(inView); }); } };
}

/** A device that does or does not ask for reduced motion; every other query is answered no. */
function device(asksReduced: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: asksReduced && /prefers-reduced-motion:\s*reduce/.test(query), media: query,
    addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {},
  }));
}
const motion = (value: 'reduce' | 'full' | null) => act(async () => {
  if (value === null) document.documentElement.removeAttribute('data-kb-motion');
  else document.documentElement.setAttribute('data-kb-motion', value);
});

/** Every address any picture has had since this was called. */
function addresses() {
  const seen: (string | null)[] = [];
  const watch = new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'attributes') seen.push(r.oldValue, (r.target as Element).getAttribute('src'));
      for (const node of r.addedNodes) if (node instanceof Element) for (const img of [node, ...node.querySelectorAll('img')]) seen.push(img.getAttribute('src'));
    }
  });
  watch.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['src'], attributeOldValue: true });
  return async () => { await act(async () => {}); return seen; };
}

afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute('data-kb-motion');
});

describe('a moving avatar', () => {
  test.each(SURFACES)('1. on %s it shows the moving file once in view, which it counts as where the browser cannot say', async (...surface) => {
    const { src } = await show(surface);
    await waitFor(() => expect(src()).toBe(moved(stillOf(surface))));
  });

  test.each(SURFACES)('2. on %s it is the still until in view, and then stays moving', async (...surface) => {
    const view = observers();
    const { src } = await show(surface);
    expect(src()).toBe(stillOf(surface));
    await view.say(false);
    expect(src()).toBe(stillOf(surface));
    await view.say(true);
    await waitFor(() => expect(src()).toBe(moved(stillOf(surface))));
    await view.say(false);
    expect(src()).toBe(moved(stillOf(surface)));
  });

  test.each([
    ['Motion: Off', 'reduce', false],
    ['a device that asks for less, with no override', null, true],
  ] as const)('3. with %s it is the still and the moving address is never set; Motion: Full moves it', async (_what, override, asks) => {
    device(asks);
    await motion(override);
    const seen = addresses();
    const { src } = await show(PROFILE);
    await act(async () => {});
    expect(src()).toBe(PORTRAIT);
    expect(await seen()).not.toContain(moved(PORTRAIT));
    await motion('full');
    await waitFor(() => expect(src()).toBe(moved(PORTRAIT)));
  });

  test('3. Motion: Full moves it from the start, whatever the device asks', async () => {
    device(true);
    await motion('full');
    const { src } = await show(PROFILE);
    await waitFor(() => expect(src()).toBe(moved(PORTRAIT)));
  });

  test.each(SURFACES)('4. on %s, turning motion off puts the still back at once, and on starts it again', async (...surface) => {
    const { src } = await show(surface);
    await waitFor(() => expect(src()).toBe(moved(stillOf(surface))));
    await motion('reduce');
    await waitFor(() => expect(src()).toBe(stillOf(surface)));
    await motion('full');
    await waitFor(() => expect(src()).toBe(moved(stillOf(surface))));
  });

  test.each(SURFACES)('5. on %s, a moving file that fails to load gives the still back', async (...surface) => {
    const { img, src } = await show(surface);
    await waitFor(() => expect(src()).toBe(moved(stillOf(surface))));
    fireEvent.error(img());
    await waitFor(() => expect(src()).toBe(stillOf(surface)));
  });

  test('5. after a failure it stays the still until the avatar\'s address changes', async () => {
    const { fake, character } = await characterWith();
    const next = { ...character, avatarPortrait: at('new.moves.webp') };
    function Swap() {
      const [c, set] = useState(character);
      return <><button type="button" onClick={() => set(next)}>swap</button><ProfileAvatar character={c} /></>;
    }
    renderIn(fake, <Swap />);
    const img = () => document.querySelector<HTMLImageElement>(PROFILE[2])!;
    await waitFor(() => expect(img().getAttribute('src')).toBe(moved(PORTRAIT)));
    fireEvent.error(img());
    await waitFor(() => expect(img().getAttribute('src')).toBe(PORTRAIT));
    await motion('reduce');
    await motion('full');
    expect(img().getAttribute('src')).toBe(PORTRAIT);
    fireEvent.click(document.querySelector('button')!);
    await waitFor(() => expect(img().getAttribute('src')).toBe(at('new.moving.webp')));
  });

  test.each(SURFACES)('6. on %s an address that does not say it moves is never changed [holds]', async (...surface) => {
    await motion('full');
    const seen = addresses();
    const still = at('plain.webp');
    const { src } = await show(surface, still, still);
    await act(async () => {});
    expect(src()).toBe(still);
    expect((await seen()).filter((a) => a !== null && a !== still)).toEqual([]);
  });

  test('7. the fold bar\'s square and the glass avatar keep the still [holds]', async () => {
    await motion('full');
    const { fake, character } = await characterWith();
    renderIn(fake, <><SquareAvatar character={character} /><GlassAvatar src={SQUARE} name="Pipewrench" /></>);
    await act(async () => {});
    expect(document.querySelector('.kb-fold-avatar img')!.getAttribute('src')).toBe(SQUARE);
    expect(document.querySelector('.kb-avatar img')!.getAttribute('src')).toBe(SQUARE);
  });
});
