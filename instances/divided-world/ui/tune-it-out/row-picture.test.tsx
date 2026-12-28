/**
 * The picture of the post that Tune It Out's screen shows (row-picture.ts, issue #2396): two copies of the row that keep up with it, its canvases drawn into them within a bound, and nothing of the set's own in them.
 * jsdom draws nothing, so a canvas's context is a stand-in that says what it was drawn with.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { MOST_PX, pictureOf } from './row-picture.ts';

const contexts = new Map<HTMLCanvasElement, { drawImage: ReturnType<typeof vi.fn>; clearRect: ReturnType<typeof vi.fn> }>();
const drawnInto = (c: Element) => (contexts.get(c as HTMLCanvasElement)?.drawImage.mock.calls ?? []).map((a) => a[0] as HTMLCanvasElement);

let row: HTMLElement, holder: HTMLElement;
beforeEach(() => {
  contexts.clear();
  HTMLCanvasElement.prototype.getContext = vi.fn(function (this: HTMLCanvasElement) {
    const g = contexts.get(this) ?? { drawImage: vi.fn(), clearRect: vi.fn() };
    contexts.set(this, g);
    return g;
  }) as never;
  document.body.innerHTML = '<div id="row" class="kb-act-grid" data-kb-post-row="" data-dw-tune-set="" inert><p id="words" data-kb-settling="" data-kb-loading="">said</p><div class="kb-row-cover"><b>the set</b><div class="holder"></div></div></div>';
  row = document.getElementById('row')!;
  holder = row.querySelector('.holder')!;
});
afterEach(() => { vi.restoreAllMocks(); });

const copies = (): HTMLElement[] => [holder.firstElementChild!.firstElementChild as HTMLElement, holder.lastElementChild!.firstElementChild as HTMLElement];
/** A copy's markup, which is to be the row's own without the set in it. */
const both = (f: (c: HTMLElement) => unknown) => copies().map(f);
const canvas = (w: number, h: number, key = ''): HTMLCanvasElement => { const c = document.createElement('canvas'); c.width = w; c.height = h; c.dataset.key = key; return c; };

describe('the copies', () => {
  test('are the row twice with a bar between them, without the set, any id, the engine\'s marks or the row\'s inert', () => {
    pictureOf(row, holder);
    expect(holder.children).toHaveLength(3);
    expect(holder.children[1]).toHaveClass('dw-tune-blank');
    expect(both((c) => c.outerHTML)).toEqual(Array(2).fill('<div class="kb-act-grid" data-kb-post-row=""><p>said</p></div>'));
  });

  test('take a changed attribute, one taken off and changed words at the next paint, and none that a copy never carries', () => {
    const p = row.querySelector('p')!;
    p.setAttribute('title', 'old');
    const picture = pictureOf(row, holder);
    p.style.color = 'red';
    p.removeAttribute('title');
    p.firstChild!.nodeValue = 'edited';
    p.setAttribute('data-kb-settling', 'again');
    row.className = 'kb-act-grid later';
    row.setAttribute('inert', 'x');
    picture.paint();
    expect(both((c) => c.outerHTML)).toEqual(Array(2).fill('<div class="kb-act-grid later" data-kb-post-row=""><p style="color: red;">edited</p></div>'));
  });

  /* The site's policy (`style-src 'self'`, web/headers.ts) refuses a style written as an attribute: the attribute's words change and what is drawn does not (#2424). jsdom has no policy, so the refusal is stood in for. */
  test('take a style that changed, and one that went, where the site\'s policy refuses a style attribute that is written', () => {
    const write = Element.prototype.setAttribute;
    vi.spyOn(Element.prototype, 'setAttribute').mockImplementation(function (this: Element, name, value) { if (name !== 'style') write.call(this, name, value); });
    const p = row.querySelector('p')!;
    p.style.color = 'red';
    row.style.transform = 'rotateX(-88deg)';
    row.style.setProperty('--kb-fold-shade', '1');
    const picture = pictureOf(row, holder);
    row.style.transform = 'rotateX(-4deg)';
    p.style.color = 'blue';
    picture.paint();
    expect(both((c) => [c.style.transform, c.style.getPropertyValue('--kb-fold-shade'), c.querySelector('p')!.style.color])).toEqual(Array(2).fill(['rotateX(-4deg)', '1', 'blue']));
    row.style.removeProperty('transform');
    row.style.removeProperty('--kb-fold-shade');
    p.removeAttribute('style');
    picture.paint();
    expect(both((c) => [c.style.length, c.querySelector('p')!.hasAttribute('style')])).toEqual(Array(2).fill([0, false]));
  });

  test('take what comes, goes and moves, keep the elements that stay where they were, and go on following what came', () => {
    const picture = pictureOf(row, holder);
    const kept = both((c) => c.querySelector('p'));
    const late = document.createElement('section');
    late.innerHTML = '<i>one</i><i>two</i>';
    row.prepend(late);
    picture.paint();
    expect(both((c) => c.innerHTML)).toEqual(Array(2).fill('<section><i>one</i><i>two</i></section><p>said</p>'));
    expect(both((c) => c.querySelector('p')), 'an element that stayed is not made anew: its animations would start again').toEqual(kept);
    late.append(late.firstChild!);
    late.lastElementChild!.textContent = 'uno';
    picture.paint();
    expect(both((c) => c.querySelector('section')!.innerHTML)).toEqual(Array(2).fill('<i>two</i><i>uno</i>'));
    late.remove();
    picture.paint();
    expect(both((c) => c.innerHTML)).toEqual(Array(2).fill('<p>said</p>'));
  });

  test('take an element that left, changed and came back as it is now', async () => {
    const picture = pictureOf(row, holder);
    const p = row.querySelector('p')!;
    p.remove();
    await Promise.resolve();
    p.textContent = 'changed while away';
    row.prepend(p);
    picture.paint();
    expect(both((c) => c.textContent)).toEqual(['changed while away', 'changed while away']);
  });

  test('do not follow the set: what changes in its own host is not in the picture, though the host itself is redrawn', () => {
    const picture = pictureOf(row, holder);
    row.querySelector('b')!.textContent = 'the set moved';
    const host = row.querySelector('.kb-row-cover')!;
    host.setAttribute('style', 'z-index: 2');
    row.append(host);
    picture.paint();
    expect(both((c) => c.textContent)).toEqual(['said', 'said']);
  });

  test('stand in a shell with the class and data of what the row stands in, which lays the row out, kept up with it, and nothing else of it', () => {
    const article = document.createElement('article');
    for (const [k, v] of Object.entries({ id: 'post-2', class: 'kb-act', 'data-kb-postbit': 'side', 'data-kb-seq': '2', 'aria-labelledby': 't' })) article.setAttribute(k, v);
    row.replaceWith(article);
    article.append(row);
    const picture = pictureOf(row, holder);
    const shells = () => copies().map((c) => (c.parentElement!.cloneNode(false) as Element).outerHTML);
    expect(shells()).toEqual(Array(2).fill('<div class="kb-act" data-kb-postbit="side" data-dw-shell=""></div>'));
    article.setAttribute('data-kb-postbit', 'stacked');
    article.setAttribute('aria-labelledby', 'u');
    article.setAttribute('style', 'color: red');
    picture.paint();
    expect(shells()).toEqual(Array(2).fill('<div class="kb-act" data-kb-postbit="stacked" data-dw-shell=""></div>'));
  });

  test('leave out what stands over the set for itself: a cue\'s bubble and a landing', () => {
    const picture = pictureOf(row, holder);
    row.insertAdjacentHTML('beforeend', '<div data-kb-cue-slot="">a cue</div><div class="kb-landing-flood">a flood</div><div class="kb-landing-layer">a card</div>');
    picture.paint();
    expect(both((c) => c.textContent)).toEqual(['said', 'said']);
  });

  test('hold a cover that is shut under the set', () => {
    const under = document.createElement('div');
    under.className = 'kb-row-under';
    under.textContent = 'a curtain';
    row.append(under);
    pictureOf(row, holder);
    expect(both((c) => c.querySelector('.kb-row-under')?.textContent)).toEqual(['a curtain', 'a curtain']);
  });
});

test('while nothing is painted, what came, changed and left is not held on to', async () => {
  const picture = pictureOf(row, holder);
  const held = vi.spyOn(Set.prototype, 'add');
  const words = document.getElementById('words')!;
  const spark = document.createElement('i');
  words.append(spark);
  await Promise.resolve();
  spark.append('hot');
  spark.className = 'lit';
  await Promise.resolve();
  const sets = held.mock.contexts.filter((_, i) => held.mock.calls[i]![0] === spark) as Set<unknown>[];
  expect(sets.some((x) => x.has(spark)), 'what is in the row is kept as what to look at').toBe(true);
  spark.remove();
  await Promise.resolve();
  expect(sets.some((x) => x.has(spark))).toBe(false);
  picture.paint();
  expect(both((c) => c.querySelector('i'))).toEqual([null, null]);
});

test('what was brought up to date is let go of, and a canvas that left with it', async () => {
  const held = vi.spyOn(Set.prototype, 'add');
  const ink = canvas(10, 10);
  row.append(ink);
  const picture = pictureOf(row, holder);
  const said = document.getElementById('words')!.firstChild!;
  said.nodeValue = 'said again';
  await Promise.resolve();
  const holding = (n: Node) => (held.mock.contexts as Set<unknown>[]).some((x) => x.has(n));
  expect([holding(said), holding(ink)]).toEqual([true, true]);
  picture.paint();
  expect([holding(said), holding(ink)], 'the words are up to date, and the canvas is still drawn').toEqual([false, true]);
  ink.remove();
  picture.paint();
  expect(holding(ink)).toBe(false);
});

describe('the canvases', () => {
  test('are drawn into both copies, at the size the row\'s has now, and a copy is cleared before it is drawn over', () => {
    const ink = canvas(30, 20);
    row.append(ink);
    const picture = pictureOf(row, holder);
    picture.paint();
    const twins = both((c) => c.querySelector('canvas')!) as HTMLCanvasElement[];
    expect(twins.map(drawnInto)).toEqual([[ink], [ink]]);
    expect(contexts.get(twins[0]!)!.clearRect).toHaveBeenCalledWith(0, 0, 30, 20);
    ink.width = 60;
    ink.height = 50;
    picture.paint();
    expect(twins.map((t) => [t.width, t.height])).toEqual([[60, 50], [60, 50]]);
    expect(twins.map((t) => drawnInto(t).length)).toEqual([2, 2]);
  });

  test('that change in one side alone are the row\'s size still', () => {
    const ink = canvas(30, 20);
    row.append(ink);
    const picture = pictureOf(row, holder);
    const sizes = () => both((c) => { const t = c.querySelector('canvas')!; return [t.width, t.height]; });
    picture.paint();
    ink.height = 25;
    picture.paint();
    expect(sizes()).toEqual([[30, 25], [30, 25]]);
    ink.width = 35;
    picture.paint();
    expect(sizes()).toEqual([[35, 25], [35, 25]]);
  });

  test('that were let go (0 by 0) are drawn as nothing, and one that cannot be read stops none of the others', () => {
    const none = canvas(0, 0), lost = canvas(5, 5), ink = canvas(6, 6);
    row.append(none, lost, ink);
    const picture = pictureOf(row, holder);
    const [, badTwin, inkTwin] = [...copies()[0]!.querySelectorAll('canvas')];
    badTwin!.getContext('2d');
    contexts.get(badTwin!)!.drawImage.mockImplementation(() => { throw new Error('lost'); });
    expect(() => picture.paint()).not.toThrow();
    expect(drawnInto(copies()[0]!.querySelector('canvas')!)).toEqual([]);
    expect(drawnInto(inkTwin!)).toEqual([ink]);
  });

  test('that come after the picture was made are drawn, and those that went are not', () => {
    const picture = pictureOf(row, holder);
    const ink = canvas(10, 10);
    row.append(ink);
    picture.paint();
    const twin = copies()[0]!.querySelector('canvas')!;
    expect(drawnInto(twin)).toEqual([ink]);
    ink.remove();
    picture.paint();
    expect(drawnInto(twin)).toHaveLength(1);
    expect(copies()[0]!.querySelector('canvas')).toBeNull();
  });

  test('take turns past the bound: a paint reads no more than it, the next starts with those left out, and a whole one draws all', () => {
    const half = Math.ceil(Math.sqrt(MOST_PX / 2)) - 1;
    const inks = ['a', 'b', 'c'].map((k) => canvas(half, half, k));
    row.append(...inks);
    const picture = pictureOf(row, holder);
    const counts = () => [...copies()[0]!.querySelectorAll('canvas')].map((t) => drawnInto(t).length);
    picture.paint();
    expect(counts()).toEqual([1, 1, 0]);
    picture.paint();
    expect(counts()).toEqual([2, 1, 1]);
    picture.paint(true);
    expect(counts()).toEqual([3, 2, 2]);
  });

  test('that are behind a cover shut under the set are not drawn, for nothing of them shows; the cover\'s own are, and they all are once it is gone', () => {
    const under = document.createElement('div');
    under.className = 'kb-row-under';
    under.append(canvas(10, 10, 'its own'));
    row.append(canvas(10, 10, 'behind'), under);
    const picture = pictureOf(row, holder);
    const of = (key: string) => drawnInto(copies()[0]!.querySelector(`[data-key="${key}"]`)!).length;
    picture.paint(true);
    expect([of('behind'), of('its own')]).toEqual([0, 1]);
    under.remove();
    picture.paint();
    expect(of('behind')).toBe(1);
  });

  test('one that is past the bound alone still has its turn, alone', () => {
    const side = Math.ceil(Math.sqrt(MOST_PX)) + 10;
    row.append(canvas(side, side, 'big'), canvas(10, 10, 'small'));
    const picture = pictureOf(row, holder);
    const counts = () => [...copies()[0]!.querySelectorAll('canvas')].map((t) => drawnInto(t).length);
    picture.paint();
    expect(counts()).toEqual([1, 0]);
    picture.paint();
    expect(counts()).toEqual([1, 1]);
  });
});

test('stopped, the picture is taken away and the row is let go', () => {
  const eyes = vi.spyOn(MutationObserver.prototype, 'disconnect');
  const picture = pictureOf(row, holder);
  picture.stop();
  expect(holder.childNodes).toHaveLength(0);
  expect(eyes).toHaveBeenCalled();
});
