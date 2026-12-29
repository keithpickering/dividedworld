/**
 * Films the social thread's own shot, `swap`, with the short ad's camera: one player changes mask three times, and the portrait and the class change with it.
 * On the stage's `characters` page everyone the film shows arguing is one player's, and each has a portrait, so the shot opens there and goes to the thread.
 *
 *   node docs/research/2026-12-27-short-ad/build.mjs <site> && npx vite preview web --port 4319 --strictPort --outDir <site>
 *   node docs/research/2026-12-29-social-thread/film.mjs --out <folder> --only swap[,insult,warnings] [--sheet [--stills 15]]
 *
 * The ad's own shots are filmed by the same command. The options are close.mjs's.
 */
import { glide } from '../../../tools/hype/pointer.mjs';
import { post, SHOTS } from '../2026-12-27-short-ad/shots.mjs';

const SELECT = `document.querySelector('.kb-hud-select')`;
/** The masks put on, in order, and the frame the menu is opened for each. */
const TO = [['Hotel Mario', 36], ['Snuckles', 168], ['Chadluminum', 300]];
/** Frames from the menu's press to the hand's start for the name, to the press on the name, and how long a press lasts. */
const READ = 24, PICK = 52, DOWN = 5;

SHOTS.swap = {
  at: 0, length: 8, stage: { view: 'characters', as: 'Serious Deer', look: 'midnight' },
  async run({ cam, box, roll, pathOf, wait, tick }) {
    await cam.evaluate(`window.__adStage.show('thread')`);
    await wait(`${post(1)}?.querySelector('.kb-bb') != null`, 'the thread'); await tick(40);
    const select = await box(SELECT);
    const home = { x: select.x + 24, y: select.y + 3 }, zoom = 2.5, at = (z) => ({ x: 720 / z, y: 810 - 405 / z, zoom: z });
    let hand = { x: select.right + 90, y: select.bottom + 10 }, path = null, from = 0;
    const go = (i, to, seconds, seed) => { path = glide(hand, to, seconds, { seed }); from = i; hand = to; };
    await cam.move(hand.x, hand.y);
    await roll(pathOf([[0, at(zoom * 1.12)], [1.2, at(zoom), 'glide'], [8, at(zoom * 0.94), 'drift']]), async (_t, i) => {
      for (const [n, [name, opens]] of TO.entries()) {
        if (i === opens - 26) go(i, home, 0.36, n + 5);
        if (i === opens + READ) {
          const row = await box(`[...document.querySelectorAll('.kb-hud-select option')].find((o) => o.textContent.trim().startsWith(${JSON.stringify(name)}))`);
          go(i, { x: row.left + 70, y: row.y + 3 }, 0.38, n + 9);
        }
        if (i === opens || i === opens + PICK) await cam.press();
        if (i === opens + DOWN || i === opens + PICK + DOWN) await cam.release();
        if (i === opens + PICK + 30) {
          const worn = await cam.evaluate(`document.querySelector('.kb-hud-name').textContent.trim()`);
          if (worn.toLowerCase() !== name.toLowerCase()) throw new Error(`the mask on is ${worn}, not ${name}`);
        }
      }
      if (path) { const p = path.at((i - from) / 60); await cam.move(p.x, p.y); }
    });
  },
};
await import('../2026-12-27-short-ad/close.mjs');
