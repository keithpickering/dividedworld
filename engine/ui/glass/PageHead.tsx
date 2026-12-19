import { useId, type ReactNode } from 'react';
import { ButtonRow } from './Button.tsx';
import { CalmRegion } from './Calm.tsx';
import { Pane } from './Pane.tsx';
import { PageTitle } from '../title.ts';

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
export function PageHead({ title, eyebrow, lead, leadUnder, actions, count, tabs, inset, bare }: {
  readonly title: ReactNode;
  readonly eyebrow?: ReactNode;
  readonly lead?: ReactNode;
  /** Set the lead under the title at every width, as the character forms' boards draw it (the default puts it beside the title where there is room). */
  readonly leadUnder?: boolean;
  readonly actions?: ReactNode;
  readonly count?: ReactNode;
  /** A tablist or a navigation of pressed-state buttons that goes with the title (whose log, which tab): the caller draws its `nav` or tablist and its ButtonRow. */
  readonly tabs?: ReactNode;
  /**
   * The head stands inside a panel (the error screens' cut panel), not at the top of the page's column: it keeps the panel's padding above it, stays inside its box
   * (no bleed off the column's edge) and sets the title in from the slab's left end. Without it the head is taken for the page's, which parts.css lets run off the
   * column's left edge, flush with the menu bar, wherever the page's wrapper has it as its first child.
   */
  readonly inset?: boolean;
  /**
   * The title stands with no slab behind it: the same heading, in the display role and at the slab's size, with no pane, edge or spill (the error screens,
   * whose panel is the frame the title needs; the owner's answer on #1977). The fact strip, where a page gives one, still stands under it.
   */
  readonly bare?: boolean;
}) {
  const id = useId();
  const strip = eyebrow !== undefined || count !== undefined;
  const heading = (
    <h1 className="kb-page-head-title kb-glass-display" aria-labelledby={count !== undefined ? `${id}-title ${id}-count` : undefined}>
      <span id={count !== undefined ? `${id}-title` : undefined} className="kb-page-head-title-text">{title}</span>
    </h1>
  );
  return (
    <div className="kb-page-head" data-kb-lead={lead !== undefined && leadUnder ? 'under' : undefined} data-kb-inset={inset ? '' : undefined}>
      {/* A title that is not a string sets no page title: a caller passing a node calls PageTitle itself. */}
      {typeof title === 'string' && <PageTitle page={title} />}
      <div className="kb-page-head-lockup">
        {bare ? <div className="kb-page-head-bare">{heading}</div> : <Pane kind="slab" cut="none" className="kb-page-head-slab">{heading}</Pane>}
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
