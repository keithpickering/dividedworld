/**
 * Present For You's settings in the play form (docs/plans/2026-11-27-season-two-cards-plan.md, Task 12; design sections 1.4 and 6): the cards of the player's hand a present can
 * hold (the engine's `giftChoices`, so no one picks a card only to be refused, #1263), then the chosen card's own form for this post. The choice goes to the play form through
 * `wrap.onGift`, which sends it to `playCard` as the gift, apart from the box's own configuration; the play form adds the gift's play price to what is paid now and names it.
 *
 * Said before anything is paid (#1274): the gift is paid for now, with the box, and that Aura is not given back for a box left unopened, ended, or whose gift cannot land when it is
 * opened; a card that writes is paid for its words now too. The refusals that depend on the post (a post no player owns, a post that already carries a box) are the play form's cost line.
 */
import { useId } from 'react';
import { giftChoices } from '../../../../engine/rules/cards.ts';
import { useKayfa } from '../../../../engine/ui/context.tsx';
import type { ConfigFormProps } from '../../../../engine/ui/cards/types.ts';
import { presentForYou } from '../../cards/present-for-you.ts';

export const LEAD = "Choose a Move from your hand to wrap. Only the post's author can open the box, and no other player sees what is inside.";
export const NONE = 'You hold no Move a present can hold.';
export const paidWords = (name: string): string => `${name} is paid for now, with the box. That Aura is not refunded if the box is never opened or an admin ends it. If it is opened and the card can't land, the card comes back and its price is refunded; the box's price is not.`;
export const writesWords = (name: string): string => `${name} writes words when it lands, and you pay for those words now too.`;

export function ConfigForm({ post, id, wrap, castable, gimmicks }: ConfigFormProps) {
  const { instance, ui } = useKayfa();
  const label = useId();
  if (!wrap) return null;
  /* The form offers the Moves to spring only for now; the choice to give a card or a piece of gear comes with its own task (gear in the giftbox, Task 5). */
  const choices = giftChoices(presentForYou, wrap.hand, instance.settings).filter((c) => c.spring).map((c) => c.card);
  const chosen = wrap.gift === null || wrap.gift.kind !== 'card' ? undefined : choices.find((c) => c.key === (wrap.gift as { card: string }).card);
  const Own = chosen === undefined ? undefined : ui.cards.find((c) => c.key === chosen.key)?.ConfigForm;
  return (
    <div className="dw-present-form">
      {choices.length === 0
        ? <p className="kb-play-fine" role="status">{NONE}</p>
        : (
          <fieldset className="dw-present-choice">
            <legend id={label} className="kb-play-label">The card to wrap</legend>
            <p className="kb-play-fine">{LEAD}</p>
            <div role="radiogroup" aria-labelledby={label} className="dw-present-cards">
              {choices.map((c) => (
                <label key={c.key} className="dw-present-card">
                  <input type="radio" name={`${id}-gift`} checked={chosen?.key === c.key} onChange={() => wrap.onGift({ kind: 'card', card: c.key, config: {}, how: 'spring' })} />
                  <span>{c.name}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
      {chosen !== undefined && wrap.gift?.kind === 'card' && (
        <>
          {Own && <div key={chosen.key}><Own config={wrap.gift.config} onChange={(config) => wrap.onGift({ kind: 'card', card: chosen.key, config, how: 'spring' })} post={post} id={`${id}-${chosen.key}`} faceDown="no" {...(castable ? { castable } : {})} {...(gimmicks ? { gimmicks } : {})} /></div>}
          <p className="kb-play-fine">{paidWords(chosen.name)}</p>
          {chosen.writes !== undefined && <p className="kb-play-fine">{writesWords(chosen.name)}</p>}
        </>
      )}
    </div>
  );
}
