/**
 * THIS (Effects Deck segment 14-this): Chadluminum points at "single chip" through the play form, the highlighter swipe and the note land, two more
 * THISes (Snuckles, Serious Deer) land live until three are on the one post, then a reader sees the post. The play goes through the hand and the play
 * form (take.mjs's `playThroughForm`): the film shows the phrase selected and the button pressed, and the typing is cut from it.
 */
import { seeded } from '../../hype/pointer.mjs';
import { endTake, gesture, landed, playThroughForm, point, postOf, scrollToPost, seatAs, tap } from '../take.mjs';

const POST = '00000000-0000-4000-8000-00000000000f';
export const posts = [POST];

const CARD = 'this';
/* The thread of post 000f in the deck's world, so the stage opens on it (`take` shows it if the world's order is another). */
export const stage = { view: 'thread:1' };

export async function take(deck) {
  const { cam } = deck;
  const ev = (e) => cam.evaluate(e);
  const at = await postOf(deck, POST);

  /* A view other than the post's thread draws nothing to play on. */
  if (!(await ev(`Boolean(document.getElementById('post-${at.seq}'))`))) {
    await ev(`window.__kbDeck.show('thread:${at.thread}')`);
    await cam.until(`Boolean(document.getElementById('post-${at.seq}'))`, { label: 'the post' });
  }
  await cam.move(1100, 640);
  await deck.start();
  await gesture(deck);

  /* --- the play through the hand and the form, filmed; the typing is the held part ------------------------------------------------------------------------ */
  const INPUTS = `[...document.querySelectorAll('.kb-play-dialog input')]`;
  await playThroughForm(deck, {
    card: CARD,
    key: POST,
    choose: async (_, hold) => {
      deck.still('the play form: THIS on post 1');
      /* The ends of the phrase in the form's copy of the post's words. */
      const span = await ev(`(() => { const el = document.querySelector('.kb-play-dialog [data-kb-post-words]'); const t = el.firstChild; const i = t.data.indexOf('single chip'); const r = document.createRange(); r.setStart(t, i); r.setEnd(t, i + 'single chip'.length); const b = r.getBoundingClientRect(); return { from: { x: b.left + 2, y: b.top + b.height / 2 }, to: { x: b.right - 2, y: b.top + b.height / 2 } }; })()`);
      await point(deck, span.from, 0.25, 3);
      await cam.press();
      await point(deck, span.to, 0.3, 4);
      await cam.release();
      await deck.run(0.05);
      await deck.check('the phrase field holds the selected words', `${INPUTS}[0].value === 'single chip'`);
      await hold(async () => {
        await point(deck, `${INPUTS}[1]`, 0.2, 5);
        await tap(deck);
        const rnd = seeded(14);
        for (const ch of 'so true') {
          cam.key(ch);
          await deck.run(0.05 + rnd() * 0.05);
        }
        await deck.check('the words field holds the typed words', `${INPUTS}[1].value === 'so true'`);
      });
      await deck.frame();
      deck.still('phrase selected and words typed');
    },
  });

  /* --- the first landing --------------------------------------------------------------------------------------------------------------------------------- */
  const hit = await landed(deck, POST, { label: CARD });
  deck.assert('the first THIS is landing', hit > 0);
  await deck.run(0.9);
  const count = (n) => `document.querySelectorAll('#post-${at.seq} [data-dw-this-note][data-placed]').length === ${n}`;
  await deck.check('one note is under its phrase', count(1));
  await deck.run(0.25);

  /* --- two more, live ------------------------------------------------------------------------------------------------------------------------------------ */
  await point(deck, { x: 1400, y: 200 }, 0.4, 7);
  await deck.play({ seat: 'snuckles', card: CARD, seq: at.seq, thread: at.thread, config: { phrase: 'pickle', words: 'the hero' }, message: 'THIS' });
  await deck.run(1.35);
  await deck.check('two notes are on the post', count(2));
  await deck.play({ seat: 'accountant', card: CARD, seq: at.seq, thread: at.thread, config: { phrase: 'Turkey', words: 'was dry' }, message: 'THIS' });
  await deck.run(1.5);
  await deck.check('three notes are on the one post', count(3));
  deck.still('three THISes on one post, as the caster sees it');

  /* --- a reader's view ----------------------------------------------------------------------------------------------------------------------------------- */
  await seatAs(deck, null);
  await scrollToPost(deck, POST, 90);
  await point(deck, { x: 1400, y: 260 }, 0.4, 8);
  await deck.run(0.4);
  await deck.check('a reader (no character) sees the three notes and three highlights on the one post', `document.querySelectorAll('#post-${at.seq}').length === 1 && ${count(3)} && document.querySelectorAll('#post-${at.seq} [data-dw-this-piece]').length === 3 && /Make a character/i.test(document.querySelector('section[aria-label="Game HUD"]').textContent)`);
  deck.still('a reader: the three notes');
  await endTake(deck, 1.0);
}
