/**
 * A card's facts as the glass draws them: a ruled table of its rows, the face-down row's "(?)" opening its explanation as a line under the row,
 * then the effect under a heading. Words only; the rows come from `cardFacts` (facts.ts), so they cannot drift from the rules.
 */
import { useId, useState, type ReactElement } from 'react';
import type { CardFacts, Fact } from './facts.ts';
import './facts-table.css';

const HELP = 'What face down means for this card';

function FactRow({ fact }: { readonly fact: Fact }): ReactElement {
  const [open, setOpen] = useState(false);
  const explainId = useId();
  const { explain } = fact;
  return (
    <>
      <tr className="kb-facts-row">
        <th scope="row" className="kb-facts-label">{fact.label}</th>
        <td className="kb-facts-value">
          {fact.gem !== undefined && <span className="kb-facts-gem" aria-hidden="true">{fact.gem}</span>}
          {fact.value}
          {explain !== undefined && (
            <button type="button" className="kb-facts-help" aria-label={HELP} aria-expanded={open} aria-controls={open ? explainId : undefined} onClick={() => setOpen(!open)}>
              (?)
            </button>
          )}
        </td>
      </tr>
      {explain !== undefined && open && (
        <tr className="kb-facts-explain-row">
          <td colSpan={2} className="kb-facts-explain" id={explainId}>{explain}</td>
        </tr>
      )}
    </>
  );
}

export function FactsTable({ facts, headingLevel = 3 }: { readonly facts: CardFacts; readonly headingLevel?: 2 | 3 | 4 }): ReactElement {
  const Heading = `h${headingLevel}` as const;
  return (
    <div className="kb-facts">
      <table className="kb-facts-table">
        <tbody>{facts.rows.map((fact) => <FactRow key={fact.key} fact={fact} />)}</tbody>
      </table>
      <Heading className="kb-facts-effect-head">Effect</Heading>
      <p className="kb-facts-effect">{facts.effect}</p>
    </div>
  );
}
