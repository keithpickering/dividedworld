/**
 * The picture sheets: a tool for seeing every screen before and after a change, not a guard (no `check-` or `test-` name, no row in
 * tools/build.mjs). `npm run shots -- take <label>` photographs every board story and every glass screen into
 * e2e/report/shots/<label>/<size>/<screen>.png; `npm run shots -- compare <before> <after>` writes e2e/report/shots/compare.html,
 * each screen's two pictures side by side, the screens that changed most first, with the share of pixels that differ printed.
 *
 * It defines no list of screens: the board stories come from e2e/board-stories.ts and the glass screens from e2e/glass-screens.ts, each
 * brought up by that file's `open`, so a screen added there is photographed here. `take` serves the end-to-end build as playwright.config.ts
 * does (vite build web --mode e2e, then vite preview on KB_E2E_PORT or 4173, a server already on that port reused) and uses the
 * Chromium the environment provides, with the config's launch flags, so text is set the same as in the specs. Reduced motion, UTC and
 * a device scale of 1 hold the pictures still and the same from one run to the next.
 *
 * The pure parts (the ordering, the one-side-only list, the pixel share, the PNG reader) are at the top and import nothing heavy, so
 * e2e/story-shots.test.ts loads them without a browser; the rest loads its modules when a command runs.
 */
import { inflateSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';

/**
 * The rows `compare` prints: the screens that differ most first, a tie by name so two runs list alike. A screen that never held still
 * in either take (`unstable`) differs by chance, so its difference is no evidence: those that differ come after every stable difference,
 * and screens that do not differ come last.
 */
export function orderByDifference<T extends { readonly screen: string; readonly share: number; readonly unstable?: boolean }>(rows: readonly T[]): T[] {
  const rank = (r: T) => (r.share === 0 ? 2 : r.unstable ? 1 : 0);
  return [...rows].sort((a, b) => rank(a) - rank(b) || b.share - a.share || (a.screen < b.screen ? -1 : a.screen > b.screen ? 1 : 0));
}

/** The screens only one folder has: a screen added, removed or renamed between the two takes. */
export function screensOnOneSide(before: readonly string[], after: readonly string[]): { before: string[]; after: string[] } {
  const b = new Set(before), a = new Set(after);
  return { before: before.filter((s) => !a.has(s)).sort(), after: after.filter((s) => !b.has(s)).sort() };
}

export interface Picture { readonly width: number; readonly height: number; readonly data: Uint8Array }

/** The share of pixels that differ at all between two pictures; what one lacks of the other's area counts as differing. */
export function shareDiffering(a: Picture, b: Picture): number {
  const width = Math.max(a.width, b.width), height = Math.max(a.height, b.height);
  let same = 0;
  for (let y = 0; y < Math.min(a.height, b.height); y++) {
    for (let x = 0; x < Math.min(a.width, b.width); x++) {
      const i = (y * a.width + x) * 4, j = (y * b.width + x) * 4;
      if (a.data[i] === b.data[j] && a.data[i + 1] === b.data[j + 1] && a.data[i + 2] === b.data[j + 2] && a.data[i + 3] === b.data[j + 3]) same++;
    }
  }
  return width * height === 0 ? 0 : 1 - same / (width * height);
}

/** Reads an 8-bit, non-interlaced RGB or RGBA PNG (what a browser's screenshot is) into RGBA bytes. Chunk checksums are not verified. */
export function decodePng(png: Uint8Array): Picture {
  const buf = Buffer.from(png);
  let width = 0, height = 0, channels = 0;
  const idat: Buffer[] = [];
  for (let at = 8; at < buf.length;) {
    const len = buf.readUInt32BE(at), type = buf.toString('latin1', at + 4, at + 8), body = buf.subarray(at + 8, at + 8 + len);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0); height = body.readUInt32BE(4);
      const depth = body[8], color = body[9], interlace = body[12];
      if (depth !== 8 || (color !== 2 && color !== 6) || interlace !== 0) throw new Error(`a PNG of bit depth ${depth}, color type ${color}, interlace ${interlace} is not one a screenshot is`);
      channels = color === 6 ? 4 : 3;
    } else if (type === 'IDAT') idat.push(body);
    at += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat)), stride = width * channels, out = new Uint8Array(width * height * 4);
  const rows = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!, src = y * (stride + 1) + 1, dst = y * stride;
    for (let i = 0; i < stride; i++) {
      const x = raw[src + i]!;
      const left = i >= channels ? rows[dst + i - channels]! : 0, up = y > 0 ? rows[dst - stride + i]! : 0, upLeft = y > 0 && i >= channels ? rows[dst - stride + i - channels]! : 0;
      let add = 0;
      if (filter === 1) add = left; else if (filter === 2) add = up; else if (filter === 3) add = (left + up) >> 1;
      else if (filter === 4) {
        const p = left + up - upLeft, pa = Math.abs(p - left), pb = Math.abs(p - up), pc = Math.abs(p - upLeft);
        add = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
      } else if (filter !== 0) throw new Error(`PNG filter ${filter} is not one that exists`);
      rows[dst + i] = (x + add) & 255;
    }
  }
  for (let p = 0; p < width * height; p++) {
    out[p * 4] = rows[p * channels]!; out[p * 4 + 1] = rows[p * channels + 1]!; out[p * 4 + 2] = rows[p * channels + 2]!;
    out[p * 4 + 3] = channels === 4 ? rows[p * channels + 3]! : 255;
  }
  return { width, height, data: out };
}

/* Everything below runs a browser or reads the disk; it is not loaded by the test. */

const SIZES = [{ name: '1440x900', width: 1440, height: 900 }, { name: '390x844', width: 390, height: 844 }] as const;
const OUT = new URL('./report/shots/', import.meta.url).pathname;
const slug = (s: string) => s.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 120);

async function listScreens() {
  const { boardStoryIds } = await import('./board-stories.ts');
  const { PAGES, OVERLAYS, FIXTURE_OVERLAYS, STORIES } = await import('./glass-screens.ts');
  const glass = [...PAGES, ...OVERLAYS, ...FIXTURE_OVERLAYS, ...STORIES];
  const seen = new Set<string>();
  const screens = [
    ...boardStoryIds().map((id) => ({ file: `board-story-${id}`, probe: { name: id, path: `/?fixture=boards&story=${id}` }, boardStory: true })),
    ...glass.map((s) => ({ file: `glass-${slug(s.name)}`, probe: s, boardStory: false })),
  ];
  /* Two screens whose names slug alike would write one file: refuse, so no screen goes unphotographed. */
  for (const s of screens) {
    if (seen.has(s.file)) throw new Error(`two screens share the file name ${s.file}; rename one in its list`);
    seen.add(s.file);
  }
  return screens;
}

async function serve(port: number): Promise<() => void> {
  const up = () => fetch(`http://localhost:${port}`).then((r) => r.ok, () => false);
  /* A server already standing may be serving an older build, and its pictures would be of that build: reusing one is asked for, not assumed. */
  if (await up()) {
    if (process.env.KB_SHOTS_REUSE_SERVER === '1') return () => undefined;
    throw new Error(`a server already answers on port ${port}; it may serve an old build. Stop it, or set KB_SHOTS_REUSE_SERVER=1 to photograph what it serves`);
  }
  const { spawnSync, spawn } = await import('node:child_process');
  /* vite's own script, run by node: killing an `npx` wrapper would leave the server it started standing. */
  const vite = new URL('../node_modules/vite/bin/vite.js', import.meta.url).pathname;
  const built = spawnSync(process.execPath, [vite, 'build', 'web', '--mode', 'e2e'], { stdio: 'inherit' });
  if (built.status !== 0) throw new Error('the end-to-end build failed');
  const preview = spawn(process.execPath, [vite, 'preview', 'web', '--port', String(port), '--strictPort'], { stdio: 'ignore' });
  let died: string | undefined;
  preview.once('error', (e) => { died = `the preview server could not start: ${e.message}`; });
  preview.once('exit', (code) => { died ??= `the preview server exited (${code}) before port ${port} answered`; });
  for (let i = 0; i < 240 && !died && !(await up()); i++) await new Promise((r) => setTimeout(r, 500));
  if (died || !(await up())) { preview.kill(); throw new Error(died ?? `nothing answered on port ${port}`); }
  return () => { preview.kill(); };
}

async function take(label: string, only?: string, verify = false): Promise<void> {
  const started = Date.now();
  const port = Number(process.env.KB_E2E_PORT ?? 4173);
  const { chromium, expect } = await import('@playwright/test');
  const { open } = await import('./glass-screens.ts');
  const { settled } = await import('./settled.ts');
  const { loadFaces } = await import('./fonts.ts');
  const { START } = await import('../engine/ui/data/fake.ts');
  const { RESIZE_MS } = await import('../engine/ui/glass/field.ts');
  const { mkdirSync, writeFileSync, rmSync, renameSync, existsSync } = await import('node:fs');
  const screens = (await listScreens()).filter((s) => only === undefined || only.split(',').some((part) => s.file.includes(part)));
  if (screens.length === 0) throw new Error(`no screen's file name contains ${only}`);
  if (only !== undefined && existsSync(`${OUT}${label}`)) throw new Error(`${label} already exists and --only would replace the whole set with a subset: take the subset under a fresh label`);
  const stop = await serve(port);
  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
  try {
  browser = await chromium.launch({ args: ['--font-render-hinting=none', '--disable-lcd-text', '--force-color-profile=srgb'] });
  const open_ = browser;
  const jobs = SIZES.flatMap((size) => screens.map((screen) => ({ size, screen })));
  /* Pictures go to a folder beside the label's and replace it only when the run is whole, so a crash leaves the old set as it was. */
  const into = `${OUT}${label}.taking`;
  rmSync(into, { recursive: true, force: true });
  for (const size of SIZES) mkdirSync(`${into}/${size.name}`, { recursive: true });
  const failures: string[] = [];
  const unstable: string[] = [], frozen: string[] = [];
  let written = 0, next = 0;
  const shoot = async ({ size, screen }: (typeof jobs)[number]): Promise<{ picture: Buffer; neverHeld: boolean; froze: boolean }> => {
    let neverHeld = false, froze = false;
    /* A fresh context each: the demo world starts over on a load, and a screen that signs out or makes an admin leaves nothing for the next. */
    const context = await open_.newContext({
      baseURL: `http://localhost:${port}`, viewport: { width: size.width, height: size.height },
      reducedMotion: 'reduce', timezoneId: 'UTC', deviceScaleFactor: 1,
    });
    try {
      /* The demo's own clock is the page's: dates and "ago" words are counted against it, so a picture taken another day shows the same words (as e2e/boards.spec.ts pins it). */
      await context.clock.setFixedTime(START);
      /* What a screen draws from chance (a thrown chair's seed, a marquee, an ad flock, a channel's deal) is drawn from one generator started the same on every load. */
      await context.addInitScript(() => {
        /* Two streams, so how often one is read (a timer's spread draws from Math.random as often as the page's timing says) never moves what the other gives (a chair's seed). */
        const stream = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return (t ^ (t >>> 14)) >>> 0; };
        const chance = stream(0x9e3779b9), bytesOf = stream(0x85ebca6b);
        Math.random = () => chance() / 4294967296;
        /* The one value a throw's seed is read as (`getRandomValues(new Uint32Array(1))`, and glitter bomb's per-mount seed, instances/divided-world/ui/glitter-bomb/Effect.tsx `loadSeed`) is the same on every read, not the nth of a stream: how many throws a load made before the shot (one at the first viewport, one more at the taller) must not decide the pose. */
        const fill = ((view: ArrayBufferView) => { if (view instanceof Uint32Array && view.length === 1) { view[0] = 0x2545f491; return view; } const bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength); for (let i = 0; i < bytes.length; i++) bytes[i] = bytesOf() & 255; return view; }) as typeof crypto.getRandomValues;
        crypto.getRandomValues = fill;
      });
      const page = await context.newPage();
      if (screen.boardStory) {
        /* As e2e/a11y.spec.ts opens one: a story is up once the route has drawn it. `open` also waits for no aria-busy, which a story that shows a loading state on purpose (glass-parts) never reaches. */
        await page.goto(screen.probe.path);
        await expect(page.locator('#root > *').first()).toBeVisible({ timeout: 30_000 });
      } else await open(page, screen.probe);
      /* A part of a page that loads on first use (an effect's chunk) arrives after the route has drawn: the requests are waited out, and what they bring is drawn below. */
      await page.waitForLoadState('networkidle');
      /* A full-page screenshot resizes the viewport to the page's height, and the smoke (sized to the viewport) then rasters its field afresh while the shot is taken: a picture with the clouds or without them, by the race. So the viewport is made the page's height here, first, and the page waited for as at any other size. */
      const still = async () => {
        await page.waitForFunction(() => [...document.querySelectorAll('.kb-smoke-layers')].every((el) => el.hasAttribute('data-kb-drawn')), null, { timeout: 30_000 });
        await settled(page, { loops: true });
        await loadFaces(page);
        /* The smoke's rasters are masks: a layer is marked drawn when its URL is known, not when the picture behind it is decoded and painted. */
        await page.evaluate(async () => {
          const urls = [...document.querySelectorAll('.kb-smoke-layer')].map((el) => /url\("?([^")]+)"?\)/.exec(getComputedStyle(el).maskImage)?.[1]).filter((u): u is string => u !== undefined);
          await Promise.all(urls.map((u) => { const img = new Image(); img.src = u; return img.decode().catch(() => undefined); }));
          await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        });
      };
      await still();
      const masks = () => page.evaluate(() => [...document.querySelectorAll('.kb-smoke-layer')].map((el) => getComputedStyle(el).maskImage).join('|'));
      const resizeTo = async (height: number) => {
        const was = page.viewportSize()!.height;
        const before = await masks();
        await page.setViewportSize({ width: size.width, height });
        /* A viewport that changed by a quarter makes the field's rasters again once it has been still for RESIZE_MS (engine/ui/glass/field.ts), and meanwhile the old ones stay drawn, stretched, with no mark that the new are not in: so their arrival is waited for, as each raster is a new URL. A change of less keeps the set. */
        if (before !== '' && Math.abs(height - was) / was > 0.25) {
          /* If they never change (a field whose set the new size leaves as it was), a fixed wait of the field's own delay and a margin stands in rather than failing the screen. */
          await page.waitForFunction((old) => [...document.querySelectorAll('.kb-smoke-layer')].map((el) => getComputedStyle(el).maskImage).join('|') !== old, before, { timeout: 15_000 }).catch(() => page.waitForTimeout(RESIZE_MS + 1500));
        }
        await still();
      };
      const heightOf = () => page.evaluate(() => Math.max(document.documentElement.scrollHeight, document.body.scrollHeight));
      /* The page is the viewport's height twice running, 1.5 seconds apart: an effect that starts once the post is in view (Steel Chair's throw, after 300ms) changes the page's height when the taller viewport brings the post into view, and is waited for. */
      let held = 0, last = 0, grew = 0;
      for (let i = 0; i < 4 && held < 2; i++) {
        const height = await heightOf();
        if (height === page.viewportSize()!.height) { held++; if (held < 2) await page.waitForTimeout(1500); continue; }
        held = 0;
        /* A page whose height follows the viewport's (a story sized in vh) grows with each step and never settles: it is left at its own size, below. A long page is not that: it is resized to however tall it is, up to a cap, and only heights that rise on consecutive steps give it away. */
        grew = height > last && last > 0 ? grew + 1 : 0;
        last = height;
        if (height > 40_000 || grew >= 2) break;
        await resizeTo(height);
      }
      if (held < 2 && page.viewportSize()!.height !== size.height) await resizeTo(size.height);
      /* A full-page picture draws fixed elements (the HUD, a float) relative to wherever the page is scrolled, and where that is depends on when focus or a scrollIntoView ran: the page is put at its top, and waited for, before the shot. */
      /* Likewise a scroller inside the page (a tab strip that scrolls its current tab into view, a long box) is wherever its last scroll left it, which a font arriving or a resize decides: each is put at its start. */
      await page.evaluate(() => {
        window.scrollTo(0, 0);
        for (const el of document.querySelectorAll('*')) if (el.scrollLeft !== 0 || el.scrollTop !== 0) { el.scrollLeft = 0; el.scrollTop = 0; }
      });
      await still();
      /* A picture is taken once two in a row agree: whatever is still arriving (a fade, a raster, a layout) shows as a difference between them. */
      const steady = async (): Promise<Buffer | undefined> => {
        let picture = await page.screenshot({ fullPage: true, animations: 'disabled' });
        for (let again = 0; again < 8; again++) {
          await page.waitForTimeout(150);
          const next = await page.screenshot({ fullPage: true, animations: 'disabled' });
          const agreed = next.equals(picture);
          picture = next;
          if (agreed) return picture;
        }
        return undefined;
      };
      let picture = await steady();
      if (!picture) {
        /* A canvas or script effect that loops on the clock (glitter, foil, shine, a pack's reveal) is not stopped by `animations: 'disabled'`, and a story that asks for full motion itself is not stopped by the emulated media. The player's own Motion Off mark (what Settings sets) is put on the page, as e2e/fab.spec.ts does on the live Glam: those effects draw once and hold. The screen is then listed as frozen, since its picture is the motion-off look. */
        await page.evaluate(() => document.documentElement.setAttribute('data-kb-motion', 'reduce'));
        await still();
        picture = await steady();
        if (picture) froze = true;
        else { neverHeld = true; picture = await page.screenshot({ fullPage: true, animations: 'disabled' }); }
      }
      return { picture, neverHeld, froze };
    } finally { await context.close(); }
  };
  const worker = async () => {
    for (let job = jobs[next++]; job; job = jobs[next++]) {
      const name = `${job.size.name}/${job.screen.file}`;
      /* A route that has not drawn within the expectation's time on a busy machine is tried again, twice, before the screen counts as failed. */
      const tries: string[] = [];
      const attempt = async () => {
        for (let n = 0; n < 3; n++) {
          try { return await shoot(job); } catch (e) { tries.push(String(e instanceof Error ? e.message : e).split('\n')[0]!); }
        }
        return undefined;
      };
      const first = await attempt();
      if (!first) { failures.push(`${name}: ${tries.join(' | ')}`); continue; }
      let held = !first.neverHeld;
      /* What holds still within one load can still differ from one load to the next (a timer set at mount that fires seconds later, a slip, an arming): with --verify the screen is photographed again in a fresh page and the two compared, and a pair that differs is listed unstable. */
      if (verify && held) {
        const second = await attempt();
        if (second && !second.picture.equals(first.picture)) held = false;
      }
      if (!held) unstable.push(name);
      if (first.froze) frozen.push(name);
      writeFileSync(`${into}/${job.size.name}/${job.screen.file}.png`, first.picture);
      written++;
    }
  };
  await Promise.all(Array.from({ length: Number(process.env.KB_SHOTS_WORKERS ?? 4) }, worker));
  if (!failures.length) writeFileSync(`${into}/unstable.json`, `${JSON.stringify([...unstable].sort(), null, 2)}\n`);
  if (!failures.length) writeFileSync(`${into}/frozen.json`, `${JSON.stringify([...frozen].sort(), null, 2)}\n`);
  if (failures.length) { rmSync(into, { recursive: true, force: true }); } else { rmSync(`${OUT}${label}`, { recursive: true, force: true }); renameSync(into, `${OUT}${label}`); }
  console.log(`${written} pictures of ${jobs.length} written to e2e/report/shots/${label}/ in ${((Date.now() - started) / 1000).toFixed(0)}s`);
  if (frozen.length) console.log(`${frozen.length} did not hold still until Motion Off was set on the page, and are pictured as that (frozen.json)`);
  if (unstable.length) console.error(`${unstable.length} never held still across nine shots, even with Motion Off set${verify ? ', or differed between two loads' : ''} (the first load's picture was kept; unstable.json):\n${unstable.join('\n')}`);
  if (failures.length) { console.error(`${failures.length} failed, so ${label} was not replaced:\n${failures.join('\n')}`); process.exitCode = 1; }
  } finally { await browser?.close(); stop(); }
}

async function compare(before: string, after: string): Promise<void> {
  const { readdirSync, readFileSync, writeFileSync, existsSync } = await import('node:fs');
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  for (const label of [before, after]) if (!existsSync(`${OUT}${label}`)) { console.error(`no pictures taken under the label ${label}: run \`npm run shots -- take ${label}\` first`); process.exit(1); }
  const rows: { screen: string; share: number; unstable: boolean; why: string }[] = [];
  const unstableIn = (label: string): Set<string> => existsSync(`${OUT}${label}/unstable.json`) ? new Set<string>(JSON.parse(readFileSync(`${OUT}${label}/unstable.json`, 'utf8'))) : new Set<string>();
  const unstableBefore = unstableIn(before), unstableAfter = unstableIn(after);
  const oneSide: string[] = [];
  for (const size of SIZES) {
    const list = (label: string) => existsSync(`${OUT}${label}/${size.name}`) ? readdirSync(`${OUT}${label}/${size.name}`).filter((f) => f.endsWith('.png')).map((f) => f.slice(0, -4)) : [];
    const b = list(before), a = list(after);
    const only = screensOnOneSide(b, a);
    for (const s of only.before) oneSide.push(`${size.name}/${s}: only in ${before}`);
    for (const s of only.after) oneSide.push(`${size.name}/${s}: only in ${after}`);
    for (const s of b.filter((x) => a.includes(x))) {
      const share = shareDiffering(decodePng(readFileSync(`${OUT}${before}/${size.name}/${s}.png`)), decodePng(readFileSync(`${OUT}${after}/${size.name}/${s}.png`)));
      const screen = `${size.name}/${s}`, why = [unstableBefore.has(screen) ? before : '', unstableAfter.has(screen) ? after : ''].filter(Boolean).join(' and ');
      rows.push({ screen, share, unstable: why !== '', why });
    }
  }
  const ordered = orderByDifference(rows);
  const cell = (label: string, screen: string) => `<figure><figcaption>${esc(label)}</figcaption><img loading="lazy" src="${esc(label.split('/').map(encodeURIComponent).join('/'))}/${esc(encodeURIComponent(screen))}.png" alt="${esc(label)}, ${esc(screen)}"></figure>`;
  const html = `<!doctype html><meta charset="utf-8"><title>Picture sheets: ${esc(before)} against ${esc(after)}</title>
<style>body{font:14px system-ui;margin:16px;background:#fff;color:#111}section{margin:0 0 32px}h2{font-size:15px;margin:0 0 6px}.pair{display:flex;gap:12px;align-items:flex-start;overflow-x:auto}figure{margin:0}img{max-width:none;border:1px solid #888;display:block}figcaption{font-size:12px;color:#555}</style>
<h1>${esc(before)} against ${esc(after)}</h1>
<p>${ordered.filter((r) => r.share > 0 && !r.unstable).length} of ${ordered.length} screens differ among the stable ones; ${ordered.filter((r) => r.share > 0 && r.unstable).length} more differ but never held still in a take, which is no evidence.</p>
${oneSide.length ? `<h2>On one side only</h2><ul>${oneSide.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : '<p>No screen is on one side only.</p>'}
${ordered.map((r) => { const [size, ...rest] = r.screen.split('/'); const file = rest.join('/'); return `<section><h2>${esc(r.screen)}: ${(r.share * 100).toFixed(4)}% of pixels differ${r.unstable ? ` (unstable in ${esc(r.why)})` : ''}</h2><div class="pair">${cell(`${before}/${size}`, file)}${cell(`${after}/${size}`, file)}</div></section>`; }).join('\n')}`;
  writeFileSync(`${OUT}compare.html`, html);
  for (const r of ordered.slice(0, 20)) console.log(`${(r.share * 100).toFixed(4).padStart(9)}%  ${r.screen}${r.unstable ? `  (unstable in ${r.why})` : ''}`);
  console.log(`${ordered.length} screens compared, ${ordered.filter((r) => r.share > 0 && !r.unstable).length} stable ones differ, ${ordered.filter((r) => r.unstable).length} unstable in either take (${ordered.filter((r) => r.share > 0 && r.unstable).length} of them differ), ${oneSide.length} on one side only; written to e2e/report/shots/compare.html`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const at = args.indexOf('--only');
  const only = at >= 0 ? args.splice(at, 2)[1] : undefined;
  const vat = args.indexOf('--verify');
  const verify = vat >= 0 && args.splice(vat, 1).length === 1;
  if (at >= 0 && (only === undefined || only === '' || only.startsWith('--'))) { console.error('--only needs a value: a part of a file name, or several joined by commas\nusage: npm run shots -- take <label> [--only <part of a file name>,...]'); process.exit(2); }
  const [command, one, two] = args;
  if (command === 'take' && one) await take(one, only, verify);
  else if (command === 'compare' && one && two) await compare(one, two);
  else { console.error('usage: npm run shots -- take <label> [--only <part of a file name>,...] [--verify]\n       npm run shots -- compare <before> <after>'); process.exit(2); }
}
