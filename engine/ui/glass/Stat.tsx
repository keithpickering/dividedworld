/**
 * A list of facts (the glass look plan, Task 7; the glass language design, section 9): `Stats` is a `dl`, and each `Stat` a `div` of one
 * `dt`, the label, in the `label` role and the neon text color, and one `dd`, the value, in the `body` role, the two on one line with the
 * value at the end and a hairline between rows (tabs.css). The pairs read in the order they are drawn. A long label or value wraps inside its own
 * cell on a narrow screen, the value staying at the end.
 *
 * A name for the list is a group around the `dl`, since a `dl` cannot carry one (an `aria-label` on it is no name a reader is told).
 */
import type { ReactNode } from 'react';
import './tabs.css';

export function Stats({ label, children, className }: { /** The list's accessible name, where the page does not already name it. */ readonly label?: string; readonly children?: ReactNode; readonly className?: string }) {
  const list = <dl className={`kb-glass-stats${className ? ` ${className}` : ''}`}>{children}</dl>;
  return label === undefined ? list : <div role="group" aria-label={label}>{list}</div>;
}

export function Stat({ label, value }: { readonly label: ReactNode; readonly value: ReactNode }) {
  return (
    <div className="kb-glass-stat">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
