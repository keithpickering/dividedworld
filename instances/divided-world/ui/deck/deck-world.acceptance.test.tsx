/**
 * Acceptance, Task 7: the deck's stage and its world (docs/plans/2026-12-21-effects-deck-plan.md).
 * Seeds world.sample.json into a fake and reads it back as a reader does; renders the deck's story.
 */
import { cleanup, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { createFake, type Fake } from '../../../../engine/ui/data/fake.ts';
import { allowSoftwareMotion, softwareMotionAllowed } from '../../../../engine/ui/glass/haze-motion.ts';
import { buildWorld, renderIn } from '../../../../engine/ui/test-world.tsx';
import { instance } from '../../index.ts';
import { forcedFogLevel, forceFogLevel } from '../hot-box/ladder.ts';
import { FILM_CAST } from '../hype/stage-world.ts';
import { softwareAllowed, allowSoftware } from '../steel-chair/solid.ts';
import { seedDeck } from './deck-world.ts';
import meta, { Stage } from './Deck.board.stories.tsx';
import sample from './world.sample.json';

afterEach(() => { cleanup(); allowSoftwareMotion(false); allowSoftware(false); forceFogLevel(null); });

const snap: any = sample;
const CARDS = instance.cards.map((c) => c.key);

function seeded() {
  const fake: Fake = createFake({ instance });
  const world = seedDeck(fake, snap);
  const reader = fake.seed.account('deck-test-reader');
  fake.signInAs(reader);
  return { fake, world };
}

/** Every post of a snapshot thread as [seq, words, date, author's name]. */
function postsOf(t: any): [number, string, string, string][] {
  const out: [number, string, string, string][] = [];
  for (const page of t.pages) for (const a of page.acts) if (a.kind === 'post') out.push([a.seq, a.currentPayload.body, a.createdAt, t.profiles[a.character].character.name]);
  return out;
}

describe('seedDeck', () => {
  test('seeding world.sample.json holds its two threads and every post of them, with their authors, dates and words', async () => {
    const { fake, world } = seeded();
    expect(snap.threads).toHaveLength(2);
    expect(world.threads).toHaveLength(2);
    for (const [i, t] of snap.threads.entries()) {
      const id = world.threads[i]!;
      const summary = await fake.thread(id);
      expect(summary, `thread ${i} is seeded`).not.toBeNull();
      expect(summary!.title).toBe(t.thread.title);
      const wanted = postsOf(t);
      const got: [number, string, string, string][] = [];
      const last = Math.max(1, Math.ceil(summary!.lastSeq / instance.settings.postsPerPage));
      for (let p = 1; p <= last; p++) {
        const page = await fake.threadPage(id, { page: p }, null, CARDS);
        for (const a of page!.acts) if (a.kind === 'post') got.push([a.seq!, (a.currentPayload as any).body, a.createdAt, (await fake.profilePage(a.character!))!.character.name]);
      }
      expect(got).toEqual(wanted);
      expect(wanted.length).toBeGreaterThan(0);
    }
  });

  test('signed in as `others`, myCharacters() holds every snapshot character and no seat; as each seat\'s account, that seat\'s character and no snapshot character', async () => {
    const { fake, world } = seeded();
    const authors = new Set<string>();
    for (const id of world.threads) {
      const summary = await fake.thread(id);
      const last = Math.max(1, Math.ceil(summary!.lastSeq / instance.settings.postsPerPage));
      for (let p = 1; p <= last; p++) for (const a of (await fake.threadPage(id, { page: p }, null, CARDS))!.acts) if (a.character) authors.add(a.character);
    }
    expect(authors.size).toBeGreaterThan(0);
    expect(typeof world.others).toBe('string');
    expect(world.others.length).toBeGreaterThan(0);
    fake.signInAs(world.others);
    const theirs = new Set((await fake.myCharacters()).map((c) => c.id));
    for (const c of authors) expect(theirs.has(c), `others does not hold snapshot character ${c}`).toBe(true);
    for (const c of FILM_CAST) {
      const seat = world.seats[c.key];
      expect(seat, `a seat for ${c.key}`).toBeDefined();
      expect(theirs.has(seat!.character), `others holds seat ${c.key}`).toBe(false);
    }
    for (const c of FILM_CAST) {
      const seat = world.seats[c.key]!;
      fake.signInAs(seat.account);
      const mine = (await fake.myCharacters()).map((x) => x.id);
      expect(mine, `${c.key}'s account holds its character`).toContain(seat.character);
      for (const a of authors) expect(mine.includes(a), `${c.key}'s account holds snapshot character ${a}`).toBe(false);
      fake.signInAs(world.others);
      expect((await fake.profilePage(seat.character))!.character.name).toBe(c.key === 'tweener' ? 'Reply Guy' : c.name);
    }
  });

  test('no snapshot character has a class a reader\'s view shows', async () => {
    const { fake, world } = seeded();
    const sampleShows = Object.values<any>(snap.threads[0].profiles).some((p) => p.reveals.length > 0 || p.turns.length > 0);
    expect(sampleShows, 'the sample itself carries a class a reader could see').toBe(true);
    let seen = 0;
    for (const id of world.threads) {
      const summary = await fake.thread(id);
      expect(summary).not.toBeNull();
      for (const a of (await fake.threadPage(id, { page: 1 }, null, CARDS))!.acts) {
        if (!a.character) continue;
        const profile = await fake.profilePage(a.character);
        expect(profile).not.toBeNull();
        expect(profile!.reveals).toEqual([]);
        expect(profile!.turns).toEqual([]);
        seen++;
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  test('no play of the snapshot is on a post when seeding ends, and each is kept as data', async () => {
    const { fake, world } = seeded();
    const wanted = snap.threads.flatMap((t: any) => t.pages.flatMap((p: any) => p.plays));
    expect(wanted.length).toBeGreaterThan(0);
    expect(world.plays).toHaveLength(wanted.length);
    const play: any = world.plays[0]!;
    for (const k of ['post', 'caster', 'card', 'config', 'seed', 'id']) expect(play, `a play carries ${k}`).toHaveProperty(k);
    expect(play.card).toBe(wanted[0].payload.card);
    for (const id of world.threads) {
      const page = await fake.threadPage(id, { page: 1 }, null, CARDS);
      expect(page, 'the thread is seeded').not.toBeNull();
      expect(page!.acts.length).toBeGreaterThan(0);
      expect(page!.plays).toEqual([]);
      expect(page!.acts.filter((a) => a.kind === 'card')).toEqual([]);
    }
  });
});

describe('the deck story', () => {
  function draw() {
    const fake = buildWorld(undefined, instance);
    const parameters: any = { ...meta.parameters, ...Stage.parameters };
    parameters.world?.(fake, instance);
    const Base = meta.component!;
    const Host = () => ((Stage as any).render ? (Stage as any).render(Stage.args ?? {}, {}) : <Base {...(Stage.args as object)} />);
    return renderIn(fake, <Host />, { instance });
  }

  test('rendered, it sets softwareMotionAllowed(), softwareAllowed() and forcedFogLevel() to true, true and 0, and once unmounted false, false and null', async () => {
    expect(softwareMotionAllowed()).toBe(false);
    expect(softwareAllowed()).toBe(false);
    expect(forcedFogLevel()).toBeNull();
    const { unmount } = draw();
    await waitFor(() => {
      expect(softwareMotionAllowed()).toBe(true);
      expect(softwareAllowed()).toBe(true);
      expect(forcedFogLevel()).toBe(0);
    }, { timeout: 5000 });
    unmount();
    expect(softwareMotionAllowed()).toBe(false);
    expect(softwareAllowed()).toBe(false);
    expect(forcedFogLevel()).toBeNull();
  });

  test('the rendered stage\'s root (the first element child of the render container) carries data-deck-world="sample" when not asked for the snapshot', async () => {
    const { container } = draw();
    await waitFor(() => expect(container.firstElementChild?.getAttribute('data-deck-world')).toBe('sample'), { timeout: 5000 });
  });
});
