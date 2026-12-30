/**
 * A copy's canvases, made plain images (docs/plans/2026-12-28-cut-to-pieces-plan.md, Task 4). A browser gives every canvas that has been drawn on a layer of its own, and sorts them all again at each frame of a drag: 48 pieces
 * under ink or glitter have about 50 to 110, and dragged at 43 to 53 frames a second at 6x CPU, against 60 with none. An image is painted into its piece's own layer.
 */

/**
 * Swaps each canvas in `copy` for a copy of it that was never drawn on, with the drawing as its background. It stays a canvas, so every rule and every box that was its is still its own. The drawing stands until its image can be
 * painted, so nothing blinks; one that cannot be read (a picture from elsewhere) or decoded stays a canvas.
 */
export async function flatten(copy: HTMLElement): Promise<void> {
  await Promise.all([...copy.querySelectorAll('canvas')].map(async (was) => {
    try {
      const is = was.cloneNode(false) as HTMLCanvasElement;
      is.width = is.height = 1;
      if (was.style.visibility !== 'hidden') {
        const image = new Image();
        image.src = was.toDataURL();
        await image.decode();
        for (const [name, value] of [['image', `url("${image.src}")`], ['origin', 'content-box'], ['size', '100% 100%'], ['repeat', 'no-repeat'], ['position', '0 0']]) is.style.setProperty(`background-${name}`, value!, 'important');
      }
      was.replaceWith(is);
    } catch { /* it stays a canvas */ }
  }));
}
