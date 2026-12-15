// Reading a screen's markup into the entrants an entrance plays (the glass entrances plan, Task 2).
// It reads only: it starts no animation, changes nothing in the document, and imports types alone.
//
// A control by its tag (a button, an a with an href, an input that is not hidden, a select, a textarea, a label, a summary: the last line of
// the table, after every class) is a `control` only where a beat of its own would not undo one that already works (the entrance coverage plan,
// Task 1). It is no entrant, and what is inside it is read with the entrant above as the nearest, where it holds a part (an element inside it,
// not left out, that the table or `data-kb-enter` gives a role: a label around a glass tab), or where its nearest entrant is anything but a
// pane, a group or a row (so a link in a sentence, a tag, a tab, a heading or another control rides with that), or a row that holds no part
// (so a list item that is one link fades whole). Otherwise it is an entrant, measured as any is. A control that is no entrant is not measured.
import type { EntranceRole } from './entrance.ts';

export const MAX_ENTRANTS = 240;
export interface Found { readonly el: HTMLElement; readonly role: EntranceRole; readonly within: number; readonly head: boolean }

// A record over EntranceRole, so a role added to or removed from Task 1's list is a type error here.
const ROLE_SET: Record<EntranceRole, true> = {
  slab: true, title: true, pane: true, group: true, row: true, heading: true, text: true,
  tab: true, bar: true, tag: true, figure: true, count: true, picture: true, control: true,
};
const ROLES: ReadonlySet<string> = new Set(Object.keys(ROLE_SET));
const PROSE_HOSTS: ReadonlySet<EntranceRole> = new Set<EntranceRole>(['heading', 'text', 'tab', 'control']);
const TEXT_CLASSES = ['kb-page-head-lead', 'kb-page-head-eyebrow', 'kb-page-head-count', 'kb-glass-choice-hint'];

/** The role the table gives an element, ignoring `data-kb-enter` (which the caller reads first). */
function tableRole(el: HTMLElement, withControls: boolean = true): EntranceRole | null {
  const c = el.classList;
  if (c.contains('kb-page-head-slab')) return 'slab';
  if (c.contains('kb-page-head-title-text')) return 'title';
  if (c.contains('kb-glass-tab-bar')) return 'bar';
  if (c.contains('kb-glass-tab')) return 'tab';
  if (c.contains('kb-glass-tag')) return 'tag';
  if (c.contains('kb-pip') || c.contains('kb-orb')) return 'count';
  if (c.contains('kb-glass-pane')) return 'pane';
  if (c.contains('kb-glass-choice')) return 'group';
  const tag = el.localName;
  if (c.contains('kb-glass-stat') || tag === 'tr' || tag === 'li') return 'row';
  if (tag === 'h2' || tag === 'h3' || tag === 'h4') return 'heading';
  if (['p', 'dt', 'dd', 'th', 'td', 'legend'].includes(tag) || TEXT_CLASSES.some((k) => c.contains(k))) return 'text';
  // Reached only by a strip that is not a Pane: the real PageHead's strip is a Pane kind="bar", which reads as `pane` above.
  if (c.contains('kb-page-head-strip')) return 'control';
  return withControls && isControlTag(el) ? 'control' : null;
}

/** The table's last line: an element that is a control by its tag, whatever its classes (an earlier line is checked first by the caller). */
function isControlTag(el: HTMLElement): boolean {
  const tag = el.localName;
  if (tag === 'a') return el.hasAttribute('href');
  if (tag === 'input') return (el.getAttribute('type') ?? '').toLowerCase() !== 'hidden';
  return tag === 'button' || tag === 'select' || tag === 'textarea' || tag === 'label' || tag === 'summary';
}

/** Whether something inside `el`, at any depth, is a part: a role from `data-kb-enter` or a line of the table other than the control line, and nothing between left out. */
function holdsPart(el: HTMLElement): boolean {
  for (const child of Array.from(el.children) as HTMLElement[]) {
    if (isLeftOut(child)) continue;
    const given = child.getAttribute('data-kb-enter');
    if ((given !== null && ROLES.has(given)) || tableRole(child, false) !== null || holdsPart(child)) return true;
  }
  return false;
}

function isLeftOut(el: HTMLElement): boolean {
  return (
    el.getAttribute('data-kb-enter') === 'none' ||
    el.hasAttribute('hidden') ||
    el.hasAttribute('data-kb-exiting') ||
    el.classList.contains('kb-visually-hidden') ||
    el.classList.contains('kb-glass-menu')
  );
}

export function readEntrants(screen: HTMLElement, viewport: number = window.innerHeight): Found[] {
  const out: Found[] = [];

  /** `host` is the index of the nearest entrant above, -1 for none. */
  function walk(parent: HTMLElement, host: number, inHead: boolean): void {
    for (const el of Array.from(parent.children) as HTMLElement[]) {
      if (out.length >= MAX_ENTRANTS) return;
      if (isLeftOut(el)) continue;

      const given = el.getAttribute('data-kb-enter');
      const fromData = given !== null && ROLES.has(given);
      const role: EntranceRole | null = fromData ? (given as EntranceRole) : tableRole(el);
      const head = inHead || el.classList.contains('kb-page-head');

      if (role === null) {
        walk(el, host, head);
        continue;
      }

      // A control by its tag rides with what carries it, or is a wrapper of parts: it is no entrant, and what is inside it is read.
      if (!fromData && role === 'control' && tableRole(el, false) === null) {
        const above = host >= 0 ? out[host]! : null;
        const rides = above !== null && (!['pane', 'group', 'row'].includes(above.role) || (above.role === 'row' && !holdsPart(above.el)));
        if (rides || holdsPart(el)) {
          walk(el, host, head);
          continue;
        }
      }

      // Prose inside prose is never measured: what is inside it is still read.
      if (!fromData && (role === 'heading' || role === 'text') && host >= 0 && PROSE_HOSTS.has(out[host]!.role)) {
        walk(el, host, head);
        continue;
      }

      const box = el.getBoundingClientRect();
      if (box.top > viewport || box.bottom < 0) {
        // A row below the window takes every later sibling with it, unmeasured.
        if (role === 'row' && box.top > viewport) return;
        continue;
      }

      const index = out.length;
      out.push({ el, role, within: head ? -1 : host, head });
      walk(el, index, head);
    }
  }

  walk(screen, -1, false);
  return out;
}
