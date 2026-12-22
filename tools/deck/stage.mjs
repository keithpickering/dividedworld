/**
 * What every take of the Effects Deck does first (docs/plans/2026-12-21-effects-deck-plan.md, Task 10; docs/plans/2026-12-21-effects-deck-design.md,
 * section 2): open the camera on the deck's stage (instances/divided-world/ui/deck/Deck.board.stories.tsx) as the segment asks, with every source of
 * chance seeded (tools/deck/seeded.mjs), the score recording (tools/deck/score.mjs), the pointer a mouse and the videos on the film's clock. Modeled on
 * tools/hype/stage.mjs's `openStage`: the stage drawn, the toasts and the preview server's address taken out of frame, the posts' pictures loaded.
 *
 * The page's own helpers are the stage's `window.__kbDeck` (the fake backend, the seats, the snapshot's ids). This adds `window.__deckTake`, the parts a
 * take plays with: `play` lands a card live, as the seat it names through the backend's own play path or, given an id, as a real play was written (so its
 * landing draws and its sting sounds), `replay` lands a play of the snapshot again, and `postOf` finds a post by its number in a thread.
 */
import { mkdirSync } from 'node:fs';
import { openCamera } from '../hype/camera.mjs';
import { flag } from '../hype/cutting.mjs';
import { SERVE } from '../hype/stage.mjs';
import { seededScript } from './seeded.mjs';

export const OUT = '.runs/deck';
export { flag, SERVE };

/** The address of the deck's story, with the stage's own parameters (the story's header names them). @param {{ port?: number, look?: string, mode?: string, as?: string, view?: string, world?: string, chance?: string }} [options] */
export function deckUrl({ port = 4319, look, mode, as, view, world, chance } = {}) {
  const q = new URLSearchParams({ fixture: 'boards', story: 'boards-deck--stage' });
  if (look) q.set('look', look);
  if (mode) q.set('mode', mode);
  if (as) q.set('as', as);
  if (view) q.set('view', view);
  if (world) q.set('world', world);
  if (chance) q.set('seed', chance);
  return `http://localhost:${port}/?${q}`;
}

/** The page's takes' parts, as source: installed once the stage is drawn. */
export const PARTS = `(() => {
  const d = window.__kbDeck;
  const fake = d.fake;
  const me = () => (d.seat === null ? d.reader : d.seats[d.seat].account);
  const threadAt = (which) => d.threads[typeof which === 'number' ? which : Math.max(0, d.threads.indexOf(which))];
  const postOf = async (seq, thread = 0) => {
    const [a] = await fake.acts(threadAt(thread), seq, seq);
    if (!a) throw new Error('the thread has no post ' + seq);
    return a;
  };
  const threadOfPost = async (id) => {
    for (const t of d.threads) if ((await fake.acts(t, 1, 100000)).some((a) => a.id === id)) return t;
    throw new Error('no thread of the world holds the post ' + id);
  };
  window.__deckTake = {
    postOf,
    /** Spends n of the backend's ids (a spare account each): the next play's id, from which a Steel Chair's object is rolled, is then another. */
    spare(n = 1) { for (let i = 0; i < n; i++) fake.seed.account('deck-spare-' + Math.random().toString(36).slice(2)); },
    /**
     * A card landed live, so the page's landing draws and its sting sounds. Returns the play's id.
     *
     * Without \`id\`: on post \`seq\` of \`thread\` (an index of the world's threads, 0 by default) by the seat \`seat\` (a FILM_CAST key), through the backend's own
     * play: the session is the seat's player's while the call is made, and the page's own player's again at once. The seat's hand is given one of the card and a wallet
     * that covers the play, since a take is not about the economy. Throws with the server's words when the play is refused.
     *
     * With \`id\`, a replay of a real play: written by the backend as the server wrote it, under that id (a Steel Chair's object and a Hot Box's smoke are rolled from
     * it), by \`caster\` (a character id; or the seat's character when \`seat\` is given) on \`post\` (an Act id; or post \`seq\` of \`thread\`), with \`seed\` as its
     * \`config.seed\` (Whoops!'s ink) and \`drawn\` the key the server drew (Feelin' Fab's finish), as the next layer of its card on that post. An id an Act
     * already has is refused, naming it.
     */
    async play({ seat, card, seq, thread = 0, config = {}, message = '', id, seed, caster, post, drawn, first, reach = 'post', use = false }) {
      if (reach !== 'post' && reach !== 'thread') throw new Error('a take plays on a post or on its thread, not with reach "' + reach + '"');
      const s = seat === undefined ? undefined : d.seats[seat];
      if (seat !== undefined && !s) throw new Error('there is no seat "' + seat + '": the seats are ' + Object.keys(d.seats).join(', '));
      const target = post ?? (await postOf(seq, thread)).id;
      /* A play with an id (a real play replayed) or a drawn key (the fake's play path draws none) is written as the server wrote it; a fresh one takes the backend's own id. */
      const written = id !== undefined || (drawn !== undefined && drawn !== null);
      if (!written && seed !== undefined && seed !== null) throw new Error('a seed is carried only by a play written as the server wrote it: give its id (or drawn) with it, since the play path of the backend keeps none');
      if (written) {
        const unused = [use && 'use', reach === 'thread' && "reach: 'thread'", first !== undefined && 'first'].filter(Boolean);
        if (unused.length > 0) throw new Error('a play written as the server wrote it (with an id or a drawn key) takes no ' + unused.join(', ') + ': only the play path of the backend does');
        const character = s ? s.character : caster;
        if (!character) throw new Error('a replay names its caster: give caster or seat');
        /* The layer counts every play of the card that landed on the post: the count of its kind, or the newest layer read where that is more. */
        const read = await fake.postPlays([target]);
        const layers = read.plays.filter((a) => a.kind === 'card' && a.payload.card === card).map((a) => a.payload.layer ?? 0);
        const layer = Math.max(0, ...layers, ...read.counts.filter((c) => c.card === card).map((c) => c.all)) + 1;
        const kept = seed === undefined || seed === null ? config : { ...config, seed };
        return fake.seed.card(character, target, card, { id, config: kept, message, layer, drawn: drawn ?? undefined, live: true });
      }
      if (!s) throw new Error('a play without an id is played by a seat: give seat');
      const back = me();
      fake.signInAs(s.account);
      try {
        const hand = await fake.myCards();
        if (!hand.some((h) => h.card === card && h.held > 0)) fake.seed.cards(s.account, { ...Object.fromEntries(hand.map((h) => [h.card, h.held])), [card]: 1 });
        fake.seed.wallet(s.account, 500);
        /* A thread card is cast on the thread the post is in, from that post (playCard's reach and fromPost). */
        const home = reach === 'thread' ? (post === undefined ? threadAt(thread) : await threadOfPost(post)) : null;
        /* A Use (a card played on the player's own post, as Kick Me is) goes through the backend's use path; a cast through its play path. */
        const done = use ? await fake.useCard(card, s.character, target, config, message)
          : home !== null ? await fake.playCard(card, s.character, home, config, message, 'thread', target)
          : first === undefined ? await fake.playCard(card, s.character, target, config, message) : await fake.playCard(card, s.character, target, config, message, 'post', undefined, first);
        if (!done.ok) throw new Error(seat + "'s " + card + ' on post ' + (seq ?? target) + ' was refused: ' + done.error);
        return done.value.id;
      } finally { fake.signInAs(back); }
    },
    /** A play of the snapshot (\`__kbDeck.plays\`, by its own id) landed again as it was: its caster, post, card, config, seed, drawn key, message and id. */
    async replay(playId) {
      const kept = d.plays.find((p) => p.id === playId);
      if (!kept) throw new Error('the snapshot holds no play "' + playId + '": it holds ' + (d.plays.map((p) => p.id).join(', ') || 'none'));
      const { id, caster, post, card, config, seed, drawn, message } = kept;
      return window.__deckTake.play({ id, caster, post, card, config, seed, drawn, message });
    },
  };
})()`;

/**
 * Opens the deck's stage for a take. `look`, `mode`, `as`, `view` and `world` are the story's own address parameters; `seed` seeds every source of chance (a segment's id).
 * `chance` seeds the screens' own dice (the e2e build's `?seed=`, engine/ui/chance.ts), which `seed` does not reach: a card
 * that deals a reader something (Tune It Out's station and dials) deals it from those. `quiet` names what is taken out of frame: `toasts` and `host` (the address in the banner, which is the preview server's).
 * @param {{ open?: typeof openCamera, look?: string, mode?: string, as?: string | null, view?: string | null, seed: string, world?: string, chance?: string, css?: { width: number, height: number }, scale?: number, quiet?: string[], port?: number }} options
 */
export async function openDeck({ look, mode, as = null, view = null, seed, world, chance, css, scale = 2, quiet = ['toasts', 'host'], port = Number(flag('port', 4319)), open = openCamera }) {
  if (seed === undefined || seed === null || seed === '') throw new Error('openDeck needs a seed: a take is the same take each time it is shot');
  mkdirSync(OUT, { recursive: true });
  const cam = await open({
    url: deckUrl({ port, look, mode, as: as ?? undefined, view: view ?? undefined, world, chance }),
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
