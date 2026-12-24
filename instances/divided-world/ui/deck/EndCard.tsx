/**
 * The Effects Deck's end card (`view=end`; issue #2545, the mock-up the owner chose in docs/research/2026-12-24-deck-end-card/): Divided World's coin above
 * the title, the coin's middle line running on across the whole picture, "Divided World" on the card titles' two slabs (label.css) and "dw.gripe" on a plate
 * of its own. Above the line the board's six themes open one over another (Skins.tsx); under it the haze moves. No other words. end.css has the looks and the
 * movements, which play as the card mounts.
 *
 * The coin is a solid: two faces, each drawn from the site's own coin.svg, and a rim of flat facets between them, filled with discs. The drawing has a dark ring at its
 * edge, so each face carries the line on across the ring to its seam (end.css), and the line meets the coin with no gap.
 */
import { type CSSProperties } from 'react';
import { PageTitle } from '../../../../engine/ui/title.ts';
import coinUrl from '../icon/coin.svg?url';
import { Skins } from './Skins.tsx';
import './label.css';
import './end.css';

/** The rim's facets, 3.75 degrees each: two of them span the seam's 7.6 degrees at each side of the coin (end.css colors them by their place). */
const FACETS = Array.from({ length: 96 }, (_, i) => ({ '--i': i }) as CSSProperties);
/** The discs that fill it, two pixels of the mock-up apart from face to face: without them the dark behind shows as hairlines where two facets meet. */
const DISCS = Array.from({ length: 17 }, (_, i) => ({ '--i': i - 8 }) as CSSProperties);

export function EndCard() {
  return (
    <div className="kb-deck-end">
      <PageTitle page="Divided World" />
      <div className="kb-deck-end-card">
        <Skins />
        <div className="kb-deck-end-line" />
        <div className="kb-deck-end-drop" aria-hidden="true">
          <div className="kb-deck-end-coin">
            {DISCS.map((at, i) => <i key={i} className="kb-deck-end-disc" style={at} />)}
            {FACETS.map((at, i) => <i key={i} className="kb-deck-end-facet" style={at} />)}
            <div className="kb-deck-end-face" data-side="back"><img src={coinUrl} alt="" decoding="sync" /></div>
            <div className="kb-deck-end-face" data-side="front"><img src={coinUrl} alt="" decoding="sync" /></div>
          </div>
        </div>
        <div className="kb-deck-end-title">
          <div className="kb-deck-slab kb-deck-back" />
          <div className="kb-deck-slab kb-deck-front" />
          <h1><span>Divided</span> <span>World</span></h1>
        </div>
        <div className="kb-deck-end-site">
          <div className="kb-deck-slab" />
          <p>dw.gripe</p>
        </div>
      </div>
    </div>
  );
}
