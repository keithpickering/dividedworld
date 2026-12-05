/**
 * A mention's drawing, in a module of its own: it reads only the batched character loader and the byline's link, so every screen that draws BBCode
 * (a thread, a signature, a profile) can import it without importing the thread's lines, which import the reveal and the postbit back.
 */
import type { Id } from '../data/api.ts';
import type { MentionDraw } from '../bbcode/render.tsx';
import { useCharacter } from './locate.tsx';
import { CharacterLink } from '../mini.tsx';

/**
 * A mention in a post's words: the named character's avatar and current name as one link to its profile, whatever name was typed. While it loads, and for an id that is
 * not a debuted character (unknown or not yet debuted, which the API answers alike), the typed name in bold with no link and no avatar, so the two draw identical markup
 * and a mention proves nothing about an id ("A response never proves a private fact").
 */
function MentionOf({ id, name }: { readonly id: Id; readonly name: string }) {
  const character = useCharacter(id);
  return <strong className="kb-mention">{character ? <CharacterLink id={id} character={character} name={`@${character.name}`} /> : <>@{name}</>}</strong>;
}
export const mentionOf: MentionDraw = (m) => <MentionOf id={m.id} name={m.name} />;
