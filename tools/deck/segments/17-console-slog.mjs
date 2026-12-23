/**
 * Segment 17, Console Slog (docs/plans/2026-12-21-effects-deck-plan.md, Task 13). The stage is the sheet's: Human Josh's screen, whose player plays the card
 * on Spritey's post about posts getting cut off and is the reader who types it out (the card is the same for every reader, its caster included).
 *
 * The reader clicks the prompt, then mashes keys, fast and uneven; each press prints more of the post as the rhythm holds, until the last character
 * is out and the post is as written again.
 */
import { glide } from '../../hype/pointer.mjs';
import { endTake, gesture, landed, postOf, scrollToPost } from '../take.mjs';

export const posts = ['00000000-0000-4000-a000-00000000001b'];

/** The mash: the keys a hand falls on, and the frames between one press and the next (60 a second), both uneven. All under the card's rhythm (450 ms). */
const KEYS = 'asdkfjlghqwoeirurytzmxncvbpasjdkflwieo;,.asdfghjkl';
const GAPS = [13, 11, 9, 12, 7, 6, 8, 5, 4, 9, 5, 4, 3, 7, 4, 5, 3, 4, 8, 3, 5, 4, 3, 6, 4, 3, 5, 4];

export async function take(deck) {
  const { cam } = deck;
  const F = deck.fps;
  const [key] = posts;
  const at = await postOf(deck, key);
  await cam.evaluate(`window.__kbDeck.show('thread:${at.thread}')`);
  await cam.until(`Boolean(document.getElementById('post-${at.seq}'))`, { label: 'the post' });
  await scrollToPost(deck, key, 150);
  let p = { x: 1180, y: 560 };
  await cam.move(p.x, p.y);
  await deck.start();
  await gesture(deck);

  const WORDS = "I'm sorry QC-1000. My posts are getting cut off before they reach you. And that makes me mad as heck";
  const post = `document.getElementById('post-${at.seq}')`;
  const typed = `(${post}.querySelector('[data-kb-slog-out]')?.cloneNode(true) ?? null)`;
  /** What the terminal has printed: the text of its output without what is laid out hidden after the cursor. */
  const OUT = `(() => { const el = ${typed}; if (!el) return null; el.querySelectorAll('[data-kb-slog-rest], [data-kb-cursor]').forEach((e) => e.remove()); return el.textContent; })()`;

  /* Long enough to read the post before the card takes it. */
  await deck.run(1.3);
  deck.still('the post before the card lands');
  const played = deck.t;
  deck.note.playedAt = played;
  deck.note.play = await deck.play({ seat: 'roboto', card: 'console-slog', seq: at.seq, thread: at.thread });
  await landed(deck, key, { label: 'console-slog' });
  await deck.run(Math.max(0, 1.35 - (deck.t - played)));
  await deck.check('the post is an empty prompt: nothing of it is typed', `Boolean(${post}.querySelector('[data-kb-slog-term]')) && ${OUT} === ''`);
  deck.still('the terminal: an empty prompt');

  /* The reader's pointer goes to the prompt and presses it, which focuses it (and types the first character). */
  const spot = await cam.evaluate(`(() => { const r = ${post}.querySelector('.dw-slog-bar').getBoundingClientRect(); return { x: r.left + Math.min(150, r.width / 2), y: r.top + r.height / 2 }; })()`);
  const path = glide(p, spot, 0.55, { seed: 17 });
  await deck.run(0.55, async (t) => { p = path.at(t + 1 / F); await cam.move(p.x, p.y); });
  await cam.press();
  await deck.run(0.1);
  await cam.release();
  /* The hand draws off the line about to be typed, into the empty screen. */
  const off = glide(p, { x: p.x + 420, y: p.y + 150 }, 0.4, { seed: 18 });
  await deck.run(0.4, async (t) => { p = off.at(t + 1 / F); await cam.move(p.x, p.y); });
  await deck.check('the press is on the prompt, which holds the keyboard', `document.activeElement === ${post}.querySelector('.dw-slog-bar')`);

  let presses = 0, half = false;
  for (let i = 0; i < 90; i++) {
    const out = await cam.evaluate(OUT);
    if (out === null || out.length >= WORDS.length) break;
    if (!half && out.length >= WORDS.length / 2) {
      half = true;
      deck.assert(`the keys type the post out: "${out}" so far`, WORDS.startsWith(out));
      deck.still('keys mashed: half typed');
    }
    cam.key(KEYS[i % KEYS.length]);
    presses++;
    const gap = GAPS[i % GAPS.length];
    for (let f = 0; f < gap; f++) await deck.frame();
  }
  deck.note.presses = presses;
  await deck.run(0.3);
  await deck.check('the post is typed out, and is as written again', `${post}.textContent.includes(${JSON.stringify(WORDS)}) && ${post}.querySelector('[data-kb-slog-term]') === null`);
  deck.still('typed out: the post as written');
  await deck.run(0.5);
  await endTake(deck, 1.2);
  deck.still('the end');
}

/** The score has sound where the card lands. */
export function after(deck, { wav }) {
  const at = deck.note.playedAt;
  const rms = wav.rms(at, at + 1.45);
  deck.assert(`the landing's sting is heard (RMS ${rms.toFixed(4)} over the 1.45 s from the play)`, rms > 0.002);
}
