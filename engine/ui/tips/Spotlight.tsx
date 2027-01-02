/**
 * The spotlight (docs/plans/2026-11-02-onboarding-design.md, section 10; boards docs/research/2026-11-02-onboarding/03-spotlight.html and
 * 04-phone.html): a fixed layer over the whole page, the board and the HUD, dimmed and blurred, with an even-odd cut-out round the tip's
 * target that stays sharp, and a ring round it. Gabe's panel is a dialog named by its title: focus starts on Got it, Tab stays inside, and
 * Escape is Skip all tips (the board's modal layer, modal.tsx, holds all three and makes the page behind inert and returns focus to
 * where it was). The cut-out follows its target on scroll, resize, when the target itself resizes, and when the layer holding it is placed or comes to rest.
 *
 * It fades in; under reduced motion it appears, and a cut-out that moves between steps jumps (nothing here eases the cut-out at all).
 * It sounds as a pane of the glass (issue #3071): `pane.open` as it appears and `pane.close` as it goes (`useDialogCues`), and `tab.minor`, at the step's place,
 * as it moves to its next step in place. Its buttons make no click of their own, since each causes one of these.
 *
 * At the glass's phone width the panel docks as a sheet above the HUD; wider, it sits beside the cut-out with a pointer. Beside a HUD at
 * the side (side.ts) it keeps right of the rail: about a target in the HUD it stands beside it, its pointer to the left; about any other,
 * above or below it. This is the
 * instance persona's voice and says only what is true, which is the instance's to keep (`InstanceUi.onboarding`).
 */
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { useKayfaIfAny } from '../context.tsx';
import { GlassButton } from '../glass/Button.tsx';
import { FIELD_PLACED } from '../glass/field.ts';
import { LAYER_RESTED } from '../glass/layer.tsx';
import { bezier, useFeel } from '../glass/motion.ts';
import { Pane } from '../glass/Pane.tsx';
import { useCue, useWarmCues } from '../glass/useCue.ts';
import { useDialogCues } from '../glass/useDialogCues.ts';
import { useModalLayer } from '../modal.tsx';
import type { TipStep } from './store.ts';
import './tips.css';

export interface SpotlightProps {
  /** The tip's key: a new one replaces the words in place, so they are read afresh. */
  readonly tipKey: string;
  readonly title: string;
  readonly line: string;
  readonly step?: TipStep | undefined;
  readonly target: HTMLElement;
  readonly persona: { readonly name: string; readonly picture: string | undefined };
  /** A button before Got it: it runs `run` (inside the click) and then sees the tip. */
  readonly action?: { readonly label: string; readonly run: () => void } | undefined;
  readonly onGotIt: () => void;
  readonly onSkip: () => void;
}

/** The air round the target inside the ring, in px. */
const PAD = 6;
/** The gap between the ring and the panel, in px. */
const GAP = 26;
/** The panel's width on a wide screen, in px (it is narrower where the window is). */
const WIDE = 580;
const EDGE = 8;
/** The panel's border, in px: the arrow starts this far inside the panel's edge. It is the pane's `--kb-border` (`--kb-glass-line-edge`, 1px, set in tips.css) and is written twice, here and there; e2e/onboarding-polish.spec.ts reads the gap, so a change in one goes red. */
const BORDER = 1;

/** `rail` is the right edge of a HUD at the side, or 0; `inRail` says the target is in it. */
interface Frame { readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly vw: number; readonly vh: number; readonly rail: number; readonly inRail: boolean }

/** The gap between a rail and a panel beside it, in px; the pointer lies in it (tips.css). */
const BESIDE = 16;
/** How far the pointer keeps from a panel's corner, in px. */
const CORNER = 28;

/**
 * The box a target occupies. A target with no box of its own (`display: contents`, which the phone's HUD gives the character plate so its parts
 * lay out in the bar's grid) is the union of its descendants' boxes: measured as it is it is a zero box at the window's corner, and the ring
 * and the cut-out are drawn there, a stray square, instead of round the plate.
 */
function boxOf(target: HTMLElement): { readonly left: number; readonly top: number; readonly width: number; readonly height: number } {
  const own = target.getBoundingClientRect();
  if (own.width > 0 || own.height > 0) return own;
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const el of target.querySelectorAll('*')) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    /* A hidden copy (the HUD's measuring probes) takes a box but is not part of what the player sees. */
    if (getComputedStyle(el).visibility === 'hidden') continue;
    left = Math.min(left, r.left);
    top = Math.min(top, r.top);
    right = Math.max(right, r.right);
    bottom = Math.max(bottom, r.bottom);
  }
  return right >= left ? { left, top, width: right - left, height: bottom - top } : own;
}

/** The cut-out in whole pixels, clipped to the screen: each edge is clamped, and the size is what is left between them. */
function measure(target: HTMLElement): Frame {
  const r = boxOf(target);
  const vw = Math.round(document.documentElement.clientWidth || window.innerWidth);
  const vh = Math.round(window.innerHeight);
  const x0 = Math.round(Math.max(0, r.left - PAD));
  const y0 = Math.round(Math.max(0, r.top - PAD));
  const x1 = Math.round(Math.min(vw, r.left + r.width + PAD));
  const y1 = Math.round(Math.min(vh, r.top + r.height + PAD));
  const hud = document.documentElement.getAttribute('data-kb-hud') === 'side' ? document.querySelector('.kb-hud') : null;
  const rail = Math.round(hud?.getBoundingClientRect().right ?? 0);
  return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0), vw, vh, rail, inRail: hud?.contains(target) ?? false };
}

const sameFrame = (a: Frame, b: Frame) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h && a.vw === b.vw && a.vh === b.vh && a.rail === b.rail && a.inRail === b.inRail;

export function Spotlight({ tipKey, title, line, step, target, persona, action, onGotIt, onSkip }: SpotlightProps) {
  const heading = useId();
  const said = useId();
  /* The fade takes the feel's time and ease, so the Motion setting moves it; under Off it is not there. */
  const feel = useFeel(useKayfaIfAny()?.ui.glass.motion);
  const reduced = feel === null;
  const { overlay, box, closeButton } = useModalLayer({ onClose: onSkip });
  const gotIt = useRef<HTMLButtonElement>(null);
  const words = useRef<HTMLDivElement>(null);
  const [frame, setFrame] = useState<Frame>(() => measure(target));
  const [panelHeight, setPanelHeight] = useState(0);

  /* Follow the target: on scroll anywhere (capture sees a scrolling box too), on resize, when it changes size, and when the overlay holding
     it places itself again (a sheet that grows moves what it holds, which none of the others hears) or comes to rest: the React menu grows out of its button as this
     opens, and the grid measured on the way is smaller than it ends (issue #2691). One read a frame, and no render when the whole-pixel rectangle is the same. */
  useLayoutEffect(() => {
    target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    const apply = () => { const next = measure(target); setFrame((was) => (sameFrame(was, next) ? was : next)); };
    apply();
    let queued = 0;
    const follow = () => {
      if (queued) return;
      queued = requestAnimationFrame(() => { queued = 0; apply(); });
    };
    window.addEventListener('scroll', follow, { capture: true, passive: true });
    window.addEventListener('resize', follow);
    window.addEventListener(FIELD_PLACED, follow);
    window.addEventListener(LAYER_RESTED, follow);
    const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(follow) : null;
    watch?.observe(target);
    /* A rail widens with the text's size, which moves the panel though the target kept its own size. */
    const hud = document.querySelector('.kb-hud');
    if (hud) watch?.observe(hud);
    return () => {
      if (queued) cancelAnimationFrame(queued);
      window.removeEventListener('scroll', follow, { capture: true });
      window.removeEventListener('resize', follow);
      window.removeEventListener(FIELD_PLACED, follow);
      window.removeEventListener(LAYER_RESTED, follow);
      watch?.disconnect();
    };
  }, [target]);

  /* The panel's own height, which the words change from step to step: where it fits depends on it. */
  useLayoutEffect(() => {
    const h = Math.round(box.current?.getBoundingClientRect().height ?? 0);
    setPanelHeight((was) => (was === h ? was : h));
  });

  /* Where the words need more than the room over the HUD (a phone at large text) they scroll, and a keyboard scrolls them from a tab stop. What they hold is watched too: it can grow while the words' own box, already as tall as it may be, does not. */
  useLayoutEffect(() => {
    const el = words.current;
    if (!el) return;
    const stop = () => {
      const scrolls = el.scrollHeight > el.clientHeight;
      /* A stop needs a name: the tip's title. With nothing to scroll it is no stop and no group. */
      for (const [name, value] of [['tabindex', '0'], ['role', 'group'], ['aria-labelledby', heading]] as const) { if (scrolls) el.setAttribute(name, value); else el.removeAttribute(name); }
    };
    stop();
    if (typeof ResizeObserver !== 'function') return;
    const watch = new ResizeObserver(stop);
    watch.observe(el);
    for (const child of el.children) watch.observe(child);
    return () => watch.disconnect();
  }, [tipKey, heading]);

  /* A step swap replaces the words and the buttons (keyed below) so a screen reader reads them afresh; focus goes to the new Got it. */
  useLayoutEffect(() => { gotIt.current?.focus(); }, [tipKey]);

  const cue = useCue();
  useWarmCues(['pane.close', 'tab.minor']);
  /* The spotlight goes in one render, with no exit to play: its unmount is its close. */
  useDialogCues(true, 'pane');
  const sounded = useRef(tipKey);
  const stepAt = (step?.n ?? 1) - 1;
  useEffect(() => {
    if (sounded.current === tipKey) return;
    sounded.current = tipKey;
    cue('tab.minor', { step: stepAt });
  }, [tipKey, stepAt, cue]);

  const { x, y, w, h, vw, vh, rail, inRail } = frame;
  const centre = x + w / 2;
  const middle = y + h / 2;
  /* The side with room: the one the panel fits on (the lower half's target prefers above, the upper half's below), else the roomier. */
  const roomBelow = vh - (y + h + GAP) - EDGE;
  const roomAbove = y - GAP - EDGE;
  const preferBelow = middle < vh / 2;
  const below = roomBelow >= panelHeight && roomAbove >= panelHeight ? preferBelow : roomBelow >= panelHeight ? true : roomAbove >= panelHeight ? false : roomBelow >= roomAbove;
  /* Beside a rail: the room starts past it, and a target in it has the panel at its side rather than over or under it. */
  const start = rail > 0 ? rail + EDGE : EDGE;
  const width = Math.min(WIDE, vw - (inRail ? rail + BESIDE : start) - EDGE);
  const left = inRail ? rail + BESIDE : Math.min(Math.max(centre - width / 2, start), Math.max(start, vw - width - EDGE));
  const wanted = inRail ? middle - panelHeight / 2 : below ? y + h + GAP : y - GAP - panelHeight;
  const top = Math.min(Math.max(wanted, EDGE), Math.max(EDGE, vh - panelHeight - EDGE));
  const side = inRail ? 'right' : below ? 'below' : 'above';
  /* The tip's foot is at `top + panelHeight` (above its target), its head at `top` (below it) or its left edge at `left` (beside it); the arrow starts one border inside that edge. */
  const arrow = inRail
    ? { left: left + BORDER, top: Math.min(Math.max(middle, top + CORNER), top + panelHeight - CORNER) }
    : { left: centre, top: below ? top + BORDER : top + panelHeight - BORDER };
  const place: Record<string, string> = {
    '--kb-tip-left': `${left}px`,
    '--kb-tip-width': `${width}px`,
    '--kb-tip-arrow': `${Math.min(Math.max(centre - left, CORNER), width - CORNER)}px`,
    '--kb-tip-top': `${top}px`,
  };
  const label = step ? `${step.n} of ${step.of}` : null;

  return createPortal(
    <motion.div
      ref={overlay}
      className="kb-tips"
      data-kb-tips-place={side}
      /* The fade as chosen, kept for e2e, where the inline opacity is gone once Motion finishes. The unit tests read the motion itself, from the props below (tour.test.tsx mocks motion.div), not this marker. */
      data-kb-fade={reduced ? 'none' : 'in'}
      initial={reduced ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: feel ? feel.enter / 1000 : 0, ease: bezier(feel?.ease ?? 'cubic-bezier(0.22, 1, 0.36, 1)') }}
    >
      <div className="kb-tips-dim kb-glass-scrim" aria-hidden="true" style={{ clipPath: `path(evenodd, 'M0 0H${vw}V${vh}H0Z M${x} ${y}H${x + w}V${y + h}H${x}Z')` }} />
      <div className="kb-tips-ring" aria-hidden="true" style={{ left: x, top: y, width: w, height: h }} />
      {/* A solid Pane over the scrim over a page that can be white, so it is never see-through; its buttons stand on that face (data-kb-over), not on the air. */}
      <Pane ref={box} solid cut="dialog" data-kb-over="" className="kb-tips-panel" role="dialog" aria-modal="true" aria-labelledby={heading} aria-describedby={said} tabIndex={-1} style={place}>
        <div key={tipKey} className="kb-tips-body">
          <div ref={words} className="kb-tips-words">
            <div className="kb-tips-who">
              <span className="kb-tips-ava" aria-hidden="true">
                {persona.picture !== undefined ? <img src={persona.picture} alt="" /> : <span className="kb-tips-ava-none kb-glass-display-face">{persona.name.slice(0, 1)}</span>}
              </span>
              <div>
                <h2 id={heading} className="kb-tips-title kb-glass-display">{title}</h2>
                <span className="kb-tips-kicker">{persona.name}</span>
              </div>
            </div>
            <p id={said} className="kb-tips-line">{line}</p>
          </div>
          <div className="kb-tips-acts">
            {step && (
              <span className="kb-tips-step">
                <span>{label}</span>
                <span className="kb-tips-pips" aria-hidden="true">{Array.from({ length: step.of }, (_, i) => <i key={i} data-on={i < step.n || undefined} />)}</span>
              </span>
            )}
            {/* The close button's place is Skip all tips: the layer starts focus on the first control that is not it, which is Got it. */}
            <GlassButton ref={closeButton} cue={null} onClick={onSkip}>Skip all tips</GlassButton>
            {action && <GlassButton cue={null} onClick={() => {
              /* Seen first: the action may change the state that withdrew the tip, and the tip is seen whatever it does. Both run inside the click. */
              onGotIt();
              try { action.run(); } catch (error) { console.error('A tip action failed', error); }
            }}>{action.label}</GlassButton>}
            <GlassButton ref={gotIt} kind="primary" cue={null} onClick={onGotIt}>Got it</GlassButton>
          </div>
        </div>
      </Pane>
      <div className="kb-tips-arrow" aria-hidden="true" style={arrow} />
    </motion.div>,
    document.body,
  );
}
