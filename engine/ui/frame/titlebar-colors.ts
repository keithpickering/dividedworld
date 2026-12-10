/**
 * The title bar's default colors, as tokens.css holds them (--kb-titlebar-default-from and -to, Windows' own navy and light blue), read back from the
 * root as `#rrggbb`: what the Settings fields show and the splash record saves while the player has chosen none. A root with no tokens (no stylesheet
 * yet) gives an empty string, which the splash record refuses, so nothing is written and the splash's own fallback holds.
 */
const HEX = /^#[0-9a-f]{6}$/u;

function token(doc: Document, name: string): string {
  const view = doc.defaultView;
  if (!view) return '';
  const value = view.getComputedStyle(doc.documentElement).getPropertyValue(name).trim().toLowerCase();
  return HEX.test(value) ? value : '';
}

export function titlebarDefaults(doc: Document = document): { readonly start: string; readonly end: string } {
  return { start: token(doc, '--kb-titlebar-default-from'), end: token(doc, '--kb-titlebar-default-to') };
}
