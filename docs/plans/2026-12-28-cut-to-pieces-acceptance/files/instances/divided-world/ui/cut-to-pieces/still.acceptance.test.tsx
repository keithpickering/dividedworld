/**
 * Cut to Pieces, Task 2: the still picture each piece shows, and what is read off the post for each piece. jsdom lays nothing out (every box is 0 by 0), so all of a row's words
 * stand above the cut. A canvas's drawing context is a stand-in.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { facesOf } from './faces.ts';
import { MOST_PX, stillOf } from './still.ts';

/** A context that takes any call and does nothing; `drawImage` may be made to throw. */
function standInContext(drawThrows = false) {
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement) {
    const held: Record<string | symbol, unknown> = { canvas: this };
    return new Proxy(held, {
      get(target, name) {
        if (name === 'drawImage' && drawThrows) return () => { throw new Error('this canvas cannot be drawn'); };
        return name in target ? target[name] : () => undefined;
      },
      set(target, name, value) { target[name] = value; return true; },
    });
  } as unknown as typeof HTMLCanvasElement.prototype.getContext;
}
const realContext = HTMLCanvasElement.prototype.getContext;

/** A thread's post as it is drawn: the post's element, and in it the row, with everything a row can hold that a copy must not. */
function post(extra = '', klass = 'kb-act-grid'): HTMLElement {
  const host = document.createElement('div');
  host.innerHTML = `<div class="kb-act" data-kb-seq="3" data-kb-kind="post" data-kb-postbit="side">
    <div class="${klass}" data-kb-post-row="" id="row-3" data-kb-settling="">
      <div class="kb-row-cover"><button type="button">Cover button</button></div>
      <div data-kb-cue-slot=""><button type="button">Cue button</button></div>
      <div class="kb-act-postbit" id="postbit-3"><img src="/avatar.png" alt="Avatar of Ann"></div>
      <div class="kb-act-main" data-kb-content-area="" data-kb-cell="words" data-kb-settling="" data-kb-loading="">
        <p id="words-3">OK here is the castle</p>
        <p data-kb-loading=""><span data-kb-settling="">and the moat around it</span></p>
        <video src="/a.webm"></video><audio src="/a.mp3"></audio><iframe src="/frame.html"></iframe><object data="/o.swf"></object><embed src="/e.swf">
        <video><source src="/b.webm"></video>
        <img src="/picture.png" alt="A picture">
        <div class="kb-origin-row" data-kb-post-row="" id="inner-row"><div class="kb-row-cover"><p>under the inner cover</p></div><div data-kb-cue-slot=""><em>inner cue</em></div><p id="quoted">a quoted line</p></div>
        <svg viewBox="0 0 10 10"><linearGradient id="grad"></linearGradient><rect width="10" height="10"></rect></svg>
        ${extra}
      </div>
    </div>
  </div>`;
  document.body.append(host);
  return host.querySelector<HTMLElement>('[data-kb-post-row]')!;
}

/** A row holding words and canvases alone, so that every canvas in a piece is a copy of one of the row's. */
function bare(canvasesHtml: string): HTMLElement {
  const host = document.createElement('div');
  host.innerHTML = `<div class="kb-act" data-kb-seq="3"><div class="kb-act-grid" data-kb-post-row=""><div data-kb-content-area=""><p>OK here is the castle</p>${canvasesHtml}<p>after the canvas</p></div></div></div>`;
  document.body.append(host);
  return host.querySelector<HTMLElement>('[data-kb-post-row]')!;
}

const HOW = { wide: 600, tall: 300, cols: 4, rows: 3, pad: 20 } as const;
const all = (how: { cols: number; rows: number }) => Array.from({ length: how.cols * how.rows }, (_, n) => n);
/** The element and everything in it that matches. */
const found = (el: HTMLElement, selector: string): Element[] => [...(el.matches(selector) ? [el] : []), ...el.querySelectorAll(selector)];
const canvases = (el: HTMLElement) => found(el, 'canvas') as HTMLCanvasElement[];

beforeEach(() => { standInContext(); });
afterEach(() => { HTMLCanvasElement.prototype.getContext = realContext; vi.unstubAllGlobals(); vi.restoreAllMocks(); document.body.innerHTML = ''; });

describe('stillOf: what every piece holds', () => {
  test('gives a new element for every piece of the grid, each with the words of the row', () => {
    const row = post();
    const still = stillOf(row, HOW);
    const pieces = all(HOW).map((n) => still.piece(n));
    expect(new Set(pieces).size).toBe(12);
    for (const p of pieces) {
      expect(p).toBeInstanceOf(HTMLElement);
      expect(p).not.toBe(row);
      expect(row.contains(p)).toBe(false);
      expect(p.textContent).toContain('OK here is the castle');
      expect(p.textContent).toContain('and the moat around it');
      expect(p.textContent).toContain('a quoted line');
    }
  });

  test('gives the words of a row that stands in the ORIGIN box', () => {
    const still = stillOf(post('', 'kb-origin-row'), HOW);
    for (const n of all(HOW)) expect(still.piece(n).textContent).toContain('OK here is the castle');
  });

  test('gives the words for each count of pieces', () => {
    for (const [cols, rows] of [[4, 3], [6, 4], [8, 6]] as const) {
      const still = stillOf(post(), { ...HOW, cols, rows });
      for (const n of all({ cols, rows })) expect(still.piece(n).textContent).toContain('OK here is the castle');
      document.body.innerHTML = '';
    }
  });

  for (const how of [HOW, { wide: 390, tall: 560, cols: 3, rows: 4, pad: 12 }, { wide: 600, tall: 300, cols: 8, rows: 6, pad: 0 }]) {
    test(`sets each piece's width and height in px to a cell and ${how.pad} more on every side (${how.cols} by ${how.rows} of ${how.wide} by ${how.tall})`, () => {
      const still = stillOf(post(), how);
      for (const n of all(how)) {
        const { width, height } = still.piece(n).style;
        expect(width).toMatch(/px$/);
        expect(height).toMatch(/px$/);
        expect(parseFloat(width)).toBeCloseTo(how.wide / how.cols + 2 * how.pad, 2);
        expect(parseFloat(height)).toBeCloseTo(how.tall / how.rows + 2 * how.pad, 2);
      }
    });
  }

  for (const [where, klass, data] of [
    ['a thread', 'kb-act', { 'data-kb-seq': '3', 'data-kb-kind': 'post', 'data-kb-postbit': 'side' }],
    ['the ORIGIN box', 'kb-origin kb-origin-live', { 'data-kb-origin': 'live', 'data-kb-seq': '9' }],
  ] as const) {
    test(`stands the row's copy in an element with the class and the data of the one the row stands in (${where})`, () => {
      const row = post();
      const around = row.parentElement!;
      for (const name of around.getAttributeNames()) around.removeAttribute(name);
      around.className = klass;
      for (const [name, value] of Object.entries(data)) around.setAttribute(name, value);
      const still = stillOf(row, HOW);
      const selector = klass.split(' ').map((c) => `.${c}`).join('') + Object.entries(data).map(([name, value]) => `[${name}="${value}"]`).join('');
      for (const n of all(HOW)) {
        const shells = found(still.piece(n), selector);
        expect(shells, `piece ${n}: ${selector}`).toHaveLength(1);
        expect(shells[0]!.textContent).toContain('OK here is the castle');
      }
    });
  }

  test('has a canvas standing for each picture, video and canvas of the row', () => {
    const still = stillOf(bare('<img src="/a.png" alt="One"><img src="/b.png" alt="Two"><video src="/c.webm"></video><video><source src="/d.webm"></video><canvas width="300" height="150"></canvas>'), HOW);
    for (const n of all(HOW)) {
      const p = still.piece(n);
      expect(canvases(p).length, `piece ${n}`).toBeGreaterThanOrEqual(5);
      for (const selector of ['video', 'img[src]']) expect(found(p, selector)).toHaveLength(0);
    }
  });

  test('leaves the row, its children and its attributes as they were: nothing moved, marked or changed', () => {
    const row = post('<canvas width="300" height="150"></canvas>');
    const outer = () => row.parentElement!.parentElement!.innerHTML;
    const before = outer();
    const nodes = [row, ...row.querySelectorAll('*')];
    const parents = nodes.map((el) => el.parentNode);
    const still = stillOf(row, HOW);
    for (const n of all(HOW)) still.piece(n);
    expect(outer()).toBe(before);
    expect([row, ...row.querySelectorAll('*')].every((el, i) => el === nodes[i])).toBe(true);
    expect(nodes.every((el, i) => el.parentNode === parents[i])).toBe(true);
  });

  test('has no id, no settling or loading mark, no cover and no cue slot, nor anything they held', () => {
    const still = stillOf(post(), HOW);
    for (const n of all(HOW)) {
      const p = still.piece(n);
      for (const selector of ['[id]', '[data-kb-settling]', '[data-kb-loading]', '.kb-row-cover', '[data-kb-cue-slot]']) expect(found(p, selector), `piece ${n}: ${selector}`).toHaveLength(0);
      for (const held of ['Cover button', 'Cue button', 'under the inner cover', 'inner cue']) expect(p.textContent, `piece ${n}`).not.toContain(held);
      expect(p.textContent).toContain('a quoted line');
    }
  });

  test('is inert and hidden from a screen reader', () => {
    const still = stillOf(post(), HOW);
    for (const n of all(HOW)) {
      const p = still.piece(n);
      expect(p.hasAttribute('inert')).toBe(true);
      expect(p.getAttribute('aria-hidden')).toBe('true');
    }
  });

  test('has no video, audio, frame, object or embed, and no picture with a src', () => {
    const still = stillOf(post(), HOW);
    for (const n of all(HOW)) {
      const p = still.piece(n);
      for (const selector of ['video', 'audio', 'iframe', 'object', 'embed', 'img[src]']) expect(found(p, selector), `piece ${n}: ${selector}`).toHaveLength(0);
    }
  });

  test('sets no style attribute by setAttribute', () => {
    const row = post('<span class="ink">colored</span><canvas width="300" height="150"></canvas>');
    row.querySelector<HTMLElement>('.ink')!.style.color = 'red';
    const set = vi.spyOn(Element.prototype, 'setAttribute');
    const still = stillOf(row, HOW);
    const pieces = all(HOW).map((n) => still.piece(n));
    expect(pieces).toHaveLength(12);
    expect(set.mock.calls.filter(([name]) => String(name).toLowerCase() === 'style')).toEqual([]);
  });

  test('is a copy of the row as it was at stillOf: a change after changes no piece made before or after', () => {
    const row = post('<canvas width="300" height="150"></canvas>');
    const still = stillOf(row, HOW);
    const early = still.piece(0);
    const was = early.outerHTML;
    row.querySelector('p')!.textContent = 'Rewritten words';
    row.querySelector('canvas')!.width = 17;
    row.append(Object.assign(document.createElement('p'), { textContent: 'A late line' }));
    const late = still.piece(1);
    const again = still.piece(0);
    expect(early.outerHTML).toBe(was);
    for (const p of [early, late, again]) {
      expect(p.textContent).toContain('OK here is the castle');
      expect(p.textContent).not.toContain('Rewritten words');
      expect(p.textContent).not.toContain('A late line');
    }
  });

  test('gives two elements for one piece asked twice', () => {
    const still = stillOf(post(), HOW);
    const [a, b] = [still.piece(5), still.piece(5)];
    expect(a).not.toBe(b);
    expect(b.textContent).toContain('OK here is the castle');
  });

  test('throws a RangeError for a number that is no piece of the grid', () => {
    const still = stillOf(post(), HOW);
    expect(still.piece(11)).toBeInstanceOf(HTMLElement);
    for (const n of [-1, 12, 48, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) expect(() => still.piece(n), String(n)).toThrow(RangeError);
  });
});

describe('stillOf: canvases', () => {
  for (const [many, ratio] of [[1, 1], [8, 1], [1, 3], [8, 3]] as const) {
    test(`${many} of 4,000 by 4,000 stand as canvases, within MOST_PX device pixels over all the pieces (device pixel ratio ${ratio})`, () => {
      vi.stubGlobal('devicePixelRatio', ratio);
      const row = bare('<canvas width="4000" height="4000"></canvas>'.repeat(many));
      const how = { ...HOW, cols: 8, rows: 6 };
      const still = stillOf(row, how);
      let total = 0;
      for (const n of all(how)) {
        const here = canvases(still.piece(n));
        expect(here).toHaveLength(many);
        for (const c of here) {
          expect(c.width).toBeGreaterThan(0);
          expect(c.height).toBeGreaterThan(0);
          total += c.width * c.height;
        }
      }
      expect(total).toBeLessThanOrEqual(8_000_000);
      expect(MOST_PX).toBe(8_000_000);
      expect([...row.querySelectorAll('canvas')].every((c) => c.width === 4000 && c.height === 4000)).toBe(true);
    });
  }

  for (const [what, element] of [['pictures', '<img src="/big.png" alt="">'], ['videos', '<video src="/big.webm"></video>']] as const) {
    for (const many of [1, 8]) {
      test(`${many} ${what} of 4,000 by 4,000 stand as canvases, counted with the row's canvas within MOST_PX`, () => {
        /* jsdom loads no picture and plays no video, so each says the size a loaded one would. */
        const stand = (proto: object, values: Record<string, unknown>) => { for (const [name, value] of Object.entries(values)) vi.spyOn(proto as Record<string, unknown>, name as never, 'get').mockReturnValue(value as never); };
        stand(HTMLImageElement.prototype, { naturalWidth: 4000, naturalHeight: 4000, complete: true });
        stand(HTMLVideoElement.prototype, { videoWidth: 4000, videoHeight: 4000, readyState: 4 });
        const row = bare(element.repeat(many) + '<canvas width="4000" height="4000"></canvas>');
        const how = { ...HOW, cols: 8, rows: 6 };
        const still = stillOf(row, how);
        let total = 0;
        for (const n of all(how)) {
          const here = canvases(still.piece(n));
          expect(here.length).toBeGreaterThanOrEqual(many + 1);
          for (const c of here) total += c.width * c.height;
        }
        expect(total).toBeLessThanOrEqual(8_000_000);
      });
    }
  }

  test('a canvas whose drawImage throws leaves the rest of the piece whole, and nothing throws', () => {
    standInContext(true);
    const row = bare('<canvas width="300" height="150"></canvas>');
    const still = stillOf(row, HOW);
    for (const n of all(HOW)) {
      const p = still.piece(n);
      expect(p.textContent).toContain('OK here is the castle');
      expect(p.textContent).toContain('after the canvas');
      expect(p.hasAttribute('inert')).toBe(true);
    }
  });
});

describe('facesOf, in a page that lays nothing out', () => {
  const BLANK = { reads: [], shows: [], covered: false, panel: false };
  for (const [cols, rows] of [[4, 3], [6, 4], [8, 6], [12, 4]] as const) {
    test(`gives ${cols} by ${rows} blank faces`, () => {
      const faces = facesOf(post('<canvas width="300" height="150"></canvas>'), { wide: 600, tall: 300, cols, rows });
      expect(faces).toEqual(Array.from({ length: cols * rows }, () => BLANK));
    });
  }

  test('gives blank faces for an empty row, with no throw', () => {
    const row = document.createElement('div');
    row.setAttribute('data-kb-post-row', '');
    expect(facesOf(row, { wide: 600, tall: 300, cols: 4, rows: 3 })).toEqual(Array.from({ length: 12 }, () => BLANK));
  });
});
