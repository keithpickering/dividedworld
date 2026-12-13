/**
 * One of the set's two dials (docs/plans/2026-11-27-season-two-cards-design.md, section 4.1): a slider by every way a reader can turn it, each by the same steps so the search
 * costs the same by any input. A drag round the knob turns it by the angle moved over the turns its range is; the wheel and the arrow keys move it by one step, Page Up and Page
 * Down by five, and Home and End go to the ends. The value shown to a screen reader is its place in a thousand, so a step reads as a whole number. The dial takes no input while `locked`.
 * Under the slider lies the knob's body, a rendered picture that never turns (docs/plans/2026-12-13-tune-it-out-renders-design.md, section 2):
 * the root names which frame of its strip to show, and the slider's own element turns only the pointer's paint.
 */
import { useEffect, useRef, type CSSProperties } from 'react';
import { knobDegrees, knobFrame, turnedBy } from './tuning.ts';

/** What an arrow turns a dial (tuning.ts's, the instance's `tuneItOut.step` by default); a page key turns it five. */
export { DIAL_STEP } from './tuning.ts';

/** The slider's range as a screen reader reads it: a thousand places, so the step (8) is whole. */
export const PLACES = 1000;

export interface DialProps {
  readonly label: string;
  /** From 0 to 1. */
  readonly value: number;
  /** What a step turns it, and how many turns the whole range is. */
  readonly step: number;
  readonly turns: number;
  readonly locked: boolean;
  /** What the dial is doing to the picture, in plain words ("Static heavy"), for a screen reader's value. */
  readonly text: string;
  /** The id of the words that say how to turn it (the set's, once for both dials). */
  readonly describedBy: string;
  /** Called with how far (a share of its range, signed) the reader turned it. */
  readonly onTurn: (by: number) => void;
  /** The knob's strip, where the set has one: how many flutes the knob has and how many pictures the strip holds across one. Without it the dial names no frame. */
  readonly strip?: { readonly flutes: number; readonly frames: number };
}

const angleAt = (el: HTMLElement, e: { clientX: number; clientY: number }): number => {
  const r = el.getBoundingClientRect();
  return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2));
};

export function Dial({ label, value, step, turns, locked, text, describedBy, onTurn, strip }: DialProps) {
  const knob = useRef<HTMLDivElement>(null);
  const from = useRef<number | null>(null);
  /* The latest of what a native handler reads, so it is made once. */
  const now = useRef({ onTurn, step, locked, value });
  now.current = { onTurn, step, locked, value };
  /* The wheel must be able to stop the page scrolling under it when it turns the dial, which a passive listener cannot. */
  useEffect(() => {
    const el = knob.current;
    if (!el) return;
    const wheel = (e: WheelEvent): void => {
      /* Only a wheel that turns the dial is stopped from scrolling the page: not one at the end of the range, nor once locked. */
      const way = Math.sign(e.deltaY);
      const { locked: shut, value: at, step: by, onTurn: turn } = now.current;
      if (shut || way === 0 || (way > 0 && at >= 1) || (way < 0 && at <= 0)) return;
      e.preventDefault();
      turn(way * by);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);
  const degrees = knobDegrees(value, turns);
  /* The body is a picture whose light holds still: the stylesheet shows the strip's frame for this angle, and only the pointer turns. */
  const frame = strip ? ({ '--dw-knob-frame': String(knobFrame(degrees, strip.flutes, strip.frames)) } as CSSProperties) : undefined;
  return (
    <div className="dw-tune-dial" style={frame}>
      <span className="dw-tune-body" aria-hidden="true" />
      <div
        ref={knob} className="dw-tune-knob" role="slider" tabIndex={0} aria-label={label} aria-describedby={describedBy}
        aria-valuemin={0} aria-valuemax={PLACES} aria-valuenow={Math.round(value * PLACES)} aria-valuetext={text} aria-orientation="horizontal"
        style={{ transform: `rotate(${degrees.toFixed(1)}deg)` }}
        onKeyDown={(e) => {
          /* Home and End take the dial to an end of its range. */
          const steps = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 5, PageDown: -5 }[e.key];
          const to = e.key === 'Home' ? -value : e.key === 'End' ? 1 - value : undefined;
          if (steps === undefined && to === undefined) return;
          e.preventDefault();
          if (!locked) onTurn(to ?? steps! * step);
        }}
        onPointerDown={(e) => {
          if (locked) return;
          e.currentTarget.setPointerCapture?.(e.pointerId);
          from.current = angleAt(e.currentTarget, e);
        }}
        onPointerMove={(e) => {
          if (from.current === null || locked) return;
          const at = angleAt(e.currentTarget, e);
          if (Number.isFinite(at)) { onTurn(turnedBy(from.current, at, turns)); from.current = at; }
        }}
        onPointerUp={() => { from.current = null; }}
        onPointerCancel={() => { from.current = null; }}
      />
      <span className="dw-tune-name" aria-hidden="true">{label}</span>
    </div>
  );
}
