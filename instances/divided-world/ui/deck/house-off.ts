/**
 * The House theme off a film stage's page, for as long as the stage is on it (#2585).
 *
 * A story's page carries House's sheet in its own bundle (.storybook/preview.tsx), so whatever another theme leaves unset kept House's value there:
 * its coin, its banner's light, its buttons' discs. The site puts one theme on over the engine's tokens, and so do the film's stages: House's bundled rules come off
 * as a stage mounts, and the theme link (`link#kb-theme`, engine/ui/appearance.ts) is then the page's only theme, House included when House is the look.
 *
 * The rules are taken out one at a time because they are bundled with the stories' other styles in one sheet, which cannot be switched off for them,
 * and because the site's policy (style-src 'self') refuses a style element that could hold them apart.
 */
import house from '../theme.css?inline';

/** What a rule is, whatever its values' spelling (the bundle's minifier may write one otherwise): its selector or condition, and the properties or rules it holds. */
function shape(rule: CSSRule): string {
  if ('selectorText' in rule) { const r = rule as CSSStyleRule; return `${r.selectorText}{${[...r.style].sort().join(';')}}`; }
  if ('cssRules' in rule) { const r = rule as CSSMediaRule; return `@media ${r.media?.mediaText ?? ''}{${[...r.cssRules].map(shape).join('')}}`; }
  return rule.cssText;
}

/** Takes House's rules out of every sheet on the page but the theme link's own, and returns what puts them back where they were. */
export function takeHouseOff(doc: Document): () => void {
  const own = new CSSStyleSheet();
  own.replaceSync(house);
  const shapes = new Set([...own.cssRules].map(shape));
  const taken: { readonly sheet: CSSStyleSheet; readonly at: number; readonly text: string }[] = [];
  for (const sheet of doc.styleSheets) {
    if (sheet.ownerNode instanceof Element && sheet.ownerNode.id === 'kb-theme') continue;
    /* From the last to the first, so an index still to come does not move. */
    for (let at = sheet.cssRules.length - 1; at >= 0; at--) {
      const rule = sheet.cssRules[at]!;
      if (!shapes.has(shape(rule))) continue;
      taken.push({ sheet, at, text: rule.cssText });
      sheet.deleteRule(at);
    }
  }
  return () => { for (const { sheet, at, text } of taken.splice(0).reverse()) sheet.insertRule(text, at); };
}
