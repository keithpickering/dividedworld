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

/** The reason a screen that never held still is listed, and what an older unstable.json (a bare list of names) meant. */
export const NEVER_HELD = 'never held still across nine shots, even with Motion Off set';

/** unstable.json maps each screen to why it is no evidence; an older one was a list of names, which meant the screen never held still. */
export function readReasons(json: unknown): Record<string, string> {
  if (Array.isArray(json)) return Object.fromEntries(json.map((name) => [String(name), 'never held still']));
  return json && typeof json === 'object' ? { ...(json as Record<string, string>) } : {};
}

export interface RowContext {
  readonly before: string; readonly after: string;
  readonly unstableBefore?: string; readonly unstableAfter?: string;
  readonly frozenBefore: boolean; readonly frozenAfter: boolean;
}

/**
 * One screen's row for `compare`. A screen that never held, failed to verify or was cut short in a take differs by chance, so it is
 * `unstable` and ranks after the stable differences. A screen frozen with Motion Off in both takes is comparable (both are the motion-off
 * look) and says so, since an animation change cannot show there; frozen in one take only, the pair is motion on against motion off, so
 * it is not comparable and ranks with the unstable rows.
 */
export function markRow(screen: string, share: number, c: RowContext): { screen: string; share: number; unstable: boolean; notes: string[] } {
  const notes: string[] = [];
  if (c.unstableBefore !== undefined) notes.push(`unstable in ${c.before}: ${c.unstableBefore}`);
  if (c.unstableAfter !== undefined) notes.push(`unstable in ${c.after}: ${c.unstableAfter}`);
  let notComparable = notes.length > 0;
  if (c.frozenBefore && c.frozenAfter) notes.push('frozen in both');
  else if (c.frozenBefore || c.frozenAfter) { notes.push(`frozen in ${c.frozenBefore ? c.before : c.after} only, not comparable`); notComparable = true; }
  return { screen, share, unstable: notComparable, notes };
}

export interface Shot {
  readonly neverHeld: boolean; readonly froze: boolean; readonly picture: Uint8Array;
  /** Set when the page was not pictured whole or was left growing: what the picture is not. */
  readonly sizeNote?: string;
  /** Set when a timeout made the screen be tried again. */
  readonly retried?: boolean;
}

/**
 * What a screen's one or two loads say about it: why it is no evidence (empty when it is fine) and whether it is pictured frozen. With
 * `verify`, a screen that held in its first load is loaded again, and `second` is that load, or undefined when it failed: a failed second
 * load is a screen not verified, so it is unstable like a pair that differs (including one frozen and the other not).
 */
export function judgeScreen(first: Shot, second: Shot | undefined, verify: boolean): { reasons: string[]; frozen: boolean } {
  const reasons: string[] = [];
  if (first.sizeNote) reasons.push(first.sizeNote);
  if (first.retried || second?.retried) reasons.push('needed a retry after a timeout');
  if (first.neverHeld) reasons.push(NEVER_HELD);
  else if (verify) {
    if (!second) reasons.push('the second load (--verify) failed, so the two were not compared');
    else if (second.froze !== first.froze || !Buffer.from(second.picture).equals(first.picture)) reasons.push('differed between two loads');
  }
  return { reasons, frozen: first.froze };
}

/** A timeout is worth another try; a throw that repeats (a refused connection, a missing element's own error) fails the screen at once. */
export function isTimeout(e: unknown): boolean {
  if (!(e instanceof Error)) return false;
  return e.name === 'TimeoutError' || /Timeout:? ?\d+ms|Timeout \d+ms exceeded/.test(e.message);
}

/** The height in a PNG's header, so a picture shorter than its page is known without decoding it. */
export function pngHeight(png: Uint8Array): number { return Buffer.from(png.subarray(16, 24)).readUInt32BE(4); }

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

/* What a signal must undo: the preview server stands as a child process and would outlive a killed run. */
const cleanups = new Set<() => unknown>();
let signalsInstalled = false, stopping = false;
function installSignals(): void {
  if (signalsInstalled) return;
  signalsInstalled = true;
  for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143]] as const) {
    process.once(signal, () => {
      /* From here a screen that fails is the browser closing under it, not a finding: nothing more is recorded. */
      stopping = true;
      console.error(`${signal}: closing the browser and stopping the preview server`);
      /* Each cleanup runs at once and none is waited on for long, so a browser that will not close cannot keep the preview server standing. */
      const done = [...cleanups].map((fn) => Promise.resolve().then(fn).catch(() => undefined));
      void Promise.race([Promise.all(done), new Promise((r) => setTimeout(r, 5000))]).then(() => process.exit(code));
    });
  }
}

async function serve(port: number): Promise<() => void> {
  const up = () => fetch(`http://localhost:${port}`).then((r) => r.ok, () => false);
  /* A server already standing may be serving an older build, and its pictures would be of that build: reusing one is asked for, not assumed. */
  if (await up()) {
    if (process.env.KB_SHOTS_REUSE_SERVER === '1') return () => undefined;
    throw new Error(`a server already answers on port ${port}; it may serve an old build. Stop it, or set KB_SHOTS_REUSE_SERVER=1 to photograph what it serves`);
  }
  const { spawn } = await import('node:child_process');
  /* vite's own script, run by node: killing an `npx` wrapper would leave the server it started standing. */
  const vite = new URL('../node_modules/vite/bin/vite.js', import.meta.url).pathname;
  /* The build is a child too, not a blocking call, so a signal during it is handled and stops it. */
  const builder = spawn(process.execPath, [vite, 'build', 'web', '--mode', 'e2e'], { stdio: 'inherit' });
  const killBuild = () => { builder.kill(); };
  cleanups.add(killBuild);
  const status = await new Promise<number | null>((done) => { builder.once('error', () => done(-1)); builder.once('exit', (code) => done(code)); });
  cleanups.delete(killBuild);
  if (status !== 0) throw new Error('the end-to-end build failed');
  const preview = spawn(process.execPath, [vite, 'preview', 'web', '--port', String(port), '--strictPort'], { stdio: 'ignore' });
  const stop = () => { preview.kill(); cleanups.delete(stop); };
  cleanups.add(stop);
  let died: string | undefined;
  preview.once('error', (e) => { died = `the preview server could not start: ${e.message}`; });
  preview.once('exit', (code) => { died ??= `the preview server exited (${code}) before port ${port} answered`; });
  for (let i = 0; i < 240 && !died && !(await up()); i++) await new Promise((r) => setTimeout(r, 500));
  if (died || !(await up())) { stop(); throw new Error(died ?? `nothing answered on port ${port}`); }
  return stop;
}

async function take(label: string, onlyArg?: string, verifyArg = false, resume = false): Promise<void> {
  installSignals();
  const started = Date.now();
  const port = Number(process.env.KB_E2E_PORT ?? 4173);
  const { chromium, expect } = await import('@playwright/test');
  const { open } = await import('./glass-screens.ts');
  const { settled } = await import('./settled.ts');
  const { seedList } = await import('./seeds.ts');
  const { loadFaces } = await import('./fonts.ts');
  const { START } = await import('../engine/ui/data/fake.ts');
  const { RESIZE_MS } = await import('../engine/ui/glass/field.ts');
  const { mkdirSync, writeFileSync, rmSync, renameSync, existsSync, readFileSync } = await import('node:fs');
  const into = `${OUT}${label}.taking`;
  /* What a resumed take repeats is what the first asked for, so the finished set is one set. */
  if (resume && !existsSync(`${into}/taking.json`)) throw new Error(`no unfinished take of ${label} to resume: ${label}.taking is missing`);
  const asked = resume ? JSON.parse(readFileSync(`${into}/taking.json`, 'utf8')) as { only?: string; verify: boolean } : { only: onlyArg, verify: verifyArg };
  const only = asked.only, verify = asked.verify;
  const screens = (await listScreens()).filter((s) => only === undefined || only.split(',').some((part) => s.file.includes(part)));
  if (screens.length === 0) throw new Error(`no screen's file name contains ${only}`);
  if (only !== undefined && existsSync(`${OUT}${label}`)) throw new Error(`${label} already exists and --only would replace the whole set with a subset: take the subset under a fresh label`);
  const stop = await serve(port);
  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
  try {
  browser = await chromium.launch({ args: ['--font-render-hinting=none', '--disable-lcd-text', '--force-color-profile=srgb'] });
  const open_ = browser;
  cleanups.add(() => open_.close());
  const allJobs = SIZES.flatMap((size) => screens.map((screen) => ({ size, screen })));
  /* Pictures go to a folder beside the label's and replace it only when the run is whole, so a crash leaves the old set as it was. A run that fails or is stopped leaves its folder, with the pictures it finished, for `take <label> --resume`. */
  const read = (file: string): unknown => existsSync(`${into}/${file}`) ? JSON.parse(readFileSync(`${into}/${file}`, 'utf8')) : undefined;
  if (!resume) rmSync(into, { recursive: true, force: true });
  for (const size of SIZES) mkdirSync(`${into}/${size.name}`, { recursive: true });
  writeFileSync(`${into}/taking.json`, `${JSON.stringify({ only, verify })}\n`);
  rmSync(`${into}/failed.json`, { force: true });
  const failures: string[] = [];
  const unstable: Record<string, string> = resume ? readReasons(read('unstable.json')) : {};
  const frozen = new Set<string>(resume ? (read('frozen.json') as string[] | undefined) ?? [] : []);
  const retried: string[] = [];
  const jobs = allJobs.filter((j) => !existsSync(`${into}/${j.size.name}/${j.screen.file}.png`));
  const sorted = <V,>(entries: [string, V][]) => entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  /* Written after each screen, so a stopped run's marks are on disk with its pictures. */
  const flush = () => {
    writeFileSync(`${into}/unstable.json`, `${JSON.stringify(Object.fromEntries(sorted(Object.entries(unstable))), null, 2)}\n`);
    writeFileSync(`${into}/frozen.json`, `${JSON.stringify([...frozen].sort(), null, 2)}\n`);
  };
  cleanups.add(() => { writeFileSync(`${into}/failed.json`, `${JSON.stringify(['interrupted by a signal'], null, 2)}\n`); flush(); });
  let written = 0, next = 0;
  const shoot = async ({ size, screen }: (typeof jobs)[number]): Promise<Shot> => {
    let neverHeld = false, froze = false, sizeNote: string | undefined;
    /* A fresh context each: the demo world starts over on a load, and a screen that signs out or makes an admin leaves nothing for the next. */
    const context = await open_.newContext({
      baseURL: `http://localhost:${port}`, viewport: { width: size.width, height: size.height },
      reducedMotion: 'reduce', timezoneId: 'UTC', deviceScaleFactor: 1,
    });
    try {
      /* The demo's own clock is the page's: dates and "ago" words are counted against it, so a picture taken another day shows the same words (as e2e/boards.spec.ts pins it). */
      await context.clock.setFixedTime(START);
      /*
       * What a screen draws from chance (a marquee, an ad flock, a channel's deal, a timer's spread) is drawn from the page's one source, which the
       * end-to-end build seeds from its address (engine/ui/chance.ts `fromAddress`), so every load starts the same. The address also lists the seeds
       * a thrown chair keeps, the one value 0x2545f491 each time (e2e/seeds.ts `withSeeds` repeats it): how many throws a load made before the shot
       * (one at the first viewport, one more at the taller) must not decide the pose. The old script kept two streams for that, so how often a timer
       * read one never moved what a throw read from the other; a listed seed is taken from the list and never from the generator the timers read, so
       * that still holds for as many throws as the list holds, and past them the throws share the generator's one stream (nothing here comes near).
       * A screen is reached through several loads and in-app moves (e2e/glass-screens.ts), so the seeds are put in the address as each document starts,
       * before the app reads it. A board's moment (`?fixture=boards`, no story) has a chance of its own that always picks first, and is left alone; a story takes the seeds as any page does (.storybook/preview.tsx).
       */
      const listed = seedList([0x2545f491]);
      await context.addInitScript((seeds: string) => {
        /* A sub-frame (about:blank, srcdoc) has no address a query can be put on. */
        if (!/^https?:$/.test(location.protocol)) return;
        const url = new URL(location.href);
        if (url.searchParams.has('seeds') || (url.searchParams.get('fixture') === 'boards' && !url.searchParams.has('story'))) return;
        url.searchParams.set('seeds', seeds);
        history.replaceState(history.state, '', url);
      }, listed);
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
        if (height > 40_000) { sizeNote = `the page is ${height}px tall, past the 40000px cap, so it was not resized to fit`; break; }
        if (grew >= 2) { sizeNote = 'the page keeps growing as the viewport does, so it was left at its own size'; break; }
        await resizeTo(height);
      }
      if (held < 2 && !sizeNote) sizeNote = 'the page height had not settled after four resizes';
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
      /* Chromium's full-page capture was checked on plain pages up to 40000px (a gradient, read back pixel by pixel) and is not cut at 16384px there; it is still checked on every screen, since a picture shorter than its page is not the page. */
      const pageHeight = await heightOf();
      if (pngHeight(picture) < pageHeight - 1) sizeNote = [sizeNote, `the picture is ${pngHeight(picture)}px of a page ${pageHeight}px tall (the capture was cut short)`].filter(Boolean).join('; ');
      return { picture, neverHeld, froze, sizeNote };
    } finally { await context.close(); }
  };
  const worker = async () => {
    for (let job = jobs[next++]; job; job = jobs[next++]) {
      const name = `${job.size.name}/${job.screen.file}`;
      /* A route that has not drawn within the expectation's time on a busy machine is tried again, twice, before the screen counts as failed. Only a timeout is: a throw that would repeat fails the screen at once. */
      const tries: string[] = [];
      const attempt = async (): Promise<Shot | undefined> => {
        let again = false;
        for (let n = 0; n < 3; n++) {
          try { return { ...(await shoot(job)), retried: again }; } catch (e) {
            tries.push(String(e instanceof Error ? e.message : e).split('\n')[0]!);
            if (!isTimeout(e)) return undefined;
            again = true;
          }
        }
        return undefined;
      };
      const first = await attempt();
      if (stopping) return;
      if (!first) { failures.push(`${name}: ${tries.join(' | ')}`); continue; }
      /* What holds still within one load can still differ from one load to the next (a timer set at mount that fires seconds later, a slip, an arming): with --verify the screen is photographed again in a fresh page and the two compared; a pair that differs, or a second load that failed, lists the screen unstable. */
      const second = verify && !first.neverHeld ? await attempt() : undefined;
      if (stopping) return;
      const { reasons, frozen: froze } = judgeScreen(first, second, verify);
      if (reasons.length) unstable[name] = reasons.join('; ');
      if (first.retried || second?.retried) retried.push(name);
      if (froze) frozen.add(name);
      /* Written whole or not at all, so a stopped run never leaves half a picture that a resume would take for done. */
      writeFileSync(`${into}/${job.size.name}/${job.screen.file}.png.part`, first.picture);
      renameSync(`${into}/${job.size.name}/${job.screen.file}.png.part`, `${into}/${job.size.name}/${job.screen.file}.png`);
      flush();
      written++;
    }
  };
  await Promise.all(Array.from({ length: Number(process.env.KB_SHOTS_WORKERS ?? 4) }, worker));
  if (stopping) return;
  /* A label is replaced only by a complete take: every picture asked for must be on disk, whatever the workers say. */
  for (const j of allJobs) if (!existsSync(`${into}/${j.size.name}/${j.screen.file}.png`) && !failures.some((f) => f.startsWith(`${j.size.name}/${j.screen.file}:`))) failures.push(`${j.size.name}/${j.screen.file}: no picture was written`);
  flush();
  if (failures.length) writeFileSync(`${into}/failed.json`, `${JSON.stringify(failures, null, 2)}\n`);
  else { rmSync(`${into}/taking.json`, { force: true }); rmSync(`${OUT}${label}`, { recursive: true, force: true }); renameSync(into, `${OUT}${label}`); }
  console.log(`${written} pictures of ${jobs.length} written${resume ? ` (${allJobs.length - jobs.length} were done already)` : ''} to e2e/report/shots/${label}${failures.length ? '.taking' : ''}/ in ${((Date.now() - started) / 1000).toFixed(0)}s`);
  if (frozen.size) console.log(`${frozen.size} did not hold still until Motion Off was set on the page, and are pictured as that (frozen.json)`);
  if (retried.length) console.error(`${retried.length} needed a retry after a timeout (listed unstable, so a picture that changes by chance is not read as a change):\n${retried.join('\n')}`);
  const names = Object.keys(unstable);
  if (names.length) console.error(`${names.length} are no evidence in this take (unstable.json):\n${names.sort().map((n) => `${n}: ${unstable[n]}`).join('\n')}`);
  if (failures.length) { console.error(`${failures.length} failed, so ${label} was not replaced; the finished pictures are kept in ${label}.taking, and \`npm run shots -- take ${label} --resume\` takes only the rest:\n${failures.join('\n')}`); process.exitCode = 1; }
  } finally { await browser?.close(); stop(); }
}

async function compare(before: string, after: string): Promise<void> {
  const { readdirSync, readFileSync, writeFileSync, existsSync } = await import('node:fs');
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  for (const label of [before, after]) if (!existsSync(`${OUT}${label}`)) { console.error(`no pictures taken under the label ${label}: run \`npm run shots -- take ${label}\` first`); process.exit(1); }
  const rows: ReturnType<typeof markRow>[] = [];
  const unstableIn = (label: string): Record<string, string> => existsSync(`${OUT}${label}/unstable.json`) ? readReasons(JSON.parse(readFileSync(`${OUT}${label}/unstable.json`, 'utf8'))) : {};
  const frozenIn = (label: string): Set<string> => existsSync(`${OUT}${label}/frozen.json`) ? new Set<string>(JSON.parse(readFileSync(`${OUT}${label}/frozen.json`, 'utf8'))) : new Set<string>();
  const unstableBefore = unstableIn(before), unstableAfter = unstableIn(after), frozenBefore = frozenIn(before), frozenAfter = frozenIn(after);
  const oneSide: string[] = [];
  for (const size of SIZES) {
    const list = (label: string) => existsSync(`${OUT}${label}/${size.name}`) ? readdirSync(`${OUT}${label}/${size.name}`).filter((f) => f.endsWith('.png')).map((f) => f.slice(0, -4)) : [];
    const b = list(before), a = list(after);
    const only = screensOnOneSide(b, a);
    for (const s of only.before) oneSide.push(`${size.name}/${s}: only in ${before}`);
    for (const s of only.after) oneSide.push(`${size.name}/${s}: only in ${after}`);
    for (const s of b.filter((x) => a.includes(x))) {
      const share = shareDiffering(decodePng(readFileSync(`${OUT}${before}/${size.name}/${s}.png`)), decodePng(readFileSync(`${OUT}${after}/${size.name}/${s}.png`)));
      const screen = `${size.name}/${s}`;
      rows.push(markRow(screen, share, { before, after, unstableBefore: unstableBefore[screen], unstableAfter: unstableAfter[screen], frozenBefore: frozenBefore.has(screen), frozenAfter: frozenAfter.has(screen) }));
    }
  }
  const ordered = orderByDifference(rows);
  const frozenBoth = ordered.filter((r) => r.notes.includes('frozen in both')).length, frozenOne = ordered.filter((r) => r.notes.some((n) => n.endsWith('only, not comparable'))).length;
  const cell = (label: string, screen: string) => `<figure><figcaption>${esc(label)}</figcaption><img loading="lazy" src="${esc(label.split('/').map(encodeURIComponent).join('/'))}/${esc(encodeURIComponent(screen))}.png" alt="${esc(label)}, ${esc(screen)}"></figure>`;
  const html = `<!doctype html><meta charset="utf-8"><title>Picture sheets: ${esc(before)} against ${esc(after)}</title>
<style>body{font:14px system-ui;margin:16px;background:#fff;color:#111}section{margin:0 0 32px}h2{font-size:15px;margin:0 0 6px}.pair{display:flex;gap:12px;align-items:flex-start;overflow-x:auto}figure{margin:0}img{max-width:none;border:1px solid #888;display:block}figcaption{font-size:12px;color:#555}</style>
<h1>${esc(before)} against ${esc(after)}</h1>
<p>${ordered.filter((r) => r.share > 0 && !r.unstable).length} of ${ordered.length} screens differ among the stable ones; ${ordered.filter((r) => r.share > 0 && r.unstable).length} more differ but are no evidence (unstable in a take, or frozen in one take only). ${frozenBoth} are frozen in both takes, where an animation change cannot show.</p>
${oneSide.length ? `<h2>On one side only</h2><ul>${oneSide.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : '<p>No screen is on one side only.</p>'}
${ordered.map((r) => { const [size, ...rest] = r.screen.split('/'); const file = rest.join('/'); return `<section><h2>${esc(r.screen)}: ${(r.share * 100).toFixed(4)}% of pixels differ${r.notes.length ? ` (${esc(r.notes.join('; '))})` : ''}</h2><div class="pair">${cell(`${before}/${size}`, file)}${cell(`${after}/${size}`, file)}</div></section>`; }).join('\n')}`;
  writeFileSync(`${OUT}compare.html`, html);
  const marked = ordered.filter((r) => r.notes.some((n) => n.startsWith('frozen')));
  if (marked.length) console.log(`frozen with Motion Off:\n${marked.map((r) => `  ${r.screen}: ${r.notes.filter((n) => n.startsWith('frozen')).join('; ')}`).join('\n')}`);
  for (const r of ordered.slice(0, 20)) console.log(`${(r.share * 100).toFixed(4).padStart(9)}%  ${r.screen}${r.notes.length ? `  (${r.notes.join('; ')})` : ''}`);
  console.log(`${ordered.length} screens compared, ${ordered.filter((r) => r.share > 0 && !r.unstable).length} stable ones differ, ${ordered.filter((r) => r.unstable).length} not comparable (unstable in a take, or frozen in one only; ${ordered.filter((r) => r.share > 0 && r.unstable).length} of them differ), ${frozenBoth} frozen in both, ${frozenOne} frozen in one take only, ${oneSide.length} on one side only; written to e2e/report/shots/compare.html`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const at = args.indexOf('--only');
  const only = at >= 0 ? args.splice(at, 2)[1] : undefined;
  const rat = args.indexOf('--resume');
  const resume = rat >= 0 && args.splice(rat, 1).length === 1;
  const vat = args.indexOf('--verify');
  const verify = vat >= 0 && args.splice(vat, 1).length === 1;
  if (at >= 0 && (only === undefined || only === '' || only.startsWith('--'))) { console.error('--only needs a value: a part of a file name, or several joined by commas\nusage: npm run shots -- take <label> [--only <part of a file name>,...]'); process.exit(2); }
  const [command, one, two] = args;
  if (command === 'take' && one) await take(one, only, verify, resume);
  else if (command === 'compare' && one && two) await compare(one, two);
  else { console.error('usage: npm run shots -- take <label> [--only <part of a file name>,...] [--verify]\n       npm run shots -- take <label> --resume   (finishes an unfinished take)\n       npm run shots -- compare <before> <after>'); process.exit(2); }
}
