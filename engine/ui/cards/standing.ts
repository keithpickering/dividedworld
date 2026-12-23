/**
 * The plays of a post as everything that draws on it reads them: under a live rewind with a picture, the cards that show and no others, each picture card as it stood. One hook, so the post's effects, its
 * row (fold, covers, fills), its loose reactions, its marks and its Lens cannot disagree about which cards stand on it. A moment's own store holds no rewind, so there it hands back what is held.
 */
import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { useKayfa } from '../context.tsx';
import type { EffectState, Id, PlayMoment } from '../data/api.ts';
import { landingsOf } from './landings.ts';
import { playsInMoment } from './Effects.tsx';
import { useLensStore } from './Lens.tsx';
import { useShownMoment, useShownPresent } from './Moment.tsx';
import { asThen, hiddenByRewind, keepingKeys, rewoundOf, usePlays, useRewound, type Plays, type Rewound } from './plays.ts';
import type { CardPlay } from './types.ts';

export interface Standing {
  readonly rewound: Rewound | null;
  /** "The present" is shown over the rewind (`Lens`'s Return to present). */
  readonly presenting: boolean;
  /** The rewind's picture as it is drawn now: null where there is none, and while the present is shown. */
  readonly picture: PlayMoment | null;
  /** The ids of the cards drawn from the picture (`usePictured`); empty where no picture is drawn. */
  readonly past: ReadonlySet<Id>;
  /** The held plays, under a picture less the ones that do not show, each of the picture's without what has happened to it since (`asThen`). */
  readonly plays: readonly CardPlay[];
  /** What each play's effect has saved: under a picture, its cards' states are the picture's and not today's. */
  readonly states: Readonly<Record<Id, EffectState>>;
  /** The plays a rewind does not let show (`hiddenByRewind`). */
  readonly hidden: ReadonlySet<Id>;
}

const NONE_PAST: ReadonlySet<Id> = new Set();

/** The picture's cards that are drawn from it. One no moment draws (`playsInMoment`: a takeover, or a wall or a drive whose layer holds no past) stays the live post's, drawn, marked and ended as it is today, so nothing says the rewind shows it again. */
function usePictured(): (rewound: Rewound) => ReadonlySet<Id> {
  const { instance, ui } = useKayfa();
  return useCallback((rewound) => {
    const holds = new Set((rewound.picture?.layers ?? []).flatMap((l) => (l.past == null ? [] : [l.act.id])));
    const live = (play: CardPlay) => { const c = ui.cards.find((u) => u.key === play.card); return c?.Effect !== undefined && !playsInMoment(instance.cards.find((r) => r.key === c.key), c, holds.has(play.id)); };
    const left = rewound.shown.filter((p) => rewound.past.has(p.id) && live(p));
    return left.length === 0 ? rewound.past : new Set([...rewound.past].filter((id) => !left.some((p) => p.id === id)));
  }, [instance.cards, ui.cards]);
}

export function useStanding(plays: Plays, post: Id): Standing {
  const { plays: held, states } = usePlays(plays, post);
  const rewound = useRewound(plays, post);
  const shownPresent = useShownPresent(useLensStore());
  const presenting = rewound !== null && shownPresent === rewound.rewind.play;
  const picture = rewound === null || presenting ? null : rewound.picture;
  const pictured = usePictured();
  return useMemo(() => {
    const past = picture === null ? NONE_PAST : pictured(rewound!);
    return {
      rewound, presenting, picture, past,
      plays: picture === null ? held : asThen(held.filter((p) => !rewound!.unseen.has(p.id)), past),
      states: picture === null ? states : { ...Object.fromEntries(Object.entries(states).filter(([id]) => !past.has(id))), ...Object.fromEntries(picture.layers.flatMap(({ act, state }) => (state !== null && past.has(act.id) ? [[act.id, state]] : []))) },
      hidden: hiddenByRewind(rewound, presenting),
    };
  }, [held, states, rewound, presenting, picture, pictured]);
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
  const pictured = usePictured();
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
  const ids = useSyncExternalStore(subscribe, () => { const now = drawn(); return now === null ? '' : [...pictured(now)].join(' '); });
  const past = useMemo(() => (ids === '' ? NONE_PAST : new Set(ids.split(' '))), [ids]);
  return { past, shown: () => drawn()?.shown ?? [] };
}

/**
 * The rewind a post's byline and totals are drawn under now, with its picture: null where there is none, while the present is shown over it, and while a moment of one of the post's plays is, as the
 * post's row has it.
 */
export function useDrawnRewind(plays: Plays, post: Id): (Rewound & { readonly picture: PlayMoment }) | null {
  const rewound = useRewound(plays, post);
  const lens = useLensStore();
  const shownPresent = useShownPresent(lens);
  const shownMoment = useShownMoment(lens);
  const here = usePlays(plays, post).plays;
  if (rewound === null || rewound.picture === null || shownPresent === rewound.rewind.play) return null;
  if (shownMoment !== null && here.some((p) => p.id === shownMoment)) return null;
  return rewound as Rewound & { readonly picture: PlayMoment };
}
