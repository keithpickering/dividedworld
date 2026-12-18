/** The real front door on the real instance: Below the Fold on #8 folds the row as a thread's post does, with the bar the engine draws, and It's Curtains on #10 covers its row. */
import { waitFor, within } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import { FrontDoor } from '../../../engine/ui/front-door/FrontDoor.tsx';
import { KayfaProvider, useKayfa } from '../../../engine/ui/context.tsx';
import { renderInWorld } from '../../../engine/ui/test-world.tsx';
import { instance } from '../index.ts';
import { instanceUiProblems } from '../../../engine/ui/tips/problems.ts';
import { cardsUi } from './cards.ts';
import { instanceUi } from './index.ts';
import { frontDoor } from './front-door.ts';
import { parse, type Block } from '../../../engine/ui/guide/markdown.ts';

/** The engine's frame, given the instance's own rules, cards, front door and settings. */
function RealDoor() {
  const k = useKayfa();
  return <KayfaProvider value={{ ...k, instance, ui: { ...k.ui, cards: cardsUi, frontDoor: instanceUi.frontDoor, avatars: instanceUi.avatars } }}><FrontDoor /></KayfaProvider>;
}

describe('the Divided World front door', () => {
  test('its plays stack in layer order and no post holds more plays than a day\'s minutes, so the door gives no problem', () => {
    expect(instanceUiProblems(instanceUi, instance).filter((p) => /front door/u.test(p))).toEqual([]);
  });
  test('the HUD\'s prompt is the owner\'s title and pitch', () => {
    expect(frontDoor.prompt).toEqual({ title: 'Who will you play?', line: 'Divided World: a forum and a fighting game all-in-one.' });
  });
  test('the note opens with the owner\'s line, which the page draws as its centered headline, and his pitch under it', () => {
    const [first, second] = parse(instanceUi.frontDoor.note);
    expect(first).toEqual({ t: 'p', children: [{ t: 'text', text: 'UH...NO?' }] });
    expect(second).toEqual({ t: 'p', children: [{ t: 'text', text: 'Sorry about all that. Everyone on this forum is such a Character. Want to be one too?' }] });
  });
  test('the note\'s one list has four lines, and each opens with a prose icon the instance draws', () => {
    const lists = parse(instanceUi.frontDoor.note).filter((b): b is Extract<Block, { t: 'ul' | 'ol' }> => b.t === 'ul');
    expect(lists).toHaveLength(1);
    const items = lists[0]!.items;
    expect(items.map((item) => item[0]?.t === 'icon' ? item[0].name : null)).toEqual(['masks', 'megaphone', 'cards', 'robot']);
    for (const item of items) expect(instanceUi.proseIcons?.[(item[0] as { name: string }).name]).toBeTruthy();
  });
  test('post #8 wears Below the Fold as a bar over its row, not as a bar in its words', () => {
    renderInWorld(<RealDoor />, { cards: cardsUi, instance });
    const post = document.getElementById('front-door-post-8')!;
    expect(post).toHaveAttribute('data-kb-fold', 'folded');
    const bar = post.querySelector('.kb-fold-bar') as HTMLElement;
    expect(within(bar).getByRole('button', { name: /^Show post #8/u })).toHaveAttribute('aria-expanded', 'false');
    expect(post.querySelector('.dw-fold-bar')).toBeNull();
  });
  test('post #10 is behind a curtain over its whole row, author and all, and the rest of the door is drawn while it loads', async () => {
    renderInWorld(<RealDoor />, { cards: cardsUi, instance });
    const post = document.getElementById('front-door-post-10')!;
    const row = post.querySelector('[data-kb-post-row]')!;
    expect(row.querySelector(':scope > .kb-row-cover')).not.toBeNull();
    expect(row.querySelector(':scope > .kb-postbit')).toHaveAttribute('inert');
    expect(document.getElementById('front-door-post-1')).not.toBeNull();
    await waitFor(() => expect(within(post).getByRole('button', { name: /curtain/iu })).toBeInTheDocument());
  });
});
