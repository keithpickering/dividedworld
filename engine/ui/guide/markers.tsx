/**
 * What the Strategy Guide's markers draw (markdown.ts's MARKERS), each from the live instance so the guide is true after every retune:
 *
 * - `letter`: the instance's welcome letter (`InstanceUi.onboarding.letter`), so it is written once and the welcome page and the guide
 *   read the same words; its headings sit one level down, inside the guide's section.
 * - `reactions`: the instance's reaction grid, laid out as the picker lays it: excited above calm, negative left of positive, each
 *   corner by the instance's name for it with its reactions.
 * - `classes`: each of the instance's classes in its own colors, with the class card's own drawing of its marks (ClassCards.tsx's
 *   `Marks`, so the guide cannot draw a corner the card does not), the card's description from the class's entry, and the guide's one
 *   line of hint. The marks are named in words and the hint is labeled, so neither rests on color or shape alone.
 * - `cards`: the door to the Cards page (`CardDoor`): a stack of faces, how many cards the instance has and the link. The page itself lists
 *   each card with its price and what it does; the guide no longer holds the table.
 *
 * The classes are shown to everyone who reads the guide because they are the instance's list, not anyone's character: nothing here is
 * computed from a player's own class or characters (CLAUDE.md, "A response never proves a private fact").
 */
import { useId, useMemo, type CSSProperties } from 'react';
import { useKayfa } from '../context.tsx';
import { Postcard } from '../cards/Postcard.tsx';
import { facesOf, saleOf, withCardEconomy } from '../cards/faces.ts';
import { useMachine } from '../cards/machine.ts';
import { classVars } from '../characters/classVars.ts';
import { Marks } from '../characters/ClassCards.tsx';
import { GlassButton } from '../glass/Button.tsx';
import { Tag } from '../glass/Tag.tsx';
import { readable } from '../reactions/Reactions.tsx';
import type { Quadrant } from '../../rules/types.ts';
import { offeredReactions } from '../../rules/instance.ts';
import '../characters/characters.css';
import { Blocks } from './render.tsx';
import { parse } from './markdown.ts';
import type { Fill } from './render.tsx';
import { economyNow } from '../economy.ts';

const possessive = (name: string) => (name.endsWith('s') ? `${name}'` : `${name}'s`);

/** The grid's rows and columns, in the picker's order: excited above calm, negative left of positive. */
const ROWS: readonly { readonly name: string; readonly cells: readonly [Quadrant, Quadrant] }[] = [
  { name: 'Excited', cells: ['excitedNegative', 'excitedPositive'] },
  { name: 'Calm', cells: ['boredNegative', 'calmPositive'] },
];

export function ReactionGrid() {
  const { instance, ui } = useKayfa();
  return (
    <div className="kb-guide-table-wrap" tabIndex={0}>
      <table className="kb-guide-grid" aria-label="The reaction grid">
        <thead>
          <tr><td /><th scope="col">Negative</th><th scope="col">Positive</th></tr>
        </thead>
        <tbody>
          {ROWS.map((row) => (
            <tr key={row.name}>
              <th scope="row">{row.name}</th>
              {row.cells.map((q) => (
                <td key={q}>
                  <b className="kb-guide-grid-name">{ui.quadrantLabels[q]}</b>
                  <span className="kb-guide-grid-set">
                    {offeredReactions(instance).filter((r) => r.quadrant === q).map((r) => <span key={r.key} role="img" aria-label={readable(r.key)}>{r.emoji}</span>)}
                  </span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Classes() {
  const { instance, ui, settings } = useKayfa();
  /* A class's words state the numbers in force (economyNow). */
  const economy = economyNow(instance.settings, settings.economy);
  const group = useId();
  const dev = instance.developer;
  const hintLabel = dev ? `${possessive(dev.name)} hint` : 'Hint';
  return (
    <div className="kb-guide-classes">
      <div className="kb-guide-legend">
        <p>Top row excited, bottom row calm; left negative, right positive.</p>
        <ul aria-label="The marks">
          <li><span className="kb-class-mark" data-kb-mark="earns" aria-hidden="true">+</span>earns</li>
          <li><span className="kb-class-mark" data-kb-mark="hurts" aria-hidden="true">−</span>hurts</li>
          <li><span className="kb-class-mark" data-kb-mark="calls" aria-hidden="true" />earns by calling where a post ends up</li>
          <li><span className="kb-class-mark" data-kb-mark="splits" data-kb-toward="right" aria-hidden="true" />earns from the balance between two (the smaller side)</li>
        </ul>
      </div>
      {instance.classes.map((c) => {
        const look = ui.classLooks?.[c.key];
        const name = `${group}-${c.key}-name`;
        const hint = ui.guide.hints[c.key];
        return (
          <div key={c.key} className="kb-guide-class" role="group" aria-labelledby={name} data-kb-class={c.key} style={classVars(c.key) as CSSProperties}>
            {look?.marks ? <Marks marks={look.marks} id={`${group}-${c.key}-marks`} /> : <span />}
            <div className="kb-guide-class-words">
              <h3 id={name} className="kb-guide-class-name"><Tag tone={{ class: c.key }}>{c.name}</Tag></h3>
              {look?.description && <p>{look.description(economy, settings.settlementLength)} {look.hurtsBy(economy, settings.settlementLength)}</p>}
              {hint && <p className="kb-guide-hint"><span className="kb-guide-hint-label">{hintLabel}</span>{' '}<span>{hint}</span></p>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** How many faces the door's stack holds. */
const DOOR_FACES = 5;

/**
 * The door to the Cards page where the guide's table of every card stood: a small fanned stack of the instance's faces (its first cards on sale, else
 * its first cards), "Every card in the game", how many there are, and the link. It is the instance's own list and the machine's public slots, so it is
 * true after every retune and the guide names no card.
 */
export function CardDoor() {
  const { instance, ui, settings } = useKayfa();
  const faces = useMemo(() => facesOf(instance.cards, ui.cards, withCardEconomy(instance.settings, settings.cardEconomy), ui.copy.cardKinds).filter((f) => !f.unknown), [instance, ui.cards, ui.copy.cardKinds, settings.cardEconomy]);
  /* The faces on sale lead the stack, as the machine shows them now; with the machine unread or empty, the instance's first cards stand in. */
  const { slots } = useMachine();
  if (faces.length === 0) return null;
  const sold = faces.filter((f) => saleOf(slots, f.key) !== null);
  const stack = (sold.length > 0 ? sold : faces).slice(0, DOOR_FACES);
  return (
    <div className="kb-guide-door">
      <div className="kb-guide-door-stack" aria-hidden="true">
        {stack.map((f, i) => (
          <Postcard key={f.key} face={f} size="phone" className="kb-guide-door-face" style={{ '--kb-door-at': i - (stack.length - 1) / 2 } as CSSProperties} />
        ))}
      </div>
      <div className="kb-guide-door-words">
        <h3 className="kb-guide-door-title">Every card in the game</h3>
        <p>{faces.length} cards, on sale or not, with what each one does.</p>
        <GlassButton to="/guide/cards">Browse the cards</GlassButton>
      </div>
    </div>
  );
}

/** The welcome letter, a marker or an aside inside it being nothing: the letter does not draw the guide, and its picture is /welcome's (the guide places its own). */
export function Letter({ fill }: { readonly fill: Fill }) {
  const { ui } = useKayfa();
  return <Blocks blocks={parse(ui.onboarding.letter).filter((b) => b.t !== 'marker' && b.t !== 'when' && b.t !== 'aside')} fill={fill} demote={1} />;
}
