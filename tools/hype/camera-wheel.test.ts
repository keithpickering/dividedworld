/**
 * The camera (tools/hype/camera.mjs) under a wheel turned on every filmed frame: each frame is answered. This needs the real browser, since
 * what hung was its compositor (see `chromiumArgs`), so it runs with the camera's browser tests and not with the fake socket's in
 * camera.test.mjs. The hang is a race (about one frame in sixty), so the film is long enough to meet it.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openCamera } from './camera.mjs';

const PAGE = `data:text/html,${encodeURIComponent(`<!doctype html><style>div{height:40px}</style>${'<div>row</div>'.repeat(2000)}`)}`;
const FRAMES = 1500;

test('a wheel on every frame, without a break: every frame is answered and the page has scrolled', { timeout: 200_000 }, async () => {
  const cam = await openCamera({ url: PAGE, css: { width: 640, height: 480 }, scale: 1 });
  try {
    await cam.until(`document.querySelectorAll('div').length === 2000`);
    await cam.move(300, 200);
    await cam.freeze();
    for (let i = 1; i <= FRAMES; i++) {
      /* Down and back up, so the page is never at an end, where a wheel scrolls nothing. */
      await cam.wheel(Math.floor(i / 200) % 2 ? -120 : 120);
      let timer: NodeJS.Timeout | undefined;
      const late = new Promise<never>((_, reject) => { timer = setTimeout(() => { reject(new Error(`frame ${i} was not answered in 10 s`)); }, 10_000); });
      try { await Promise.race([cam.frame(true), late]); } finally { clearTimeout(timer); }
    }
    assert.ok((await cam.evaluate('document.scrollingElement.scrollTop')) > 0);
  } finally { await cam.close(); }
});
