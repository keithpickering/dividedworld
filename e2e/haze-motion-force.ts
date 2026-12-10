import type { Page } from '@playwright/test';

/**
 * Forces the haze loop's can-play check true, for the one spec that draws the loop (e2e/haze-motion.spec.ts; the plan's Task 10). The test runners have no
 * GPU and no AV1 hardware, so engine/ui/glass/haze-motion.ts's check sends them the still haze, as it should, and every other spec keeps it. A player's page
 * has no switch for this: it reads the browser's own capabilities (WebGL made with `failIfMajorPerformanceCaveat`, the unmasked renderer's name, MediaCapabilities)
 * and nothing here is read by it. The spec says the browser has what it lacks, by an init script run before the page's own scripts, as the harness's other
 * specs fix the capabilities they need (reduced motion by the context's emulation, the Smoke level and the motion feel by the root's marks):
 *
 *  - `decodingInfo` answers AV1 is supported, smooth and power efficient;
 *  - a WebGL context asked for with `failIfMajorPerformanceCaveat` is given one without the flag, and the renderer's name reads as a GPU's.
 *
 * Nothing is faked about decoding: Chromium decodes the AV1 file itself (in software, with dav1d), and the context is the one the runner has (SwiftShader), so
 * what the spec draws is what a GPU would draw, slowly.
 */
export async function forceLoopOn(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const caps = navigator.mediaCapabilities;
    if (caps) caps.decodingInfo = () => Promise.resolve({ supported: true, smooth: true, powerEfficient: true, keySystemAccess: null } as MediaCapabilitiesDecodingInfo);
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, attributes?: unknown) {
      const attrs = attributes && typeof attributes === 'object' ? { ...(attributes as Record<string, unknown>), failIfMajorPerformanceCaveat: false } : attributes;
      return (getContext as (this: HTMLCanvasElement, k: string, a?: unknown) => unknown).call(this, kind, attrs);
    } as typeof HTMLCanvasElement.prototype.getContext;
    for (const proto of [WebGLRenderingContext.prototype, typeof WebGL2RenderingContext === 'undefined' ? null : WebGL2RenderingContext.prototype]) {
      if (!proto) continue;
      const getParameter = proto.getParameter;
      /* UNMASKED_RENDERER_WEBGL, which the runner's SwiftShader would answer by name. */
      proto.getParameter = function (this: WebGLRenderingContext, pname: number) { return pname === 0x9246 ? 'ANGLE (e2e forced GPU)' : getParameter.call(this, pname); };
    }
  });
}
