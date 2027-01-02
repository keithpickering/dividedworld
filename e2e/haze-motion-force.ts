import type { Page } from '@playwright/test';

/**
 * Forces the haze loop's can-play check true, for the one spec that draws the loop (e2e/haze-motion.spec.ts; the plan's Task 10). The test runners have no
 * GPU and no AV1 or VP9 hardware, so engine/ui/glass/haze-motion.ts's check sends them the still haze, as it should, and every other spec keeps it. A player's page
 * has no switch for this: it reads the browser's own capabilities (WebGL made with `failIfMajorPerformanceCaveat`, the unmasked renderer's name, MediaCapabilities)
 * and nothing here is read by it. The spec says the browser has what it lacks, by an init script run before the page's own scripts, as the harness's other
 * specs fix the capabilities they need (reduced motion by the context's emulation, the Smoke level and the motion feel by the root's marks):
 *
 *  - `decodingInfo` answers every codec is supported, smooth and power efficient (so the first source of a loop is the one chosen);
 *  - a WebGL context asked for with `failIfMajorPerformanceCaveat` is given one without the flag, and the renderer's name reads as a GPU's;
 *  - the page's WebGL contexts are counted, `window.__kbGl` = `{ made, lost, draws, framebuffers }` (a context is lost by `loseContext()`, as the controller's capability probe
 *    and the draw's dispose let theirs go; `draws` are the `drawArrays` calls and `framebuffers` the ones made), so a spec can say how many are live, how many draws a frame
 *    costs and that no offscreen is made;
 *  - with `keepPixels`, a context is made with `preserveDrawingBuffer`, so a spec can read a canvas's own pixels (drawImage, toDataURL) at any time and not only before the browser presents the
 *    frame. A player's page does not ask for it (motion-gl.ts), and what the draw writes is the same;
 *  - with `still`, a video loads its first frame and stands there: `play()` plays nothing, so the loop is `ready` and every canvas draws that frame when it mounts, resizes
 *    or is let go, and no frame is announced after it. For a spec whose subject is a window's own canvas and not the loop's frames (#1556): in the runner's software
 *    renderer, the page's canvas drawing the playing loop behind it costs half of each frame (a frame's upload, its draw, and its read back into the software compositor).
 *
 * Nothing is faked about decoding: Chromium decodes the chosen file itself (AV1 in software, with dav1d; VP9 with libvpx), and the context is the one the runner has (SwiftShader), so
 * what the spec draws is what a GPU would draw, slowly.
 */
export async function forceLoopOn(page: Page, options: { readonly keepPixels?: boolean; readonly still?: boolean } = {}): Promise<void> {
  await page.addInitScript(({ keepPixels, still }: { keepPixels: boolean; still: boolean }) => {
    if (still) HTMLVideoElement.prototype.play = function (this: HTMLVideoElement) { return Promise.resolve(); };
    const caps = navigator.mediaCapabilities;
    if (caps) caps.decodingInfo = () => Promise.resolve({ supported: true, smooth: true, powerEfficient: true, keySystemAccess: null } as MediaCapabilitiesDecodingInfo);
    const getContext = HTMLCanvasElement.prototype.getContext;
    const counted = new WeakSet<HTMLCanvasElement>();
    const counter = { made: 0, lost: 0, draws: 0, framebuffers: 0 };
    (window as unknown as { __kbGl: typeof counter }).__kbGl = counter;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, attributes?: unknown) {
      const attrs = attributes && typeof attributes === 'object' ? { ...(attributes as Record<string, unknown>), failIfMajorPerformanceCaveat: false, ...(kind === 'webgl' || kind === 'webgl2' ? { preserveDrawingBuffer: keepPixels } : {}) } : attributes;
      const made = (getContext as (this: HTMLCanvasElement, k: string, a?: unknown) => unknown).call(this, kind, attrs);
      /* Counted for the spec that checks no context outlives its window: a canvas's first WebGL context is live until it is let go by `loseContext()` (below), which the draw's dispose calls. The browser's own eviction of an old context past its limit is not a release and is not counted. */
      if (made && (kind === 'webgl' || kind === 'webgl2') && !counted.has(this)) {
        counted.add(this);
        counter.made++;
      }
      return made;
    } as typeof HTMLCanvasElement.prototype.getContext;
    const released = new WeakSet<object>();
    const wrapped = new WeakSet<object>();
    for (const proto of [WebGLRenderingContext.prototype, typeof WebGL2RenderingContext === 'undefined' ? null : WebGL2RenderingContext.prototype]) {
      if (!proto) continue;
      const getExtension = proto.getExtension;
      proto.getExtension = function (this: WebGLRenderingContext, name: string) {
        const ext = (getExtension as (this: WebGLRenderingContext, name: string) => unknown).call(this, name) as { loseContext?: () => void } | null;
        if (name === 'WEBGL_lose_context' && ext && !wrapped.has(ext)) {
          wrapped.add(ext);
          const lose = ext.loseContext!.bind(ext);
          const gl = this;
          ext.loseContext = () => { if (!released.has(gl)) { released.add(gl); counter.lost++; } lose(); };
        }
        return ext;
      } as typeof proto.getExtension;
      const drawArrays = proto.drawArrays;
      proto.drawArrays = function (this: WebGLRenderingContext, ...a: Parameters<typeof drawArrays>) { counter.draws++; return drawArrays.apply(this, a); } as typeof proto.drawArrays;
      const createFramebuffer = proto.createFramebuffer;
      proto.createFramebuffer = function (this: WebGLRenderingContext) { counter.framebuffers++; return createFramebuffer.call(this); } as typeof proto.createFramebuffer;
      const getParameter = proto.getParameter;
      /* UNMASKED_RENDERER_WEBGL, which the runner's SwiftShader would answer by name. */
      proto.getParameter = function (this: WebGLRenderingContext, pname: number) { return pname === 0x9246 ? 'ANGLE (e2e forced GPU)' : getParameter.call(this, pname); };
    }
  }, { keepPixels: options.keepPixels === true, still: options.still === true });
}
