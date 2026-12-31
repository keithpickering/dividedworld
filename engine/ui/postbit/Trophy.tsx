/**
 * A trophy as a picture: its image carries its name (alt and title), because the badge is information and not decoration. An instance's own
 * kind draws the art its UI holds for the kind's key; an admin's kind carries the URL of its picture. A kind with no art at all is its name in
 * words, so it is never a blank. Shared by the postbit's row and the profile's case.
 *
 * A sprite (a picture 16 pixels or less on each side) is drawn at a whole scale by the CSS from its own size, which the `img`'s attributes and the
 * `--kb-sprite-w` and `--kb-sprite-h` properties carry. A trophy with art of its own is a sprite by its own `sprite`; one drawn from the instance's UI
 * is a sprite by that entry's, never by the key's alone.
 */
import type { CSSProperties } from 'react';
import type { ShownTrophy } from '../data/api.ts';
import { useKayfa } from '../context.tsx';
import { usePictureLoading } from '../pictures.ts';

export function TrophyBadge({ trophy, className }: { readonly trophy: Pick<ShownTrophy, 'trophy' | 'name' | 'art' | 'belt' | 'sprite'>; readonly className?: string }) {
  const { ui } = useKayfa();
  const loading = usePictureLoading();
  const own = trophy.art !== null;
  const entry = own ? undefined : ui.trophies?.[trophy.trophy];
  const src = trophy.art ?? entry?.art ?? null;
  const sprite = own ? trophy.sprite : entry?.sprite ?? null;
  const classes = ['kb-trophy', trophy.belt ? 'kb-trophy-belt' : '', sprite ? 'kb-trophy-sprite' : '', className ?? ''].filter(Boolean).join(' ');
  if (src === null) return <span className={classes} title={trophy.name}>{trophy.name}</span>;
  const size = sprite ? { width: sprite.width, height: sprite.height, style: { '--kb-sprite-w': sprite.width, '--kb-sprite-h': sprite.height } as CSSProperties } : {};
  return <img className={classes} src={src} alt={trophy.name} title={trophy.name} loading={loading} decoding="async" {...size} />;
}

/**
 * The trophies a postbit shows: the chosen ones in their order, at most `shownMost` of them (the server caps too), and every belt held now,
 * which stands apart from the count. A held belt that was also chosen is one belt, not a trophy that uses a place. A belt no longer held is
 * left out and uses no place.
 */
export function postbitTrophies(list: readonly ShownTrophy[], shownMost: number): readonly ShownTrophy[] {
  let places = 0;
  return list.filter((t) => {
    if (t.belt) return t.held;
    places += 1;
    return places <= shownMost;
  });
}

export const heldBelts = (list: readonly ShownTrophy[]): readonly ShownTrophy[] => list.filter((t) => t.belt && t.held);
