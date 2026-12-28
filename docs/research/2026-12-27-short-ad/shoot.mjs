/**
 * Films the short ad's opening (open.html), frame by frame, from a folder that also holds the pictures it needs.
 *
 *   node shoot.mjs --pictures <dir> --out <file.mp4> [--from 0] [--to 12] [--shutter 1] [--fps 60]
 *   node shoot.mjs --pictures <dir> --stills 0.5,2.6,9.9 --out <dir>
 *
 * `--tall` films the portrait one, from pictures 9 by 16 in themes-tall/.
 *
 * `<dir>` holds coin.svg (instances/divided-world/ui/icon/coin.svg) and themes/<key>.png, one for each of timeline.mjs's THEMES: the board in that
 * theme, 16 by 9. They are pictures of the site, made again when wanted, so they are not in the repository.
 */
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname, normalize, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire('/opt/')('playwright');
const flag = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; };
const here = dirname(fileURLToPath(import.meta.url)), pictures = flag('pictures'), out = flag('out');
if (!pictures || !out) throw new Error('say --pictures <dir> and --out <file or dir>');
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = createServer((q, a) => { const p = normalize(new URL(q.url, 'http://x').pathname); const f = [join(here, p), join(pictures, p)].find((x) => existsSync(x)); if (!f) { a.writeHead(404); a.end(); return; } a.writeHead(200, { 'content-type': TYPE[extname(f)] ?? 'application/octet-stream' }); a.end(readFileSync(f)); });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage(); page.on('pageerror', (e) => console.log('page error:', e.message)); page.on('console', (m) => { if (m.type() === 'error') console.log('page:', m.text()); });
await page.goto(`http://127.0.0.1:${server.address().port}/open.html${process.argv.includes('--tall') ? '?tall' : ''}`); await page.waitForFunction('window.adReady', null, { timeout: 60000 }); await page.evaluate('window.adReady');
const shot = async (t, k) => Buffer.from(await page.evaluate(([a, b]) => window.adDraw(a, b), [t, k]), 'base64');
const stills = flag('stills', null);
if (stills) for (const s of stills.split(',')) writeFileSync(join(out, `s${s}.jpg`), await shot(Number(s), Number(flag('shutter', 1))));
else {
  const fps = Number(flag('fps', 60)), from = Math.round(Number(flag('from', 0)) * fps), to = Math.round(Number(flag('to', 12)) * fps), k = Number(flag('shutter', 1));
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'fast', '-crf', '14', '-pix_fmt', 'yuv420p', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  const began = Date.now();
  for (let i = from; i < to; i++) { const b = await shot(i / fps, k); if (!ff.stdin.write(b)) await new Promise((r) => ff.stdin.once('drain', r)); if ((i - from) % 60 === 59) console.log(`${i + 1 - from} of ${to - from} frames, ${((Date.now() - began) / 1000).toFixed(0)} s`); }
  ff.stdin.end(); await new Promise((r) => ff.on('close', r));
}
await browser.close(); server.close();
