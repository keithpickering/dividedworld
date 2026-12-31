/** A stub: the part that reads by itself, not built yet. */
import type { ReactNode } from 'react';

export function Reading(_p: {
  /** What is read, as it falls in a sentence: "the trophies". */
  readonly what: string;
  readonly busy: boolean;
  /** The screen's own sentence when the read failed, else null. */
  readonly failed: string | null;
  readonly onRetry?: () => void;
  /** About how many lines the words will take, which the space is held at. Default 3. */
  readonly lines?: number;
  readonly children?: ReactNode;
}): ReactNode {
  throw new Error('not built');
}
