/**
 * What every take of the Effects Deck does first (docs/plans/2026-12-21-effects-deck-plan.md, Task 10; docs/plans/2026-12-21-effects-deck-design.md,
 * section 2): open the camera on the deck's stage (instances/divided-world/ui/deck/Deck.board.stories.tsx) as the segment asks, with every source of
 * chance seeded (tools/deck/seeded.mjs), the score recording (tools/deck/score.mjs), the pointer a mouse and the videos on the film's clock. Modeled on
 * tools/hype/stage.mjs's `openStage`: the stage drawn, the toasts and the preview server's address taken out of frame, the posts' pictures loaded.
 *
 * The page's own helpers are the stage's `window.__kbDeck` (the fake backend, the seats, the snapshot's ids). This adds `window.__deckTake`, the parts a
 * take plays with: `play` lands a card live through the backend's own play path as the seat it names (so its landing draws and its sting sounds), and
 * `postOf` finds a post by its number in a thread.
 */
import { mkdirSync } from 'node:fs';
import { openCamera } from '../hype/camera.mjs';
import { flag } from '../hype/cutting.mjs';
import { SERVE } from '../hype/stage.mjs';
import { seededScript } from './seeded.mjs';

export const OUT = '.runs/deck';
export { flag, SERVE };

/** The address of the deck's story, with the stage's own parameters (the story's header names them). @param {{ port?: number, look?: string, mode?: string, as?: string, view?: string, world?: string }} [options] */
export function deckUrl({ port = 4319, look, mode, as, view, world } = {}) {
  const q = new URLSearchParams({ fixture: 'boards', story: 'boards-deck--stage' });
  if (look) q.set('look', look);
  if (mode) q.set('mode', mode);
  if (as) q.set('as', as);
  if (view) q.set('view', view);
  if (world) q.set('world', world);
  return `http://localhost:${port}/?${q}`;
}

/** The page's takes' parts, as source: installed once the stage is drawn. */
const PARTS = `(() => {
  const d = window.__kbDeck;
  const fake = d.fake;
  const me = () => (d.seat === null ? d.reader : d.seats[d.seat].account);
  const threadAt = (which) => d.threads[typeof which === 'number' ? which : Math.max(0, d.threads.indexOf(which))];
  const postOf = async (seq, thread = 0) => {
    const [a] = await fake.acts(threadAt(thread), seq, seq);
    if (!a) throw new Error('the thread has no post ' + seq);
    return a;
  };
  /** The posts a take wrote (deck.write), by the run sheet's name for each: where each stands. */
  const written = {};
  window.__deckTake = {
    postOf,
    /**
     * Where a run-sheet post stands: \`{ thread, seq }\` (thread an index of the world's threads). \`post\` is a snapshot's Act id (as the sheet names a real post)
     * or the name of a post this take wrote (\`write\`). Throws naming it when the world holds no such post.
     */
    async find(post) {
      if (written[post]) return written[post];
      const id = d.ids.acts[post] ?? post;
      for (let i = 0; i < d.threads.length; i++) {
        const acts = await fake.acts(d.threads[i], 1, 10000);
        const a = acts.find((x) => x.id === id);
        if (a) return { thread: i, seq: a.seq };
      }
      throw new Error('the world holds no post "' + post + '"');
    },
    /**
     * Writes a post for the deck (a run-sheet post marked \`real: false\`) as the seat \`seat\` (a FILM_CAST key), at the end of \`thread\` (an index, 0 by
     * default), through the backend's own post, so it arrives as a reader sees one arrive. \`name\` is the sheet's name for it, which \`find\` then answers.
     * Returns \`{ thread, seq, id }\`; throws with the server's words when the post is refused.
     */
    async write({ seat, name, body, thread = 0 }) {
      const s = d.seats[seat];
      if (!s) throw new Error('there is no seat "' + seat + '": the seats are ' + Object.keys(d.seats).join(', '));
      const back = me();
      fake.signInAs(s.account);
      try {
        const done = await fake.post(threadAt(thread), s.character, body, null);
        if (!done.ok) throw new Error(seat + "'s post " + name + ' was refused: ' + done.error);
        const at = { thread: typeof thread === 'number' ? thread : d.threads.indexOf(thread), seq: done.value.seq, id: done.value.id };
        written[name] = at;
        return at;
      } finally { fake.signInAs(back); }
    },
    /** Spends n of the backend's ids (a spare account each): the next play's id, from which a Steel Chair's object is rolled, is then another. */
    spare(n = 1) { for (let i = 0; i < n; i++) fake.seed.account('deck-spare-' + Math.random().toString(36).slice(2)); },
    /**
     * A card landed live on post \`seq\` of \`thread\` (an index of the world's threads, 0 by default) by the seat \`seat\` (a FILM_CAST key), through the backend's own
     * play: the session is the seat's player's while the call is made, and the page's own player's again at once. The seat's hand is given one of the card and a wallet
     * that covers the play, since a take is not about the economy. Returns the play's id; throws with the server's words when the play is refused.
     */
    async play({ seat, card, seq, thread = 0, config = {}, message = '' }) {
      const s = d.seats[seat];
      if (!s) throw new Error('there is no seat "' + seat + '": the seats are ' + Object.keys(d.seats).join(', '));
      const act = await postOf(seq, thread);
      const back = me();
      fake.signInAs(s.account);
      try {
        const hand = await fake.myCards();
        if (!hand.some((h) => h.card === card && h.held > 0)) fake.seed.cards(s.account, { ...Object.fromEntries(hand.map((h) => [h.card, h.held])), [card]: 1 });
        fake.seed.wallet(s.account, 500);
        const done = await fake.playCard(card, s.character, act.id, config, message);
        if (!done.ok) throw new Error(seat + "'s " + card + ' on post ' + seq + ' was refused: ' + done.error);
        return done.value.id;
      } finally { fake.signInAs(back); }
    },
  };
})()`;

/**
 * Opens the deck's stage for a take. `look`, `mode`, `as`, `view` and `world` are the story's own address parameters; `seed` seeds every source of chance (a segment's id).
 * `quiet` names what is taken out of frame: `toasts` and `host` (the address in the banner, which is the preview server's).
 * @param {{ open?: typeof openCamera, look?: string, mode?: string, as?: string | null, view?: string | null, seed: string, world?: string, css?: { width: number, height: number }, scale?: number, quiet?: string[], port?: number }} options
 */
export async function openDeck({ look, mode, as = null, view = null, seed, world, css, scale = 2, quiet = ['toasts', 'host'], port = Number(flag('port', 4319)), open = openCamera }) {
  if (seed === undefined || seed === null || seed === '') throw new Error('openDeck needs a seed: a take is the same take each time it is shot');
  mkdirSync(OUT, { recursive: true });
  const cam = await open({
    url: deckUrl({ port, look, mode, as: as ?? undefined, view: view ?? undefined, world }),
    css, scale, serve: SERVE, init: [seededScript(seed)], score: true, pointer: 'mouse', videos: 'film',
  });
  try {
    await cam.until(`Boolean(window.__kbDeck) && ${view === 'end' ? `document.querySelector('.kb-deck-end') !== null` : `document.querySelector('article.kb-act') !== null`}`, { label: 'the deck stage drawn (window.__kbDeck and the view)' });
    await cam.evaluate(`(() => {
      const quiet = ${JSON.stringify(quiet)};
      const sheet = new CSSStyleSheet();
      if (quiet.includes('toasts')) sheet.insertRule('.kb-toasts { display: none !important; }');
      if (quiet.includes('host')) sheet.insertRule('.kb-tb-addr, .kb-tb-status-text { visibility: hidden !important; }');
      sheet.insertRule('.kb-bb-img { image-rendering: pixelated; }');
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      for (const img of document.querySelectorAll('img.kb-bb-img')) img.loading = 'eager';
    })()`);
    await cam.until(`[...document.querySelectorAll('img.kb-bb-img')].every((i) => i.complete && i.naturalWidth > 0)`, { label: "the posts' pictures loaded" });
    await cam.evaluate(PARTS);
    return cam;
  } catch (e) {
    await cam.close().catch(() => {});
    throw e;
  }
}
