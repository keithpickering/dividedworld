/**
 * Choice (the glass screens plan, Task 1): one of a few, drawn as tabs. A `fieldset` (`role="radiogroup"`) of native radios, each drawn as a tab's face (`.kb-glass-tab`, tabs.css) beside its
 * input; the chosen one is the current tab's drawing. The radios are the browser's own, so the keys are theirs (the arrows move the choice and call `onChange`, and the group
 * is one tab stop) and so is every announcement. The legend names the group and is drawn over it, as the screens' other group headings are (`hideLegend` keeps it visually hidden, for a screen that names the group elsewhere). `role` is `radiogroup` unless the screen's group is a plain `group`. `children` are drawn inside the fieldset, after the options. An option's `hint` is its description, drawn under its face.
 */
import { useId, type ReactNode } from 'react';
import { useCue } from './useCue.ts';
import './tabs.css';

export interface ChoiceOption {
  readonly value: string;
  readonly label: string;
  /** A line under the face that says more about the option; it is the radio's description. */
  readonly hint?: string;
  /** Not choosable (a mode a one-mode theme does not hold): the radio is disabled and its face dims; a disabled option that is the chosen one keeps its full strength. */
  readonly disabled?: boolean;
}

export interface ChoiceProps {
  /** The group's accessible name (its legend). */
  readonly label: string;
  readonly options: readonly ChoiceOption[];
  readonly value: string | null;
  readonly onChange: (value: string) => void;
  /** `across` (default) is a row; `down` a column with the bar on each face's left edge. */
  readonly direction?: 'across' | 'down';
  readonly className?: string;
  /** Draw the label in the legend as a heading of this level (the screens whose row labels are headings). Without it the legend holds the plain label. */
  readonly legendLevel?: 2 | 3 | 4 | 5 | 6;
  /** The fieldset's role: `radiogroup` (default), or `group` where the screen's group of radios is a plain group on main and a role change would be a defect (the play form's "How to play it", the "Who" of an Only-when). */
  readonly role?: 'radiogroup' | 'group';
  /** Keep the legend visually hidden (it still names the group), where the screen names the group elsewhere. */
  readonly hideLegend?: boolean;
  /** Drawn inside the fieldset, after the options. */
  readonly children?: ReactNode;
}

export function Choice({ label, options, value, onChange, direction = 'across', className, hideLegend = false, legendLevel, role = 'radiogroup', children }: ChoiceProps) {
  const name = useId();
  const play = useCue();
  const Heading = legendLevel === undefined ? null : (`h${legendLevel}` as const);
  return (
    <fieldset role={role} className={`kb-glass-choice${className ? ` ${className}` : ''}`} data-kb-direction={direction}>
      <legend className={`kb-glass-choice-legend${hideLegend ? ' kb-visually-hidden' : ''}`}>{Heading === null ? label : <Heading>{label}</Heading>}</legend>
      <div className="kb-tabs" data-kb-direction={direction}>
        {options.map((o, i) => {
          const chosen = o.value === value;
          const hint = o.hint === undefined ? undefined : `${name}-hint-${i}`;
          return (
            <div key={o.value} className="kb-glass-choice-option">
              <label>
                <input type="radio" name={name} value={o.value} checked={chosen} disabled={o.disabled} aria-describedby={hint} onChange={() => { play('step', { step: i }); onChange(o.value); }} />
                <span className={`kb-glass-tab${o.disabled ? '' : ' kb-glass-lit'} kb-glass-skew`}>
                  <span className="kb-glass-upright"><span className="kb-glass-label">{o.label}</span></span>
                  {chosen ? <span className="kb-glass-tab-bar" aria-hidden="true" /> : null}
                </span>
              </label>
              {hint !== undefined ? <span id={hint} className="kb-glass-choice-hint">{o.hint}</span> : null}
            </div>
          );
        })}
      </div>
      {children}
    </fieldset>
  );
}
