/** The `skipped` flag of `shownWords` (shown.ts): the spaces on both sides of a skipped element are one gap, and a line break next to it stays. */
import { afterEach, describe, expect, test } from 'vitest';
import { shownWords } from './shown.ts';

afterEach(() => { document.body.innerHTML = ''; });

function wholeOf(html: string): string {
  document.body.innerHTML = `<div class="kb-bb">${html}</div>`;
  const body = document.querySelector<HTMLElement>('.kb-bb')!;
  const r = document.createRange();
  r.setStart(body, 0);
  r.setEnd(body, body.childNodes.length);
  return shownWords(body, r);
}

describe('shownWords and what it skips', () => {
  test('a covered aria-hidden span between two spaces leaves one space', () => {
    expect(wholeOf('before <span aria-hidden="true">gone</span> after')).toBe('before after');
  });

  test('a <br> next to a skipped span keeps its line break', () => {
    /* The space typed before the skipped span stays as typed; the break after it is kept. */
    expect(wholeOf('before <span aria-hidden="true">gone</span><br>after')).toBe('before \nafter');
    expect(wholeOf('before<br><span aria-hidden="true">gone</span> after')).toBe('before\n after');
  });
});
