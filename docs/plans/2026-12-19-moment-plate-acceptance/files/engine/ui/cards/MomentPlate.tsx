// STUB (acceptance pack, moment plate, Task 2): the plate's props as the spec gives them; the component raises. The build replaces this file.
import type { ReactElement } from 'react';

export function MomentPlate(_props: {
  /** "As it landed", "As it was spun" or "The present". */
  readonly label: string;
  /** The moment's time, ISO; left out where it is not known or the frame names none. */
  readonly at?: string | undefined;
  /** Said after the label where the moment is not read: "Loading the moment…", "The moment did not load." */
  readonly status?: string | null;
  readonly reset?: (() => void) | undefined;
  /** Given the pressed button, so the caller can keep focus. */
  readonly back?: ((from: HTMLElement) => void) | undefined;
  /** Default "Back to now". */
  readonly backLabel?: string;
  /** Whether it says "Nothing you do here is saved." Default false. */
  readonly note?: boolean;
  /** How many times the moment has been reset while shown. Default 0. */
  readonly run?: number;
  /** The play's ink, set as `--kb-moment-ink` on the plate. */
  readonly ink?: string | undefined;
  /** Scroll the page by the plate's height as it comes and goes. Default false. */
  readonly keep?: boolean;
}): ReactElement {
  throw new Error('not built');
}
