/**
 * Whoops!'s drawn cursor (refinements design section 8; plan Task 8): a dripping sponge, or a felt-tip pen when the author writes
 * in ink, that follows a mouse over ink a stroke would take. It is drawn and not a CSS `cursor: url(...)` image because browsers
 * do not animate cursor images, so an image could not drip or squish; the cost is that it trails the system cursor by about a frame.
 *
 * One sponge, one pen and one drips canvas serve the whole page, fixed to the window, made the first time one is needed and removed
 * when no host has used them for IDLE_MS. The drips fall freely, so they are the one thing drawn in window coordinates.
 *
 * The cursor acts only for a mouse on a device that can hover and point finely: a touch or pen pointer, or a coarse device, never
 * shows it, because there is no system cursor there to replace. Everything drawn is aria-hidden and pointer-events: none, so it
 * is never a target and never read. Under reduced motion the sponge still shows, but it sheds no drips and does not squish.
 *
 * The Effect decides the mode on each pointer move and calls `over(host, event, mode, ink)`: the layer's ink color is the fourth
 * argument, read for 'pen' and for 'can'. The can is Graffiti's draw mode (graffiti/Compose.tsx): a rendered spray can (graffiti/can-sheet.ts), its pose the sheet's
 * cell for where the pointer is in the post, in the color of the can held, its nozzle at the pointer, with a puff of spray of that color while pressed (none under reduced motion). The sponge is pre-rendered (below); its drips are the bench's (docs/research/2026-11-06-whoops-bench/01-bench.html);
 * the pen is drawn in the sponge's style, with its tip at the pointer.
 */
import { motionReduced } from '../../../../engine/ui/appearance.ts';
import canOver from '../graffiti/can-over.webp?url';
import canPaint from '../graffiti/can-paint.webp?url';
import { CAN_SHEET } from '../graffiti/can-sheet.ts';
import spongeSheet from './sponge-sheet.webp?url';

export type CursorMode = 'sponge' | 'pen' | 'can' | null;
/** The part of a pointer event the cursor reads, so a test needs no PointerEvent. */
export type CursorPointer = Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType'>;

/** How long the drawn elements outlive the last host that used them. */
export const IDLE_MS = 4000;
const FINE = '(hover: hover) and (pointer: fine)';
/** Drops a second at a rate of 1, the design's "about 1.8 at rest" being 2 x 0.9. */
const DRIPS = 2;
const GRAVITY = 900;
const LIFE = 0.9;
/** The sponge's and the pen's offsets from the pointer to the SVG's own corner: the sponge's middle, the pen's tip. */
const SPONGE_AT = { x: 30, y: 22.5 };
const PEN_AT = { x: 6, y: 42 };
/** The can is one cell of its sheet (graffiti/can-sheet.ts) shown at CAN_SHEET.cell px, its nozzle's tip at the pointer. */
const CAN_AT = { x: CAN_SHEET.tip.x * CAN_SHEET.cell, y: CAN_SHEET.tip.y * CAN_SHEET.cell };
/** Puffs a second while pressed, how long one lives (seconds), and how far and how fast it drifts. */
const PUFFS = 46;
const PUFF_LIFE = 0.4;

/*
 * The sponge is pre-rendered in 3D, Super Nintendo style (docs/research/2026-11-30-sponge-renders/, made by its sponge.py): a sheet
 * of 5 by 5 frames of 64 by 48, row = the pointer's height in the post, column = its width, each the sponge tilted to point at the
 * post's middle, its foam to the reader and its green pad to the post. The frame shown is the nearest cell to where the pointer is in
 * the post's visible part, so it snaps between poses as a pre-rendered sprite does. Its hot spot is the sponge's middle.
 */
const SHEET_N = 5;
const SPONGE_SVG = `<svg viewBox="0 0 64 48" aria-hidden="true" data-kb-cursor="sponge" hidden>
  <g class="kb-whoops-squish"><svg width="64" height="48" viewBox="0 0 64 48" overflow="hidden">
    <image data-kb-sponge-sheet href="${spongeSheet}" x="${-2 * 64}" y="${-2 * 48}" width="${64 * SHEET_N}" height="${48 * SHEET_N}" preserveAspectRatio="none"/>
  </svg></g>
</svg>`;

/**
 * The sheet loaded ahead of the first hover, held for the page's life so it stays in the image cache: fetched on first need, the
 * sponge would show empty for a moment the first time a reader scrubs. Only where the drawn cursor can show (a fine pointer).
 */
let warmed: HTMLImageElement[] | null = null;
function warm(): void {
  if (warmed || typeof Image === 'undefined' || !(window.matchMedia?.(FINE).matches ?? false)) return;
  warmed = [spongeSheet, canPaint, canOver].map((src) => {
    const img = new Image();
    img.decoding = 'async';
    img.src = src;
    return img;
  });
}

/** The sheet's cell for a pointer at (cx, cy) over `el`: its share of the post's width, and of the post's height on screen. */
export function poseOf(el: HTMLElement, cx: number, cy: number): number {
  const r = el.getBoundingClientRect();
  const top = Math.max(r.top, 0), bottom = Math.min(r.bottom, innerHeight);
  const u = r.width > 0 ? (cx - r.left) / r.width : 0.5;
  const v = bottom > top ? (cy - top) / (bottom - top) : 0.5;
  const at = (s: number) => Math.round(Math.min(1, Math.max(0, s)) * (SHEET_N - 1));
  return at(v) * SHEET_N + at(u);
}

/** A felt-tip drawn upright with its tip at (6, 42), then tilted about the tip: ink-colored barrel and cap, a pale grip, a blunt nib, the sponge's outline. */
const PEN_SVG = `<svg viewBox="0 0 48 48" aria-hidden="true" data-kb-cursor="pen" data-kb-tip-x="${PEN_AT.x}" data-kb-tip-y="${PEN_AT.y}" hidden>
  <g transform="rotate(40 6 42)">
    <path d="M3.4 34 L8.6 34 L7.2 42 L4.8 42 Z" fill="var(--kb-pen-ink, #000)" stroke="#2b2b2b" stroke-width=".9" stroke-linejoin="round"/>
    <rect x="2" y="16" width="8" height="18" rx="1.6" fill="#f3efe4" stroke="#2b2b2b" stroke-width=".9"/>
    <rect x="2" y="9" width="8" height="7" rx="1.6" fill="var(--kb-pen-ink, #000)" stroke="#2b2b2b" stroke-width=".9"/>
    <rect x="3.6" y="18" width="1.8" height="14" rx=".9" fill="#fff" opacity=".6"/>
    <rect x="2" y="21" width="8" height="2" fill="var(--kb-pen-ink, #000)" opacity=".85"/>
  </g>
</svg>`;

/**
 * The can: one element of two layers (graffiti.css, `.kb-graffiti-canart`), the color the cursor is given (`--kb-can-color`) cut by the sheet's paint
 * mask and the sheet's shading over it, at the cell `--kb-can-pos` names. The sheet's cell is the pose, so the can leans as the pointer crosses the post.
 */
const CAN_HTML = `<div aria-hidden="true" class="kb-graffiti-canart" data-kb-cursor="can" data-kb-tip-x="${CAN_AT.x}" data-kb-tip-y="${CAN_AT.y}" hidden></div>`;

type Drop = { x: number; y: number; vx: number; vy: number; r: number; born: number };
type Puff = { x: number; y: number; vx: number; vy: number; r: number; born: number };

let spongeEl: SVGSVGElement | null = null;
/** The sheet's cell the sponge shows, so a move inside one cell writes nothing. */
let spongeCell = -1;
let penEl: SVGSVGElement | null = null;
let canEl: HTMLElement | null = null;
/** The sheet's cell the can shows, so a move inside one cell writes nothing. */
let canCell = -1;
let canvas: HTMLCanvasElement | null = null;
let drawing: CanvasRenderingContext2D | null = null;
let sprite: HTMLCanvasElement | null = null;
let ratio = 1;
let frame = 0;
let idle: ReturnType<typeof setTimeout> | undefined;

let host: HTMLElement | null = null;
let hostCursor = '';
let mode: CursorMode = null;
let pressed = false;
let x = 0, y = 0, speed = 0, lastMove = 0;
let acc = 0, lastTick: number | null = null;
let drops: Drop[] = [];
let puffs: Puff[] = [];
let puffColor = '#000';
let puffAcc = 0;
/** The generator the effect last handed `over`, which places the drops and puffs a frame sheds: this module draws from nothing else. */
let draw: () => number = () => 0.5;

/** Whether the drawn cursor would show for this pointer: a mouse on a fine pointer. An Effect asks it too, so its sounds agree with the cursor. */
export const canShow = (e: CursorPointer) => e.pointerType === 'mouse' && (window.matchMedia?.(FINE).matches ?? false);

function make<E extends Element>(markup: string): E {
  const box = document.createElement('div');
  box.innerHTML = markup;
  const el = box.firstElementChild as E & HTMLElement;
  el.classList.add('kb-whoops-cursor');
  el.style.pointerEvents = 'none';
  document.body.append(el);
  return el;
}

function sizeCanvas(): void {
  if (!canvas) return;
  ratio = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.ceil(innerWidth * ratio), h = Math.ceil(innerHeight * ratio);
  // Assigning a canvas's size clears it, so it is assigned only when it changed: the window may be zoomed or moved to another screen between frames.
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
}

/** The bench's drop: a teardrop with a gloss, drawn once. */
function dropSprite(): HTMLCanvasElement | null {
  const c = document.createElement('canvas');
  c.width = 24; c.height = 36;
  const g = c.getContext('2d');
  if (!g) return null;
  g.beginPath();
  g.moveTo(12, 2); g.bezierCurveTo(14, 10, 21, 16, 21, 24); g.arc(12, 24, 9, 0, Math.PI); g.bezierCurveTo(3, 16, 10, 10, 12, 2); g.closePath();
  const grd = g.createLinearGradient(4, 8, 20, 34);
  grd.addColorStop(0, 'rgba(200,222,245,0.385)'); grd.addColorStop(1, 'rgba(150,167,184,0.7)');
  g.fillStyle = grd; g.fill();
  g.strokeStyle = 'rgba(30,55,85,0.5)'; g.lineWidth = 1.2; g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.9)'; g.beginPath(); g.ellipse(8.6, 21, 2.2, 3.4, -0.4, 0, Math.PI * 2); g.fill();
  return c;
}

/** The three elements, made on first need. */
function ensure(): void {
  clearTimeout(idle);
  idle = undefined;
  spongeEl ??= make<SVGSVGElement>(SPONGE_SVG);
  penEl ??= make<SVGSVGElement>(PEN_SVG);
  canEl ??= make<HTMLElement>(CAN_HTML);
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.dataset.kbCursor = 'drips';
    canvas.className = 'kb-whoops-drips';
    canvas.style.pointerEvents = 'none';
    document.body.append(canvas);
    drawing = canvas.getContext('2d');
    sprite = dropSprite();
    sizeCanvas();
    addEventListener('resize', sizeCanvas);
  }
}

function dispose(): void {
  spongeEl?.remove(); penEl?.remove(); canEl?.remove(); canvas?.remove();
  spongeEl = penEl = canEl = null; canvas = null; drawing = null; sprite = null; spongeCell = -1; canCell = -1;
  removeEventListener('resize', sizeCanvas);
  cancelAnimationFrame(frame);
  frame = 0;
  drops = [];
  puffs = [];
  lastTick = null;
}

function release(): void {
  if (host) host.style.cursor = hostCursor;
  host = null;
  mode = null;
  pressed = false;
  if (spongeEl) { spongeEl.toggleAttribute('hidden', true); spongeEl.classList.remove('kb-whoops-pressing'); }
  penEl?.toggleAttribute('hidden', true);
  canEl?.toggleAttribute('hidden', true);
  if (!idle && canvas) idle = setTimeout(() => { idle = undefined; if (!host) dispose(); }, IDLE_MS);
}

/** Frames run only while a cursor is shown or a drop is falling; `over` starts them again. */
function loop(t: number): void {
  frame = 0;
  try { cursor.tick(t); } catch (err) { console.error(err); }
  if (host || drops.length || puffs.length) frame = requestAnimationFrame(loop);
  else lastTick = null;
}

/** One frame: sheds, moves and draws the drops. Exposed so a test can step time. */
function tick(now: number): void {
  const dt = lastTick === null ? 0 : Math.min(0.05, Math.max(0, (now - lastTick) / 1000));
  lastTick = now;
  if (host && !host.isConnected) release();
  if (mode === 'sponge' && !motionReduced()) {
    acc += dt * DRIPS * (0.9 + speed / 260 + (pressed ? 1.4 : 0));
    while (acc > 1) {
      acc -= 1;
      drops.push({ x: x + (draw() - 0.5) * 36, y: y + 12 + draw() * 4, vx: (draw() - 0.5) * 10, vy: 20 + draw() * 40, r: 2 + draw() * 1.6, born: now });
    }
  }
  if (mode === 'can' && pressed && !motionReduced()) {
    puffAcc += dt * PUFFS;
    while (puffAcc > 1) {
      puffAcc -= 1;
      const a = draw() * Math.PI * 2, v = 30 + draw() * 70;
      puffs.push({ x: x + Math.cos(a) * 2, y: y + Math.sin(a) * 2, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 1 + draw() * 1.8, born: now });
    }
  }
  speed *= Math.exp(-dt * 6);
  drops = drops.filter((d) => (now - d.born) / 1000 < LIFE);
  for (const d of drops) { d.vy += GRAVITY * dt; d.x += d.vx * dt; d.y += d.vy * dt; }
  puffs = puffs.filter((q) => (now - q.born) / 1000 < PUFF_LIFE);
  for (const q of puffs) { q.x += q.vx * dt; q.y += q.vy * dt; }
  if (!drawing || !canvas) return;
  sizeCanvas();
  drawing.setTransform(1, 0, 0, 1, 0, 0);
  drawing.clearRect(0, 0, canvas.width, canvas.height);
  drawing.setTransform(ratio, 0, 0, ratio, 0, 0);
  if (puffs.length > 0) {
    drawing.fillStyle = puffColor;
    for (const q of puffs) {
      drawing.globalAlpha = 0.55 * (1 - (now - q.born) / 1000 / PUFF_LIFE);
      drawing.beginPath();
      drawing.arc(q.x, q.y, q.r, 0, Math.PI * 2);
      drawing.fill();
    }
    drawing.globalAlpha = 1;
  }
  if (!sprite) return;
  for (const d of drops) {
    const k = ((now - d.born) / 1000) / LIFE, stretch = 1 + Math.min(0.8, d.vy / GRAVITY);
    drawing.globalAlpha = 1 - Math.max(0, (k - 0.6) / 0.4);
    drawing.drawImage(sprite, d.x - d.r, d.y - d.r * 2 * stretch, d.r * 2, d.r * 3 * stretch);
  }
  drawing.globalAlpha = 1;
}

function over(el: HTMLElement, e: CursorPointer, want: CursorMode, ink: string | undefined, random: () => number): void {
  if (!want || !canShow(e)) { if (host === el) release(); return; }
  ensure();
  if (host !== el) {
    if (host) host.style.cursor = hostCursor;
    host = el;
    hostCursor = el.style.cursor;
  }
  el.style.cursor = 'none';
  const now = performance.now();
  const d = Math.hypot(e.clientX - x, e.clientY - y), dt = Math.max(1, now - lastMove) / 1000;
  speed = Math.min(2000, speed * 0.7 + (d / dt) * 0.3);
  x = e.clientX; y = e.clientY; lastMove = now;
  mode = want;
  draw = random;
  const [show, at] = want === 'pen' ? [penEl!, PEN_AT] : want === 'can' ? [canEl!, CAN_AT] : [spongeEl!, SPONGE_AT];
  if (want === 'sponge') {
    const cell = poseOf(el, x, y);
    if (cell !== spongeCell) {
      spongeCell = cell;
      const img = spongeEl!.querySelector('[data-kb-sponge-sheet]');
      img?.setAttribute('x', String(-(cell % SHEET_N) * 64));
      img?.setAttribute('y', String(-Math.floor(cell / SHEET_N) * 48));
    }
  }
  if (want === 'can') {
    const cell = poseOf(el, x, y);
    if (cell !== canCell) {
      canCell = cell;
      const share = (n: number) => `${(n / (CAN_SHEET.n - 1)) * 100}%`;
      canEl!.style.setProperty('--kb-can-pos', `${share(cell % CAN_SHEET.n)} ${share(Math.floor(cell / CAN_SHEET.n))}`);
    }
  }
  for (const el of [spongeEl!, penEl!, canEl!]) if (el !== show) el.toggleAttribute('hidden', true);
  show.toggleAttribute('hidden', false);
  if (want === 'pen' && ink) penEl!.style.setProperty('--kb-pen-ink', ink);
  if (want === 'can' && ink) { canEl!.style.setProperty('--kb-can-color', ink); puffColor = ink; }
  show.style.transform = `translate(${x - at.x}px, ${y - at.y}px)`;
  if (!frame) frame = requestAnimationFrame(loop);
}

function press(down: boolean): void {
  pressed = down;
  spongeEl?.classList.toggle('kb-whoops-pressing', down && mode !== 'can' && !motionReduced());
}

/** The pointer left the host, or the host went: its own cursor comes back. Another host's hold is left alone. */
function leave(el: HTMLElement): void {
  if (host === el) release();
}

export const cursor = {
  over,
  press,
  leave,
  tick,
  /** Loads the sponge's sheet ahead of the first hover; a Whoops! effect calls it when it mounts. Once a page. */
  warm,
  /** How many drops are falling now. */
  drips: () => drops.length,
  /** How many puffs of spray are in the air now. */
  puffs: () => puffs.length,
};
