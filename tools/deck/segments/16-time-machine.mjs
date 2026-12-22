/**
 * Time Machine (Effects Deck segment 16-time-machine): Snuckles sends post 3 back to the way it was first posted, through the play form; the rewind streaks
 * run, the VHS frame stays, then a reader sees it. The snapshot's post has no edits, so its author's character (held by the deck's `others` account) is given
 * two through the fake's seed before the film: a rewind needs an earlier version. The play goes through the hand and the play form (take.mjs's
 * `playThroughForm`), filmed with its one choice.
 */
import { endTake, gesture, landed, playThroughForm, point, postOf, scrollToPost, seatAs, tap } from '../take.mjs';

const POST = '00000000-0000-4000-8000-00000000000c';
export const posts = [POST];

const CARD = 'time-machine';
/* The thread of post 000c in the deck's world, so the stage opens on it (`take` shows it if the world's order is another). */
export const stage = { view: 'thread:0' };
const DAY = 86_400_000;
const FIRST = 'I have been told I hum too.';
const EDITS = ['I have been told I hum too. Mostly off-key.', 'I have never hummed in my life. Stop asking.'];

export async function take(deck) {
  const { cam } = deck;
  const F = deck.fps;
  const ev = (e) => cam.evaluate(e);
  const at = await postOf(deck, POST);
  const body = `document.querySelector('#post-${at.seq} .kb-act-main')`;

  /* --- the post's earlier versions, unfilmed ------------------------------------------------------------------------------------------------------------- */
  await ev(`(async () => { const d = window.__kbDeck; const id = d.ids.acts[${JSON.stringify(POST)}]; const [p] = (await d.fake.acts(d.threads[${at.thread}], ${at.seq}, ${at.seq}));
    d.fake.seed.edit(id, p.character, ${JSON.stringify(EDITS[0])}, { at: Date.now() - 3 * ${DAY} });
    d.fake.seed.edit(id, p.character, ${JSON.stringify(EDITS[1])}, { at: Date.now() - ${DAY} }); })()`);
  /* The thread is drawn afresh, with the edits on it. */
  await seatAs(deck, 'snuckles');
  await scrollToPost(deck, POST, 110);
  await deck.check("the post shows its last edit before the card", `${body}.textContent.includes('never hummed')`);
  await cam.move(1100, 640);
  await deck.start();
  await gesture(deck);

  /* --- the play through the hand and the form: its one choice, the version, is filmed --------------------------------------------------------------------- */
  const POINT = `[...document.querySelectorAll('.kb-play-dialog label')].find((l) => l.textContent.startsWith('As first posted'))`;
  await playThroughForm(deck, {
    card: CARD,
    key: POST,
    choose: async () => {
      for (let i = 0; i < 2 * F && !(await ev(`document.querySelectorAll('.kb-play-dialog input[type="radio"]').length >= 2`)); i++) await deck.frame();
      await deck.check('the form offers the post as first posted', `Boolean(${POINT})`);
      deck.still('the play form: Time Machine, its points');
      await point(deck, `${POINT}?.querySelector('.kb-glass-tab')`, 0.35, 3);
      await tap(deck);
      await deck.run(0.1);
      await deck.check('the point "As first posted" is picked', `Boolean(${POINT}?.querySelector('input').checked)`);
      deck.still('version picked');
    },
  });

  /* --- the landing, the rewind, the frame ---------------------------------------------------------------------------------------------------------------- */
  const thrown = deck.t;
  /* `landed` is called at once: it waits for this play's hit, and takes a card already hit when it looks as an earlier landing's. The pointer leaves after. */
  await landed(deck, POST, { label: CARD });
  await point(deck, { x: 1400, y: 220 }, 0.3, 7);
  const STREAK = `document.querySelector('#post-${at.seq} [data-tm-streak]') !== null`;
  let streaks = false;
  while (deck.t - thrown < 1.1) { await deck.frame(); streaks ||= await ev(STREAK); }
  await deck.check('the streaks are running in the open (the landing flood receding)', STREAK);
  deck.still('the rewind streaks');
  deck.assert('the rewind streaked across the post', streaks);
  await deck.run(1.35);
  const FRAME = `document.querySelector('#post-${at.seq} .dw-tm-layer') !== null && /PLAY/.test(document.querySelector('#post-${at.seq} .dw-tm-readout')?.textContent ?? '') && ${body}.textContent.includes(${JSON.stringify(FIRST)}) && !${body}.textContent.includes('never hummed')`;
  await deck.check('the VHS frame holds the post as first posted', FRAME);
  deck.still('the VHS frame, as the caster sees it');

  /* --- a reader's view ----------------------------------------------------------------------------------------------------------------------------------- */
  await seatAs(deck, null);
  await scrollToPost(deck, POST, 110);
  await deck.run(1.2);
  await deck.check('a reader sees the VHS frame on the post as first posted', FRAME);
  deck.still('a reader: the VHS frame');
  await endTake(deck, 1.0);
}
