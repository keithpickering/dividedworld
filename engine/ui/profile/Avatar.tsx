import type { Character } from '../data/api.ts';
import { Outfit, slotShape } from '../gear/Outfit.tsx';
import { useMovingPicture } from '../moving-picture.ts';

/** The tall avatar of a profile: the portrait at the shape it was cut, wearing its outfit, else the square, else the name's initial. Decoration: the name beside it says who. */
export function Avatar({ character }: { readonly character: Character }) {
  const picture = useMovingPicture(character.avatarPortrait ?? character.avatarSquare);
  const portrait = character.avatarPortrait !== null;
  const tallness = portrait ? character.portraitTallness : null;
  return (
    <span className="kb-profile-avatar" data-kb-slot={portrait ? 'portrait' : undefined} data-kb-shaped={tallness === null ? undefined : ''} aria-hidden="true" style={slotShape(tallness)}>
      {picture.src ? <img ref={picture.ref} src={picture.src} onError={picture.onError} alt="" decoding="async" /> : <span className="kb-profile-none">{character.name.slice(0, 1)}</span>}
      {portrait && <Outfit pieces={character.outfit} on="portrait" />}
    </span>
  );
}
