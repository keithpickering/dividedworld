/**
 * Gabe's Polaroid (docs/plans/2026-12-20-guide-polaroid-design.md, sections 2.2 to 2.5): the picture the Strategy Guide's introduction pins
 * beside its first words (asides.tsx). Off-white paper with a light grain, the photo in a window inset in it, a deeper bottom border and no
 * caption, tilted 3.5° clockwise, pinned at the top center by a red pushpin, with its bottom-right corner lifted. The photo is a `PixelArt`
 * (engine/ui/pixel-art.tsx), so each sprite pixel stays a square with a clean edge at the tilt.
 *
 * It draws at the width its box gives it, every measure in proportion to that width (polaroid.css), so the same Polaroid is the desktop's and
 * the phone's. The paper and its photo turn together; the lifted corner's shadow turns with them; the pin does not. The figure around it
 * names it for a screen reader, so nothing here is read. The frame around it is a plain block that holds the phone's space above the pin
 * (polaroid.css), as padding, so that the space is not collapsed into the figure's own margin. It is a physical object drawn with its own soft shadows, so its root is marked
 * `data-kb-art`: the glass's rest rule (e2e/glass-rest.spec.ts) reads what stands inside a drawn object as that object's own world.
 *
 * It arrives by being pinned up (polaroid.css): the sheet is held to the page, the pin goes in, and the sheet, let go, swings from the pin to
 * its tilt. The sheet and its shadow are one hanging piece for that, which rests with no transform of its own.
 */
import type { ReactElement } from 'react';
import { PixelArt, type PixelArtModule } from '../../../../engine/ui/pixel-art.tsx';
import './polaroid.css';

export function Polaroid({ art }: { readonly art: PixelArtModule }): ReactElement {
  return (
    <div className="dw-polaroid-frame">
      <div className="dw-polaroid" data-kb-art>
        <div className="dw-polaroid-hang">
          <div className="dw-polaroid-lift" />
          <div className="dw-polaroid-paper">
            <div className="dw-polaroid-face" />
            <div className="dw-polaroid-window">
              <PixelArt art={art} />
            </div>
          </div>
        </div>
        <span className="dw-polaroid-pin" />
      </div>
    </div>
  );
}
