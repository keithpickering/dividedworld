/**
 * The splash's markup parsed the way a browser does: an unclosed element is closed by the parser where the author did not mean it, so
 * a throbber that landed inside the zone pane, or a `<noscript>` inside `#kb-splash`, passes every string test and breaks the page.
 */
import { describe, expect, test } from 'vitest';
import { splashHtml } from './markup.ts';

const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html');
const TAGS = ['div', 'span', 'svg', 'g', 'p', 'noscript'];

describe.each([true, false])('splashHtml(%s) as parsed', (globe) => {
  const html = splashHtml(globe);
  const doc = parse(html);

  test('every element it opens it closes', () => {
    for (const tag of TAGS) {
      const opened = html.match(new RegExp(`<${tag}[\\s>]`, 'gu'))?.length ?? 0;
      const closed = html.match(new RegExp(`</${tag}>`, 'gu'))?.length ?? 0;
      expect(closed, `<${tag}> closes`).toBe(opened);
    }
  });

  test('the throbber is a child of the toolbar row, beside the zone pane, not inside it', () => {
    const throbber = doc.querySelector('.kb-splash-throbber')!;
    expect(throbber.parentElement!.classList.contains('kb-splash-tb')).toBe(true);
    expect(throbber.previousElementSibling!.classList.contains('kb-splash-tb-zone')).toBe(true);
  });

  test('the zone pane holds only its icon and its words', () => {
    const zone = doc.querySelector('.kb-splash-tb-zone')!;
    expect([...zone.children].map((c) => c.tagName.toLowerCase())).toEqual(['svg', 'span']);
    expect(zone.textContent!.trim()).toBe('Internet zone');
  });

  test('#kb-splash holds the words, the meter, the title bar and the toolbar row, and the noscript line is outside it', () => {
    const splash = doc.getElementById('kb-splash')!;
    expect([...splash.children].map((c) => c.id || c.className)).toEqual(['kb-splash-text', 'kb-splash-meter', 'kb-splash-window', 'kb-splash-wsb', 'kb-splash-titlebar', 'kb-splash-tb']);
    expect(splash.querySelector('noscript')).toBeNull();
    expect(doc.body.querySelector(':scope > noscript')).not.toBeNull();
  });
});
