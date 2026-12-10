/**
 * The title bar's default colors, as tokens.css holds them (--kb-titlebar-default-from and -to, Windows' own navy and light blue), read back from the
 * root as `#rrggbb` (resolved by the browser where the stylesheet gives a name, as a minified one does): what the Settings fields show and the splash record saves while the player has chosen none. A root with no tokens (no stylesheet
 * yet) gives an empty string, which the splash record refuses, so nothing is written and the splash's own fallback holds.
 */
const HEX = /^#[0-9a-f]{6}$/u;

/* A color as `#rrggbb`: already that, or whatever the browser resolves it to (the production stylesheet is minified, and the minifier writes #000080 as `navy`, which a root reads back as that word). */
function hexOf(doc: Document, text: string): string {
  if (HEX.test(text)) return text;
  const view = doc.defaultView;
  const host = doc.body ?? doc.documentElement;
  if (!view || !host || text === '') return '';
  const probe = doc.createElement('span');
  probe.hidden = true;
  try {
    probe.style.color = text;
    if (probe.style.color === '') return '';
    host.append(probe);
    const rgb = /^rgb\((\d+), (\d+), (\d+)\)$/u.exec(view.getComputedStyle(probe).color.trim());
    return rgb ? `#${[rgb[1], rgb[2], rgb[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('')}` : '';
  } finally { probe.remove(); }
}

function token(doc: Document, name: string): string {
  const view = doc.defaultView;
  if (!view) return '';
  return hexOf(doc, view.getComputedStyle(doc.documentElement).getPropertyValue(name).trim().toLowerCase());
}

export function titlebarDefaults(doc: Document = document): { readonly start: string; readonly end: string } {
  return { start: token(doc, '--kb-titlebar-default-from'), end: token(doc, '--kb-titlebar-default-to') };
}
