/**
 * The line under "Posting as" where the words were started as one character and the HUD now has another (draft.ts `useWhoPosts`): who a press would
 * post as, who the words were started as, and the two ways out. The first press only confirms. One for the reply box, the spin and apology form and
 * the form that starts a thread, so none can post one mask's words as another unasked.
 */
import { usePlayer } from '../player.tsx';
import type { Id } from '../data/api.ts';
import './composer.css';

interface NowPostingProps {
  readonly region: string;
  readonly name: string;
  readonly who: { readonly as: Id | null; readonly changed: boolean };
  /** What was started, and what the press after the confirming one does. */
  readonly what?: string;
  readonly then: string;
}

/** The region stays mounted, so a screen reader hears the line as it comes. */
export function NowPosting({ region, name, who, what = 'This', then }: NowPostingProps) {
  const { characters } = usePlayer();
  const was = characters.find((c) => c.id === who.as)?.name ?? 'another character';
  return (
    <div className={region} role="status">
      {who.changed && (
        <p className="kb-notice">
          <span>now posting as <strong>{name}</strong></span>. {what} was started as {was}. Press the button to confirm, then {then}, or switch back in the HUD.
        </p>
      )}
    </div>
  );
}

/** The button's words: what it does, or the confirming press. */
export const pressWords = (changed: boolean, name: string, verb: string) => (changed ? `Confirm posting as ${name}` : verb);
