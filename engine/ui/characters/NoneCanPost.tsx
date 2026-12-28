/** The sentence in place of a box to write in where the player has no character to post as: what to do about it, which with a character in the Pound is there. */
import { usePlayer } from '../player.tsx';
import { Link } from '../router.tsx';
import { waits } from './pound.ts';

export function NoneCanPost() {
  const { characters } = usePlayer();
  if (characters.some(waits)) return <>None of your characters can post now. <Link to="/characters">My characters</Link> says when you can take one back from the Pound, or you can <Link to="/characters/new">make a new one</Link>.</>;
  return <>None of your characters can post yet. <Link to="/characters/new">Make a character</Link>; a character waiting to debut can post after the debut.</>;
}
