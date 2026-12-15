// Reading a screen's markup into the entrants an entrance plays (the glass entrances plan, Task 2).
// It reads only: it starts no animation, changes nothing in the document, and imports types alone.
import type { EntranceRole } from './entrance.ts';

export const MAX_ENTRANTS = 240;
export interface Found { readonly el: HTMLElement; readonly role: EntranceRole; readonly within: number; readonly head: boolean }

const ROLES: ReadonlySet<string> = new Set([
  'slab', 'title', 'pane', 'group', 'row', 'heading', 'text', 'tab', 'bar', 'tag', 'figure', 'count', 'picture', 'control',
]);
const PROSE_HOSTS: ReadonlySet<EntranceRole> = new Set<EntranceRole>(['heading', 'text', 'tab', 'control']);
const TEXT_CLASSES = ['kb-page-head-lead', 'kb-page-head-eyebrow', 'kb-page-head-count', 'kb-glass-choice-hint'];

/** The role the table gives an element, ignoring `data-kb-enter` (which the caller reads first). */
function tableRole(el: HTMLElement): EntranceRole | null {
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
  if (c.contains('kb-page-head-strip')) return 'control';
  return null;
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

      const box = el.getBoundingClientRect();
      if (box.top > viewport || box.bottom < 0) {
        // A row below the window takes every later sibling with it, unmeasured.
        if (role === 'row' && box.top > viewport) return;
        continue;
      }

      const prose = !fromData && (role === 'heading' || role === 'text');
      if (prose && host >= 0 && PROSE_HOSTS.has(out[host]!.role)) {
        walk(el, host, head);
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
