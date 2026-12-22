/**
 * Segment 2, Kick Me (instances/divided-world/ui/deck/run-sheet.json): the seat writes a post of its own on the thread of the real post …0c (Kick Me is a
 * Gimmick on the player's own post, #2244) and tapes the sign on it; a reader then boos and groans it, and the boot prints land.
 *
 * WHAT DRAWS WHAT (ui/kick-me/Effect.tsx, cards/kick-me.ts). A boo or a groan since the sign went up draws a dirt splotch on the sign and pays the author.
 * A BOOT PRINT is stamped only when a Salty card cast on the post is handed back to its caster, up to three. So after the boos and groans three seats cast
 * a Salty Move each (Mooch, which draws nothing of its own on the post), and each kicks the sign one stage further.
 *
 * The first reaction is pressed on the page as the reader presses it (the React tile, the picker); its 5 s grace is mostly cut from the film. The others
 * are the seats' own reactions through the fake's `react`, broadcast live.
 */
import { endTake, gesture, landed, point, postOf, scrollToPost, seatAs, tap, unfilmed, writePost } from '../take.mjs';

export const posts = ['00000000-0000-4000-8000-00000000000c', 'kick-me-own-1'];

export async function take(deck) {
  const [thread, own] = posts;
  const { cam } = deck;
  const around = await postOf(deck, thread);
  const mine = await writePost(deck, {
    seat: 'roboto', key: 'kick-me-own-1', thread: around.thread,
    body: 'Ranking every water level I have ever played. The best one is all of them. No further questions.',
  });
  await deck.start();
  await gesture(deck);
  await scrollToPost(deck, own, 130);
  const post = `document.getElementById('post-${mine.seq}')`;
  const FRAME = `${post}?.querySelector('.dw-kick-frame')`;
  await deck.run(0.8);
  deck.still('the post before the sign');

  const until = async (what, expr, max = 5) => {
    for (let n = 0; n < max * deck.fps && !(await cam.evaluate(expr)); n++) await deck.frame();
    await deck.check(what, expr);
  };
  /* The strip painted and drawn; its address changes each time the sign is painted again (a splotch). */
  const PAINT = `(${FRAME})?.style.backgroundImage ?? ''`;
  /* At rest on `stage`: the rest strip (four frames), at that frame. */
  const RESTS = (stage) => `(() => { const f = ${FRAME}; return Boolean(f) && f.style.backgroundSize === '400% 100%' && Math.abs(parseFloat(f.style.backgroundPosition) - ${(stage * 100) / 3}) < 0.5; })()`;
  /* The sign's face as painted now: how many pixels of the strip's first frame differ from the one first read (kept in `window.__kbClean`). A new address
   * alone does not say a splotch is on it. */
  const DIRT = `(async () => {
    const url = /url\\("(.*)"\\)/.exec(${PAINT})?.[1];
    if (!url) return -1;
    const img = new Image(); img.src = url;
    try { await img.decode(); } catch { return -1; }
    const w = img.width / 4, c = document.createElement('canvas'); c.width = w; c.height = img.height;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, w, img.height).data;
    window.__kbClean ??= d;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - window.__kbClean[i]) + Math.abs(d[i + 1] - window.__kbClean[i + 1]) > 16) n++;
    return n;
  })()`;
  const LEFT = (n) => `((${FRAME})?.getAttribute('aria-label') ?? '').includes('${n} of 3')`;

  /* Kick Me is a Use: played through the backend's use path. */
  await deck.play({ seat: 'roboto', card: 'kick-me', post: mine.id, use: true });
  await landed(deck, own, { label: 'kick-me' });
  await until('the Kick Me sign is taped on the top border of the seat\'s own post',
    `${post}.querySelector('.kb-landing-card') === null && ${RESTS(0)} && ${LEFT(3)} && (() => {
      const f = ${FRAME}.getBoundingClientRect(), body = ${post}.querySelector('.kb-act-main').getBoundingClientRect();
      return f.top < body.top && f.bottom > body.top;
    })()`);
  await deck.run(1.4);
  deck.still('the sign on the post');

  /* A reader boos it, on the page. */
  await seatAs(deck, 'snuckles');
  await scrollToPost(deck, own, 130);
  await until('the sign is on the post for the reader', RESTS(0));
  deck.assert('the sign is read clean before the first boo', (await cam.evaluate(DIRT)) === 0);
  await deck.run(0.3);
  await point(deck, `${post}.querySelector('.kb-react-button')`, 0.6, 21);
  await tap(deck);
  await point(deck, `document.querySelector('.kb-picker button[data-kb-reaction="tomato"]')`, 0.7, 22);
  await tap(deck);
  const HELD = `${post}.querySelector('.kb-reaction[data-kb-reaction="tomato"][data-kb-pending]') !== null`;
  await until('the boo is held in its grace on the post', HELD);
  await deck.run(0.7);
  await unfilmed(deck, async (tick) => { for (let i = 0; i < 3.5 * deck.fps; i++) await tick(); });
  await until('the boo is sent and counted', `!(${HELD}) && (${post}.querySelector('.kb-reaction[data-kb-reaction="tomato"] .kb-reaction-count')?.textContent ?? '') === '1'`);
  await until('the boo\'s splotch is on the sign', `${DIRT}.then((n) => n > 100)`);
  const one = await cam.evaluate(DIRT);
  await deck.run(0.6);

  /* The others groan and boo, live. */
  for (const [seat, kind] of [['accountant', 'thumbs-down'], ['tweener', 'yawn'], ['wholesome', 'red-flag'], ['accountant', 'tomato'], ['tweener', 'facepalm']]) {
    /* Not `fake.seed.react`: the seed's writes are muted, so the page would never hear them. */
    await cam.evaluate(`(async () => {
      const d = window.__kbDeck, fake = d.fake, s = d.seats['${seat}'];
      fake.signInAs(s.account);
      try {
        const done = await fake.react('${mine.id}', s.character, '${kind}');
        if (!done.ok) throw new Error('${seat}: the ${kind} was refused: ' + done.error);
      } finally { fake.signInAs(d.seats[d.seat].account); }
    })()`);
    await deck.run(0.3);
  }
  await until('the boos and groans are counted on the post', `['tomato', 'thumbs-down', 'yawn', 'red-flag', 'facepalm'].every((k) => ${post}.querySelector('.kb-reaction[data-kb-reaction="' + k + '"]') !== null)`);
  await until('their splotches are on the sign', `${DIRT}.then((n) => n > ${2.5 * one} && ${RESTS(0)})`, 6);
  deck.note.splotched = { one, all: await cam.evaluate(DIRT) };
  console.log('DBG', JSON.stringify(deck.note.splotched));
  await deck.run(1);
  deck.still('booed and groaned: the sign splotched');

  /* The kicks: each Salty Move lands, goes back to its caster's hand, and stamps a boot print. */
  const kicks = [['accountant', 'excitedPositive'], ['tweener', 'calmPositive'], ['wholesome', 'excitedNegative']];
  for (const [i, [seat, quadrant]] of kicks.entries()) {
    const stage = i + 1;
    await deck.play({ seat, card: 'mooch', post: mine.id, config: { quadrant } });
    await landed(deck, own);
    await until(`boot print ${stage} is on the sign, ${3 - stage} of 3 Salty Moves left`, `${LEFT(3 - stage)} && ${RESTS(stage)}`, 6);
    await deck.run(stage === 3 ? 1.2 : 0.7);
    deck.still(`boot print ${stage}`);
  }
  await until('the landing is over', `${post}.querySelector('.kb-landing-card') === null`);
  await deck.run(0.6);
  deck.still('the sign with three boot prints');
  await endTake(deck, 0.9);
}
