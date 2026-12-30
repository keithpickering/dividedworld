/**
 * Films the social thread's own shots with the short ad's camera. `burst` is a warn bar filling until it bans. `swap` is one player who changes mask three times, and the portrait and the class change with it.
 * On the stage's `characters` page everyone the film shows arguing is one player's, and each has a portrait, so the shot opens there and goes to the thread.
 *
 *   node docs/research/2026-12-27-short-ad/build.mjs <site> && npx vite preview web --port 4319 --strictPort --outDir <site>
 *   node docs/research/2026-12-29-social-thread/film.mjs --out <folder> --only swap,burst[,insult] [--sheet [--stills 15]]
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

/** The post the shot is on, the frame each infraction is filed on with what the bar then reads, and the frames of the ban and of its stamp. */
const LAST = 10, FILED = { 20: 4, 38: 6, 56: 8 }, BURST = 88, STAMP = 164;
const METER = `${post(LAST)}?.querySelector('.kb-postbit-warn')`, SLAM = `document.getAnimations().filter((a) => a.animationName === 'kb-ban-slam')`;

/*
 * The warn bar filling until it bans: the thermometer bursts and the member bar turns to BANNED in one step, as in play, and then the camera is back far enough
 * for the player's own HUD, where the stamp lands. The stamp is held until the picture is on it; nothing else here is out of its own time.
 */
SHOTS.burst = {
  at: 0, length: 5.5, stage: { view: 'thread', as: 'Snuckles', look: 'midnight', warned: 2 },
  async run({ cam, box, roll, pathOf, wait, tick }) {
    const settled = async (reads) => {
      await wait(`${METER}?.getAttribute('aria-label') === 'Warnings: ${reads}'`, `the bar at ${reads}`);
      await cam.evaluate(`(() => { document.scrollingElement.scrollTop += ${METER}.querySelector('.kb-postbit-thermo').getBoundingClientRect().bottom - 560; })()`);
      await tick(4);
    };
    await cam.move(1400, 700);
    await settled('2/10');
    const bar = await box(`${METER}.querySelector('.kb-postbit-thermo')`);
    const near = (zoom) => ({ x: bar.x + 6, y: bar.y - 20, zoom }), wide = (zoom) => ({ x: 720 / zoom, y: 810 - 405 / zoom, zoom });
    const path = pathOf([[0, near(5.2)], [BURST / 60, near(6.4), 'drift'], [2.3, near(6.6), 'drift'], [2.95, wide(2.4), 'glide'], [5.5, wide(2.5), 'drift']]);
    const view = (t) => {
      const at = path(t), since = t - BURST / 60, jolt = since < 0 || since > 0.5 ? 0 : 7 * (1 - since / 0.5) ** 2;
      return { ...at, x: at.x + jolt * Math.sin(since * 95), y: at.y + jolt * Math.sin(since * 121 + 1) };
    };
    await roll(view, async (_t, i) => {
      if (FILED[i]) { await cam.evaluate(`(() => { window.__adStage.warn('Snuckles', 2); window.__adStage.show('thread'); })()`); await settled(`${FILED[i]}/10`); }
      if (i === BURST) {
        await cam.evaluate(`(() => { window.__adStage.ban('Snuckles'); window.__adStage.show('thread'); })()`);
        await settled('full');
        await wait(`${SLAM}.length > 0`, 'the stamp');
        await cam.evaluate(`${SLAM}.forEach((a) => { a.pause(); a.currentTime = 0; })`);
      }
      if (i === STAMP) await cam.evaluate(`${SLAM}.forEach((a) => a.play())`);
    });
  },
};
await import('../2026-12-27-short-ad/close.mjs');
