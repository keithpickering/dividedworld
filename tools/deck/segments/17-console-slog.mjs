/**
 * Segment 17, Console Slog (docs/plans/2026-12-21-effects-deck-plan.md, Task 13). The stage is the sheet's: Human Josh's screen, whose player plays the card
 * on Spritey's long opening post and is the reader who types it out (the card is the same for every reader, its caster included).
 *
 * It is a slog. The reader clicks the prompt and hunts for keys, one character a press; finds a rhythm, and each press prints more; tires and stops, which
 * loses the rhythm, so a press is worth one character again; then mashes until the last character is out and the post is as written again.
 */
import { glide } from '../../hype/pointer.mjs';
import { endTake, gesture, landed, postOf, scrollToPost } from '../take.mjs';

export const posts = ['00000000-0000-4000-a000-000000000019'];

/** The keys a hand falls on, whatever it does. */
const KEYS = 'asdkfjlghqwoeirurytzmxncvbpasjdkflwieo;,.asdfghjkl';
/**
 * The typing: the frames after each press (60 a second), all uneven. A gap over the card's rhythm (450 ms, 27 frames) builds no streak, so its next press
 * prints one character; under it each fifth press in a row prints one more. The rest after `BUILD` is long enough to drain the streak it built to nothing
 * (12 a second, once the rhythm has lapsed).
 */
const HUNT = [33, 29, 34, 30, 28];
const BUILD = [20, 18, 18, 15, 16, 14, 15, 12, 14, 11, 12, 10, 11, 9, 10, 9, 9];
const REST = 102;
const TIRED = [34, 30];
const MASH = [13, 11, 9, 10, 7, 6, 8, 5, 4, 7, 5, 4, 3, 6, 4, 5, 3, 4, 7, 3, 5, 4, 3, 6, 4, 3, 5, 4];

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

  const WORDS = "Hey folks it's your employee of the month here (official) and I just want to say I'm mad as heck and I'm not gonna take it any damn more. In life there are all kinds of rules. Some people say love isn't love, art isn't art, or some other third thing (a stupid one). We need to break our chains. Divided we stand";
  const post = `document.getElementById('post-${at.seq}')`;
  const typed = `(${post}.querySelector('[data-kb-slog-out]')?.cloneNode(true) ?? null)`;
  /** What the terminal has printed: the text of its output without what is laid out hidden after the cursor. */
  const OUT = `(() => { const el = ${typed}; if (!el) return null; el.querySelectorAll('[data-kb-slog-rest], [data-kb-cursor]').forEach((e) => e.remove()); return el.textContent; })()`;

  /* Long enough to read the post before the card takes it. */
  await deck.run(1.6);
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

  let presses = 0;
  /** Presses one key, waits `gap` frames, and says how many characters the press printed. */
  const press = async (gap) => {
    const before = (await cam.evaluate(OUT)).length;
    cam.key(KEYS[presses++ % KEYS.length]);
    for (let f = 0; f < gap; f++) await deck.frame();
    const out = await cam.evaluate(OUT);
    return (out === null ? WORDS.length : out.length) - before;
  };
  const typeAll = async (gaps) => { const worth = []; for (const gap of gaps) worth.push(await press(gap)); return worth; };

  const hunted = await typeAll(HUNT);
  deck.assert(`hunting for keys: each press prints one character (${hunted.join(', ')})`, hunted.every((n) => n === 1));
  deck.still('hunting for keys: one character a press');
  const built = await typeAll(BUILD);
  deck.assert(`a rhythm builds: a press prints more and more (${built.join(', ')})`, built[0] === 1 && built.at(-1) >= 4 && built.every((n, i) => i === 0 || n >= built[i - 1]));
  for (let f = 0; f < REST; f++) await deck.frame();
  deck.still('tired: the typing stops');
  const tired = await typeAll(TIRED);
  deck.assert(`after the rest the rhythm is lost: a press prints one character again (${tired.join(', ')})`, tired.every((n) => n === 1));

  let half = false, most = 0;
  for (let i = 0; i < 90; i++) {
    const out = await cam.evaluate(OUT);
    if (out === null || out.length >= WORDS.length) break;
    if (!half && out.length >= WORDS.length / 2) {
      half = true;
      deck.assert(`the keys type the post out: "${out}" so far`, WORDS.startsWith(out));
      deck.still('keys mashed: half typed');
    }
    most = Math.max(most, await press(MASH[i % MASH.length]));
  }
  deck.assert(`mashed, a press prints up to ${most} characters`, most === 8);
  deck.note.presses = presses;
  await deck.run(0.3);
  await deck.check('the post is typed out, and is as written again', `${post}.textContent.includes(${JSON.stringify(WORDS)}) && ${post}.querySelector('[data-kb-slog-term]') === null`);
  deck.still('typed out: the post as written');
  await deck.run(0.4);
  await endTake(deck, 1.2);
  deck.still('the end');
}

/** The score has sound where the card lands. */
export function after(deck, { wav }) {
  const at = deck.note.playedAt;
  const rms = wav.rms(at, at + 1.45);
  deck.assert(`the landing's sting is heard (RMS ${rms.toFixed(4)} over the 1.45 s from the play)`, rms > 0.002);
}
