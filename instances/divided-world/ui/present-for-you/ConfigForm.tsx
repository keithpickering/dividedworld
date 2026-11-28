/**
 * Present For You's settings in the play form (docs/plans/2026-11-28-gear-in-the-giftbox-design.md, sections 1, 4 and 5): what a present can hold, in two groups. "From your hand" lists the cards
 * the engine's `giftChoices` say a present can hold (so no one picks a card only to be refused, #1263), each with its face: a card that can go both ways has a two-option choice (play it on the
 * post when the box is opened, or give it to the author), a card that can only be given says so. "From your wardrobe" lists each piece of gear with a copy free, in its default view. The choice
 * goes to the play form through `wrap.onGift`, apart from the box's own configuration. A card to spring then shows its own form for this post.
 *
 * Said before anything is paid (#1274): a sprung Move is paid for now, with the box, and that Aura is not given back for a box left unopened, ended, or whose Move cannot land; a card that writes is
 * paid for its words now too. A card or a piece of gear that is given costs nothing but the box, and goes back to the giver if an admin ends the box first. The play form's cost row carries the prices.
 * While the wardrobe is being read, or when the read failed, the form says so and offers no gear (a read that did not answer says nothing of what is free); the way out of a failed read is to open the form again.
 */
import { useEffect, useId, useState } from 'react';
import { giftChoices, type Gift } from '../../../../engine/rules/cards.ts';
import { faceOf, withCardEconomy } from '../../../../engine/ui/cards/faces.ts';
import { Postcard } from '../../../../engine/ui/cards/Postcard.tsx';
import { useKayfa } from '../../../../engine/ui/context.tsx';
import type { ConfigFormProps } from '../../../../engine/ui/cards/types.ts';
import { presentForYou } from '../../cards/present-for-you.ts';

export const LEAD = "Choose what to wrap: a Move to play on the post when it's opened, a card to give, or a piece of gear. Only the post's author can open it. Until then no other player sees what's inside; once it's opened, everyone can.";
export const NONE = "You hold nothing a present can hold.";
export const WORN = "Gear your masks wear can't be wrapped: take it off on the dress-up page first.";
export const READING = 'Reading your wardrobe…';
export const FAILED = "Your wardrobe couldn't be read. Close this and open it again to try again.";
export const FROM_HAND = 'From your hand';
export const FROM_WARDROBE = 'From your wardrobe';
export const PLAY_IT = 'Play it on the post';
export const giveIt = (author: string): string => `Give it to ${author}`;
export const givenTo = (author: string): string => `Given to ${author}`;
export const freeWords = (n: number): string => `${n} free`;
export const paidWords = (name: string): string => `${name} is paid for now, with the box. That Aura is not refunded if the box is never opened or an admin ends it. If it is opened and the card can't land, the card comes back and its price is refunded; the box's price is not.`;
export const writesWords = (name: string): string => `${name} writes words when it lands, and you pay for those words now too.`;
export const givenWords = (name: string, author: string): string => `${name} leaves your hand now and goes to ${author} when they open the box. If an admin ends the box first, it comes back to you.`;
export const gearWords = (name: string, author: string): string => `${name} leaves your wardrobe now and goes to ${author} when they open the box. If an admin ends the box first, it comes back to you.`;

export function ConfigForm({ post, id, wrap, castable, gimmicks }: ConfigFormProps) {
  const { api, instance, settings, ui } = useKayfa();
  const handLabel = useId();
  const wardrobeLabel = useId();
  const [author, setAuthor] = useState('the author');
  const character = post.character;
  useEffect(() => {
    if (!character) return;
    let live = true;
    void api.characters([character]).then((found) => { if (live && found[0]) setAuthor(found[0].name); }, () => {});
    return () => { live = false; };
  }, [api, character]);
  if (!wrap) return null;
  const cards = giftChoices(presentForYou, wrap.hand, instance.settings);
  const wardrobe = wrap.wardrobe;
  const gear = typeof wardrobe === 'string' ? [] : wardrobe.flatMap((w) => { const rules = instance.gear.find((g) => g.key === w.gear); return rules ? [{ rules, free: w.free }] : []; });
  const nothing = cards.length === 0 && gear.length === 0 && typeof wardrobe !== 'string';
  const gift = wrap.gift;
  const isCard = (key: string, how: 'spring' | 'give') => gift?.kind === 'card' && gift.card === key && gift.how === how;
  const choose = (next: Gift) => wrap.onGift(next);
  const chosen = gift?.kind === 'card' && gift.how === 'spring' ? cards.find((c) => c.card.key === gift.card)?.card : undefined;
  const Own = chosen === undefined ? undefined : ui.cards.find((c) => c.key === chosen.key)?.ConfigForm;
  const given = gift?.kind === 'card' && gift.how === 'give' ? cards.find((c) => c.card.key === gift.card)?.card : undefined;
  const gearGiven = gift?.kind === 'gear' ? instance.gear.find((g) => g.key === gift.gear) : undefined;
  const face = (c: (typeof cards)[number]['card']) => <Postcard face={faceOf(c, ui.cards.find((u) => u.key === c.key), withCardEconomy(instance.settings, settings.cardEconomy), ui.copy.cardKinds)} size="slot" />;
  const radio = (name: string, checked: boolean, label: string, onChange: () => void) => (
    <label className="dw-present-card">
      <input type="radio" name={name} checked={checked} onChange={onChange} />
      <span>{label}</span>
    </label>
  );
  return (
    <div className="dw-present-form">
      <p className="kb-play-fine">{LEAD}</p>
      {typeof wardrobe === 'string' && <p className="kb-play-fine" role="status">{wardrobe === 'reading' ? READING : FAILED}</p>}
      {nothing && <p className="kb-play-fine" role="status">{NONE}</p>}
      {typeof wardrobe !== 'string' && gear.length === 0 && wrap.heldGear === true && <p className="kb-play-fine">{WORN}</p>}
      {(cards.length > 0 || gear.length > 0) && (
        <div role="radiogroup" aria-label="What to wrap" className="dw-present-cards">
          {cards.length > 0 && (
            <div role="group" aria-labelledby={handLabel} className="dw-present-group">
              <p id={handLabel} className="kb-play-label">{FROM_HAND}</p>
              {cards.map((c) => (
                <div key={c.card.key} className="dw-present-entry">
                  <span className="dw-present-face" aria-hidden="true">{face(c.card)}</span>
                  {c.spring && c.give
                    ? (
                      <div role="group" aria-label={c.card.name} className="dw-present-ways">
                        <span className="dw-present-name">{c.card.name}</span>
                        {radio(`${id}-gift`, isCard(c.card.key, 'spring'), PLAY_IT, () => choose({ kind: 'card', card: c.card.key, config: {}, how: 'spring' }))}
                        {radio(`${id}-gift`, isCard(c.card.key, 'give'), giveIt(author), () => choose({ kind: 'card', card: c.card.key, config: {}, how: 'give' }))}
                      </div>
                    )
                    : c.spring
                      ? radio(`${id}-gift`, isCard(c.card.key, 'spring'), c.card.name, () => choose({ kind: 'card', card: c.card.key, config: {}, how: 'spring' }))
                      : (
                        <div className="dw-present-ways">
                          <label className="dw-present-card">
                            <input type="radio" name={`${id}-gift`} checked={isCard(c.card.key, 'give')} onChange={() => choose({ kind: 'card', card: c.card.key, config: {}, how: 'give' })} aria-describedby={`${id}-${c.card.key}-given`} />
                            <span>{c.card.name}</span>
                          </label>
                          <span id={`${id}-${c.card.key}-given`} className="kb-play-fine">{givenTo(author)}</span>
                        </div>
                      )}
                </div>
              ))}
            </div>
          )}
          {gear.length > 0 && (
            <div role="group" aria-labelledby={wardrobeLabel} className="dw-present-group">
              <p id={wardrobeLabel} className="kb-play-label">{FROM_WARDROBE}</p>
              {gear.map(({ rules, free }) => {
                const shipped = ui.gear[rules.key];
                const art = shipped?.views[shipped.default]?.art;
                return (
                  <div key={rules.key} className="dw-present-entry">
                    {art !== undefined && <img className="dw-present-gear" src={art} alt="" draggable={false} />}
                    <div className="dw-present-ways">
                      <label className="dw-present-card">
                        <input type="radio" name={`${id}-gift`} checked={gift?.kind === 'gear' && gift.gear === rules.key} onChange={() => choose({ kind: 'gear', gear: rules.key })} aria-describedby={`${id}-${rules.key}-free`} />
                        <span>{rules.name}</span>
                      </label>
                      <span id={`${id}-${rules.key}-free`} className="kb-play-fine">{freeWords(free)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
      {chosen !== undefined && gift?.kind === 'card' && (
        <>
          {Own && <div key={chosen.key}><Own config={gift.config} onChange={(config) => wrap.onGift({ kind: 'card', card: chosen.key, config, how: 'spring' })} post={post} id={`${id}-${chosen.key}`} faceDown="no" {...(castable ? { castable } : {})} {...(gimmicks ? { gimmicks } : {})} /></div>}
          <p className="kb-play-fine">{paidWords(chosen.name)}</p>
          {chosen.writes !== undefined && <p className="kb-play-fine">{writesWords(chosen.name)}</p>}
        </>
      )}
      {given !== undefined && <p className="kb-play-fine">{givenWords(given.name, author)}</p>}
      {gearGiven !== undefined && <p className="kb-play-fine">{gearWords(gearGiven.name, author)}</p>}
    </div>
  );
}
