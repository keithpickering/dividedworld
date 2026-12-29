import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Profiler } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { parse } from '../../bbcode/parse.ts';
import { PLAIN_FIXTURES } from '../../bbcode/plain.fixtures.ts';
import { holds, quoteHeld, quoteSource, quoteWords } from '../../bbcode/quoted.ts';
import { openThread, replyBox, threadWorld } from '../composer/support.tsx';
import { quoteText } from '../composer/text.ts';
import { readRange } from './SelectionQuote.tsx';
import { render } from '@testing-library/react';
import { BbCode } from '../bbcode/render.tsx';
import { RouterProvider } from '../router.tsx';
import { SelectionQuote } from './SelectionQuote.tsx';
import { createCovers, registerCovers } from '../cards/obscure.ts';
import { shownWords } from '../cards/shown.ts';
import type { Act } from '../data/api.ts';
import { KayfaProvider, type Kayfa } from '../context.tsx';
import { codewordHash } from '../../rules/emoji.ts';

beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } });
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
});
afterEach(() => { window.getSelection()?.removeAllRanges(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

/** Two posts' bodies as the thread draws them: the article, its words cell and the BbCode's own box. */
function page(...bodies: string[]) {
  document.body.innerHTML = bodies.map((html, i) => `<article class="kb-act" data-kb-seq="${i + 1}"><div class="kb-act-main"><div class="kb-bb">${html}</div></div></article>`).join('');
  return [...document.querySelectorAll<HTMLElement>('.kb-bb')];
}
function range(a: Node, ao: number, b: Node, bo: number) {
  const r = document.createRange();
  r.setStart(a, ao);
  r.setEnd(b, bo);
  return r;
}

describe('what a selection reads as (readRange)', () => {
  test('a selection inside one body is that post\'s words and only the selected ones', () => {
    const [one] = page('hello brave world');
    const t = one!.firstChild!;
    expect(readRange(range(t, 6, t, 11))).toMatchObject({ seq: 1, text: 'brave', body: one });
  });

  test('a selection inside a reply drawn under a post is that reply\'s words, by the number it carries as its own', () => {
    document.body.innerHTML = '<article class="kb-act" data-kb-seq="3"><div class="kb-bb">parent words</div></article><article class="kb-act" data-kb-under="" data-kb-cut-seq="46"><div class="kb-bb">excuse me please</div></article>';
    const t = document.querySelectorAll('.kb-bb')[1]!.firstChild!;
    expect(readRange(range(t, 0, t, 6))).toMatchObject({ seq: 46, text: 'excuse' });
  });

  test('a selection across two posts, or outside a body, reads as nothing', () => {
    const [one, two] = page('first words', 'second words');
    expect(readRange(range(one!.firstChild!, 2, two!.firstChild!, 4))).toBeNull();
    const outside = document.createElement('p');
    outside.textContent = 'elsewhere';
    document.body.append(outside);
    expect(readRange(range(outside.firstChild!, 0, outside.firstChild!, 5))).toBeNull();
    expect(readRange(range(outside.firstChild!, 0, one!.firstChild!, 3))).toBeNull();
  });

  test('a signature is not a post body', () => {
    document.body.innerHTML = '<article class="kb-act" data-kb-seq="1"><div class="kb-signature"><div class="kb-bb">sig words</div></div></article>';
    const t = document.querySelector('.kb-bb')!.firstChild!;
    expect(readRange(range(t, 0, t, 3))).toBeNull();
  });

  test('two paragraphs inside one post keep their line break', () => {
    const [one] = page('<p>first line</p><p>second line</p>');
    const [p1, p2] = one!.querySelectorAll('p');
    expect(readRange(range(p1!.firstChild!, 6, p2!.firstChild!, 6))?.text).toBe('line\nsecond');
  });

  test('a line break written in the words stays one', () => {
    const [one] = page('a\nb<br>c');
    const r = range(one!, 0, one!, one!.childNodes.length);
    expect(readRange(r)?.text).toBe('a\nb\nc');
  });

  test('a paragraph picked by a triple click, which ends at the start of the next element, still reads', () => {
    const [one] = page('<p>whole paragraph</p><p>next</p>');
    const [p1, p2] = one!.querySelectorAll('p');
    expect(readRange(range(p1!.firstChild!, 0, p2!, 0))?.text).toBe('whole paragraph');
  });

  test('hidden words are never read: a shut inline spoiler, its "Spoiler" name, a shut spoiler\'s body, an image\'s alt, a Lens overlay', () => {
    const [one] = page(
      'before <button class="kb-bb-ispoiler"><span aria-hidden="true">the butler</span><span class="kb-visually-hidden">Spoiler</span></button> '
      + '<details class="kb-bb-spoiler"><summary>Plot</summary><div>shut body</div></details> '
      + '<img alt="Image from cdn.example" src="https://cdn.example/a.png"> '
      + '<span class="kb-lens" aria-hidden="true">overlay words</span><span hidden>gone</span> after',
    );
    const r = range(one!, 0, one!, one!.childNodes.length);
    const text = readRange(r)?.text ?? '';
    expect(text).toContain('before');
    expect(text).toContain('after');
    for (const hidden of ['butler', 'Spoiler', 'shut body', 'Image from', 'overlay', 'gone']) expect(text).not.toContain(hidden);
  });

  test('a spoiler opened is read, and a nested quote\'s author line is not', () => {
    const [one] = page(
      '<button class="kb-bb-ispoiler">shown now</button> <details class="kb-bb-spoiler" open><summary>Plot</summary><div>open body</div></details>'
      + '<blockquote class="kb-quote"><cite class="kb-quote-from">Ana wrote</cite><div class="kb-quote-body">her words</div></blockquote>',
    );
    const text = readRange(range(one!, 0, one!, one!.childNodes.length))?.text ?? '';
    expect(text).toContain('shown now');
    expect(text).toContain('open body');
    expect(text).toContain('her words');
    expect(text).not.toContain('Ana wrote');
  });

  test('a selection of hidden words alone reads as nothing', () => {
    const [one] = page('x <span aria-hidden="true">secret</span>');
    const hidden = one!.querySelector('span')!.firstChild!;
    expect(readRange(range(hidden, 0, hidden, 6))).toBeNull();
  });
});

/** A post drawn by the real BbCode renderer, in the article a body lives in. */
function drawn(text: string) {
  document.body.innerHTML = '';
  render(<RouterProvider><article className="kb-act" data-kb-seq="1"><BbCode text={text} /></article></RouterProvider>);
  const body = document.querySelector<HTMLElement>('.kb-bb')!;
  return { body, all: () => readRange(range(body, 0, body, body.childNodes.length))?.text ?? '' };
}

describe('chrome and layers are not quoted (data-kb-quotable)', () => {
  test('a marquee\'s Pause button is chrome: the whole marquee quotes only its words', () => {
    expect(drawn('[marquee]hello[/marquee]').all()).toBe('hello');
  });

  test('a video\'s face text, Play button and address label are chrome', () => {
    expect(drawn('before [video]https://vimeo.com/123[/video] after').all()).toBe('before\nafter');
  });

  test('code keeps its indent, first line included', () => {
    expect(drawn('[code]    def f():\n    return 1[/code]').all()).toBe('    def f():\n    return 1');
  });

  test('text a post shows although it is aria-hidden is read, and the words under it are not', () => {
    const [one] = page(
      'I said <span class="x"><span aria-hidden="true" data-kb-quotable="hidden">NAUGHTY</span><span aria-hidden="true" data-kb-quotable="shown">Hello</span></span> today',
    );
    expect(readRange(range(one!, 0, one!, one!.childNodes.length))?.text).toBe('I said Hello today');
  });

  test('"shown" outranks aria-hidden on its own element, and "hidden" inside shown words still wins', () => {
    const [one] = page('a <span aria-hidden="true" data-kb-quotable="shown">shown<i data-kb-quotable="hidden"> not</i> words</span> b');
    expect(readRange(range(one!, 0, one!, one!.childNodes.length))?.text).toBe('a shown words b');
  });

  test('the "as it landed" moment and the history panel hold older versions, not this act\'s words', () => {
    document.body.innerHTML = '<article class="kb-act" data-kb-seq="1"><div class="kb-bb">now words</div>'
      + '<div class="kb-moment-body" data-kb-quotable="hidden"><div class="kb-bb">older words</div></div>'
      + '<ol class="kb-post-history" data-kb-quotable="hidden"><li><div class="kb-bb">oldest words</div></li></ol></article>';
    const [now, moment, history] = [...document.querySelectorAll<HTMLElement>('.kb-bb')];
    const article = document.querySelector('article')!;
    expect(readRange(range(article, 0, article, article.childNodes.length))).toBeNull();
    expect(readRange(range(moment!.firstChild!, 0, moment!.firstChild!, 5))).toBeNull();
    expect(readRange(range(history!.firstChild!, 0, history!.firstChild!, 5))).toBeNull();
    expect(readRange(range(now!.firstChild!, 0, now!.firstChild!, 3))?.text).toBe('now');
  });
});

describe('a gap that holds a hidden line (a note drawn under a phrase) is not the words of the post', () => {
  /* The shape of an instance's gap: a plain inline element with the marks, its line of text inside. */
  const GAP = '<span data-kb-quotable="hidden">the note line</span>';

  test('a selection across it quotes the words of the post without the hidden line', () => {
    const [one] = page(`before the phrase${GAP} and after`);
    expect(readRange(range(one!, 0, one!, one!.childNodes.length))?.text).toBe('before the phrase and after');
    const gapText = one!.querySelector('[data-kb-quotable="hidden"]')!.firstChild!;
    expect(readRange(range(one!.firstChild!, 3, one!.lastChild!, 4))?.text).toBe('ore the phrase and');
    expect(gapText.textContent).toBe('the note line');
  });

  test('a selection that starts or ends inside it is no selection of the post', () => {
    const [one] = page(`before the phrase${GAP} and after`);
    const gapText = one!.querySelector('[data-kb-quotable="hidden"]')!.firstChild!;
    expect(readRange(range(gapText, 2, one!.lastChild!, 4))).toBeNull();
    expect(readRange(range(one!.firstChild!, 3, gapText, 5))).toBeNull();
    expect(readRange(range(gapText, 0, gapText, 3))).toBeNull();
  });
});

describe('quoteText of a selection', () => {
  const read = (text: string) => {
    const nodes = parse(quoteText('', '11111111-1111-4111-8111-111111111111', text, true));
    const quote = nodes[0]!;
    if (quote.type !== 'quote') throw new Error(`not one quote: ${JSON.stringify(nodes)}`);
    return quote.children;
  };
  const words = (kids: ReturnType<typeof read>) => kids.map((k) => (k.type === 'text' || k.type === 'noparse' ? k.text : `<${k.type}>`)).join('');

  test('plain words are quoted as the whole-post quote quotes them', () => {
    expect(quoteText('', 'id1', 'just words', true)).toBe('[quote=id1]just words[/quote]\n');
  });

  test('words that would parse as a tag are kept as typed, in noparse', () => {
    expect(quoteText('', 'id1', 'use [b]bold[/b] here', true)).toBe('[quote=id1][noparse]use [b]bold[/b] here[/noparse][/quote]\n');
    expect(words(read('use [b]bold[/b] here'))).toBe('use [b]bold[/b] here');
    expect(read('[b]').map((k) => k.type)).toEqual(['noparse']);
  });

  test('the whole-post quote still holds its markup live', () => {
    expect(quoteText('', 'id1', '[b]x[/b]')).toBe('[quote=id1][b]x[/b][/quote]\n');
  });

  test.each(['x [/noparse] [b]y[/b]', '[/NoParse]', '[b]a[/noparse]', '[/noparse][/noparse]', '[/quote] [url=javascript:alert(1)]z[/url]'])('text holding a closer, %j, cannot end the cover early', (text) => {
    const kids = read(text);
    expect(kids.every((k) => k.type === 'noparse' || k.type === 'text')).toBe(true);
    expect(words(kids)).toBe(text);
  });
});

describe('the Quote button on the thread', () => {
  const select = (node: Node, from: number, to: number) => {
    act(() => {
      window.getSelection()!.setBaseAndExtent(node, from, node, to);
      document.dispatchEvent(new Event('selectionchange'));
    });
  };
  /* The reply box is drawn once the board is known, and the button is offered with it: wait for it before selecting. */
  const bodyOf = async (seq: number) => {
    const article = await screen.findByRole('article', { name: new RegExp(`^Post ${seq} `, 'u') });
    await replyBox();
    return article.querySelector('[data-kb-cell="words"] .kb-bb')!;
  };
  const offer = () => screen.queryByRole('button', { name: 'Quote the selected text' });

  test('a selection in one post offers the button, and pressing it quotes only the selection and clears it', async () => {
    const w = threadWorld(3);
    const id = w.fake.seed.post(w.thread, w.pipe, 'the quick brown fox');
    openThread(w);
    const body = await bodyOf(4);
    expect(offer()).toBeNull();
    select(body.firstChild!, 4, 9);
    await userEvent.click(await screen.findByRole('button', { name: 'Quote the selected text' }));
    expect(await replyBox()).toHaveValue(`[quote=${id}]quick[/quote]\n`);
    expect(window.getSelection()!.isCollapsed).toBe(true);
    expect(offer()).toBeNull();
  });

  test('a press dragged off the button, or cancelled, does not leave a stale button behind', async () => {
    const w = threadWorld(3);
    openThread(w);
    const body = await bodyOf(2);
    for (const end of [(b: Element) => { b.dispatchEvent(new Event('pointerout', { bubbles: true })); }, (b: Element) => { b.dispatchEvent(new Event('pointercancel', { bubbles: true })); }, () => { document.dispatchEvent(new Event('pointerup')); }]) {
      select(body.firstChild!, 0, 4);
      const button = await screen.findByRole('button', { name: 'Quote the selected text' });
      act(() => { button.dispatchEvent(new Event('pointerdown', { bubbles: true })); });
      act(() => end(button));
      act(() => { window.getSelection()!.removeAllRanges(); document.dispatchEvent(new Event('selectionchange')); });
      await waitFor(() => expect(offer()).toBeNull());
    }
  });

  test('a selection across two posts offers none', async () => {
    const w = threadWorld(3);
    openThread(w);
    const [a, b] = [await bodyOf(2), await bodyOf(3)];
    act(() => {
      window.getSelection()!.setBaseAndExtent(a.firstChild!, 1, b.firstChild!, 3);
      document.dispatchEvent(new Event('selectionchange'));
    });
    expect(offer()).toBeNull();
  });

  test('a selection holding [b] is quoted as text', async () => {
    const w = threadWorld(2);
    const id = w.fake.seed.post(w.thread, w.pipe, '[noparse]type [b] to bold[/noparse]');
    openThread(w);
    const body = await bodyOf(3);
    select(body.firstChild!, 0, 16);
    await userEvent.click(await screen.findByRole('button', { name: 'Quote the selected text' }));
    expect(await replyBox()).toHaveValue(`[quote=${id}][noparse]type [b] to bold[/noparse][/quote]\n`);
  });

  test('Esc dismisses it, and a new selection brings it back', async () => {
    const w = threadWorld(3);
    openThread(w);
    const body = await bodyOf(2);
    select(body.firstChild!, 0, 4);
    await screen.findByRole('button', { name: 'Quote the selected text' });
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(offer()).toBeNull());
    select(body.firstChild!, 0, 3);
    expect(await screen.findByRole('button', { name: 'Quote the selected text' })).toBeInTheDocument();
  });

  test('a click elsewhere dismisses it', async () => {
    const w = threadWorld(3);
    openThread(w);
    const body = await bodyOf(2);
    select(body.firstChild!, 0, 4);
    await screen.findByRole('button', { name: 'Quote the selected text' });
    await userEvent.click(document.body);
    await waitFor(() => expect(offer()).toBeNull());
  });

  test('a hidden spoiler\'s words are not quoted', async () => {
    const w = threadWorld(2);
    const id = w.fake.seed.post(w.thread, w.pipe, 'it was [ispoiler]the butler[/ispoiler] all along');
    openThread(w);
    const body = await bodyOf(3);
    act(() => {
      window.getSelection()!.setBaseAndExtent(body, 0, body, body.childNodes.length);
      document.dispatchEvent(new Event('selectionchange'));
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Quote the selected text' }));
    const value = (await replyBox() as HTMLTextAreaElement).value;
    expect(value).toContain(`[quote=${id}]`);
    expect(value).not.toContain('butler');
    expect(value).toContain('all along');
  });
});


/* The Quote button never makes a forged quote (docs/plans/2026-11-20-forged-quotes-design.md, section 4): whatever words of a post it quotes, those words are in the post. Random posts are built from the
   fixtures' bodies (the plain-words fixtures, one list for both languages), with a seeded generator so a failure reproduces. A highlight is drawn with every spoiler opened (a shut spoiler's body is not read, and is not what this asks), and a Lens layer is not drawn at all. A fixture that nests eight tags or more is left out: wrapping such a post in one more quote can push a counterfeit past the parser's cap, where it reads as text (reported with this task). */
describe('the Quote button\'s text is never forged (a property)', () => {
  const POST = '2a8fad5b-d9cb-469f-a165-70867728950e';
  const pool = PLAIN_FIXTURES.filter((f) => f.forged === undefined && !/(\[[a-z]+[^\]]*\]){8}/iu.test(f.body)).map((f) => f.body);
  /** mulberry32: a small seeded generator, so the same seed builds the same posts. */
  const generator = (seed: number) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const posts = (seed: number, count: number) => {
    const rand = generator(seed);
    const pick = (n: number) => Math.floor(rand() * n);
    return Array.from({ length: count }, () => Array.from({ length: 1 + pick(3) }, () => pool[pick(pool.length)]!).join(pick(2) === 0 ? ' ' : '\n'));
  };
  /** Whether the quote `quoteText` made, read back as the server reads it, stands in the post's source. */
  const forged = (body: string, made: string): boolean => {
    const held = quoteHeld(parse(made)).get(POST) ?? [];
    const source = quoteSource(parse(body));
    return held.some((pieces) => !holds(source, pieces));
  };

  /** The offsets a person can select between: a pointer lands between grapheme clusters, never inside a letter and its accent. */
  const edges = (text: string): number[] => [0, ...[...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].map((g) => g.index + g.segment.length)];
  const at = (rand: () => number, list: readonly number[]): number => list[Math.floor(rand() * list.length)]!;

  test('the pool is not empty', () => expect(pool.length).toBeGreaterThan(20));

  test('quoting a whole post, or any run of its shown words, is never forged', () => {
    const rand = generator(7);
    let runs = 0;
    for (const body of posts(11, 150)) {
      expect(forged(body, quoteText('', POST, body)), `whole: ${JSON.stringify(body)}`).toBe(false);
      const shown = quoteWords(parse(body));
      const stops = edges(shown);
      for (let i = 0; i < 4; i++) {
        const a = at(rand, stops);
        const b = at(rand, stops);
        const run = shown.slice(Math.min(a, b), Math.max(a, b));
        runs += 1;
        expect(forged(body, quoteText('', POST, run, true)), `run ${JSON.stringify(run)} of ${JSON.stringify(body)}`).toBe(false);
      }
    }
    expect(runs).toBeGreaterThan(500);
  });

  test('a highlight of any run of a post\'s shown words, drawn by the real renderer, is never forged', () => {
    const rand = generator(23);
    let read = 0;
    for (const body of posts(31, 60)) {
      const view = render(<RouterProvider><article className="kb-act" data-kb-seq="1"><BbCode text={body} /></article></RouterProvider>);
      const box = view.container.querySelector('.kb-bb')!;
      for (const d of box.querySelectorAll('details')) d.open = true;
      act(() => { for (const b of box.querySelectorAll<HTMLButtonElement>('button.kb-bb-ispoiler')) b.click(); });
      const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
      const texts: Text[] = [];
      for (let n = walker.nextNode(); n; n = walker.nextNode()) if (!(n.parentElement?.closest('[data-kb-quotable="hidden"], .kb-quote-from, [hidden], [aria-hidden="true"]')) && (n.textContent ?? '') !== '') texts.push(n as Text);
      for (let i = 0; i < 4 && texts.length > 0; i++) {
        const x = Math.floor(rand() * texts.length);
        const y = x + Math.floor(rand() * (texts.length - x));
        const from = texts[x]!;
        const to = texts[y]!;
        const a = at(rand, edges(from.data));
        const b = at(rand, edges(to.data));
        const r = document.createRange();
        r.setStart(from, x === y ? Math.min(a, b) : a);
        r.setEnd(to, x === y ? Math.max(a, b) : b);
        const got = readRange(r);
        if (!got) continue;
        read += 1;
        expect(forged(body, quoteText('', POST, got.text, true)), `highlight ${JSON.stringify(got.text)} of ${JSON.stringify(body)}`).toBe(false);
      }
      view.unmount();
    }
    expect(read).toBeGreaterThan(50);
  });
});

describe('a picture between two words is a gap in what a selection quotes', () => {
  const POST = '2a8fad5b-d9cb-469f-a165-70867728950e';
  test('words either side of an image, even inside a link, are quoted with a space between, as the post\'s own words read', () => {
    for (const body of ['a[img]https://a.example/c.png[/img]b', 'x [url=https://a.example]a[img]https://a.example/c.png[/img][/url]b [ispoiler]c[video]https://youtu.be/dQw4w9WgXcQ[/video]d[/ispoiler]']) {
      const view = render(<RouterProvider><article className="kb-act" data-kb-seq="1"><BbCode text={body} /></article></RouterProvider>);
      const box = view.container.querySelector('.kb-bb')!;
      act(() => { for (const b of box.querySelectorAll<HTMLButtonElement>('button.kb-bb-ispoiler')) b.click(); });
      const r = document.createRange();
      r.selectNodeContents(box);
      const got = readRange(r);
      expect(got, body).not.toBeNull();
      const made = quoteText('', POST, got!.text, true);
      const held = quoteHeld(parse(made)).get(POST) ?? [];
      expect(held.some((pieces) => !holds(quoteSource(parse(body)), pieces)), `${JSON.stringify(got!.text)} of ${JSON.stringify(body)}`).toBe(false);
      view.unmount();
    }
  });
});

describe('a mention is a gap in what a selection quotes, whatever name it is drawn with', () => {
  const POST = '2a8fad5b-d9cb-469f-a165-70867728950e';
  const ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
  /** The post as typed (`@[Typed](id)`) with the character since renamed: the screen draws the current name, which the words the post was written with cannot know. */
  const draw = ({ id }: { id: string }) => <strong className="kb-mention" data-id={id}>@Renamed</strong>;
  const forgedBy = (body: string, text: string) => (quoteHeld(parse(quoteText('', POST, text, true))).get(POST) ?? []).some((pieces) => !holds(quoteSource(parse(body)), pieces));
  test('a highlight of the drawn name, of its @, and of a run across it is never forged', () => {
    const body = `before @[Typed](${ID}) after`;
    const view = render(<RouterProvider><article className="kb-act" data-kb-seq="1"><BbCode text={body} mention={draw} /></article></RouterProvider>);
    const box = view.container.querySelector('.kb-bb')!;
    const mention = box.querySelector('.kb-mention')!.firstChild as Text;
    expect(mention.data).toBe('@Renamed');
    const before = box.firstChild as Text;
    const after = box.lastChild as Text;
    const read = (a: Node, i: number, b: Node, j: number) => {
      const r = document.createRange();
      r.setStart(a, i);
      r.setEnd(b, j);
      return readRange(r)?.text ?? null;
    };
    /* A selection inside the mention alone holds no words of the post, so none is offered; one that runs into or out of it, or across it, quotes the words beside it with one gap for the mention. */
    for (const [from, to] of [[0, 8], [0, 1], [1, 8]] as const) expect(read(mention, from, mention, to)).toBeNull();
    for (const [text, got, want] of [['into', read(before, 3, mention, 1), 'ore'], ['out of', read(mention, 0, after, 3), ' af'], ['across', read(before, 3, after, 3), 'ore af']] as const) {
      expect(got, text).toBe(want);
      expect(forgedBy(body, got!), text).toBe(false);
    }
    view.unmount();
  });
});

describe('the offer is judged once, when the selection has settled', () => {
  const WIDTH = 100;
  /* jsdom has no layout: a word's box is 100px wide at its place in the text, as copy.test.tsx stubs it. A range of several words has its own place at its start offset. */
  function stubRects(words: string[]) {
    Object.defineProperty(Range.prototype, 'getClientRects', {
      configurable: true,
      value(this: Range) {
        const at = words.indexOf(this.toString());
        const left = at >= 0 ? at * WIDTH : this.startOffset * 10;
        return [{ left, right: left + WIDTH, top: 0, bottom: 10, width: WIDTH, height: 10, x: left, y: 0 }];
      },
    });
  }
  const middle = (x: number) => x >= 100 && x < 200;
  const quoted: string[] = [];
  const ACT = { id: 'act-1' } as unknown as Act;
  let un: (() => void) | null = null;
  let again: ((actOf: () => Act | undefined) => void) | null = null;

  /** One post as the thread draws it, with `SelectionQuote` mounted beside it and `cover` registered on its words box. `committed` is called inside each of its commits, after the commit's layout effects and before its passive ones. */
  function mount(html: string, cover?: (x: number, y: number) => boolean, committed?: () => void) {
    document.body.innerHTML = `<article class="kb-act" data-kb-seq="1"><div data-kb-words-box><div class="kb-bb">${html}</div></div></article>`;
    const covers = createCovers();
    if (cover) covers.set('card', { at: cover, version: 0 });
    un = registerCovers(document.querySelector<HTMLElement>('[data-kb-words-box]')!, covers);
    const host = document.createElement('div');
    document.body.append(host);
    const draw = (actOf: () => Act | undefined) => <Profiler id="quote" onRender={() => committed?.()}><SelectionQuote actOf={actOf} quote={(_, words) => { quoted.push(words); }} /></Profiler>;
    const view = render(draw(() => ACT), { container: host });
    again = (actOf) => { view.rerender(draw(actOf)); };
    return document.querySelector<HTMLElement>('.kb-bb')!;
  }
  const choose = (a: Node, from: number, b: Node, to: number) => {
    act(() => {
      window.getSelection()!.setBaseAndExtent(a, from, b, to);
      document.dispatchEvent(new Event('selectionchange'));
    });
  };
  const wait = (ms: number) => { act(() => { vi.advanceTimersByTime(ms); }); };
  const button = () => screen.queryByRole('button', { name: 'Quote the selected text' });

  beforeEach(() => { vi.useFakeTimers(); quoted.length = 0; });
  afterEach(() => {
    un?.();
    un = null;
    vi.useRealTimers();
    delete (Range.prototype as { getClientRects?: unknown }).getClientRects;
    document.body.innerHTML = '';
  });

  test('nothing is read until the selection has rested, and the press quotes the words the reader saw, covered ones left out', () => {
    stubRects(['one', 'two', 'three']);
    const body = mount('one two three', middle);
    const t = body.firstChild!;
    choose(t, 0, t, 13);
    wait(100);
    choose(t, 0, t, 13);
    wait(100);
    expect(button()).toBeNull();
    wait(60);
    expect(button()).not.toBeNull();
    /* The cover moves after the offer (Hot Box follows the mouse to the button): the press still quotes what was offered. */
    act(() => { document.querySelector('.kb-selection-quote')!.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    expect(quoted).toEqual(['one three']);
    expect(button()).toBeNull();
  });

  test('a press quotes the offer as offered even when the range has gone stale', () => {
    stubRects(['one', 'two', 'three']);
    const body = mount('one two three', middle);
    const t = body.firstChild!;
    choose(t, 0, t, 13);
    wait(150);
    body.textContent = 'rewritten';
    act(() => { document.querySelector('.kb-selection-quote')!.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    expect(quoted).toEqual(['one three']);
  });

  test('the lookup changing while the selection settles does not lose the offer (the thread draws again as its shown posts change)', () => {
    stubRects([]);
    const body = mount('one two three');
    const t = body.firstChild!;
    choose(t, 0, t, 3);
    wait(100);
    act(() => { again!(() => ACT); });
    wait(60);
    expect(button()).not.toBeNull();
    act(() => { document.querySelector('.kb-selection-quote')!.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    expect(quoted).toEqual(['one']);
  });

  test('a selection of covered words only offers nothing', () => {
    stubRects(['one', 'two', 'three']);
    const body = mount('one two three', () => true);
    const t = body.firstChild!;
    choose(t, 0, t, 13);
    wait(150);
    expect(button()).toBeNull();
  });

  test('the same words selected at a second place are a new offer', () => {
    stubRects([]);
    const body = mount('aaa bbb aaa');
    const t = body.firstChild!;
    choose(t, 0, t, 3);
    wait(150);
    const first = document.querySelector<HTMLElement>('.kb-selection-quote')!.style.left;
    choose(t, 8, t, 11);
    wait(150);
    const second = document.querySelector<HTMLElement>('.kb-selection-quote')!.style.left;
    expect(second).not.toBe(first);
    act(() => { document.querySelector('.kb-selection-quote')!.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    expect(quoted).toEqual(['aaa']);
  });

  test('a press released in the frame that draws the button, before that frame\'s passive effects have run, leaves no stale button', () => {
    /* React runs a commit's passive effects in a later task when its scheduler yields, as it does on a loaded machine, so a press can land
       between the frame that draws the button and those effects (issue #1403). A Profiler reports inside the commit, after its layout effects
       and before its passive ones: the press and its release land there. */
    stubRects([]);
    let pressed = false;
    const body = mount('one two three', undefined, () => {
      const b = document.querySelector('.kb-selection-quote');
      if (!b || pressed) return;
      pressed = true;
      b.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      document.dispatchEvent(new Event('pointerup'));
    });
    const t = body.firstChild!;
    choose(t, 0, t, 3);
    wait(150);
    expect(pressed, 'the press landed in the frame that drew the button').toBe(true);
    act(() => { window.getSelection()!.removeAllRanges(); document.dispatchEvent(new Event('selectionchange')); });
    expect(button()).toBeNull();
  });
});

describe('a secret emoji in a quote', () => {
  test('a selection over a post holding one reads its codeword exactly once', () => {
    const entry = { hash: codewordHash(':example:'), name: 'a grinning face', art: 'data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%2F%3E' };
    const { container } = render(<RouterProvider><KayfaProvider value={{ ui: { secretEmoji: [entry] } } as unknown as Kayfa}><article className="kb-act" data-kb-seq="1"><div className="kb-act-main"><BbCode text="hi :example: there" /></div></article></KayfaProvider></RouterProvider>);
    const body = container.querySelector<HTMLElement>('.kb-bb')!;
    expect(body.querySelector('img')).not.toBeNull();
    const read = readRange(range(body, 0, body, body.childNodes.length));
    expect(read?.text.split(':example:').length).toBe(2);
    expect(read?.text.replace(/\s+/gu, ' ')).toBe('hi :example: there');
  });
});

/* A quote of words from inside an open spoiler keeps the spoiler around them (#2815). */
describe('a selection inside an open spoiler is quoted in it', () => {
  const POST = '2a8fad5b-d9cb-469f-a165-70867728950e';
  /** The post drawn with every spoiler open, and the quote of what stands from the first `from` to the end of the first `to` after it. */
  const quoted = (body: string, from: string, to: string, judge?: string) => {
    document.body.innerHTML = '';
    const view = render(<RouterProvider><article className="kb-act" data-kb-seq="1"><BbCode text={body} /></article></RouterProvider>);
    const box = view.container.querySelector<HTMLElement>('.kb-bb')!;
    for (const d of box.querySelectorAll('details')) d.open = true;
    act(() => { for (const b of box.querySelectorAll<HTMLButtonElement>('button.kb-bb-ispoiler')) b.click(); });
    const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    const r = document.createRange();
    let started = false;
    for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
      const a = started ? 0 : n.data.indexOf(from);
      if (a < 0) continue;
      if (!started) { r.setStart(n, a); started = true; }
      const b = n.data.indexOf(to, a);
      if (b >= 0) { r.setEnd(n, b + to.length); break; }
    }
    if (judge !== undefined) {
      /* A cover on the words `judge`: jsdom measures nothing, so each range is measured as a box at its own words. */
      Range.prototype.getClientRects = function () { return [{ left: this.toString() === judge ? 10 : 500, top: 10, width: 20, height: 10 }] as unknown as DOMRectList; };
    }
    const words = judge === undefined ? readRange(r)?.text ?? '' : shownWords(box, r, (x) => x < 100);
    if (judge !== undefined) Reflect.deleteProperty(Range.prototype, 'getClientRects');
    const made = quoteText('', POST, words, true).slice(`[quote=${POST}]`.length, -'[/quote]\n'.length);
    const held = quoteHeld(parse(`[quote=${POST}]${made}[/quote]`)).get(POST) ?? [];
    expect(held.every((pieces) => holds(quoteSource(parse(body)), pieces)), `forged: ${made}`).toBe(true);
    view.unmount();
    return made;
  };
  const PLOT = 'Look: [spoiler=Big plot]The butler did it.[/spoiler] yes';

  test('a block spoiler: its title where the selection starts it, `…` where it starts partway in', () => {
    expect(quoted(PLOT, 'The', 'butler')).toBe('[spoiler=Big plot]The butler[/spoiler]');
    expect(quoted(PLOT, 'butler', 'did')).toBe('[spoiler=…]butler did[/spoiler]');
    expect(quoted(PLOT, 'did', 'yes')).toBe('[spoiler=…]did it.[/spoiler]\nyes');
    expect(quoted(PLOT, 'plot', 'The')).toBe('[spoiler=Big plot]The[/spoiler]');
    expect(quoted('[spoiler=""Rosebud""]a sled[/spoiler]', 'a', 'sled')).toBe('[spoiler=""Rosebud""]a sled[/spoiler]');
  });

  test('from outside into one: only the part that was hidden is', () => {
    expect(quoted(PLOT, 'Look', 'yes')).toBe('Look:\n[spoiler=Big plot]The butler did it.[/spoiler]\nyes');
    expect(quoted(PLOT, 'Look', 'The')).toBe('Look:\n[spoiler=Big plot]The[/spoiler]');
    expect(quoted(PLOT, 'Look', 'Big')).toBe('Look:\nBig');
    expect(quoted(PLOT, 'plot', 'plot')).toBe('plot');
    expect(quoted(PLOT, 'yes', 'yes')).toBe('yes');
  });

  test('an inline spoiler, a spoiler in a spoiler, and words that read as a tag', () => {
    expect(quoted('It was [ispoiler]the old butler[/ispoiler] again', 'old', 'again')).toBe('[ispoiler]old butler[/ispoiler] again');
    const nest = '[spoiler=Out]a b [spoiler=In]c d[/spoiler] e[/spoiler]';
    expect(quoted(nest, 'c', 'c')).toBe('[spoiler=…][spoiler=In]c[/spoiler][/spoiler]');
    expect(quoted(nest, 'd', 'e')).toBe('[spoiler=…]d\ne[/spoiler]');
    expect(quoted('[spoiler]x [noparse][b][/noparse] y[/spoiler]', 'x', 'y')).toBe('[spoiler][noparse]x [b] y[/noparse][/spoiler]');
  });

  test('a cut mark in a post\'s words opens no spoiler', () => {
    expect(quoted('a \ufdd0Ib c', 'a', 'c')).not.toContain('spoiler');
    expect(quoted('one\ufdd0two c', 'one', 'c'), 'dropped, as the source drops it').toBe('onetwo c');
    const titled = '[spoiler=T\ufdd0Iu]x y[/spoiler]';
    expect(quoted(titled, 'x', 'y')).toBe('[spoiler=TIu]x y[/spoiler]');
    expect(quoted(titled, 'Iu', 'y')).toBe('[spoiler=TIu]x y[/spoiler]');
  });

  test('a cover over the first words takes the title the quote would have started with', () => {
    expect(quoted(PLOT, 'The', 'did', 'The')).toBe('[spoiler=…]butler did[/spoiler]');
    expect(quoted(PLOT, 'The', 'did', 'none')).toBe('[spoiler=Big plot]The butler did[/spoiler]');
  });

  test('a title with a word under a cover is not quoted, and the words after it are', () => {
    for (const word of ['Big', 'plot']) expect(quoted(PLOT, 'The', 'did', word)).toBe('[spoiler=…]The butler did[/spoiler]');
    const nest = '[spoiler=Out][spoiler=In]x y[/spoiler][/spoiler]';
    expect(quoted(nest, 'x', 'y', 'In')).toBe('[spoiler=…]x y[/spoiler]');
    expect(quoted(nest, 'x', 'y', 'Out'), 'the outer title is never taken on').toBe('[spoiler=…][spoiler=In]x y[/spoiler][/spoiler]');
  });
});
