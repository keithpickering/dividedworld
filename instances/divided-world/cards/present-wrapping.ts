/**
 * Present For You's wrapping (docs/plans/2026-12-05-present-renders-design.md, section 2): the papers and ribbons a giver picks from, each a key the box's
 * configuration stores, a name the form says, and the color the page tints the rendered box with. Pure, read by the card's rules and its screens. The giver
 * chooses; nothing here is computed from what the box holds.
 */
export interface Wrap { readonly key: string; readonly name: string; readonly hex: string }

export const PAPERS: readonly Wrap[] = Object.freeze([
  { key: 'cherry', name: 'Cherry', hex: '#c8202a' },
  { key: 'forest', name: 'Forest', hex: '#1f8a3c' },
  { key: 'royal', name: 'Royal', hex: '#1f3fd6' },
  { key: 'grape', name: 'Grape', hex: '#6a2fb8' },
  { key: 'bubblegum', name: 'Bubblegum', hex: '#ff6fae' },
  { key: 'marigold', name: 'Marigold', hex: '#e3a920' },
  { key: 'teal', name: 'Teal', hex: '#1aa3a3' },
  { key: 'tangerine', name: 'Tangerine', hex: '#f07a1a' },
  { key: 'midnight', name: 'Midnight', hex: '#24242c' },
  { key: 'snow', name: 'Snow', hex: '#f2efe8' },
]);

export const RIBBONS: readonly Wrap[] = Object.freeze([
  { key: 'gold', name: 'Gold', hex: '#ffd23f' },
  { key: 'red', name: 'Red', hex: '#d01818' },
  { key: 'white', name: 'White', hex: '#f4f1e8' },
  { key: 'silver', name: 'Silver', hex: '#b8bcc4' },
  { key: 'sky', name: 'Sky', hex: '#2fb8d8' },
  { key: 'violet', name: 'Violet', hex: '#7a1fa8' },
  { key: 'green', name: 'Green', hex: '#2fa84a' },
  { key: 'pink', name: 'Pink', hex: '#ff5fa0' },
  { key: 'blue', name: 'Blue', hex: '#2050e0' },
  { key: 'black', name: 'Black', hex: '#18181c' },
]);

export interface Wrapping { readonly paper: string; readonly ribbon: string }

/** What a box played with no wrapping (one played before the wrapping existed, or a caller that sends `{}`) is drawn in. */
export const DEFAULT_WRAP: Wrapping = Object.freeze({ paper: 'cherry', ribbon: 'gold' });

export const paperOf = (key: string): Wrap => PAPERS.find((p) => p.key === key) ?? PAPERS.find((p) => p.key === DEFAULT_WRAP.paper)!;
export const ribbonOf = (key: string): Wrap => RIBBONS.find((r) => r.key === key) ?? RIBBONS.find((r) => r.key === DEFAULT_WRAP.ribbon)!;
