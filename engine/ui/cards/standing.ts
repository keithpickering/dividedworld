/**
 * The plays of a post as everything that draws on it reads them: under a live rewind with a picture, the cards that show and no others, each picture card as it stood. One hook, so the post's effects, its
 * row (fold, covers, fills), its loose reactions, its marks and its Lens cannot disagree about which cards stand on it. A moment's own store holds no rewind, so there it hands back what is held.
 */
import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { useKayfa } from '../context.tsx';
import type { Id, PlayMoment } from '../data/api.ts';
import { landingsOf } from './landings.ts';
import { useLensStore } from './Lens.tsx';
import { useShownPresent } from './Moment.tsx';
import { asThen, hiddenByRewind, keepingKeys, rewoundOf, usePlays, useRewound, type Plays, type Rewound } from './plays.ts';
import type { CardPlay } from './types.ts';

export interface Standing {
  readonly rewound: Rewound | null;
  /** "The present" is shown over the rewind (`Lens`'s Return to present). */
  readonly presenting: boolean;
  /** The rewind's picture as it is drawn now: null where there is none, and while the present is shown. */
  readonly picture: PlayMoment | null;
  /** The ids of the picture's cards; empty where no picture is drawn. */
  readonly past: ReadonlySet<Id>;
  /** The held plays, under a picture less the ones that do not show, each of the picture's without what has happened to it since (`asThen`). */
  readonly plays: readonly CardPlay[];
  /** The plays a rewind does not let show (`hiddenByRewind`). */
  readonly hidden: ReadonlySet<Id>;
}

const NONE_PAST: ReadonlySet<Id> = new Set();

export function useStanding(plays: Plays, post: Id): Standing {
  const held = usePlays(plays, post).plays;
  const rewound = useRewound(plays, post);
  const shownPresent = useShownPresent(useLensStore());
  const presenting = rewound !== null && shownPresent === rewound.rewind.play;
  const picture = rewound === null || presenting ? null : rewound.picture;
  return useMemo(() => {
    const past = picture === null ? NONE_PAST : rewound!.past;
    return {
      rewound, presenting, picture, past,
      plays: picture === null ? held : asThen(held.filter((p) => !rewound!.unseen.has(p.id)), past),
      hidden: hiddenByRewind(rewound, presenting),
    };
  }, [held, rewound, presenting, picture]);
}

/**
 * The picture's cards alone (`Standing.past`), for a mark and its view: drawn again only when the set changes, so a play of one kind redraws no other kind's mark, as `useStanding`, which follows every
 * play of the post, would. `shown` reads the plays that show under the rewind, as they are when asked.
 */
export function usePast(plays: Plays, post: Id): { readonly past: ReadonlySet<Id>; readonly shown: () => readonly CardPlay[] } {
  const { instance, api } = useKayfa();
  /* The landing's state is read in the snapshot and not followed by a render of its own, which every live play would cause in every mark. */
  const landings = landingsOf(plays);
  const keeps = useMemo(() => keepingKeys(instance.cards), [instance.cards]);
  const shownPresent = useShownPresent(useLensStore());
  const drawn = (): Rewound | null => {
    const here = plays.get(post);
    const rewound = here.rewinds.length === 0 ? null : rewoundOf(here, api.now(), keeps, landings.state(post).withheld);
    return rewound === null || rewound.rewind.picture === null || shownPresent === rewound.rewind.play ? null : rewound;
  };
  const subscribe = useCallback((listener: () => void) => {
    const offPlays = plays.subscribe(post, listener);
    const offLandings = landings.subscribe(post, listener);
    return () => { offPlays(); offLandings(); };
  }, [plays, landings, post]);
  const ids = useSyncExternalStore(subscribe, () => [...(drawn()?.past ?? NONE_PAST)].join(' '));
  const past = useMemo(() => (ids === '' ? NONE_PAST : new Set(ids.split(' '))), [ids]);
  return { past, shown: () => drawn()?.shown ?? [] };
}
