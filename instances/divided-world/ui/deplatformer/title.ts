/**
 * Deplatformer's title screen as a still picture (docs/plans/2027-01-01-deplatformer-plan.md, Task 7): the scene at the title's
 * pose, drawn once to a flat canvas with the name's lettering and the star over it, after which the renderer is let go, so that a
 * page of towers holds pictures and no context. Drawn again (a new size, theme or head), it is another scene, and `into` takes it.
 * The lettering is a drawing: the words are the cover's.
 */
import { browser, sceneOf, type SceneEnv, type SceneOptions } from './scene.ts';
import { canvas, type Pen } from './paint.ts';

export interface TitleOptions extends Omit<SceneOptions, 'unseen' | 'hands' | 'heard' | 'happened' | 'drawn' | 'lost' | 'stopped' | 'size'> {
  /** Whose post it is, under the name. */
  readonly by: string;
  /** The picture's size in CSS px: by default the host's. */
  readonly size?: { readonly width: number; readonly height: number };
  /** An avatar that did not come in time has come in now: draw it again. */
  readonly late?: () => void;
  /** Takes the title back while it waits (its post is gone): no context is made for it. */
  readonly signal?: AbortSignal;
  /** A canvas to draw into, instead of a new one. */
  readonly into?: HTMLCanvasElement;
}

/** An avatar is waited for this long, then the title is drawn with a plain head: one that never answers holds nothing up. */
const WAIT = 4000;
const NAME = 'DEPLATFORMER';
const LETTERS = ['#ff4b3e', '#ffb400', '#38c172', '#3d8bff'];
const INK = '#140a2c';

/** The game's own lettering, a block letter to a platform. */
export function lettering(x: Pen, word: string, cx: number, top: number, size: number): void {
  const step = size * 0.69;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.lineJoin = 'round';
  x.font = `900 ${size}px Impact,"Arial Black",Haettenschweiler,"DejaVu Sans",sans-serif`;
  [...word].forEach((l, i) => {
    if (l === ' ') return;
    const off = i - (word.length - 1) / 2;
    x.save();
    x.translate(cx + off * step, top + off * off * size * 0.011 + (i % 2 ? -1 : 1) * size * 0.045);
    x.rotate(off * 0.022 + (i % 2 ? 0.05 : -0.05));
    x.scale(Math.min(1.1, (step * 0.96) / x.measureText(l).width), 1.12);
    x.lineWidth = size * 0.2;
    x.strokeStyle = INK;
    for (let j = 8; j >= 0; j--) x.strokeText(l, 0, j * size * 0.016);
    x.lineWidth = size * 0.07;
    x.strokeStyle = '#fff';
    x.strokeText(l, 0, 0);
    const g = x.createLinearGradient(0, -size / 2, 0, size / 2);
    g.addColorStop(0, '#fff');
    g.addColorStop(0.35, LETTERS[i % 4]!);
    g.addColorStop(1, LETTERS[i % 4]!);
    x.fillStyle = g;
    x.fillText(l, 0, 0);
    x.restore();
  });
}

/** The name, and whose post it is. */
export function named(x: Pen, by: string, w: number, h: number): void {
  const size = Math.min(w / 8.6, 92), top = h * 0.2;
  lettering(x, NAME, w / 2, top, size);
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.lineJoin = 'round';
  x.font = `bold ${Math.max(11, size * 0.2)}px Verdana,"DejaVu Sans",sans-serif`;
  x.lineWidth = 4;
  x.strokeStyle = INK;
  x.fillStyle = '#fff';
  const line = `BASED ON THE POST BY ${by.toUpperCase()}`;
  x.strokeText(line, w / 2, top + size * 1.12, w - 24);
  x.fillText(line, w / 2, top + size * 1.12, w - 24);
}

/** A frame that does not come (the page is hidden, or covered by another window) is waited for this long. */
const NO_FRAME = 250;

/**
 * The page has painted since this was asked, or has had `NO_FRAME` to. The timer set in the frame runs after that frame is painted;
 * the other one stands in for a frame that never comes.
 */
const painted = (): Promise<void> => new Promise((done) => {
  window.setTimeout(done, NO_FRAME);
  requestAnimationFrame(() => { window.setTimeout(done); });
});

/**
 * One title is drawn at a time, so that a page of towers never holds more than the one context. Each is a long piece of work, so the
 * page is let paint and answer its reader before each: twenty in one go held it for 7 to 18 seconds with no graphics card (#3169).
 */
let queue: Promise<unknown> = Promise.resolve();

function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const done = queue.then(painted).then(job);
  /* One that throws is its caller's to hear of, and the next goes on. */
  queue = done.catch(() => {});
  return done;
}

const takenBack = (signal: AbortSignal | undefined): Promise<void> => new Promise((done) => {
  if (signal?.aborted) done();
  else signal?.addEventListener('abort', () => done(), { once: true });
});

/** Once the page is seen, or the title is taken back. */
async function shown(signal: AbortSignal | undefined): Promise<void> {
  if (!document.hidden) return;
  let look = () => {};
  const seen = new Promise<void>((done) => {
    look = () => { if (!document.hidden) done(); };
    document.addEventListener('visibilitychange', look);
  });
  await Promise.race([seen, takenBack(signal)]);
  document.removeEventListener('visibilitychange', look);
}

/** The avatars that came in time, each by its URL. Waited for before a turn is taken, so that a slow one delays its own title only. */
async function avatars(o: TitleOptions, env: SceneEnv): Promise<ReadonlyMap<string, CanvasImageSource | null>> {
  const got = new Map<string, CanvasImageSource | null>();
  const urls = [o.wearing.author, o.wearing.climber].filter((url): url is string => url !== null);
  const all = Promise.all([...new Set(urls)].map((url) => env.load(url).then((image) => { got.set(url, image); }))).then(() => true);
  let timer = 0;
  const inTime = await Promise.race([all, takenBack(o.signal).then(() => false), new Promise<boolean>((done) => { timer = window.setTimeout(() => done(false), WAIT); })]);
  window.clearTimeout(timer);
  if (!inTime) void all.then(() => { if (!o.signal?.aborted) o.late?.(); });
  return got;
}

/** The page was hidden when its turn came. */
const LATER = Symbol('later');

/**
 * The picture, or null where none can be made (no renderer, a context lost, a host with no size) or the title was taken back.
 * A hidden page is not one of those: it is waited for.
 */
export async function titleOf(o: TitleOptions, env: SceneEnv = browser): Promise<HTMLCanvasElement | null> {
  const got = await avatars(o, env);
  const held: SceneEnv = { ...env, load: (url) => Promise.resolve(got.get(url) ?? null) };
  for (;;) {
    await shown(o.signal);
    if (o.signal?.aborted) return null;
    const out = await inTurn(async () => (o.signal?.aborted ? null : document.hidden ? LATER : draw(o, held)));
    if (out !== LATER) return out;
  }
}

async function draw(o: TitleOptions, env: SceneEnv): Promise<HTMLCanvasElement | null | typeof LATER> {
  const size = o.size ?? { width: o.host.clientWidth, height: o.host.clientHeight };
  if (!size.width || !size.height) return null;
  let lost = false;
  const scene = sceneOf({ ...o, size, unseen: true, lost: () => { lost = true; } }, env);
  if (!scene) return null;
  try {
    await scene.ready;
    if (document.hidden) return LATER;
    const out = o.into ?? canvas(1, 1);
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    scene.title();
    if (lost) return null;
    out.width = Math.round(size.width * ratio);
    out.height = Math.round(size.height * ratio);
    const x = out.getContext('2d');
    if (!x) return null;
    /* In the same task as the draw, while the renderer's buffer still holds it. */
    x.drawImage(scene.canvas, 0, 0, out.width, out.height);
    x.scale(ratio, ratio);
    named(x, o.by, size.width, size.height);
    return out;
  } finally {
    scene.letGo();
  }
}
