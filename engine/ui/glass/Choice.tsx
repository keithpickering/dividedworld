/**
 * Choice (the glass screens plan, Task 1): one of a few, drawn as tabs. A `fieldset` of native radios, each drawn as a tab's face (`.kb-glass-tab`, tabs.css) beside its
 * input; the chosen one is the current tab's drawing. The radios are the browser's own, so the keys are theirs (the arrows move the choice and call `onChange`, and the group
 * is one tab stop) and so is every announcement. The legend names the group and is not drawn. An option's `hint` is its description, drawn under its face.
 */
import { useId } from 'react';
import './tabs.css';

export interface ChoiceOption {
  readonly value: string;
  readonly label: string;
  /** A line under the face that says more about the option; it is the radio's description. */
  readonly hint?: string;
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
}

export function Choice({ label, options, value, onChange, direction = 'across', className }: ChoiceProps) {
  const name = useId();
  return (
    <fieldset className={`kb-glass-choice${className ? ` ${className}` : ''}`} data-kb-direction={direction}>
      <legend className="kb-glass-choice-legend">{label}</legend>
      <div className="kb-tabs" data-kb-direction={direction}>
        {options.map((o, i) => {
          const chosen = o.value === value;
          const hint = o.hint === undefined ? undefined : `${name}-hint-${i}`;
          return (
            <div key={o.value} className="kb-glass-choice-option">
              <label>
                <input type="radio" name={name} value={o.value} checked={chosen} aria-describedby={hint} onChange={() => onChange(o.value)} />
                <span className="kb-glass-tab kb-glass-lit kb-glass-skew">
                  <span className="kb-glass-upright"><span className="kb-glass-label">{o.label}</span></span>
                  {chosen ? <span className="kb-glass-tab-bar" aria-hidden="true" /> : null}
                </span>
              </label>
              {hint !== undefined ? <span id={hint} className="kb-glass-choice-hint">{o.hint}</span> : null}
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}
