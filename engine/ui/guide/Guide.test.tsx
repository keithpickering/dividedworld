/**
 * The Strategy Guide at /guide (the onboarding plan's Task 8; the design's sections 8 and 10; boards
 * docs/research/2026-11-02-onboarding/02-guide.html and 04-phone.html): the instance's Markdown, its markers filled from the live
 * instance and its numbers from the live settings, with contents that stay in view and mark the section on screen. What a class shows is
 * the class card's own entry (its description, its marks), and only the hint is the guide's.
 */
import fs from 'node:fs';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { CardRules } from '../../rules/cards.ts';
import type { CardUi } from '../cards/types.ts';
import type { Instance } from '../../rules/types.ts';
import type { ScreenSettings } from '../data/api.ts';
import { buildWorld, renderIn, renderInWorld, testInstance } from '../test-world.tsx';
import type { ClassLook, GuideUi } from '../types.ts';
import { Guide } from './Guide.tsx';
import { KayfaProvider, useKayfa } from '../context.tsx';

beforeEach(() => { localStorage.clear(); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const HINTS = { face: 'Get behind the posts you like.', heel: 'Being hated is a living.' };
const guide = (markdown: string): GuideUi => ({ markdown, hints: HINTS });
const instance: Instance = { ...testInstance, developer: { name: 'Gabe', tagline: 'Made this. Sorry.', avatar: 'gabe' } };

interface Options { readonly path?: string; readonly settings?: Partial<ScreenSettings>; readonly cards?: readonly CardUi[] }
const page = (markdown: string, o: Options = {}) =>
  renderInWorld(<Guide />, { path: o.path ?? '/guide', instance, guide: guide(markdown), ...(o.settings ? { settings: o.settings } : {}), ...(o.cards ? { cards: o.cards } : {}) });

const sectionOf = (title: string) => screen.getByRole('region', { name: title });
const contents = () => screen.getByRole('navigation', { name: 'Guide contents' });

/** A stand-in for the browser's observer, which jsdom lacks: it keeps what is watched, and the test says what comes into view. */
function stubObserver() {
  const watched = new Set<Element>();
  /* Each observer keeps its own callback and what it watches: the page holds more than the guide's (a pane's light watches the title's slab). */
  const observers = new Set<{ cb: IntersectionObserverCallback; els: Set<Element> }>();
  class Observer {
    private readonly mine = { cb: (() => {}) as IntersectionObserverCallback, els: new Set<Element>() };
    constructor(cb: IntersectionObserverCallback) { this.mine.cb = cb; observers.add(this.mine); }
    observe(el: Element) { watched.add(el); this.mine.els.add(el); }
    unobserve(el: Element) { watched.delete(el); this.mine.els.delete(el); }
    disconnect() { for (const el of this.mine.els) watched.delete(el); this.mine.els.clear(); observers.delete(this.mine); }
  }
  vi.stubGlobal('IntersectionObserver', Observer);
  return {
    watched,
    see: (el: Element, isIntersecting = true) => act(() => {
      for (const o of observers) if (o.els.has(el)) o.cb([{ target: el, isIntersecting } as IntersectionObserverEntry], {} as IntersectionObserver);
    }),
  };
}

describe('conditional passages', () => {
  const md = '## One\n\nBefore.\n\n<!-- kayfabb:if system-on -->\nStaff are on: {{setting:charactersPerPlayer}} masks, see [two](#two).\n<!-- kayfabb:end -->\n\n<!-- kayfabb:if system-off -->\nStaff are off.\n<!-- kayfabb:end -->\n\n## Two\n\nAfter.';
  const shown = (settings: Partial<ScreenSettings>) => {
    page(md, { settings });
    return { on: screen.queryByText(/Staff are on/u), off: screen.queryByText(/Staff are off/u) };
  };
  test('with the staff on, the on passage is drawn and the off passage is not', () => {
    const s = shown({ systemEnabled: true });
    expect(s.on).toBeInTheDocument();
    expect(s.off).toBeNull();
  });
  test('with the staff off, the reverse', () => {
    const s = shown({ systemEnabled: false });
    expect(s.on).toBeNull();
    expect(s.off).toBeInTheDocument();
  });
  test('with the setting absent, neither', () => {
    const s = shown({ systemEnabled: undefined });
    expect(s.on).toBeNull();
    expect(s.off).toBeNull();
  });
  test('the contents and the section ids are the same in all three', () => {
    const ids: string[][] = [];
    for (const systemEnabled of [true, false, undefined]) {
      page(md, { settings: { systemEnabled } });
      ids.push([within(contents()).getAllByRole('link').map((l) => l.getAttribute('href')).join(), [...document.querySelectorAll('section[id]')].map((e) => e.id).join()]);
      cleanup();
    }
    expect(ids[0]).toEqual(['/guide#one,/guide#two', 'one,two']);
    expect(ids[1]).toEqual(ids[0]);
    expect(ids[2]).toEqual(ids[0]);
  });
  test('a setting and a fragment link inside a shown passage are drawn as outside one, and no wrapper is added', () => {
    page(md, { settings: { systemEnabled: true } });
    const para = screen.getByText(/Staff are on/u);
    expect(para.tagName).toBe('P');
    expect(para.parentElement).toBe(screen.getByText('Before.').parentElement);
    expect(para).toHaveTextContent(/Staff are on: three masks/u);
    expect(within(para).getByRole('link', { name: 'two' })).toHaveAttribute('href', '/guide#two');
  });
});

describe('the contents and the sections', () => {
  test('every second-level heading is a section with an anchor, and the contents link to each; a third-level heading is not one', () => {
    page('## Welcome letter\n\nA.\n\n## Turns and reveals\n\nB.\n\n### Not a section\n\nC.');
    const links = within(contents()).getAllByRole('link');
    expect(links.map((l) => l.textContent)).toEqual(['Welcome letter', 'Turns and reveals']);
    expect(links.map((l) => l.getAttribute('href'))).toEqual(['/guide#welcome-letter', '/guide#turns-and-reveals']);
    expect(document.getElementById('welcome-letter')).toBe(sectionOf('Welcome letter'));
    expect(document.getElementById('turns-and-reveals')).toBe(sectionOf('Turns and reveals'));
    expect(screen.getByRole('heading', { level: 3, name: 'Not a section' })).toBeInTheDocument();
    expect(within(contents()).queryByText('Not a section')).toBeNull();
  });

  test('two sections of one title get two anchors', () => {
    page('## Cards\n\nA.\n\n## Cards\n\nB.');
    expect(within(contents()).getAllByRole('link').map((l) => l.getAttribute('href'))).toEqual(['/guide#cards', '/guide#cards-2']);
  });

  test('the page is headed Strategy Guide and carries no lede under the contents', () => {
    page('## One\n\nA.');
    expect(screen.getByRole('heading', { level: 1, name: 'Strategy Guide' })).toBeInTheDocument();
    expect(screen.queryByText(/The voice is Gabe's/u)).toBeNull();
  });

  test('opened at a fragment, the page scrolls that section into view', () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    page('## One\n\nA.\n\n## Classes\n\nB.', { path: '/guide#classes' });
    expect(scroll).toHaveBeenCalled();
    expect(scroll.mock.contexts.at(-1)).toBe(sectionOf('Classes'));
  });

  test('reached by Back at a fragment, the page leaves the scroll to the router; Back to an entry whose scroll was not kept opens at the section', async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    vi.stubGlobal('scrollTo', vi.fn());
    page('## One\n\nA.\n\n## Classes\n\nB.', { path: '/guide#classes' });
    const link = within(contents()).getByRole('link', { name: 'One' });
    await userEvent.click(link);
    expect(scroll.mock.contexts.at(-1)).toBe(sectionOf('One'));
    scroll.mockClear();
    act(() => window.history.back());
    await waitFor(() => expect(window.location.hash).toBe('#classes'));
    await act(async () => { await Promise.resolve(); });
    expect(scroll).not.toHaveBeenCalled();
    act(() => { window.history.pushState(null, '', '/guide#one'); window.dispatchEvent(new PopStateEvent('popstate')); });
    expect(scroll.mock.contexts.at(-1)).toBe(sectionOf('One'));
  });

  test('the contents mark the section on screen, and move the mark as another comes into view', () => {
    const observer = stubObserver();
    page('## One\n\nA.\n\n## Two\n\nB.\n\n## Three\n\nC.');
    const link = (name: string) => within(contents()).getByRole('link', { name });
    /* Before anything is seen, the first is the one. */
    expect(link('One')).toHaveAttribute('aria-current', 'location');
    /* The sections are what the guide watches; the title's slab is a pane, which the light watches for its own sake (glass/light.ts). */
    expect([...observer.watched].filter((el) => el.matches('section'))).toEqual([sectionOf('One'), sectionOf('Two'), sectionOf('Three')]);
    observer.see(sectionOf('One'), false);
    observer.see(sectionOf('Two'));
    expect(link('Two')).toHaveAttribute('aria-current', 'location');
    expect(link('One')).not.toHaveAttribute('aria-current');
    expect(link('Three')).not.toHaveAttribute('aria-current');
    /* Two on screen at once: the one nearer the top. */
    observer.see(sectionOf('Three'));
    expect(link('Two')).toHaveAttribute('aria-current', 'location');
    observer.see(sectionOf('Two'), false);
    expect(link('Three')).toHaveAttribute('aria-current', 'location');
    /* Nothing in the band between two sections: the mark stays where it was. */
    observer.see(sectionOf('Three'), false);
    expect(link('Three')).toHaveAttribute('aria-current', 'location');
  });

  test('on a phone the contents are a menu: a button says Contents, names the section to assistive tech and opens the list, and choosing a section closes it', async () => {
    const user = userEvent.setup();
    page('## One\n\nA.\n\n## Two\n\nB.');
    const button = screen.getByRole('button', { name: /Contents/u });
    /* The section is in the name, not on the glass (Guide.tsx): the word shown is in the name, so a voice command for it works. */
    expect(button).toHaveTextContent(/^Contents$/u);
    expect(button).toHaveAccessibleName('Contents · One');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    await user.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    await user.click(within(contents()).getByRole('link', { name: 'Two' }));
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).toHaveAccessibleName('Contents · Two');
  });

  test('choosing a section in the open menu moves the focus to that section\'s heading, so it does not fall to the page', async () => {
    const user = userEvent.setup();
    page('## One\n\nA.\n\n## Two\n\nB.');
    await user.click(screen.getByRole('button', { name: /Contents/u }));
    await user.click(within(contents()).getByRole('link', { name: 'Two' }));
    expect(screen.getByRole('heading', { level: 2, name: 'Two' })).toHaveFocus();
  });

  test('Escape closes the open menu and gives the focus back to its button', async () => {
    const user = userEvent.setup();
    page('## One\n\nA.');
    const button = screen.getByRole('button', { name: /Contents/u });
    await user.click(button);
    await user.keyboard('{Escape}');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).toHaveFocus();
  });
});

describe('the Markdown', () => {
  test('a {{icon:<name>}} is the instance\'s prose icon, and an instance with no prose icons draws none and still draws the words', () => {
    function Iconed() {
      const k = useKayfa();
      return <KayfaProvider value={{ ...k, ui: { ...k.ui, proseIcons: { mask: <svg data-testid="guide-mask" /> } } }}><Guide /></KayfaProvider>;
    }
    const md = '## One\n\n- {{icon:mask}} Masked.';
    renderInWorld(<Iconed />, { path: '/guide', instance, guide: guide(md) });
    expect(screen.getByText(/Masked\./).closest('li')).toContainElement(screen.getByTestId('guide-mask'));
    cleanup();
    page(md);
    expect(screen.getByText(/Masked\./).closest('li')!.querySelector('.kb-prose-icon')).toBeNull();
  });
  test('is drawn as elements: bold, italic, a list, a table and a link are real ones', () => {
    page('## One\n\nA **bold** and *soft* word with [a link](/vending).\n\n- first\n- second\n\n| A | B |\n| --- | --- |\n| 1 | 2 |');
    const one = sectionOf('One');
    expect(within(one).getByText('bold').tagName).toBe('STRONG');
    expect(within(one).getByText('soft').tagName).toBe('EM');
    expect(within(one).getByRole('link', { name: 'a link' })).toHaveAttribute('href', '/vending');
    expect(within(one).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['first', 'second']);
    expect(within(one).getByRole('columnheader', { name: 'A' })).toBeInTheDocument();
    expect(within(one).getByRole('cell', { name: '2' })).toBeInTheDocument();
  });

  test('a backslash that ends a line is a hard break: two lines in one paragraph, with a <br> between them', () => {
    const { container } = page('## One\n\nHave fun,\\\nGabe');
    const paragraphs = sectionOf('One').querySelectorAll('p');
    expect(paragraphs).toHaveLength(1);
    expect(paragraphs[0]!.innerHTML).toBe('Have fun,<br>Gabe');
    expect(container.querySelectorAll('br')).toHaveLength(1);
  });

  test('raw HTML is shown as the text it is, and nothing in it runs or becomes markup', () => {
    const { container } = page('## One\n\n<script>window.hacked = true</script> and <b>bold?</b> and <img src=x onerror="window.hacked = true">');
    expect(within(sectionOf('One')).getByText(/<script>window\.hacked = true<\/script> and <b>bold\?<\/b> and <img src=x/u)).toBeInTheDocument();
    expect(container.querySelector('script, img, b')).toBeNull();
    expect((window as unknown as { hacked?: boolean }).hacked).toBeUndefined();
  });

  test('a link with an address that runs code is its words alone', () => {
    page('## One\n\n[click me](javascript:window.hacked=1) and [fine](https://dw.gripe/x)');
    const one = sectionOf('One');
    expect(within(one).queryByRole('link', { name: 'click me' })).toBeNull();
    expect(one).toHaveTextContent('click me and fine');
    expect(within(one).getByRole('link', { name: 'fine' })).toHaveAttribute('href', 'https://dw.gripe/x');
  });

  test('a marker the engine does not know draws nothing, and the rest of the page is there', () => {
    page('## One\n\nBefore.\n\n<!-- kayfabb:nonsense -->\n\nAfter.');
    expect(sectionOf('One')).toHaveTextContent('Before.After.');
  });
});

describe('the numbers', () => {
  const md = '## Aura\n\nUp to {{setting:charactersPerPlayer}} characters, a wallet of {{setting:walletCap}} orbs, a Turn every {{setting:turnCooldown}}.';
  test('are the live settings, a count under ten in words and Aura in digits', () => {
    page(md);
    expect(sectionOf('Aura')).toHaveTextContent('Up to three characters, a wallet of 6.00 orbs, a Turn every 30 days.');
  });
  test('a {{Setting:path}} opening a sentence is spelled out with a capital, whatever its size', () => {
    page('## Aura\n\n{{Setting:charactersPerPlayer}} characters.', { settings: { charactersPerPlayer: 12 } });
    expect(sectionOf('Aura')).toHaveTextContent('Twelve characters.');
  });
  test('change on the page when the settings change', () => {
    page(md, { settings: { charactersPerPlayer: 12, walletCap: 850, turnCooldown: { unit: 'day', count: 7 } } });
    expect(sectionOf('Aura')).toHaveTextContent('Up to 12 characters, a wallet of 8.50 orbs, a Turn every seven days.');
  });
  test('a path the settings do not have is a dash, never a made-up number', () => {
    page('## Aura\n\nA {{setting:nope}} here.');
    expect(sectionOf('Aura')).toHaveTextContent('A — here.');
  });
});

describe('the welcome letter marker', () => {
  test('draws the instance\'s letter, so it is written once, its headings one level down', () => {
    page('## Welcome letter\n\n<!-- kayfabb:letter -->');
    expect(within(sectionOf('Welcome letter')).getByText('A letter.')).toBeInTheDocument();
  });
  test('leaves out an aside line in the letter, as it does a marker, and draws the words around it', () => {
    renderInWorld(<Guide />, { path: '/guide', instance, letter: 'Before.\n\n<!-- kayfabb:aside pic -->\n\nAfter.', guide: { markdown: '## Welcome letter\n\n<!-- kayfabb:letter -->', hints: HINTS, asides: { pic: { draw: <i />, alt: 'A held picture.', width: { desktop: 10, phone: 5 } } } } });
    const letter = sectionOf('Welcome letter');
    expect(within(letter).getByText('Before.')).toBeInTheDocument();
    expect(within(letter).getByText('After.')).toBeInTheDocument();
    expect(letter.querySelector('figure.kb-guide-aside')).toBeNull();
  });
});

describe('the reaction grid marker', () => {
  test('lays the instance\'s reactions out as the picker does: excited above calm, negative left of positive, each corner named', () => {
    page('## Reactions\n\n<!-- kayfabb:reactions -->');
    const grid = within(sectionOf('Reactions')).getByRole('table', { name: 'The reaction grid' });
    expect(within(grid).getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['Negative', 'Positive']);
    const rows = within(grid).getAllByRole('row').slice(1);
    expect(rows.map((r) => within(r).getByRole('rowheader').textContent)).toEqual(['Excited', 'Calm']);
    const text = (r: HTMLElement) => within(r).getAllByRole('cell').map((c) => c.textContent);
    expect(text(rows[0]!)).toEqual(['HeatT', 'HypeF']);
    expect(text(rows[1]!)).toEqual(['GroanZ', 'CalmE']);
  });
});

describe('the classes marker', () => {
  test('shows each class: its name, its own description, its hint, and no other class\'s', () => {
    page('## Classes\n\n<!-- kayfabb:classes -->');
    const classes = sectionOf('Classes');
    const face = within(classes).getByRole('group', { name: 'Face' });
    expect(within(face).getByText('The crowd favorite: earns from cheers. Hurt by boos.')).toBeInTheDocument();
    expect(within(face).getByText(HINTS.face)).toBeInTheDocument();
    expect(within(face).queryByText(HINTS.heel)).toBeNull();
    const heel = within(classes).getByRole('group', { name: 'Heel' });
    expect(within(heel).getByText('Earns heat: boos and tomatoes. Hurt by the polite shrug.')).toBeInTheDocument();
    expect(within(heel).getByText(HINTS.heel)).toBeInTheDocument();
  });

  test('a class\'s description is told the settlement span in force, as the class cards are (#179)', () => {
    const looks: Readonly<Record<string, ClassLook>> = { face: { color: 'currentColor', description: (_e, span) => `Counts per window of ${span.count} ${span.unit}.`, hurtsBy: () => 'Hurt by nothing.', marks: { label: 'Face marks', earns: [], hurts: [] } } };
    renderInWorld(<Guide />, { path: '/guide', instance, guide: guide('## Classes\n\n<!-- kayfabb:classes -->'), settings: { settlementLength: { unit: 'week', count: 1 } }, classLooks: looks });
    expect(within(screen.getByRole('group', { name: 'Face' })).getByText('Counts per window of 1 week. Hurt by nothing.')).toBeInTheDocument();
  });

  test('the hint is labeled as Gabe\'s, in words and not by color', () => {
    page('## Classes\n\n<!-- kayfabb:classes -->');
    expect(within(screen.getByRole('group', { name: 'Face' })).getByText("Gabe's hint")).toBeInTheDocument();
  });

  test('the Face\'s grid marks excited-positive as earned and bored-negative as hurt, as its class card does', () => {
    page('## Classes\n\n<!-- kayfabb:classes -->');
    const marks = within(screen.getByRole('group', { name: 'Face' })).getByRole('img', { name: 'Earns from hype, hurt by the groan' });
    /* Top row excited, bottom calm; left negative, right positive: heat, hype, groan, calm. */
    expect([...marks.children].map((c) => c.getAttribute('data-kb-mark'))).toEqual([null, 'earns', 'hurts', null]);
  });

  test('the Heel\'s grid marks excited-negative as earned and calm-positive as hurt', () => {
    page('## Classes\n\n<!-- kayfabb:classes -->');
    const marks = within(screen.getByRole('group', { name: 'Heel' })).getByRole('img', { name: 'Earns from heat, hurt by the calm' });
    expect([...marks.children].map((c) => c.getAttribute('data-kb-mark'))).toEqual(['earns', null, null, 'hurts']);
  });

  test('says the axes in words, and what a plus, a minus and a dotted cell are', () => {
    page('## Classes\n\n<!-- kayfabb:classes -->');
    const classes = sectionOf('Classes');
    expect(within(classes).getByText('Top row excited, bottom row calm; left negative, right positive.')).toBeInTheDocument();
    const legend = within(classes).getByRole('list', { name: 'The marks' });
    expect(within(legend).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['+earns', '−hurts', 'earns by calling where a post ends up', 'earns from the balance between two (the smaller side)']);
  });

  test('wears the class\'s own colors, by its key', () => {
    page('## Classes\n\n<!-- kayfabb:classes -->');
    expect(screen.getByRole('group', { name: 'Face' }).style.getPropertyValue('--kb-class-fill')).toBe('var(--kb-glass-class-face-fill)');
  });
});

describe('the cards marker', () => {
  const ok = { ok: true as const, value: undefined };
  const rules = (key: string): CardRules => ({ key, name: `Card ${key}`, alignment: 'sweet', rarity: 'common', playPrice: () => 0, canApply: () => ok, validateConfig: (c) => ({ ok: true, value: c }) });
  const seven = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map(rules);
  const door = (over: Partial<Instance> & { readonly machine?: Instance['machine'] } = {}) => {
    const stocked = { ...instance, cards: seven, ...over } as Instance;
    const fake = buildWorld(undefined, stocked);
    return renderIn(fake, <Guide />, { path: '/guide', instance: stocked, guide: guide('## Cards\n\n<!-- kayfabb:cards -->') });
  };
  const stack = () => [...document.querySelectorAll('.kb-guide-door-face')].map((el) => el.getAttribute('data-kb-card'));

  test('is a door to the Cards page: its heading, how many cards there are, and a link', () => {
    door();
    const section = sectionOf('Cards');
    expect(within(section).getByRole('heading', { level: 3, name: 'Every card in the game' })).toBeInTheDocument();
    expect(within(section).getByText('7 cards, on sale or not, with what each one does.')).toBeInTheDocument();
    expect(within(section).getByRole('link', { name: 'Browse the cards' })).toHaveAttribute('href', '/guide/cards');
  });

  test('holds no table of the cards', () => {
    door();
    expect(screen.queryByRole('table', { name: 'The cards' })).not.toBeInTheDocument();
    expect(document.querySelector('.kb-guide-cards')).toBeNull();
  });

  test('its stack is the first five cards of the instance when the machine sells none, and is hidden from a reader', () => {
    door();
    expect(stack()).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(document.querySelector('.kb-guide-door-stack')).toHaveAttribute('aria-hidden', 'true');
  });

  test('its stack is the first cards on sale when the machine sells any', async () => {
    door({ machine: ['b', 'd', 'f', 'g'].map((card) => ({ item: { card }, availability: 'onSale' as const, price: 100 })) });
    await waitFor(() => expect(stack()).toEqual(['b', 'd', 'f', 'g']));
  });

  test('says nothing for an instance with no cards', () => {
    door({ cards: [] });
    expect(screen.queryByRole('link', { name: 'Browse the cards' })).not.toBeInTheDocument();
  });

  test('the stacked table\'s styles are gone from the guide\'s stylesheet', () => {
    expect(fs.readFileSync('engine/ui/guide/guide.css', 'utf8')).not.toContain('kb-guide-cards');
  });
});

describe('the page at /guide', () => {
  test('signed out, it is the guide, with its contents and no sign-in prompt', async () => {
    const fake = buildWorld(undefined, instance);
    renderIn(fake, <Guide />, { path: '/guide', instance, guide: guide('## One\n\nThe words.') });
    expect(await screen.findByText('The words.')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Guide contents' })).toBeInTheDocument();
    expect(screen.queryByText(/The board is for players\./u)).toBeNull();
  });
  test('signed out, the title is the page\'s own, not the last page\'s', async () => {
    document.title = 'Some other page - Test';
    const fake = buildWorld(undefined, instance);
    renderIn(fake, <Guide />, { path: '/guide', instance, guide: guide('## One\n\nThe words.') });
    await screen.findByText('The words.');
    expect(document.title).toBe('Strategy Guide - Test');
  });
  test('signed in, it is the guide', async () => {
    const fake = buildWorld(undefined, instance);
    fake.signInAs(fake.seed.account('me'));
    renderIn(fake, <Guide />, { path: '/guide', instance, guide: guide('## One\n\nSecret text.') });
    expect(await screen.findByText('Secret text.')).toBeInTheDocument();
  });
});

describe('the look', () => {
  const css = fs.readFileSync('engine/ui/guide/guide.css', 'utf8');
  test('the contents stay in view on the Main board\'s layout, and fold into a menu on the Phone board\'s', () => {
    expect(/\.kb-guide-side\s*\{[^}]*position:\s*sticky/u.test(css)).toBe(true);
    expect(css).toMatch(/:where\(:root\[data-kb-layout='phone'\]\)[^{]*\.kb-guide-contents[^{]*\{/u);
  });
  test('the contents are a stacked list on the Main board\'s layout, and the columns stand clear of the heading', () => {
    const rule = (sel: string) => css.match(new RegExp(`(?:^|\\n)${sel.replace(/[.[\]()'=:]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'u'))?.[1] ?? '';
    expect(rule('.kb-guide-toc')).not.toMatch(/overflow|display:\s*flex/u);
    expect(rule('.kb-guide-toc li')).not.toMatch(/display:\s*inline|flex:/u);
    expect(rule('.kb-guide-cols')).toMatch(/margin-top:\s*var\(--kb-glass-space-xl\)/u);
  });
  test('the mark on the section on screen is cyan ink and a side bar at the side weight along the left edge, as the Updates archive marks its current one', () => {
    expect(/\[aria-current='location'\][^{]*\{[^}]*inset var\(--kb-glass-line-side\) 0 0 var\(--kb-glass-neon\)/u.test(css)).toBe(true);
    expect(/\[aria-current='location'\][^{]*\{[^}]*color:\s*var\(--kb-glass-neon-text\)/u.test(css)).toBe(true);
  });
  test('the Contents button hides on the Main board by specificity, not by the order its sheet loads in', () => {
    expect(css).toMatch(/\n\.kb-guide-menu-button\.kb-glass-button\s*\{[^}]*display:\s*flex/u);
    expect(css).toMatch(/:where\(:root\[data-kb-layout='main'\]\) \.kb-guide-menu-button\.kb-glass-button\s*\{[^}]*display:\s*none/u);
  });
  test('no heading of the guide carries a halo', () => {
    expect(css).not.toMatch(/text-shadow/u);
  });
  test('a section stops short of the top of the window when it is scrolled to', () => {
    expect(css).toMatch(/\.kb-guide-section\s*\{[^}]*scroll-margin-top/u);
  });
});

describe('the glass\'s parts (the glass screens plan, Task 6)', () => {
  test('the title is the page head\'s lockup', () => {
    page('## One\n\nA.');
    expect(screen.getByRole('heading', { level: 1, name: 'Strategy Guide' }).closest('.kb-page-head')).not.toBeNull();
  });

  test('the article is a Pane cut as a dialog, and no retired cut piece', () => {
    page('## One\n\nA.');
    const article = document.querySelector('.kb-guide-article')!;
    expect(article.localName).toBe('article');
    expect(article).toHaveClass('kb-glass-pane');
    expect(article).toHaveAttribute('data-kb-pane', 'pane');
    expect(article).toHaveAttribute('data-kb-cut', 'dialog');
    expect(article).not.toHaveAttribute('data-kb-solid');
    expect(article).not.toHaveClass('kb-glass-cut-dialog');
  });

  test('the contents button is a GlassButton and still a disclosure of the list', async () => {
    const user = userEvent.setup();
    page('## One\n\nA.\n\n## Two\n\nB.');
    const button = screen.getByRole('button', { name: /Contents/u });
    expect(button).toHaveClass('kb-glass-button', 'kb-guide-menu-button');
    expect(button).toHaveAttribute('data-kb-kind', 'secondary');
    expect(button).toHaveAttribute('aria-controls', document.querySelector('.kb-guide-toc')!.id);
    expect(button).toHaveTextContent(/^Contents$/u);
    await user.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
  });

  test('each link of the contents takes the lit state, and the one being read is marked as current', () => {
    page('## One\n\nA.\n\n## Two\n\nB.');
    const links = within(contents()).getAllByRole('link');
    expect(links.map((l) => l.classList.contains('kb-glass-lit'))).toEqual([true, true]);
    expect(links[0]).toHaveAttribute('aria-current', 'location');
  });

  test('a class\'s name is a Tag in the class\'s tone, and no chip of the guide\'s own', () => {
    page('## Classes\n\n<!-- kayfabb:classes -->');
    const face = screen.getByRole('group', { name: 'Face' });
    const tag = face.querySelector('.kb-glass-tag')!;
    expect(tag).toHaveAttribute('data-kb-tone', 'class');
    expect(tag).toHaveTextContent('Face');
    expect(face.querySelector('.kb-class-chip')).toBeNull();
    /* It is the class's own tone: its fill is the instance's token for this key. */
    expect(tag.getAttribute('style')).toContain('--kb-glass-class-face-fill');
    expect(within(face).getByRole('heading', { level: 3, name: 'Face' })).toContainElement(tag as HTMLElement);
  });
});

describe('asides on the page', () => {
  const draw = <i />;
  const withAsides = (markdown: string, asides: NonNullable<GuideUi['asides']>) =>
    renderInWorld(<Guide />, { path: '/guide', instance, guide: { markdown, hints: HINTS, asides } });
  const A = { draw, alt: 'A held picture.', width: { desktop: 10, phone: 5 } };
  test('a name that is only an inherited property of the record is not held, so it draws nothing', () => {
    withAsides('## One\n\n<!-- kayfabb:aside toString -->\n\n<!-- kayfabb:aside constructor -->\n\nWords.', { pic: A });
    expect(document.querySelector('figure.kb-guide-aside')).toBeNull();
    expect(screen.getByText('Words.')).toBeTruthy();
  });
  test('an aside inside a conditional passage is drawn while the passage is', () => {
    renderInWorld(<Guide />, { path: '/guide', instance, settings: { systemEnabled: true }, guide: { markdown: '## One\n\n<!-- kayfabb:if system-on -->\n<!-- kayfabb:aside pic -->\n<!-- kayfabb:end -->', hints: HINTS, asides: { pic: A } } });
    expect(screen.getByRole('img', { name: 'A held picture.' })).toBeTruthy();
  });
});
