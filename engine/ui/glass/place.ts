/**
 * Where an overlay opened by an anchor goes on the Main board's layout (Overlay.tsx; the React
 * picker's, which this was first written for), as numbers: below its button if it fits above the HUD, else above
 * it, else on the roomier side with a height cap (the popover scrolls inside it); held between the
 * window's top and the HUD when its button has scrolled out of view; and pulled back inside the
 * window's left and right edges. Everything is in viewport pixels in, and out relative to
 * the popover's containing block (the container's top-left), which is what an absolute element needs.
 */
/*
 * The HUD, docked at the foot of the window (engine/ui/frame/Hud.tsx gives its element this class): an
 * anchored overlay stays clear of its top edge, and a sheet stands on it, or over it where the room above it is too short (Overlay.tsx).
 */
export const HUD_CLASS = 'kb-hud';
export const HUD_SELECTOR = `.${HUD_CLASS}`;

export interface Box { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }

export interface PlaceInput {
  readonly button: Box;
  /** The popover's containing block. */
  readonly container: Box;
  /** The popover's natural size, uncapped. */
  readonly size: { readonly width: number; readonly height: number };
  readonly viewport: { readonly width: number; readonly height: number };
  /** The top of whatever is fixed at the foot of the window (the HUD); the viewport's height when none. */
  readonly hudTop: number;
  /** Nothing is placed left of this. */
  readonly minLeft?: number;
  readonly gap?: number;
  readonly margin?: number;
}

export interface Placement {
  readonly side: 'below' | 'above';
  readonly top: number;
  readonly left: number;
  /** Set when neither side holds the popover; it scrolls within this. */
  readonly maxHeight: number | null;
  readonly maxWidth: number;
}

/** The browser toolbar's height on a board page (`--kb-toolbar-height`, frame.css), in px; 0 where there is none (glass pages).
 * It is set in rem, so it follows the player's text size; a rem value is resolved against the root's computed font size. */
export function toolbarHeight(): number {
  const root = getComputedStyle(document.documentElement);
  const value = root.getPropertyValue('--kb-toolbar-height').trim();
  const h = parseFloat(value);
  if (!Number.isFinite(h) || h <= 0) return 0;
  if (!value.endsWith('rem')) return h;
  const rootSize = parseFloat(root.fontSize);
  return h * (Number.isFinite(rootSize) && rootSize > 0 ? rootSize : 16);
}

export function placePopover({ button, container, size, viewport, hudTop, minLeft = 0, gap = 4, margin = 4 }: PlaceInput): Placement {
  const below = hudTop - button.bottom - gap - margin;
  /* The top of the room: the margin below the window's top, and below the browser toolbar where the page has one. */
  const floor = margin + toolbarHeight();
  const above = button.top - gap - floor;
  const side = size.height <= below || (size.height > above && below >= above) ? 'below' : 'above';
  const room = side === 'below' ? below : above;
  const capped = size.height > room;
  const height = capped ? Math.max(0, room) : size.height;
  /* An anchor scrolled out of the window would take the popover with it: it is held inside, between the window's top and the HUD. */
  const edge = Math.min(Math.max(side === 'below' ? button.bottom + gap : button.top - gap - height, floor), Math.max(floor, hudTop - margin - height));
  const maxWidth = viewport.width - minLeft - 2 * margin;
  const width = Math.min(size.width, maxWidth);
  const left = Math.min(Math.max(container.left, minLeft + margin), viewport.width - margin - width);
  return { side, top: edge - container.top, left: left - container.left, maxHeight: capped ? height : null, maxWidth };
}

/**
 * The HUD's top edge in the window; the window's foot where there is no HUD, or one that is not laid out (hidden, collapsed, detached: no height).
 * A rail at the side (side.ts) stands on none of the foot: there it is the window's foot, or the top of a late settlement's note, which does.
 */
export function hudTopOf(viewportHeight: number): number {
  if (document.documentElement.getAttribute('data-kb-hud') === 'side') {
    const note = document.querySelector(`${HUD_SELECTOR} .kb-hud-late`)?.getBoundingClientRect();
    return note && note.height > 0 ? Math.min(note.top, viewportHeight) : viewportHeight;
  }
  const hud = document.querySelector(HUD_SELECTOR)?.getBoundingClientRect();
  return hud && hud.height > 0 ? Math.min(hud.top, viewportHeight) : viewportHeight;
}
