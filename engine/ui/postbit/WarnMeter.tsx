/**
 * The warn meter in a postbit (docs/plans/2026-12-29-warn-thermometer-design.md): "Warnings: 6/10" over a thermometer 144 by 26, or "Warnings: full" over a burst one while a ban from a full bar runs.
 * The words are the meter's accessible name, so the picture says nothing they do not, and is hidden from a screen reader.
 *
 * The pictures are the stylesheet's (postbit.css), which also reads the bar style the root names, so this component never does: it gives the thermometer the share of the bar that is filled, as
 * `--kb-warn-share`, or marks it `data-kb-burst`. The postbit decides whether there is a meter at all, and which.
 *
 * It is public: a character's warn bar is the sum of public infractions, and a ban is a public Act, the same for anyone who reads the page.
 */
import { memo, type CSSProperties } from 'react';

export const WarnMeter = memo(function WarnMeter({ points, size, full = false }: { readonly points: number; readonly size: number; readonly full?: boolean }) {
  const text = `Warnings: ${full ? 'full' : `${points}/${size}`}`;
  const share = size > 0 ? Math.min(1, Math.max(0, points / size)) : 0;
  return (
    <span className="kb-postbit-warn kb-small" role="img" aria-label={text}>
      <span className="kb-postbit-warn-text" aria-hidden="true">{text}</span>
      <span className="kb-postbit-thermo" aria-hidden="true" data-kb-burst={full ? '' : undefined} style={full ? undefined : ({ '--kb-warn-share': share } as CSSProperties)} />
    </span>
  );
});
