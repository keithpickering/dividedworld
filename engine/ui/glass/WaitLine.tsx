/**
 * The wait's line, for a control that draws its own wait (a tab, the Lens's tab): the element a box link is given by the router, with
 * its sheet, so it is drawn wherever it is put (docs/plans/2026-12-30-glass-loading-design.md, section 2.3).
 */
import type { ReactNode } from 'react';
import { WAIT_LINE } from '../wait.ts';
import './wait.css';

export function WaitLine({ on }: { readonly on: boolean }): ReactNode {
  return on ? WAIT_LINE : null;
}
