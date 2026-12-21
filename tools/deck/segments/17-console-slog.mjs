/**
 * Segment 17, Console Slog (docs/plans/2026-12-21-effects-deck-plan.md, Task 13). The stage is the sheet's: Human Josh's screen, whose player plays the card
 * on a post of the snapshot and is the reader who types it out (the card is the same for every reader, its caster included).
 *
 * The reader clicks the prompt, then mashes keys, fast and uneven; each press prints more of the post as the rhythm holds, until the last character
 * is out and the post is as written again.
 */
import { glide } from '../../hype/pointer.mjs';

export const posts = ['00000000-0000-4000-8000-00000000000d'];

/** The mash: the keys a hand falls on, and the frames between one press and the next (60 a second), both uneven. All under the card's rhythm (450 ms). */
const KEYS = 'asdkfjlghqwoeirurytzmxncvbpasjdkflwieo;,.asdfghjkl';
const GAPS = [13, 11, 9, 12, 7, 6, 8, 5, 4, 9, 5, 4, 3, 7, 4, 5, 3, 4, 8, 3, 5, 4, 3, 6, 4, 3, 5, 4];

export async function take(deck) {
  const { cam } = deck;
  const F = deck.fps;
  const at = await deck.find('00000000-0000-4000-8000-00000000000d');
  await cam.evaluate(`window.__kbDeck.show('thread:${at.thread}')`);
  await cam.until(`Boolean(document.getElementById('post-${at.seq}'))`, { label: 'the post' });
  await cam.evaluate(`(() => { document.scrollingElement.scrollTop += document.getElementById('post-${at.seq}').getBoundingClientRect().top - 150; })()`);
  let p = { x: 1180, y: 560 };
  await cam.move(p.x, p.y);
  /* The page's sound opens at a player's first gesture, and nothing is pressed before the card lands: the page is told of one. */
  await cam.evaluate(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }))`);
  await deck.start();

  const WORDS = 'Please stop humming at the machine.';
  const post = `document.getElementById('post-${at.seq}')`;
  const typed = `(${post}.querySelector('[data-kb-slog-out]')?.cloneNode(true) ?? null)`;
  /** What the terminal has printed: the text of its output without what is laid out hidden after the cursor. */
  const OUT = `(() => { const el = ${typed}; if (!el) return null; el.querySelectorAll('[data-kb-slog-rest], [data-kb-cursor]').forEach((e) => e.remove()); return el.textContent; })()`;

  await deck.run(0.15);
  deck.still('the post before the card lands');
  deck.note.play = await deck.play({ seat: 'roboto', card: 'console-slog', seq: at.seq, thread: at.thread });
  await deck.run(0.3);
  await deck.label('console-slog');
  await deck.run(1.05);
  await deck.check('the post is an empty prompt: nothing of it is typed', `Boolean(${post}.querySelector('[data-kb-slog-term]')) && ${OUT} === ''`);
  deck.still('the terminal: an empty prompt');

  /* The reader's pointer goes to the screen and clicks it, which focuses the prompt (and types the first character). */
  const spot = await cam.evaluate(`(() => { const r = ${post}.querySelector('[data-kb-slog-term]').getBoundingClientRect(); return { x: r.left + Math.min(360, r.width * 0.4), y: r.top + r.height * 0.55 }; })()`);
  const path = glide(p, spot, 0.55, { seed: 17 });
  await deck.run(0.55, async (t) => { p = path.at(t + 1 / F); await cam.move(p.x, p.y); });
  /*
   * The click and the keys are the page's own events, at the drawn pointer and on the prompt: the browser's own input (cam.press, cam.key) on this
   * terminal can leave the camera waiting for good on a frame that is never drawn.
   */
  const bar = `${post}.querySelector('.dw-slog-bar')`;
  await cam.evaluate(`(() => { const b = ${bar}; b.focus({ preventScroll: true }); b.click(); })()`);
  await deck.run(0.3);

  let presses = 0, half = false;
  for (let i = 0; i < 90; i++) {
    const out = await cam.evaluate(OUT);
    if (out === null || out.length >= WORDS.length) break;
    if (!half && out.length >= WORDS.length / 2) {
      half = true;
      deck.assert(`the keys type the post out: "${out}" so far`, WORDS.startsWith(out));
      deck.still('keys mashed: half typed');
    }
    const key = JSON.stringify(KEYS[i % KEYS.length]);
    await cam.evaluate(`(() => { const b = ${bar}; if (!b) return; for (const type of ['keydown', 'keyup']) b.dispatchEvent(new KeyboardEvent(type, { key: ${key}, bubbles: true, cancelable: true })); })()`);
    presses++;
    const gap = GAPS[i % GAPS.length];
    for (let f = 0; f < gap; f++) await deck.frame();
  }
  deck.note.presses = presses;
  await deck.run(0.3);
  await deck.check('the post is typed out, and is as written again', `${post}.textContent.includes(${JSON.stringify(WORDS)}) && ${post}.querySelector('[data-kb-slog-term]') === null`);
  deck.still('typed out: the post as written');
  await deck.run(0.5);
  await deck.unlabel();
  await deck.run(1.2);
  deck.still('the end');
}

/** The score has sound where the card lands. */
export function after(deck, { wav }) {
  const rms = wav.rms(0.15, 1.6);
  deck.assert(`the landing's sting is heard (RMS ${rms.toFixed(4)} over the first 1.6 s)`, rms > 0.002);
}
