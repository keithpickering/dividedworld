/**
 * The card label of the Effects Deck (docs/plans/2026-12-21-effects-deck-plan.md, Task 8): design C of docs/research/2026-12-05-effects-deck/labels.html,
 * two slabs, the alignment's color wiping in, a dark slab following it, the card's name and its "alignment · rarity" line riding the second. Its
 * sizes, timings and easings are the research page's (label.css). It sits bottom left, its foot 16 px above the HUD's top edge, read from the HUD's box
 * as it mounts.
 *
 * The alignment's color is the glass's: Salty `--kb-glass-salty`, Sweet `--kb-glass-sweet`. Pepperoni has no glass color, so it is the board's
 * `--kb-pepperoni`. The name and the line are the instance's card rules (`useKayfa().instance.cards`), never text written here, and the mark is the one the
 * card's screens draw (`useKayfa().ui.cards`, its `mark.svg`); a card whose screens give none is labeled without one. The label is a drawing
 * laid over a take: hidden from a screen reader and taking no press.
 */
import { useLayoutEffect, useState, type CSSProperties } from 'react';
import { useKayfa } from '../../../../engine/ui/context.tsx';
import './label.css';

const COLOR: Readonly<Record<string, { readonly a: string; readonly text: string }>> = {
  salty: { a: 'var(--kb-glass-salty)', text: 'var(--kb-glass-salty-text)' },
  sweet: { a: 'var(--kb-glass-sweet)', text: 'var(--kb-glass-sweet)' },
  /* The line's text is a lighter tint of the board's color, as the research page lightened its own, so it reads on the dark slab (the owner, #2172). */
  pepperoni: { a: 'var(--kb-pepperoni)', text: 'color-mix(in oklab, var(--kb-pepperoni), #fff 50%)' },
};

/** The gap between the label's foot and the HUD's top edge, in px. */
const GAP = 16;

export function Label({ card, phase }: { card: string; phase: 'in' | 'out' }) {
  const { instance, ui } = useKayfa();
  const rules = instance.cards.find((c) => c.key === card);
  if (rules === undefined) throw new Error(`the label has no card "${card}": the instance's cards are ${instance.cards.map((c) => c.key).join(', ')}`);
  const mark = ui.cards.find((c) => c.key === card)?.art?.mark;
  const [foot, setFoot] = useState(GAP);
  useLayoutEffect(() => {
    const hud = document.querySelector('section[aria-label="Game HUD"]');
    if (hud) setFoot(Math.round(window.innerHeight - hud.getBoundingClientRect().top) + GAP);
  }, []);
  const color = COLOR[rules.alignment];
  if (color === undefined) throw new Error(`the label has no color for "${card}"'s alignment "${rules.alignment}"`);
  const style = { pointerEvents: 'none', bottom: `${foot}px`, '--kb-deck-a': color.a, '--kb-deck-a-text': color.text } as CSSProperties;
  return (
    <div className="kb-deck-label" aria-hidden="true" data-phase={phase} style={style}>
      <div className="kb-deck-slab kb-deck-back" />
      <div className="kb-deck-slab kb-deck-front" />
      <div className="kb-deck-body">
        {mark ? <img className="kb-deck-mark" src={mark} alt="" /> : null}
        <div>
          <div className="kb-deck-name">{rules.name}</div>
          <div className="kb-deck-kind">{rules.alignment} · {rules.rarity}</div>
        </div>
      </div>
    </div>
  );
}
