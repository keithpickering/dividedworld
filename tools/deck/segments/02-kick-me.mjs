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
 *
 * THE POINTER stays off the post's words: its only moves are to the React tile, to the picker, and then to a rest in the post's empty band between its
 * header and its words, all placed from the words' box as measured on the page. The picker opens over the post with its boo on the words' line, and it
 * shuts on the press, so the boo is pressed on its upper part, clear of the words, and the pointer goes up from there to rest, never down across them.
 * Each rest is checked against the words' box.
 */
import { endTake, gesture, landed, point, postOf, scrollToPost, seatAs, tap, unfilmed, writePost } from '../take.mjs';

export const posts = ['00000000-0000-4000-8000-00000000000c', 'kick-me-own-1'];
const BODY = 'Ranking every water level I have ever played. The best one is all of them. No further questions.';

export async function take(deck) {
  const [thread, own] = posts;
  const { cam } = deck;
  const around = await postOf(deck, thread);
  const mine = await writePost(deck, {
    seat: 'roboto', key: 'kick-me-own-1', thread: around.thread,
    body: BODY,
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
  /* The post's own words, as laid out now: the union of the rects of the body's text, leaving out what the effects and the reactions draw. */
  const WORDS = `(() => {
    const main = ${post}?.querySelector('.kb-act-main'), want = ${JSON.stringify(BODY)};
    if (!main) return null;
    const w = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
    let box = null;
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const t = n.textContent.trim();
      if (t.length < 3 || !want.includes(t) || n.parentElement.closest('button, .kb-reactions, .kb-picker, .dw-kick-frame')) continue;
      const rg = document.createRange(); rg.selectNodeContents(n);
      for (const r of rg.getClientRects()) {
        if (!r.width) continue;
        box = box ? { left: Math.min(box.left, r.left), top: Math.min(box.top, r.top), right: Math.max(box.right, r.right), bottom: Math.max(box.bottom, r.bottom) } : { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
      }
    }
    return box;
  })()`;
  /* The drawn pointer's tip (camera.mjs's `drawPointer`); the arrow hangs down and right of it, so the words' box is grown up and left by its size. */
  const OFF_WORDS = `(() => {
    const b = ${WORDS};
    const m = /translate\\((-?[\\d.]+)px,\\s*(-?[\\d.]+)px\\)/.exec(document.getElementById('kb-hype-pointer')?.style.transform ?? '');
    if (!b || !m) return false;
    const x = Number(m[1]), y = Number(m[2]);
    return x < b.left - 16 || x > b.right + 4 || y < b.top - 24 || y > b.bottom + 6;
  })()`;
  /* A rest in the post's empty band under its header and above its words, left of the sign. */
  const REST = `(() => {
    const b = ${WORDS}, meta = ${post}.querySelector('.kb-act-meta').getBoundingClientRect();
    return { x: b.left + (b.right - b.left) * 0.38, y: Math.round((meta.bottom + b.top - 24) / 2) };
  })()`;
  /* The boo in the picker, pressed on its upper part, so that the pointer drawn there sits clear of the words under the picker when it shuts. */
  const BOO = `document.querySelector('.kb-picker button[data-kb-reaction="tomato"]')`;
  const BOO_AIM = `(() => {
    const b = ${WORDS}, e = ${BOO}, r = e.getBoundingClientRect();
    const at = { x: r.left + r.width / 2, y: Math.max(r.top + 4, Math.min(r.top + r.height * 0.45, b.top - 26)) };
    const top = document.elementFromPoint(at.x, at.y);
    return { ...at, on: Boolean(top && (top === e || e.contains(top))) };
  })()`;
  const rest = async (where) => deck.check(`the pointer rests off the post's words: ${where}`, OFF_WORDS);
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
  await until('the picker is open with its boo', `${BOO} !== null`);
  const boo = await cam.evaluate(BOO_AIM);
  deck.assert('the boo is pressed on the button, above the words\' line', boo.on);
  await point(deck, boo, 0.7, 22);
  await deck.check('the pointer is on the boo as it presses', `(() => { const e = ${BOO}, t = document.elementFromPoint(${boo.x}, ${boo.y}); return Boolean(e && t && (t === e || e.contains(t))); })()`);
  await tap(deck);
  /* Up off the picker to the post's empty band above the words, where it stays for the rest of the take. */
  const spot = await cam.evaluate(REST);
  deck.note.pointer = { words: await cam.evaluate(WORDS), boo, rest: spot };
  await point(deck, spot, 0.6, 23);
  await rest('after the boo is pressed');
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
  await deck.run(1);
  await rest('as the sign is splotched');
  deck.still('booed and groaned: the sign splotched');

  /* The kicks: each Salty Move lands, goes back to its caster's hand, and stamps a boot print. */
  const kicks = [['accountant', 'excitedPositive'], ['tweener', 'calmPositive'], ['wholesome', 'excitedNegative']];
  for (const [i, [seat, quadrant]] of kicks.entries()) {
    const stage = i + 1;
    await deck.play({ seat, card: 'mooch', post: mine.id, config: { quadrant } });
    await landed(deck, own);
    await until(`boot print ${stage} is on the sign, ${3 - stage} of 3 Salty Moves left`, `${LEFT(3 - stage)} && ${RESTS(stage)}`, 6);
    await deck.run(stage === 3 ? 1.2 : 0.7);
    await rest(`at boot print ${stage}`);
    deck.still(`boot print ${stage}`);
  }
  await until('the landing is over', `${post}.querySelector('.kb-landing-card') === null`);
  await deck.run(0.6);
  await rest('with three boot prints');
  deck.still('the sign with three boot prints');
  await endTake(deck, 0.9);
}
