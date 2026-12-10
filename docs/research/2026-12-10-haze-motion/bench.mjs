// CPU cost of each haze path in headless Chromium (no GPU here: the software compositor and SwiftShader, the worst case).
// Run against the prototype's own demo page, which was not kept: the measured numbers are in README.md.
//   node bench.mjs <url-base> <seconds> mode1 mode2 ...   (a mode is a query string, e.g. "mode=css" or "mode=video&src=hz.vp9.webm")
import fs from 'node:fs';
import { execSync } from 'node:child_process';
import { chromium } from '@playwright/test';

const [base, secs, ...modes] = process.argv.slice(2);
const tick = Number(execSync('getconf CLK_TCK').toString());
const cpuOf = (pids) => pids.reduce((s, pid) => {
  try { const f = fs.readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1].split(' '); return s + (+f[11] + +f[12]) / tick; } catch { return s; }
}, 0);
const tree = () => execSync(`ps -e -o pid=,comm=`).toString().trim().split('\n').map((l) => l.trim().split(/\s+/)).filter(([, c]) => /chrom|headless/i.test(c)).map(([p]) => +p);

for (const mode of modes) {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: 1920, height: 960 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${base}/demo.html?${mode}`);
  await page.waitForTimeout(3000);
  const pids = tree();
  const c0 = cpuOf(pids), t0 = Date.now();
  const s0 = await page.evaluate(() => ({ ...window.hazeStats }));
  // Switch screens twice during the window, to include the color tween.
  await page.waitForTimeout(+secs * 500);
  await page.evaluate(() => window.choose('cards'));
  await page.waitForTimeout(+secs * 500);
  const s1 = await page.evaluate(() => ({ ...window.hazeStats, playing: window.hazeVideo ? !window.hazeVideo.paused && window.hazeVideo.readyState >= 2 : null }));
  const cpu = cpuOf(tree()) - c0, wall = (Date.now() - t0) / 1000;
  console.log(JSON.stringify({ mode, cpuCores: +(cpu / wall).toFixed(3), fps: +((s1.frames - s0.frames) / wall).toFixed(1), long: s1.long - s0.long, fieldDrawsPerSec: +((s1.draws - s0.draws) / wall).toFixed(1), playing: s1.playing, errors }));
  await page.screenshot({ path: `shot-${mode.replace(/[^a-z0-9]+/gi, '_')}.png` });
  await browser.close();
}
