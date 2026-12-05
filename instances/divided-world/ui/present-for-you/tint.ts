/**
 * Present For You's tint (docs/plans/2026-12-05-present-renders-design.md, section 2; the arithmetic is `composite` in
 * docs/research/2026-12-05-present-renders/present.py, which its self-check compares with a direct render). Pure: no DOM, only arrays.
 *
 * Each frame is rendered in layers: the paper (the whole box in white), the ribbon (white, cut out where the box hides it), the shine (black, the light
 * the surfaces reflect) and, on the sheets that show the box's inside, the inside (the cardboard, lit, never tinted). In linear light, premultiplied:
 *   cw = paperColor x exposure x lin(paper) x paperAlpha
 *   cw = cw x (1 - insideAlpha) + exposure x lin(inside) x insideAlpha      (when there is an inside)
 *   cr = ribbonColor x exposure x lin(ribbon) x ribbonAlpha
 *   a  = ribbonAlpha + (1 - ribbonAlpha) x paperAlpha
 *   p  = cr + (1 - ribbonAlpha) x cw + lin(shine) x shineAlpha
 * and the pixel is sRGB(p / a) with alpha a, clamped. CSS blends are not used: they work in screen color and wash the darks out.
 */

/** sRGB byte to linear light, the 256 values the arithmetic reads. */
export const LINEAR: Float64Array = Float64Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

/** Linear light to an sRGB byte, clamped to 0..255. */
const toByte = (v: number): number => {
  const c = v <= 0 ? 0 : v >= 1 ? 1 : v;
  return Math.round((c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055) * 255);
};

/** `#rrggbb` as linear-light channels. */
export function linearOfHex(hex: string): [number, number, number] {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`a color is #rrggbb, not ${JSON.stringify(hex)}`);
  const n = parseInt(m[1]!, 16);
  return [LINEAR[(n >> 16) & 255]!, LINEAR[(n >> 8) & 255]!, LINEAR[n & 255]!];
}

export interface TintColors { readonly paper: string; readonly ribbon: string }

/**
 * Combines one sheet's layers (RGBA, one size) into the tinted sheet. `inside` is null for a sheet that shows none (rest, shake).
 * Returns a new array; the inputs are untouched.
 */
export function tintPixels(
  paper: Uint8ClampedArray, ribbon: Uint8ClampedArray, shine: Uint8ClampedArray, inside: Uint8ClampedArray | null,
  colors: TintColors, exposure: number,
): Uint8ClampedArray {
  const n = paper.length;
  if (ribbon.length !== n || shine.length !== n || (inside && inside.length !== n)) throw new Error('the layers are not one size');
  const pc = linearOfHex(colors.paper).map((c) => c * exposure);
  const rc = linearOfHex(colors.ribbon).map((c) => c * exposure);
  const out = new Uint8ClampedArray(n);
  for (let i = 0; i < n; i += 4) {
    const pa = paper[i + 3]! / 255;
    const ra = ribbon[i + 3]! / 255;
    const sa = shine[i + 3]! / 255;
    const ia = inside ? inside[i + 3]! / 255 : 0;
    const a = ra + (1 - ra) * pa;
    for (let k = 0; k < 3; k++) {
      let cw = pc[k]! * LINEAR[paper[i + k]!]! * pa;
      if (inside) cw = cw * (1 - ia) + exposure * LINEAR[inside[i + k]!]! * ia;
      const cr = rc[k]! * LINEAR[ribbon[i + k]!]! * ra;
      const p = cr + (1 - ra) * cw + LINEAR[shine[i + k]!]! * sa;
      out[i + k] = toByte(p / Math.max(a, 1e-6));
    }
    out[i + 3] = Math.round(a * 255);
  }
  return out;
}
