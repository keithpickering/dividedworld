import type { KeyboardEvent } from 'react';
import { useCue } from './useCue.ts';

export interface StepperProps {
  /** The count as typed: it stays a string, so it can be cleared and typed again. */
  readonly value: string;
  readonly onChange: (next: string) => void;
  readonly min: number;
  readonly max: number;
  /** The group's name, and the field's: what is counted ("Whoops!"). */
  readonly label: string;
  /** The minus button's name ("One fewer Whoops!"). */
  readonly fewer: string;
  /** The plus button's name ("One more Whoops!"). */
  readonly more: string;
  /** The id of what describes the field ("3 in hand"), where the screen shows such a line beside the group. */
  readonly describedBy?: string;
}

/** What a typed count is: a whole number from 0 (a blank is 0), or null where it is anything else ("1.5", "abc", "-1"). One reading, for the stepper and the screens that hold its value. */
export function typedCount(typed: string): number | null {
  if (typed.trim() === '') return 0;
  const n = Number(typed);
  return Number.isInteger(n) && n >= 0 ? n : null;
}
/** What a screen says of a typed count that is not a whole number from 0: "For Whoops!, counts are whole numbers from 0; you typed 1.5." */
export const notWholeSentence = (what: string, typed: string): string => `For ${what}, counts are whole numbers from 0; you typed ${typed}.`;
/** Where a step starts from: the count as typed, or the nearest whole number to step from where it is not one. */
const whole = (typed: string): number => typedCount(typed) ?? (Math.floor(Number(typed)) || 0);
const clamp = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

/**
 * A count in one bordered group: a minus, a field that can be typed into, a plus. The value is the typed string, so a count can be cleared and typed again. A button at its bound is
 * `aria-disabled`, never `disabled`, so focus stays on it, and it does nothing; Arrow Up and Down in the field step it, and stop at the bounds. A count typed outside the bounds is left as
 * typed (the screen that holds it says what is wrong); a step brings it back inside. The three parts share the group's width (`1fr auto 1fr`, parts.css), so it is centered wherever it is
 * stretched. Each button is named for what it changes, and the group and the field for what is counted.
 */
export function Stepper({ value, onChange, min, max, label, fewer, more, describedBy }: StepperProps) {
  const now = whole(value);
  const play = useCue();
  const step = (by: 1 | -1) => {
    const next = clamp(now + by, min, max);
    if (by === 1 ? now >= max : now <= min) { play('dead'); return; }
    play('step', { step: next - min });
    onChange(String(next));
  };
  const key = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    /* A modified arrow is the browser's or the system's, and one in a composition is the input method's. */
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    step(e.key === 'ArrowUp' ? 1 : -1);
  };
  return (
    <div role="group" aria-label={label} className="kb-glass-stepper">
      <button type="button" className="kb-glass-stepper-button" aria-label={fewer} aria-disabled={now <= min || undefined} onClick={() => step(-1)}><span aria-hidden="true">−</span></button>
      <input
        type="text" inputMode="numeric" autoComplete="off" className="kb-glass-stepper-field" aria-label={label} aria-describedby={describedBy} value={value}
        onFocus={(e) => e.target.select()} onChange={(e) => onChange(e.target.value)} onKeyDown={key}
      />
      <button type="button" className="kb-glass-stepper-button" aria-label={more} aria-disabled={now >= max || undefined} onClick={() => step(1)}><span aria-hidden="true">+</span></button>
    </div>
  );
}
