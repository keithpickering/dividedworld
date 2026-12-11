import type { KeyboardEvent } from 'react';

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

/** What a typed count means for stepping: a whole number, or zero for what is not one. */
const whole = (typed: string): number => Math.floor(Number(typed)) || 0;
const clamp = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

/**
 * A count in one bordered group: a minus, a field that can be typed into, a plus. The value is the typed string, so a count can be cleared and typed again. A button at its bound is
 * `aria-disabled`, never `disabled`, so focus stays on it, and it does nothing; Arrow Up and Down in the field step it, and stop at the bounds. A count typed outside the bounds is left as
 * typed (the screen that holds it says what is wrong); a step brings it back inside. The three parts share the group's width (`1fr auto 1fr`, parts.css), so it is centered wherever it is
 * stretched. Each button is named for what it changes, and the group and the field for what is counted.
 */
export function Stepper({ value, onChange, min, max, label, fewer, more, describedBy }: StepperProps) {
  const now = whole(value);
  const step = (by: 1 | -1) => {
    const next = clamp(now + by, min, max);
    if (by === 1 ? now >= max : now <= min) return;
    onChange(String(next));
  };
  const key = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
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
