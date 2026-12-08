import { cleanup, render, screen } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import { BbCode } from './render.tsx';
import { TextLayer, plainOf, stretchesOf, type TextRun } from './layers.tsx';
import { RouterProvider } from '../router.tsx';
import { parse } from '../../bbcode/parse.ts';
import { visibleText } from '../../bbcode/visible.ts';
import { codewordHash } from '../../rules/emoji.ts';
import { KayfaProvider, type Kayfa } from '../context.tsx';

const ACT = '0f8fad5b-d9cb-469f-a165-70867728950e';

/** A replace run that draws a strip with the word it stands for. */
const strip = (start: number, end: number, said: string, z = 0): TextRun => ({
  start, end, key: `s${start}-${end}-${z}`, z, mode: 'replace',
  render: ({ text, key }) => <mark key={key} data-strip={said} data-covers={text}>{said}</mark>,
});
/** A wrap run that draws each piece inside a band. */
const band = (start: number, end: number, z = 0): TextRun => ({
  start, end, key: `b${start}-${end}-${z}`, z, mode: 'wrap',
  render: ({ text, key }) => <i key={key} data-band="">{text}</i>,
});

/** A mark run: nothing at all in the words, an empty element at one offset. */
const mark = (start: number, id: string, z = 0): TextRun => ({
  start, end: start, key: `m${start}-${id}`, z, mode: 'mark',
  render: ({ key }) => <span key={key} aria-hidden="true" data-mark={id} />,
});
/** A wrap run that stands a trail after its words. */
const trailing = (start: number, end: number, id: string): TextRun => ({
  ...band(start, end), key: `t${start}-${end}-${id}`, stands: true,
  trail: (key) => <b key={key} data-trail={id} />,
});

const show = (text: string, runs: readonly TextRun[]) =>
  render(<RouterProvider><div data-testid="out"><TextLayer runs={runs}><BbCode text={text} /></TextLayer></div></RouterProvider>);
const out = () => screen.getByTestId('out');
const at = (text: string, word: string) => visibleText(parse(text)).indexOf(word);

describe('text layers', () => {
  test('a replace run across formatting is drawn once, and none of its words are drawn by the post', () => {
    const text = 'my ca[b]ts[/b] are here';
    const from = at(text, 'cats');
    show(text, [strip(from, from + 4, 'dogs')]);
    const strips = out().querySelectorAll('[data-strip]');
    expect(strips).toHaveLength(1);
    expect(strips[0]!.getAttribute('data-covers')).toBe('cats');
    expect(out().textContent).toBe('my dogs are here');
    expect(out().querySelector('strong')?.textContent ?? '').toBe('');
  });

  test('a wrap run draws each piece inside its own formatting, and skips nothing', () => {
    const text = 'my ca[b]ts[/b] are here';
    const from = at(text, 'cats');
    show(text, [band(from, from + 4)]);
    const bands = [...out().querySelectorAll('[data-band]')].map((b) => b.textContent);
    expect(bands).toEqual(['ca', 'ts']);
    expect(out().querySelector('strong [data-band]')?.textContent).toBe('ts');
    expect(out().textContent).toBe('my cats are here');
  });

  test('where runs overlap, the higher one is drawn over the overlap, and the lower one only outside it', () => {
    const text = 'a big cats day';
    const big = at(text, 'big cats');
    const cats = at(text, 'cats');
    show(text, [strip(big, big + 8, 'LOW', 0), strip(cats, cats + 4, 'TOP', 1)]);
    expect([...out().querySelectorAll('[data-strip]')].map((s) => [s.getAttribute('data-strip'), s.getAttribute('data-covers')]))
      .toEqual([['LOW', 'big '], ['TOP', 'cats']]);
    expect(out().textContent).toBe('a LOWTOP day');
  });

  test('a replace run wins over a wrap run where they overlap', () => {
    const text = 'one two three';
    show(text, [band(0, 7, 5), strip(at(text, 'two'), at(text, 'two') + 3, 'TWO', 0)]);
    expect([...out().querySelectorAll('[data-band]')].map((b) => b.textContent)).toEqual(['one ']);
    expect(out().textContent).toBe('one TWO three');
  });

  test('a quote\'s words are never under a run, and the offsets after it agree with the visible text', () => {
    const text = `cats [quote=${ACT}]cats[/quote] cats`;
    const seen = visibleText(parse(text));
    const last = seen.lastIndexOf('cats');
    show(text, [strip(0, 4, 'A'), strip(last, last + 4, 'B')]);
    expect(out().querySelector('blockquote')?.textContent).toContain('cats');
    expect([...out().querySelectorAll('[data-strip]')].map((s) => s.getAttribute('data-strip'))).toEqual(['A', 'B']);
  });

  test('offsets agree with the visible text on a post holding every kind of node', () => {
    const text = `[i]alpha[/i] [color=red]beta[/color] [size=3]gamma[/size] [url=https://a.example]link[/url] [img]https://a.example/i.png[/img] `
      + `[code]code[/code] [list][*]delta[*][u]epsilon[/u][/list] [s]zeta[/s] [quote=${ACT}]quoted[/quote] eta [b]unclosed theta`;
    const seen = visibleText(parse(text));
    const words = ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta', 'eta', 'theta'];
    show(text, words.map((w) => { const i = seen.indexOf(w === 'eta' ? ' eta ' : w) + (w === 'eta' ? 1 : 0); return strip(i, i + w.length, w.toUpperCase()); }));
    expect([...out().querySelectorAll('[data-strip]')].map((s) => s.getAttribute('data-covers'))).toEqual(words);
  });

  test('a replace run split by a higher one is drawn as a piece on each side of it, each once, with no duplicate keys', () => {
    const errors: unknown[] = [];
    const was = console.error;
    console.error = (...a: unknown[]) => { errors.push(a); };
    try {
      const text = 'a big fat cats day';
      const low = at(text, 'big fat cats');
      const fat = at(text, 'fat');
      show(text, [strip(low, low + 12, 'LOW', 0), strip(fat, fat + 3, 'TOP', 1)]);
      expect([...out().querySelectorAll('[data-strip]')].map((s) => [s.getAttribute('data-strip'), s.getAttribute('data-covers')]))
        .toEqual([['LOW', 'big '], ['TOP', 'fat'], ['LOW', ' cats']]);
    } finally {
      console.error = was;
    }
    expect(errors).toEqual([]);
  });

  test('of two runs of a kind at one height, the later one is drawn', () => {
    const text = 'one two';
    show(text, [strip(0, 3, 'FIRST', 0), strip(0, 3, 'SECOND', 0)]);
    expect([...out().querySelectorAll('[data-strip]')].map((s) => s.getAttribute('data-strip'))).toEqual(['SECOND']);
  });

  test('with no layers, the post draws exactly as before', () => {
    const text = 'plain [b]bold[/b] words';
    const plain = render(<RouterProvider><BbCode text={text} /></RouterProvider>).container.innerHTML;
    const layered = render(<RouterProvider><TextLayer runs={[]}><BbCode text={text} /></TextLayer></RouterProvider>).container.innerHTML;
    expect(layered).toBe(plain);
  });

  test('stretches: each stretch names its top run, and a run split by a higher one gives two stretches', () => {
    const low = strip(0, 10, 'L', 0);
    const top = strip(3, 5, 'T', 1);
    expect(stretchesOf(12, [low, top]).map((s) => [s.start, s.end, s.run?.key ?? null]))
      .toEqual([[0, 3, low.key], [3, 5, top.key], [5, 10, low.key], [10, 12, null]]);
  });

  describe('a mark run', () => {
    /** The element names and texts of what `out` holds, in order, flattened: a marker is written as `|id|`. */
    const flat = (el: Element): string => [...el.childNodes].map((n) => (n.nodeType === 3 ? n.textContent : (n as Element).hasAttribute('data-mark') ? `|${(n as Element).getAttribute('data-mark')}|` : (n as Element).hasAttribute('data-trail') ? `<${(n as Element).getAttribute('data-trail')}>` : `(${(n as Element).tagName.toLowerCase()} ${flat(n as Element)})`)).join('');

    test('at an offset inside a bold word draws an element between the right characters, inside the bold, and the words are as they were', () => {
      const text = 'my [b]cats[/b] here';
      const o = at(text, 'cats') + 2;
      show(text, [mark(o, 'm')]);
      expect(out().querySelector('strong')!.innerHTML).toBe('ca<span aria-hidden="true" data-mark="m"></span>ts');
      expect(out().textContent).toBe('my cats here');
      expect(out().querySelectorAll('[data-mark]')).toHaveLength(1);
    });

    test('does not change which run draws the words: a wrap run still draws each piece, split at the mark', () => {
      const text = 'my cats here';
      const from = at(text, 'cats');
      show(text, [band(from, from + 4), mark(from + 2, 'm')]);
      expect([...out().querySelectorAll('[data-band]')].map((b) => b.textContent)).toEqual(['ca', 'ts']);
      expect(flat(out().firstElementChild!)).toBe('my (i ca)|m|(i ts) here');
    });

    test('at an offset a replace run covers is still drawn, and the run still draws its words once', () => {
      const text = 'my cats here';
      const from = at(text, 'cats');
      show(text, [strip(from, from + 4, 'dogs'), mark(from + 2, 'm')]);
      expect(out().querySelectorAll('[data-strip]')).toHaveLength(1);
      expect(out().querySelectorAll('[data-mark]')).toHaveLength(1);
      expect(out().textContent).toBe('my dogs here');
    });

    test('at the start of the words, at their end, and in a gap the walk puts for a quote, each draws once', () => {
      const text = `one [quote=${ACT}]quoted[/quote] two`;
      const seen = visibleText(parse(text));
      show(text, [mark(0, 'start'), mark(seen.length, 'end'), mark(seen.indexOf('two') - 1, 'gap')]);
      expect([...out().querySelectorAll('[data-mark]')].map((m) => m.getAttribute('data-mark')).sort()).toEqual(['end', 'gap', 'start']);
    });

    test('in a replace run that spans bold and plain words draws once in each part, and the run still draws its words once', () => {
      const text = 'my ca[b]ts[/b] are here';
      const from = at(text, 'cats');
      show(text, [strip(from, from + 4, 'dogs'), mark(from + 1, 'plain'), mark(from + 3, 'bold')]);
      expect(out().querySelectorAll('[data-strip]')).toHaveLength(1);
      expect(out().querySelector('[data-strip]')!.getAttribute('data-covers')).toBe('cats');
      expect(out().querySelectorAll('[data-mark]')).toHaveLength(2);
      // The replace run's words are one element drawn where the run starts; a mark it covers is drawn with it, once, in offset order, and the bold word has none of its own.
      expect([...out().querySelectorAll('[data-mark]')].map((m) => m.getAttribute('data-mark'))).toEqual(['plain', 'bold']);
      expect(out().querySelector('strong')?.querySelectorAll('[data-mark]').length ?? 0).toBe(0);
      expect(out().textContent).toBe('my dogs are here');
    });

    test('exactly at the boundary between two adjacent text nodes draws once, at the end of the first', () => {
      const text = 'my ca[b]ts[/b] here';
      const o = at(text, 'cats') + 2;
      show(text, [mark(o, 'm')]);
      expect(out().querySelectorAll('[data-mark]')).toHaveLength(1);
      expect(flat(out().firstElementChild!)).toBe('my ca|m|(strong ts) here');
      cleanup();
      show(text, [band(o - 2, o + 2), mark(o, 'm')]);
      expect(out().querySelectorAll('[data-mark]')).toHaveLength(1);
      expect(flat(out().firstElementChild!)).toBe('my (i ca)|m|(strong (i ts)) here');
    });

    test('is hidden from assistive technology by what the run draws: the element is empty and aria-hidden', () => {
      show('my cats here', [mark(5, 'm')]);
      const m = out().querySelector('[data-mark]')!;
      expect(m.getAttribute('aria-hidden')).toBe('true');
      expect(m.childNodes).toHaveLength(0);
    });

    test('at an offset where a standing trail is drawn comes after that trail, and marks at one offset go by z then list order', () => {
      const text = 'my cats here';
      const from = at(text, 'cats');
      show(text, [mark(from + 4, 'late', 1), mark(from + 4, 'early', 0), trailing(from, from + 4, 'T')]);
      expect(flat(out().firstElementChild!)).toBe('my (i cats)<T>|early||late| here');
    });

    test('a mark never changes the stretches: stretchesOf ignores it', () => {
      const low = band(0, 10);
      expect(stretchesOf(12, [low, mark(3, 'm'), mark(0, 'z')]).map((s) => [s.start, s.end, s.run?.key ?? null])).toEqual([[0, 10, low.key], [10, 12, null]]);
    });

    test('a post with a mark and no other run draws the same words as one with none', () => {
      const text = 'plain [b]bold[/b] words';
      const plain = show(text, []).container.textContent;
      cleanup();
      const marked = show(text, [mark(8, 'm')]).container.textContent;
      expect(marked).toBe(plain);
    });
  });

  describe('plainOf', () => {
    const text = 'one two three four';
    const pl = (r: TextRun, plain: TextRun['plain']): TextRun => ({ ...r, plain });
    const shape = (ps: ReturnType<typeof plainOf>) => ps.map((p) => `${p.kind}:${p.start}-${p.end}:${p.text}`);

    test('with no runs the text is one piece of the post\'s own characters', () => {
      expect(shape(plainOf(text, []))).toEqual(['own:0-18:one two three four']);
    });
    test('a replace over a wrap: the replace is on top, the wrap shows either side', () => {
      const ps = plainOf(text, [pl(band(0, 7), { ink: 'bright' }), pl(strip(4, 13, 'x'), { text: '[X]', ink: 'inverse' })]);
      expect(shape(ps)).toEqual(['own:0-4:one ', 'text:4-13:[X]', 'own:13-18: four']);
      expect(ps[0]!.run?.key).toBe('b0-7-0');
      expect(ps[1]!.run?.key).toBe('s4-13-0');
      expect(ps[2]!.run).toBeNull();
    });
    test('two wraps by z: the higher is on top where they overlap, and the lower stands for what is left', () => {
      const lo = band(0, 7, 0), hi = band(4, 13, 1);
      const ps = plainOf(text, [lo, hi]);
      expect(shape(ps)).toEqual(['own:0-4:one ', 'own:4-13:two three', 'own:13-18: four']);
      expect(ps.map((p) => p.run)).toEqual([lo, hi, null]);
    });
    test('a replace covering a wrap is one text piece', () => {
      const r = pl(strip(0, 13, 'x'), { text: '[X]' });
      const ps = plainOf(text, [r, band(4, 7, 1)]);
      // the wrap is under the replace, so the replace covers it: one text piece for 0-13
      expect(shape(ps)).toEqual(['text:0-13:[X]', 'own:13-18: four']);
    });
    test('a higher run splitting a replace: the first stretch carries the text, the later one stands for its offsets with nothing', () => {
      const r = pl(strip(0, 13, 'x'), { text: '[X]' });
      const ps = plainOf(text, [r, strip(4, 7, 'y', 1)]);
      expect(shape(ps)).toEqual(['text:0-4:[X]', 'own:4-7:two', 'text:7-13:', 'own:13-18: four']);
      expect(ps[2]!.run).toBe(r);
    });
    test('before and after are zero-width around the run\'s words', () => {
      const r = pl(band(4, 7), { before: '<', after: '>', ink: 'bright' });
      expect(shape(plainOf(text, [r]))).toEqual(['own:0-4:one ', 'before:4-4:<', 'own:4-7:two', 'after:7-7:>', 'own:7-18: three four']);
    });
    test('a mark with an appendix at the text\'s end gives a zero-width appendix piece there', () => {
      const m = pl(mark(18, 'tail'), { appendix: { name: 'continued.txt', text: 'and so on' } });
      const ps = plainOf(text, [m]);
      expect(shape(ps)).toEqual(['own:0-18:one two three four', 'appendix:18-18:and so on']);
      expect(ps[1]!.name).toBe('continued.txt');
    });
    test('a mark inside the text splits the post\'s characters', () => {
      const ps = plainOf(text, [pl(mark(3, 'a'), { before: '!' })]);
      expect(shape(ps)).toEqual(['own:0-3:one', 'before:3-3:!', 'own:3-18: two three four']);
    });
    // Offsets are UTF-16 code units at visible-text boundaries.
    test('a mark with only below, typed, ink or near is a zero-width mark piece, so a redrawer meets it', () => {
      const below = { art: () => ['^'], label: 'l' };
      for (const plain of [{ below }, { typed: () => {} }, { ink: 'bright' as const }, { near: () => {} }]) {
        const m = pl(mark(7, 'x'), plain);
        const ps = plainOf(text, [m]);
        expect(shape(ps)).toEqual(['own:0-7:one two', 'mark:7-7:', 'own:7-18: three four']);
        expect(ps[1]!.run).toBe(m);
      }
    });
    test('a mark with a form that prints, or with no plain at all, gives no mark piece', () => {
      expect(shape(plainOf(text, [pl(mark(3, 'a'), { before: '!', typed: () => {} })]))).toEqual(['own:0-3:one', 'before:3-3:!', 'own:3-18: two three four']);
      expect(shape(plainOf(text, [mark(3, 'a')]))).toEqual(['own:0-18:one two three four']);
    });
    test('a wrap run with plain.text is one text piece in place of its words', () => {
      const tape = pl(band(4, 13), { text: '[tape]' });
      expect(shape(plainOf(text, [tape]))).toEqual(['own:0-4:one ', 'text:4-13:[tape]', 'own:13-18: four']);
    });
    test('marks at one offset go by z, then list order', () => {
      const f = (id: string, z: number) => pl(mark(7, id, z), { before: id });
      expect(plainOf(text, [f('c', 1), f('a', 0), f('b', 0)]).filter((p) => p.kind === 'before').map((p) => p.text)).toEqual(['a', 'b', 'c']);
    });
    test('a mark inside a text stretch comes just after it, and one at its start comes before it', () => {
      const r = pl(strip(4, 13, 'x'), { text: '[X]' });
      const ps = plainOf(text, [r, pl(mark(8, 'in'), { before: 'in' }), pl(mark(4, 'at'), { before: 'at' })]);
      expect(shape(ps)).toEqual(['own:0-4:one ', 'before:4-4:at', 'text:4-13:[X]', 'before:8-8:in', 'own:13-18: four']);
    });
    test('marks at 0, before 0 and past the end are clamped into the text', () => {
      const f = (start: number, id: string) => pl(mark(start, id), { before: id });
      expect(shape(plainOf(text, [f(0, 'a'), f(-5, 'b'), f(99, 'c')]))).toEqual(['before:0-0:a', 'before:0-0:b', 'own:0-18:one two three four', 'before:18-18:c']);
    });
    test('empty text gives no own piece, and a mark on it gives its form', () => {
      expect(plainOf('', [])).toEqual([]);
      expect(shape(plainOf('', [pl(mark(0, 'a'), { before: '!' })]))).toEqual(['before:0-0:!']);
      expect(shape(plainOf('', [pl(mark(3, 'a'), { typed: () => {} })]))).toEqual(['mark:0-0:']);
    });
    test('a run past the text\'s end is clamped, and a zero-length run draws nothing', () => {
      expect(shape(plainOf(text, [pl(strip(13, 99, 'x'), { text: '[X]' })]))).toEqual(['own:0-13:one two three', 'text:13-18:[X]']);
      expect(shape(plainOf(text, [pl(band(5, 5), { before: '<', after: '>' })]))).toEqual(['own:0-18:one two three four']);
    });
    test('before is on a run\'s first stretch only and after on its last only', () => {
      const r = pl(band(0, 13, 0), { before: '<', after: '>' });
      const ps = plainOf(text, [r, band(4, 7, 1)]);
      expect(shape(ps)).toEqual(['before:0-0:<', 'own:0-4:one ', 'own:4-7:two', 'own:7-13: three', 'after:13-13:>', 'own:13-18: four']);
    });
    test('an appendix on a replace or wrap run is ignored', () => {
      const appendix = { name: 'n.txt', text: 't' };
      expect(shape(plainOf(text, [pl(band(0, 3), { appendix }), pl(strip(4, 7, 'x'), { appendix })]))).toEqual(['own:0-3:one', 'own:3-4: ', 'own:4-7:two', 'own:7-18: three four']);
    });
    test('the own and text pieces tile the text with no gap or overlap, whatever the runs and marks', () => {
      const runs = [
        pl(strip(2, 9, 'x', 0), { text: '[X]', before: '<' }), pl(band(0, 11, 1), { after: '>' }), pl(strip(5, 6, 'y', 2), { text: '' }),
        pl(band(12, 40, 0), { text: '~' }), pl(mark(0, 'a'), { before: '!' }), pl(mark(5, 'b'), { typed: () => {} }),
        pl(mark(9, 'c'), { text: 'c' }), pl(mark(18, 'd'), { after: '?' }), pl(mark(-3, 'e'), { ink: 'bright' }), pl(mark(60, 'f'), { before: 'f' }),
      ];
      const tiles = plainOf(text, runs).filter((p) => p.kind === 'own' || (p.kind === 'text' && p.end > p.start));
      let at = 0;
      for (const p of tiles) {
        expect(p.start).toBe(at);
        expect(p.end).toBeGreaterThan(p.start);
        at = p.end;
      }
      expect(at).toBe(text.length);
      expect(tiles.filter((p) => p.kind === 'own').map((p) => p.text).join('').length + tiles.filter((p) => p.kind === 'text').reduce((n, p) => n + (p.end - p.start), 0)).toBe(text.length);
    });
  });

  test('a run\'s plain form changes nothing the renderer draws', () => {
    const base = [strip(3, 6, 'x'), band(7, 12), mark(0, 'm')];
    const withPlain = base.map((r) => ({ ...r, plain: { text: '[Z]', before: '<', after: '>', below: { art: () => ['^'], label: 'l' }, appendix: { name: 'n', text: 't' }, ink: 'inverse' as const, near: () => {}, typed: () => {} } }));
    const t = 'one two three four';
    show(t, base);
    const a = out().innerHTML;
    cleanup();
    show(t, withPlain);
    expect(out().innerHTML).toBe(a);
  });
});

describe('a secret emoji under text layers', () => {
  const ART = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>')}`;
  const pool = [{ hash: codewordHash(':example:'), name: 'a grinning face', art: ART }];
  const showPool = (text: string, runs: readonly TextRun[]) =>
    render(<RouterProvider><KayfaProvider value={{ ui: { secretEmoji: pool } } as unknown as Kayfa}><div data-testid="out"><TextLayer runs={runs}><BbCode text={text} /></TextLayer></div></KayfaProvider></RouterProvider>);

  test('plain words under a layer that touches none of the codeword still draw it as a picture', () => {
    showPool('hi :example: there cats', [band(at('hi :example: there cats', 'cats'), at('hi :example: there cats', 'cats') + 4)]);
    expect(out().querySelectorAll('img')).toHaveLength(1);
  });
  test('a replace run over the codeword draws the run\'s own render and no picture', () => {
    const text = 'hi :example: there';
    const from = at(text, ':example:');
    showPool(text, [strip(from, from + 9, 'dogs')]);
    expect(out().querySelector('img')).toBeNull();
    expect(out().querySelectorAll('[data-strip]')).toHaveLength(1);
    expect(out().textContent).toBe('hi dogs there');
  });
  test('a wrap run over the codeword is handed the string and draws no picture', () => {
    const text = 'hi :example: there';
    const from = at(text, ':example:');
    const seen: string[] = [];
    const spy: TextRun = { ...band(from, from + 9), render: ({ text: t, key }) => { seen.push(t); return <i key={key} data-band="">{t}</i>; } };
    showPool(text, [spy]);
    expect(seen).toEqual([':example:']);
    expect(out().querySelector('img')).toBeNull();
    expect(out().querySelector('[data-band]')?.textContent).toBe(':example:');
  });
});
