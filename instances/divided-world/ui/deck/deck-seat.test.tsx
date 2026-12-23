/** `window.__kbDeck.seatAs` (tools/deck/take.mjs's `seatAs`): the seat changes in place, with the stage's look, and the view is drawn again. */
import { cleanup, fireEvent, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { allowSoftwareMotion } from '../../../../engine/ui/glass/haze-motion.ts';
import { hudKey } from '../../../../engine/ui/player.tsx';
import { buildWorld, renderIn, testGlass } from '../../../../engine/ui/test-world.tsx';
import { instance } from '../../index.ts';
import { SERVE } from '../../../../tools/hype/stage.mjs';
import { forceFogLevel } from '../hot-box/ladder.ts';
import { allowSoftware } from '../steel-chair/solid.ts';
import meta, { Stage } from './Deck.board.stories.tsx';

afterEach(() => { cleanup(); allowSoftwareMotion(false); allowSoftware(false); forceFogLevel(null); delete window.__kbDeck; globalThis.localStorage?.clear(); });

async function stage() {
  const fake = buildWorld(undefined, instance);
  const parameters: any = { ...meta.parameters, ...Stage.parameters };
  parameters.world?.(fake, instance);
  const Base = meta.component!;
  renderIn(fake, <Base {...(Stage.args as object)} />, { instance, glass: testGlass });
  await waitFor(() => expect(window.__kbDeck).toBeDefined(), { timeout: 5000 });
  return { fake, deck: window.__kbDeck! };
}
const me = async (fake: any) => (await fake.myCharacters()).map((c: any) => c.id);

describe('seatAs', () => {
  test('signs in as the seat, holds its character for the HUD, keeps the look, says so in `seat`, and draws the view again', async () => {
    const { fake, deck } = await stage();
    await deck.look('house', 'dark');
    const before = document.querySelector('article.kb-act');
    await deck.seatAs('snuckles');
    expect(deck.seat).toBe('snuckles');
    expect(window.__kbDeck!.seat).toBe('snuckles');
    const seat = deck.seats['snuckles']!;
    expect(await me(fake)).toEqual([seat.character]);
    expect(localStorage.getItem(hudKey(seat.account))).toBe(seat.character);
    expect(await fake.preferences()).toMatchObject({ theme: 'house', mode: 'dark', motion: 'full', gameSound: 'on', captions: 'off' });
    await waitFor(() => { const now = document.querySelector('article.kb-act'); expect(now).not.toBeNull(); expect(now).not.toBe(before); }, { timeout: 5000 });
  });

  test('with a label in, a change of seat leaves one thread on the page, not the old beside the new', async () => {
    const { deck } = await stage();
    await waitFor(() => expect(document.querySelector('article.kb-act')).not.toBeNull(), { timeout: 5000 });
    /* The label and the view are siblings: whichever take the label is on and whatever view the stage is on, a change of seat redraws one thread. */
    const said: string[] = [];
    const error = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => { said.push(a.map(String).join(' ')); });
    for (const seat of ['snuckles', null, 'roboto', 'accountant']) {
      deck.label('whoops');
      await waitFor(() => expect(document.querySelector('.kb-deck-label')).not.toBeNull());
      await deck.seatAs(seat);
      await new Promise((r) => setTimeout(r, 100));
      expect(document.querySelectorAll('#post-1')).toHaveLength(1);
    }
    error.mockRestore();
    /* Two siblings under one key leave React free to keep a stale view beside the new one, as the film's browser did (two HUDs after a second change of seat). */
    expect(said.filter((m) => /same key/.test(m))).toEqual([]);
    await waitFor(() => expect(document.querySelectorAll('section[aria-label="Game HUD"]').length).toBeGreaterThan(0), { timeout: 5000 });
    await new Promise((r) => setTimeout(r, 300));
    expect(document.querySelectorAll('#post-1')).toHaveLength(1);
    expect(document.querySelectorAll('section[aria-label="Game HUD"]')).toHaveLength(1);
  });

  test('null seats the reader, who holds no character', async () => {
    const { fake, deck } = await stage();
    await deck.seatAs('accountant');
    await deck.seatAs(null);
    expect(deck.seat).toBeNull();
    expect(await me(fake)).toEqual([]);
  });

  test('a key that is no seat is refused, naming it, and the seat stays', async () => {
    const { deck } = await stage();
    await expect(deck.seatAs('nobody')).rejects.toThrow(/nobody/);
    expect(deck.seat).toBeNull();
  });
});

/** The character the HUD plays, as its plate names it (the picker beside it lists every one the account holds). */
async function playing(name: string) {
  await waitFor(() => expect(document.querySelector('section[aria-label="Game HUD"] .kb-hud-name')?.textContent).toBe(name), { timeout: 5000 });
}

describe('seatAs an author', () => {
  test('signs in as the author and the HUD plays that character, from one author to another of the same account and back from a seat', async () => {
    const { fake, deck } = await stage();
    const [a, b] = Object.keys(deck.authors) as [string, string];
    for (const name of [a, b, a]) {
      await deck.seatAs(`author:${name}`);
      expect(deck.seat).toBe(`author:${name}`);
      expect(await me(fake)).toContain(deck.authors[name]!.character);
      expect(localStorage.getItem(hudKey(deck.others))).toBe(deck.authors[name]!.character);
      await playing(name);
    }
    await deck.seatAs('snuckles');
    await playing('Snuckles');
    await deck.seatAs(`author:${b}`);
    await playing(b);
  });

  test('a mask swapped by hand on the HUD stays through a change of look', async () => {
    const { deck } = await stage();
    const [a, b] = Object.keys(deck.authors) as [string, string];
    await deck.seatAs(`author:${a}`);
    await playing(a);
    fireEvent.change(document.querySelector('section[aria-label="Game HUD"] .kb-hud-swap select')!, { target: { value: deck.authors[b]!.character } });
    await playing(b);
    await deck.look('house', 'dark');
    await waitFor(() => expect(document.documentElement.getAttribute('data-kb-mode')).toBe('dark'));
    await playing(b);
  });

  test('`seatOf` gives a seat or an author its player and character', async () => {
    const { deck } = await stage();
    const [a] = Object.keys(deck.authors) as [string];
    expect(deck.seatOf('accountant')).toEqual(deck.seats['accountant']);
    expect(deck.seatOf(`author:${a}`)).toEqual(deck.authors[a]);
  });

  test("`signBack` puts the page's own seat back after a take signed in as another, the HUD playing its character", async () => {
    const { fake, deck } = await stage();
    const [, b] = Object.keys(deck.authors) as [string, string];
    await deck.seatAs(`author:${b}`);
    await playing(b);
    deck.fake.signInAs(deck.seats['roboto']!.account);
    await playing('Human Josh');
    deck.signBack();
    await playing(b);
    await deck.seatAs(null);
    deck.signBack();
    expect(await me(fake)).toEqual([]);
  });

  test('a name that is no author is refused, naming the seats and the authors there are, and the seat stays', async () => {
    const { deck } = await stage();
    const [a] = Object.keys(deck.authors) as [string];
    for (const key of ['author:Nobody', 'constructor', 'author:constructor', a]) {
      await expect(deck.seatAs(key)).rejects.toThrow(new RegExp(`${key}[\\s\\S]*snuckles[\\s\\S]*author:${a}`));
    }
    expect(deck.seat).toBeNull();
  });
});

describe('the address', () => {
  /* The story reads the address as its module loads, so it is loaded afresh, with everything it draws with. */
  async function at(query: string) {
    window.history.replaceState(null, '', query);
    vi.resetModules();
    const [{ default: fresh, Stage: story }, world, index] = await Promise.all([import('./Deck.board.stories.tsx'), import('../../../../engine/ui/test-world.tsx'), import('../../index.ts')]);
    const fake = world.buildWorld(undefined, index.instance);
    (fresh.parameters as any).world(fake, index.instance);
    const Base = fresh.component!;
    world.renderIn(fake, <Base {...(story.args as object)} />, { instance: index.instance, glass: world.testGlass });
    await waitFor(() => expect(window.__kbDeck).toBeDefined(), { timeout: 5000 });
    return window.__kbDeck!;
  }
  afterEach(() => { window.history.replaceState(null, '', '/'); });

  test('`world=snapshot` reads world.json, and says so', async () => {
    const deck = await at('?world=snapshot');
    expect(deck.read).toBe('snapshot');
    expect(document.querySelector('[data-deck-world="snapshot"]')).not.toBeNull();
    expect(Object.keys(deck.authors).sort()).toEqual(['Grok', 'Hotel Mario', 'Johnny', 'Snuckles', 'Spritey']);
    for (const [name, { character }] of Object.entries(deck.authors)) {
      const file = name.toLowerCase().replace(' ', '');
      const drawn = (await deck.fake.profilePage(character))!.character;
      expect(drawn.avatarSquare).toMatch(new RegExp(`${file}[-_]square`));
      expect(drawn.avatarPortrait).toMatch(new RegExp(`${file}[-_]portrait`));
    }
  });

  test('`as=author:<name>` seats that author, the HUD playing it', async () => {
    const deck = await at('?world=snapshot&as=author:Johnny');
    expect(deck.seat).toBe('author:Johnny');
    await playing('Johnny');
    expect(localStorage.getItem(hudKey(deck.authors['Johnny']!.account))).toBe(deck.authors['Johnny']!.character);
  });

  /* One player behind two authors would show as Edit on both's posts, and as both in the picker (#2447). The chair thread's posts are Hotel Mario's, then others'. */
  test.each(['Hotel Mario', 'Johnny', 'Snuckles'])('signed in as %s, no other author\'s post offers Edit, and the mask picker lists that author alone', async (name) => {
    const deck = await at('?world=snapshot&view=thread:1');
    const posts = (await deck.fake.acts(deck.threads[1]!, 1, 100)).filter((a) => a.kind === 'post');
    const mine = posts.map((a) => a.character === deck.authors[name]!.character);
    expect(new Set(mine).size, 'the thread holds the author\'s posts and another\'s').toBe(2);
    await deck.seatAs(`author:${name}`);
    await playing(name);
    const edits = () => posts.map((a) => [...(document.querySelector(`#post-${a.seq}`)?.closest('article')?.querySelectorAll('.kb-act-foot button') ?? [])].some((b) => b.textContent === 'Edit'));
    await waitFor(() => expect(edits()).toContain(true), { timeout: 5000 });
    expect(edits()).toEqual(mine);
    expect([...document.querySelectorAll('section[aria-label="Game HUD"] .kb-hud-select option')].map((o) => o.textContent)).toEqual([name]);
  });

  /* The five are real characters of the owner's instance, and the class each is seeded with is made up for the film (#2447). */
  test('the HUD names no class for any of the five real characters, and names it for the film\'s own cast', async () => {
    const deck = await at('?world=snapshot');
    const line = () => document.querySelector('section[aria-label="Game HUD"] .kb-hud-class-line')!;
    for (const [key, name, shown] of [['author:Grok', 'Grok', false], ['snuckles', 'Snuckles', true], ['author:Snuckles', 'Snuckles', false], ['author:Spritey', 'Spritey', false], ['accountant', 'Serious Deer', true], ['author:Johnny', 'Johnny', false], ['author:Hotel Mario', 'Hotel Mario', false]] as const) {
      await deck.seatAs(key);
      await playing(name);
      expect(line().textContent, `${key} has a class line to hide or show`).not.toBe('');
      expect(getComputedStyle(line()).display === 'none', `${key}'s class is ${shown ? 'shown' : 'hidden'}`).toBe(!shown);
      expect(getComputedStyle(document.querySelector('section[aria-label="Game HUD"] .kb-hud-plate-in')!).alignContent === 'center', `${key}'s plate centers what is left`).toBe(!shown);
    }
  });

  test('a seat\'s HUD names no class of a real character a take signs in as without a change of seat', async () => {
    const deck = await at('?world=snapshot&as=snuckles');
    await playing('Snuckles');
    deck.fake.signInAs(deck.authors['Johnny']!.account);
    await playing('Johnny');
    expect(getComputedStyle(document.querySelector('section[aria-label="Game HUD"] .kb-hud-class-line')!).display).toBe('none');
  });

  /* A post draws a picture only from an https address; any other stays on the page as `[img]…[/img]`, which no wait for the posts' pictures notices. */
  test('the Wiggler post draws its sheet, from the address the camera answers', async () => {
    await at('?world=snapshot&view=thread:2');
    await waitFor(() => expect(document.querySelector('#post-1')).not.toBeNull(), { timeout: 5000 });
    const post = document.querySelector('#post-1')!.closest('article')!;
    expect([...post.querySelectorAll('img.kb-bb-img')].map((i) => i.getAttribute('src'))).toEqual(Object.keys(SERVE));
    expect(post.textContent).not.toContain('[img]');
  });
});
