// A stub the build replaces: what stands on the band's pane, from an EventCard.
import type { ReactElement, ReactNode } from 'react';
import type { EventCard } from './event.ts';

export interface EventFaceProps {
  readonly card: EventCard;
  readonly name: string;
  readonly className: (key: string) => string;
  readonly pattern?: (key: string) => string | undefined;
  readonly star: ReactNode;
  readonly meta: ReactNode;
  readonly date: (iso: string) => string;
  readonly controls?: ReactNode;
}
export function EventFace(_props: EventFaceProps): ReactElement {
  throw new Error('not built');
}
