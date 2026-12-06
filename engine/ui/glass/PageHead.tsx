import { useId, type ReactNode } from 'react';
import { ButtonRow } from './Button.tsx';
import { CalmRegion } from './Calm.tsx';
import { Pane } from './Pane.tsx';

/**
 * The head every glass page opens with (the glass language design, section 3; the glass look plan, Task 8): the title lockup, then a lead beside it
 * (under it when it would be narrower than 18em), the page's tabs and its actions in a button row. The lockup is the title in the `display` role,
 * leaning, on a thin `slab` pane that hangs from the menu bar's seam, and under it the fact strip, a `bar` pane in the `label` role that holds the
 * eyebrow and the count where a page gives them. `leadUnder` sets the lead on a line below the title at every width. The title has no calm behind it
 * (the Anton headings stand on the slab); the lead carries one. Every page's title is the `display` role. parts.css has the layout.
 *
 * The count is drawn in the strip and read with the heading: the heading is named by its title and the count (`aria-labelledby`), and the strip's
 * copy of it is hidden from the reading order, so a screen reader hears it once, where it always has. Both panes register with the light.
 */
export function PageHead({ title, eyebrow, lead, leadUnder, actions, count, tabs }: {
  readonly title: ReactNode;
  readonly eyebrow?: ReactNode;
  readonly lead?: ReactNode;
  /** Set the lead under the title at every width, as the character forms' boards draw it (the default puts it beside the title where there is room). */
  readonly leadUnder?: boolean;
  readonly actions?: ReactNode;
  readonly count?: ReactNode;
  /** A tablist or a navigation of pressed-state buttons that goes with the title (whose log, which tab): the caller draws its `nav` or tablist and its ButtonRow. */
  readonly tabs?: ReactNode;
}) {
  const id = useId();
  const strip = eyebrow !== undefined || count !== undefined;
  return (
    <div className="kb-page-head" data-kb-lead={lead !== undefined && leadUnder ? 'under' : undefined}>
      <div className="kb-page-head-lockup">
        <Pane kind="slab" cut="none" className="kb-page-head-slab">
          <h1 className="kb-page-head-title kb-glass-display" aria-labelledby={count !== undefined ? `${id}-title ${id}-count` : undefined}>
            {count !== undefined ? <span id={`${id}-title`}>{title}</span> : title}
          </h1>
        </Pane>
        {strip && (
          <Pane kind="bar" cut="none" className="kb-page-head-strip">
            {eyebrow !== undefined && <p className="kb-page-head-eyebrow">{eyebrow}</p>}
            {count !== undefined && <span id={`${id}-count`} className="kb-page-head-count" aria-hidden="true">{count}</span>}
          </Pane>
        )}
      </div>
      {tabs && <div className="kb-page-head-tabs">{tabs}</div>}
      {lead !== undefined && <CalmRegion as="p" className="kb-page-head-lead">{lead}</CalmRegion>}
      {actions !== undefined && <ButtonRow>{actions}</ButtonRow>}
    </div>
  );
}
