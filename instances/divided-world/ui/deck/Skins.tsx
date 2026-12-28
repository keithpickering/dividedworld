/**
 * The board's six themes above the end card's line (EndCard.tsx; the mock-up the owner chose is docs/research/2026-12-24-deck-end-card/end-card-skins.html):
 * each theme's banner fills the half, and opens in a circle over the one before it. The order goes from dark to white once only, so nothing that large flashes, and
 * no black banner opens over another, where its circle could not be seen.
 *
 * Each banner is the board's own, from the theme's own sheet, so a theme changed later changes here: the element is a `.kb-banner` (frame.css draws it), and
 * the engine's tokens and the theme's are put on it in place of the page, as the site puts them on the page. So none shows another's, nor the page's.
 */
import { type CSSProperties, useLayoutEffect } from 'react';
import tokens from '../../../../engine/ui/tokens.css?raw';
import '../../../../engine/ui/frame/frame.css';
import FanSiteToy from '../fan-site-toy/Toy.tsx';
import { TILE, WALK } from '../fan-site-toy/numbers.ts';
import house from '../theme.css?raw';
import blueSteel from '../themes/blue-steel.css?raw';
import fanSite from '../themes/fan-site.css?raw';
import hotRod from '../themes/hot-rod.css?raw';
import midnight from '../themes/midnight.css?raw';
import minimalGreen from '../themes/minimal-green.css?raw';
import flames from './flames.png?url';
import './skins.css';

/** The themes in the order they open, by the instance's own keys (`hot-rod` is Hot Debate). House stays to the end. */
export const SKINS = [
  { key: 'fan-site', mode: 'dark', sheet: fanSite },
  { key: 'hot-rod', mode: 'dark', sheet: hotRod },
  { key: 'midnight', mode: 'dark', sheet: midnight },
  { key: 'minimal-green', mode: 'dark', sheet: minimalGreen },
  { key: 'blue-steel', mode: 'light', sheet: blueSteel },
  { key: 'house', mode: 'light', sheet: house },
] as const;

/** The engine's tokens and then each theme's, on its own banner where the site has them on the page: `:where` leaves each rule the weight it has there. */
export const skinSheet = (): string => tokens.replaceAll(':root', '.kb-deck-skin')
  + SKINS.map((s) => s.sheet.replaceAll(':root', `.kb-deck-skin:where([data-skin="${s.key}"])`)).join('');

/** The banner's size on the board, in its own pixels: skins.css enlarges it to the half. */
const WIDTH = 768, HEIGHT = 156;
/** Fan Site's level is drawn by chance, here the same each time. Its coin keeps off `CLEAR`, where the end card's own coin stands. */
const chance = () => 0.5;
const CLEAR = [{ x: 294, y: 0, width: 180, height: HEIGHT }];

export function Skins() {
  /* The page's policy takes no written style element, so the sheet is made here. */
  useLayoutEffect(() => {
    if (!document.adoptedStyleSheets) return;
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(skinSheet());
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    return () => { document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== sheet); };
  }, []);
  return (
    <div className="kb-deck-end-skins" aria-hidden="true" inert>
      {SKINS.map((s, i) => (
        <div key={s.key} className="kb-deck-skin" data-skin={s.key} data-kb-mode={s.mode} style={{ '--i': i } as CSSProperties}>
          <div className="kb-banner" data-kb-toy={s.key === 'fan-site' ? '' : undefined}>
            {s.key === 'fan-site' && (
              <div className="kb-banner-toy" style={{ '--walk': `${WALK * TILE}px` } as CSSProperties}>
                <FanSiteToy width={WIDTH} height={HEIGHT} random={chance} clear={CLEAR} />
              </div>
            )}
            {s.key === 'hot-rod' && <div className="kb-deck-skin-fire" style={{ backgroundImage: `url("${flames}")` }} />}
            {s.key === 'minimal-green' && <div className="kb-deck-skin-bar" />}
          </div>
        </div>
      ))}
    </div>
  );
}
