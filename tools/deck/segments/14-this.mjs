/**
 * THIS (Effects Deck segment 14-this), on Snuckles's post about filling an administrator's shoes. Chadluminum points at "hooves" through the play form,
 * the highlighter swipe and the note land, two more THISes (Reply Guy, Serious Deer) land live until three are on the one post, then a reader who cast none of them (Hotel Mario) sees the post.
 * The three phrases stand on three lines of the post. The play goes through the hand and the play form (take.mjs's `playThroughForm`): the film shows
 * the phrase selected and the button pressed, and the typing is cut from it.
 */
import { seeded } from '../../hype/pointer.mjs';
import { endTake, gesture, landed, playThroughForm, point, postOf, scrollToPost, seatAs, tap } from '../take.mjs';

const POST = '00000000-0000-4000-a000-000000000031';
export const posts = [POST];

const CARD = 'this';
/* The post's thread, so the stage opens on it (`take` shows it if the world's order is another). */
export const stage = { view: 'thread:11' };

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
      const span = await ev(`(() => { const el = document.querySelector('.kb-play-dialog [data-kb-post-words]'); const t = el.firstChild; const i = t.data.indexOf('hooves'); const r = document.createRange(); r.setStart(t, i); r.setEnd(t, i + 'hooves'.length); const b = r.getBoundingClientRect(); return { from: { x: b.left + 2, y: b.top + b.height / 2 }, to: { x: b.right - 2, y: b.top + b.height / 2 } }; })()`);
      await point(deck, span.from, 0.25, 3);
      await cam.press();
      await point(deck, span.to, 0.3, 4);
      await cam.release();
      await deck.run(0.05);
      await deck.check('the phrase field holds the selected words', `${INPUTS}[0].value === 'hooves'`);
      await hold(async () => {
        /* The post's words are long, so the words field can stand below the dialog's fold. */
        await ev(`(() => {
          const b = ${INPUTS}[1];
          for (let e = b.parentElement; e; e = e.parentElement) {
            const over = b.getBoundingClientRect().bottom - (e.getBoundingClientRect().bottom - 24);
            if (e.scrollHeight > e.clientHeight && over > 0 && /auto|scroll/.test(getComputedStyle(e).overflowY)) e.scrollTop += over;
          }
        })()`);
        await deck.frame();
        await point(deck, `${INPUTS}[1]`, 0.2, 5);
        await tap(deck);
        const rnd = seeded(14);
        for (const ch of 'iconic') {
          cam.key(ch);
          await deck.run(0.05 + rnd() * 0.05);
        }
        await deck.check('the words field holds the typed words', `${INPUTS}[1].value === 'iconic'`);
      });
      await deck.frame();
      deck.still('phrase selected and words typed');
    },
  });

  /* --- the first landing --------------------------------------------------------------------------------------------------------------------------------- */
  await landed(deck, POST, { label: CARD });
  await deck.run(0.9);
  const count = (n) => `document.querySelectorAll('#post-${at.seq} [data-dw-this-note][data-placed]').length === ${n}`;
  await deck.check('one note is under its phrase', count(1));
  await deck.run(0.25);

  /* --- two more, live ------------------------------------------------------------------------------------------------------------------------------------ */
  await point(deck, { x: 1400, y: 200 }, 0.4, 7);
  await deck.play({ seat: 'tweener', card: CARD, seq: at.seq, thread: at.thread, config: { phrase: 'filling his shoes', words: 'no pressure' }, message: 'THIS' });
  await deck.run(1.35);
  await deck.check('two notes are on the post', count(2));
  await deck.play({ seat: 'accountant', card: CARD, seq: at.seq, thread: at.thread, config: { phrase: 'prosthetic feet', words: 'fancy' }, message: 'THIS' });
  await deck.run(1.5);
  await deck.check('three notes are on the one post', count(3));
  deck.still('three THISes on one post, as the caster sees it');

  /* --- a reader's view ----------------------------------------------------------------------------------------------------------------------------------- */
  /* A player who cast none of the three: Hotel Mario, so the HUD still holds a character and its Aura. */
  await seatAs(deck, 'author:Hotel Mario');
  await scrollToPost(deck, POST, 90);
  await point(deck, { x: 1400, y: 260 }, 0.4, 8);
  await deck.run(0.4);
  await deck.check('a reader who cast none sees the three notes and three highlights on the one post', `document.querySelectorAll('#post-${at.seq}').length === 1 && ${count(3)} && document.querySelectorAll('#post-${at.seq} [data-dw-this-piece]').length === 3 && document.querySelector('section[aria-label="Game HUD"] .kb-hud-name').textContent === 'Hotel Mario'`);
  deck.still('a reader: the three notes');
  await endTake(deck, 1.0);
}
