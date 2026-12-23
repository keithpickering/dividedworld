/**
 * 21, Jimmy Wails (instances/divided-world/ui/deck/run-sheet.json), house light, Reply Guy reading Spritey's "What is a pointless post?". Three seats hang an appeal on the one post,
 * live, one after another (the second and third wait for the landing before them): one drive, three banners. Then the reader turns the donation carousel by its
 * own buttons, and the one drive stays under each. Each play names the plate the server would have drawn for it (`drawn`), so the three banners are three photographs.
 */
import { glide } from '../../hype/pointer.mjs';
import { endTake, gesture, landed, postOf, scrollToPost } from '../take.mjs';
import { realPlays } from './real-plays.mjs';

export const stage = { view: 'thread:7' };
export const posts = ['00000000-0000-4000-a000-000000000027'];
const POST = posts[0];

/* --- the take --------------------------------------------------------------------------------------------------------------------------------------------- */

/* The seat, its appeal, and the plate drawn for it (instances/divided-world/ui/jimmy-wails/plates.ts's keys). */
const APPEALS = [
  ['wholesome', 'If everyone reading this gave one point, this post would have one.', 'blue-shirt'],
  ['accountant', 'I read this post to the end. I will never get that time back.', 'red-wall'],
  ['roboto', 'Lincoln never got to see the replies. Do not let it happen to me.', 'dark-logo'],
];

export async function take(deck) {
  const { cam } = deck;
  const say = (m) => console.log(`  ... @${deck.t.toFixed(2)}s ${m}`);
  const { seq, thread } = await postOf(deck, POST);
  const post = `document.getElementById('post-${seq}')`;
  let at = { x: 1330, y: 560 };
  const goTo = async (to, seconds, seed) => {
    const path = glide(at, to, seconds, { seed });
    await deck.run(seconds, (t) => cam.move(path.at(t).x, path.at(t).y));
    at = to;
    await cam.move(to.x, to.y);
  };
  const centerOf = (sel) => cam.evaluate(`(() => { const el = ${post}.querySelector(${JSON.stringify(sel)}); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, bottom: r.bottom, disabled: Boolean(el.disabled) }; })()`);
  const tap = async () => { await cam.press(); await deck.run(0.08); await cam.release(); await deck.frame(); };

  await scrollToPost(deck, POST);
  await cam.move(at.x, at.y);
  await deck.start();
  await gesture(deck);
  await deck.frame();
  deck.still('the start: the post, nothing on it');
  await deck.run(0.3);

  /* --- three plays, one drive ----------------------------------------------------------------------------------------------------------------------------- */
  const [first, ...rest] = APPEALS;
  /* A real play of the card on the post is landed in the place of the first appeal; a later one that would show the real one's photograph takes the first's. */
  const [real] = await realPlays(deck, 'jimmy-wails', posts);
  const more = rest.map(([seat, message, drawn]) => [seat, message, real && drawn === real.drawn ? first[2] : drawn]);
  const plays = [real ? await deck.replay(real.id) : await deck.play({ seat: first[0], card: 'jimmy-wails', seq, thread, message: first[1], drawn: first[2] })];
  const labeledAt = await landed(deck, POST, { label: 'jimmy-wails' });
  say('first hit');
  await deck.run(0.35);
  for (const [seat, message, drawn] of more) { plays.push(await deck.play({ seat, card: 'jimmy-wails', seq, thread, message, drawn })); await deck.run(0.15); }
  deck.note.plays = plays;
  const SLIDES = `${post}.querySelectorAll('.dw-jw-slide').length`;
  const IDLE = `!document.querySelector('.kb-landing-card') && !document.querySelector('.kb-landing-flood')`;
  const unlabel = async () => { await cam.evaluate('window.__kbDeck.unlabel()'); deck.note.unlabeledAt = Number(deck.t.toFixed(3)); };
  const frame = async () => {
    await deck.frame();
    if (deck.t - labeledAt > 3 && deck.note.unlabeledAt === undefined) await unlabel();
  };
  /* The second and third landings queue behind the first: one `landed` for each, on frames that also turn the label out when its hold is over. */
  const held = Object.create(deck, { frame: { value: frame } });
  const hits = [labeledAt];
  for (let i = 0; i < more.length; i++) hits.push(await landed(held, POST, { max: 8 }));
  let quiet = 0;
  for (let i = 0; i < 8 * deck.fps && quiet < 20; i++) {
    await frame();
    quiet = (await cam.evaluate(`${IDLE} && ${SLIDES} === 3`)) ? quiet + 1 : 0;
  }
  say(`landings done, hits at ${hits.map((t) => t.toFixed(2)).join(', ')}`);
  deck.assert(`all three landings hit and ended (${hits.length} hits seen)`, hits.length === 3 && hits.every((t, i) => i === 0 || t > hits[i - 1]) && quiet >= 20);
  await deck.check('one drive carries three banners', `${post}.querySelectorAll('.dw-jw-drive').length === 1 && ${SLIDES} === 3 && ${post}.querySelector('.dw-jw-count').textContent === '1 of 3'`);
  const photos = await cam.evaluate(`[...${post}.querySelectorAll('.dw-jw-slide')].map((s) => s.querySelector('img')?.getAttribute('src') ?? null)`);
  deck.assert(`the three banners are three photographs (${new Set(photos).size} of ${photos.length})`, photos.length === 3 && photos.every(Boolean) && new Set(photos).size === 3);
  if (deck.note.unlabeledAt === undefined) await unlabel();

  /* --- the carousel turns --------------------------------------------------------------------------------------------------------------------------------- */
  /* The page comes up so the banner, its controls and the drive's give buttons are all in the window, clear of the HUD over its foot. */
  const HUD_TOP = `(document.querySelector('section[aria-label="Game HUD"]')?.getBoundingClientRect().top ?? innerHeight)`;
  const box = await cam.evaluate(`(() => { const r = ${post}.querySelector('.dw-jw').getBoundingClientRect(); const g = ${post}.querySelector('.dw-jw-give').getBoundingClientRect(); return { top: r.top, bottom: g.bottom, from: document.scrollingElement.scrollTop, h: innerHeight, hud: ${HUD_TOP} }; })()`);
  deck.note.layout = box;
  const down = Math.max(0, Math.min(box.top - 70, box.bottom - (box.hud - 24)));
  await deck.run(0.5, (t) => cam.evaluate(`document.scrollingElement.scrollTop = ${box.from} + ${down} * ${((u) => u * u * (3 - 2 * u))(Math.min(1, (t + 1 / 60) / 0.5))}`));
  await deck.check('the give buttons sit clear of the HUD', `${post}.querySelector('.dw-jw-give').getBoundingClientRect().bottom <= ${HUD_TOP}`);
  deck.still('three appeals, one drive: 1 of 3');
  const count = () => cam.evaluate(`${post}.querySelector('.dw-jw-count').textContent`);
  let next = await centerOf('[aria-label="Next appeal"]');
  await goTo(next, 0.6, 3);
  for (const n of [2, 3]) {
    /* The banners' heights differ, and the controls move with them. */
    next = await centerOf('[aria-label="Next appeal"]');
    if (Math.hypot(next.x - at.x, next.y - at.y) > 3) await goTo(next, 0.25, 4 + n);
    await tap();
    await deck.run(0.75);
    deck.assert(`the carousel turned to ${n} of 3 (${await count()})`, (await count()) === `${n} of 3`);
    deck.still(`turned: ${n} of 3`);
  }

  /* The one drive is the same block under every banner: the take ends on the third, the pointer out of the way. */
  await goTo({ x: next.x + 330, y: next.y + 120 }, 0.5, 11);
  await deck.run(0.6);
  await deck.check('under the third banner there is still one drive, with no gift', `${post}.querySelectorAll('.dw-jw-drive').length === 1 && /^Raised [0.]+ in 0 gifts$/.test(${post}.querySelector('.dw-jw-total').textContent)`);
  deck.still('the end: three banners, one drive under them');
  await endTake(deck, 1.2);
}

/** The landings are heard: the rendered score is not silent. */
export async function after(deck, { wav }) {
  deck.assert(`the film has sound (WAV peak ${wav.peak.toFixed(3)})`, wav.peak > 0.02);
}
