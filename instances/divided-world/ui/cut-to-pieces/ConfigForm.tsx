/**
 * Cut to Pieces' settings in the play form (docs/plans/2026-12-28-cut-to-pieces-plan.md, Task 6): how many pieces, a radio group of 12, 24 and 48, each with what
 * it adds to the price, read from the settings. It gives the form `{ pieces }`.
 *
 * The legend's look is Whoops!'s stylesheet and its classes (`kb-whoops-ink-*`), as It's Curtains' and Hot Box's forms use.
 */
import { useEffect, useId } from 'react';
import type { ConfigFormProps } from '../../../../engine/ui/cards/types.ts';
import { useKayfa } from '../../../../engine/ui/context.tsx';
import { economyNow } from '../../../../engine/ui/economy.ts';
import { orbs } from '../cards/words.ts';
import '../../cards/whoops/whoops.css';
import { PIECES } from './puzzle.ts';

const ADDS: Readonly<Partial<Record<number, string>>> = { 24: 'cutToPieces.add24', 48: 'cutToPieces.add48' };

export function ConfigForm({ config, onChange, id }: ConfigFormProps) {
  const label = useId();
  const { instance, settings } = useKayfa();
  /* The screen settings hold only what the server has changed; the rest is the instance's own. */
  const economy = economyNow(instance.settings, settings.economy);
  const pieces = PIECES.find((n) => n === config?.pieces) ?? PIECES[0];

  /* Untouched, the post is cut into 12 and the play form holds it, so playing straight away plays it. */
  useEffect(() => {
    if (config?.pieces === undefined) onChange({ pieces: PIECES[0] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <fieldset className="kb-whoops-ink-form">
      <legend id={label} className="kb-whoops-ink-legend">Pieces</legend>
      <div role="radiogroup" aria-labelledby={label} className="kb-whoops-swatches">
        {PIECES.map((n) => (
          <label key={n}>
            <input type="radio" name={`${id}-pieces`} checked={pieces === n} onChange={() => onChange({ pieces: n })} />
            {' '}{n} <span className="kb-num">+{orbs(economy[ADDS[n] ?? ''] ?? 0)}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
