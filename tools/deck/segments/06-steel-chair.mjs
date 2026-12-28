/**
 * Segment 6, Steel Chair (instances/divided-world/ui/deck/run-sheet.json), on the real thread "3 chair smackdown!!!!!!!": each of the four objects lands
 * live on a post of its own (the chair, the can, the ladder, the extinguisher), each in a look of its own from the entry's `looks` (cut between them with
 * `lookAs`: blue-steel, fan-site, house light, and midnight for the extinguisher, so its white smoke reads against the dark). Then the first post comes back
 * into view, in its own look, already holding three chairs, and they are thrown one after another. Chadluminum (the `wholesome` film seat) casts them
 * all and is the character in the HUD.
 *
 * What a play throws is rolled from its id (ui/steel-chair/objects.ts), and nine in ten are chairs. The backend's ids are one counter, so before each play
 * the take reads where it stands (a spare account's id), finds the first id ahead that rolls the object wanted (tools/deck/thrown.mjs), spends the ids in
 * between (`deck.spare`) and asserts the play took the id it foresaw.
 *
 * The stack (the owner, on the take: the moment is three plays already there, thrown one after another, not three landings in a row). The two more chairs
 * are played on the first post while the camera is on the fourth and the first is out of the frame. A live play waits, withheld, for its post to be framed
 * (engine/ui/cards/landings.ts), so scrolling back would throw two landing cards at it. Under a cut the thread is drawn afresh from what the backend holds
 * (`__kbDeck.show`), which reads the post's three plays as plays already there, with no landing; the look goes back to the first post's under the same
 * cut, and the page is parked at its foot, where the first post, the one that holds plays not yet thrown, is out of the frame (both checked after the
 * cut: the first post out of the frame, and nothing thrown under it). Then the first post comes into view and Steel Chair's own run throws its three
 * chairs 0.35 s of the world's time apart.
 */
import { thrownObject } from '../thrown.mjs';
import { endTake, gesture, landed, lookAs, postOf, scrollToPost, unfilmed, waitFor } from '../take.mjs';

export const posts = [
  '00000000-0000-4000-a000-00000000000c',
  '00000000-0000-4000-a000-00000000000d',
  '00000000-0000-4000-a000-00000000000e',
  '00000000-0000-4000-a000-00000000000f',
];
/* The thread of those posts. The sheet's entry opens it as the caster, so the HUD shows who throws. */
export const stage = { view: 'thread:1' };
const CASTER = 'wholesome';

export async function take(deck) {
  const { cam } = deck;
  const lookOf = (example) => deck.entry.looks?.[example]?.look ?? deck.entry.look;
  const wears = (look) => `document.documentElement.getAttribute('data-kb-theme') === ${JSON.stringify(look)}`;
  await deck.check(`the page wears the ${lookOf('chair')} look`, wears(lookOf('chair')));
  await deck.start();
  /* The HUD shows a player in the middle of a game: a hand of chairs and Aura for the caster, read as they sign in again, under a cut. */
  await cam.evaluate(`(() => { const d = window.__kbDeck, s = d.seatOf(${JSON.stringify(CASTER)}); d.fake.seed.wallet(s.account, 500); d.fake.seed.cards(s.account, { 'steel-chair': 8 }); })()`);
  await unfilmed(deck, async (tick) => {
    await cam.evaluate('window.__kbDeck.fake.signInAs(window.__kbDeck.reader)');
    for (let n = 0; n < 0.5 * deck.fps; n++) await tick();
    await cam.evaluate('window.__kbDeck.signBack()');
    await waitFor(deck, tick, `/Hand\\s*8\\b/.test(document.querySelector('section[aria-label="Game HUD"]')?.textContent ?? '')`, "the HUD's hand of eight", 8);
    for (let n = 0; n < 0.5 * deck.fps; n++) await tick();
  });
  await deck.check('the HUD plays the caster, with Aura and a hand', `(() => { const h = document.querySelector('section[aria-label="Game HUD"]')?.textContent ?? ''; return h.includes('Chadluminum') && !h.includes('Make a character') && /[1-9]\\.\\d\\d/.test(h) && !/Hand\\s*0\\b/.test(h); })()`);
  await gesture(deck);
  await deck.run(0.4);
  const post = (seq) => `document.getElementById('post-${seq}')`;

  /** Plays a Steel Chair on post `seq` whose id rolls `object`; returns the play's id. */
  const toss = async (seq, object) => {
    const probe = await cam.evaluate(`window.__kbDeck.fake.seed.account('deck-probe-' + Math.random().toString(36).slice(2))`);
    const head = probe.slice(0, -12), next = parseInt(probe.slice(-12), 16) + 1;
    const idAt = (n) => head + n.toString(16).padStart(12, '0');
    let skip = 0;
    while (thrownObject(idAt(next + skip)) !== object) if (++skip > 600) throw new Error(`no id within 600 of ${probe} rolls a ${object}`);
    if (skip > 0) await deck.spare(skip);
    const id = await deck.play({ seat: CASTER, card: 'steel-chair', seq, thread: found[0].thread });
    deck.assert(`the play on post ${seq} throws the ${object} (${id} rolls ${thrownObject(id)})`, id === idAt(next + skip) && thrownObject(id) === object);
    return id;
  };
  /** The play's pieces are on the post, drawn as solids, and its landing is over. */
  const DRAWN = (seq, id) => `(() => {
    const el = ${post(seq)}, layer = el?.querySelector('.dw-chair-layer');
    return el.querySelector('.kb-landing-card') === null && layer?.getAttribute('data-dw-chair-drawing') === 'solid'
      && el.querySelector('canvas.dw-chair-solid') !== null && (layer.querySelector('.dw-chair-group[data-play="${id}"]')?.childElementCount ?? 0) > 0;
  })()`;
  const thrown = async (seq, id, what) => {
    for (let n = 0; n < 5 * deck.fps && !(await cam.evaluate(DRAWN(seq, id))); n++) await deck.frame();
    await deck.check(what, DRAWN(seq, id));
  };

  const found = [];
  for (const key of posts) found.push(await postOf(deck, key));
  const objects = ['chair', 'can', 'ladder', 'extinguisher'];
  deck.note.plays = [];
  const TOPS = [90, 90, 90, 130];
  for (const [i, object] of objects.entries()) {
    const key = posts[i], { seq } = found[i];
    if (i > 0) await lookAs(deck, object);
    await scrollToPost(deck, key, TOPS[i]);
    if (i > 0) await deck.check(`post ${i + 1} is shown in the ${lookOf(object)} look`, wears(lookOf(object)));
    await deck.run(0.5);
    if (i === 0) deck.still('the post before the chair');
    const id = await toss(seq, object);
    deck.note.plays.push({ post: key, object, id });
    await landed(deck, key, { label: i === 0 ? 'steel-chair' : undefined });
    /* The hit comes after the landing (issue #2376): filmed frame by frame while the card is on the post, the object's dent, drawn at its hit, is never
       there with the card; then the object is drawn and its dent is seen with no card. */
    const UNDER = `(() => { const el = ${post(seq)}; return { card: el.querySelector('.kb-landing-card') !== null, dent: el.querySelector('.dw-chair-dent[data-play="${id}"]') !== null }; })()`;
    let under = 0, carded = 0, at = await cam.evaluate(UNDER);
    for (let n = 0; at.card && n < 5 * deck.fps; n++) { carded++; if (at.dent) under++; await deck.frame(); at = await cam.evaluate(UNDER); }
    deck.assert(`the ${object} does not hit post ${i + 1} under its landing card (${under} of ${carded} frames with the card had the dent)`, carded > 0 && under === 0 && !at.card);
    await thrown(seq, id, `the ${object} is on post ${i + 1}, drawn as a solid`);
    const DENT = `${post(seq)}.querySelector('.dw-chair-dent[data-play="${id}"]') !== null && ${post(seq)}.querySelector('.kb-landing-card') === null`;
    for (let n = 0; n < 2 * deck.fps && !(await cam.evaluate(DENT)); n++) await deck.frame();
    await deck.check(`the ${object} hits post ${i + 1} in the open, its dent drawn`, DENT);
    await deck.run(0.1);
    deck.still(`the ${object} hits`);
    await deck.run(1.5);
    deck.still(`the ${object}, landed`);
  }

  /* The stack: two more chairs on the first post, played while the camera is on the fourth and the first is out of the frame. */
  const [first] = posts;
  const { seq, thread } = found[0];
  const OUT = `(() => { const r = ${post(seq)}.getBoundingClientRect(); return r.bottom <= 0 || r.top >= innerHeight; })()`;
  await deck.check('the first post is out of the frame', OUT);
  const stacked = [deck.note.plays[0].id];
  for (const n of [2, 3]) {
    const id = await toss(seq, 'chair');
    deck.note.plays.push({ post: first, object: 'chair', id });
    stacked.push(id);
    await deck.run(0.4);
    await deck.check(`chair ${n} of three throws no landing at the first post while it is out of the frame`, `${post(seq)}.querySelector('.kb-landing-card') === null`);
  }
  /* Cut: the thread drawn afresh holds the three as plays already there; parked at the page's foot, where the first post is out of the frame, so nothing is thrown. */
  /* The first post's look goes back on under the same cut: nothing is filmed between the two. */
  await unfilmed(deck, async (tick) => {
    await cam.evaluate(`(() => { window.__deckBefore = document.querySelector('article.kb-act'); window.__kbDeck.show('thread:${thread}'); })()`);
    const drawn = `(() => {
      const a = document.querySelector('article.kb-act');
      if (!a || a === window.__deckBefore || !${post(seq)}) return false;
      document.scrollingElement.scrollTop = document.scrollingElement.scrollHeight;
      return [...document.querySelectorAll('img.kb-bb-img')].every((i) => { i.loading = 'eager'; return i.complete && i.naturalWidth > 0; });
    })()`;
    for (let n = 0; !(await cam.evaluate(drawn)); n++) { if (n > 8 * deck.fps) throw new Error('the thread was never drawn again'); await tick(); }
    for (let n = 0; n < 1.5 * deck.fps; n++) await tick();
  });
  await lookAs(deck, 'three-chairs');
  await unfilmed(deck, async (tick) => {
    await cam.evaluate('document.scrollingElement.scrollTop = document.scrollingElement.scrollHeight');
    for (let n = 0; n < 0.3 * deck.fps; n++) await tick();
  });
  await deck.check(`the page wears the ${lookOf('three-chairs')} look again`, wears(lookOf('three-chairs')));
  await deck.check('the thread drawn again holds no landing and nothing thrown', `document.querySelector('.kb-landing-card') === null && document.querySelector('.dw-chair-group') === null`);
  await deck.check('the first post is out of the frame again, at the page\'s foot', OUT);

  /* Back to the first post: it comes into view holding three chairs, thrown one after another. */
  await scrollToPost(deck, first, 90);
  const seen = new Map(), cards = [];
  const SEEN = `[...${post(seq)}.querySelectorAll('.dw-chair-group')].filter((g) => g.childElementCount > 0).map((g) => g.getAttribute('data-play'))`;
  const watch = async () => {
    for (const id of await cam.evaluate(SEEN)) if (!seen.has(id)) seen.set(id, deck.t);
    if (await cam.evaluate(`${post(seq)}.querySelector('.kb-landing-card') !== null`)) cards.push(deck.t);
  };
  await deck.run(0.1, watch);
  deck.still('the first post back in view');
  /* Filmed until the third chair is in the air, a little after it, then on to rest. */
  const start = deck.t;
  while (!seen.has(stacked[2]) && deck.t - start < 2.5) { await watch(); await deck.frame(); }
  await deck.run(0.1, watch);
  deck.still('the chairs thrown in turn');
  await deck.run(3.6 - (deck.t - start), watch);
  /* At rest: each chair's transform (its place and turn in the world; a piece's own transform moves only with the hinge) is read twice, 0.2 s apart,
     and none may have moved. (The content area's `data-kb-settling` mark, which the effect clears once no body is awake, would say the same; issue
     #2381 has the take wait on it.) */
  const POSE = `[...${post(seq)}.querySelectorAll('.dw-chair-group')].map((g) => g.style.transform)`;
  const pose = await cam.evaluate(POSE);
  await deck.run(0.2, watch);
  const poseLater = await cam.evaluate(POSE);
  const at = stacked.map((id) => seen.get(id));
  deck.note.stack = { thrownAt: at };
  deck.assert('no landing card is shown on the first post as it comes back into view', cards.length === 0);
  deck.assert(`the three chairs are thrown in turn, first to last (at ${at.map((t) => t?.toFixed(2)).join(', ')} s)`, at.every((t) => typeof t === 'number') && at[1] - at[0] >= 0.2 && at[2] - at[1] >= 0.2);
  await deck.check('three chairs lie on the first post, each drawn as a solid on its canvas', `${post(seq)}.querySelectorAll('.dw-chair-group').length === 3 && ${stacked.map((id) => DRAWN(seq, id)).join(' && ')}`);
  deck.assert(`the three chairs are at rest (none of the ${pose.length} moved in 0.2 s)`, pose.length === 3 && pose.every((m) => m !== '') && JSON.stringify(pose) === JSON.stringify(poseLater));
  deck.still('three chairs on one post');
  await endTake(deck, 0.9);
}
