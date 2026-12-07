/**
 * The haze worker's entry (field.ts): the page starts it with `new Worker(new URL('./hazeWorker.ts', import.meta.url), { type: 'module' })` and
 * Vite bundles it as a same-origin script, which the site's `script-src 'self'` allows (the foil worker's way, shine/foilWorker.ts). It draws a
 * layer of the field on an OffscreenCanvas with the one drawing there is (haze.ts) and answers with the PNG, so the wait for the shader, which is
 * the whole of a layer's cost where the GL runs on the CPU, is this thread's and not the page's. One job at a time, in the order they come.
 */
import type { FieldLayer } from '../types.ts';
import { drawHaze } from './haze.ts';

/** What the page asks: draw `layer` for `size` CSS pixels into `pixels`, and answer under `id`. */
export interface HazeJob {
  readonly id: number;
  readonly layer: FieldLayer;
  readonly size: { readonly width: number; readonly height: number };
  readonly pixels: { readonly width: number; readonly height: number };
}

/** What the worker answers: the layer's PNG, or the words of why there is none. */
export type HazeAnswer = { readonly id: number; readonly png: Blob } | { readonly id: number; readonly error: string };

/** Draws one job and answers it. The canvas is zeroed and its context lost whatever happens, as the page's own rasterizer does. */
export async function serveHaze(job: HazeJob, post: (answer: HazeAnswer) => void): Promise<void> {
  const canvas = new OffscreenCanvas(1, 1);
  try {
    drawHaze(canvas, job.layer, job.size, job.pixels);
    const png = await canvas.convertToBlob({ type: 'image/png' });
    post({ id: job.id, png });
  } catch (err) {
    post({ id: job.id, error: err instanceof Error ? err.message : String(err) });
  } finally {
    (canvas.getContext('webgl') as WebGLRenderingContext | null)?.getExtension('WEBGL_lose_context')?.loseContext();
    canvas.width = canvas.height = 0;
  }
}

/* Jobs are served one after another: a draw is the worker's whole thread, and its answers come in the order asked. */
let tail: Promise<void> = Promise.resolve();
if (typeof self !== 'undefined' && typeof (self as { WorkerGlobalScope?: unknown }).WorkerGlobalScope !== 'undefined') {
  self.addEventListener('message', (e) => {
    const job = (e as MessageEvent<HazeJob>).data;
    tail = tail.then(() => serveHaze(job, (answer) => (self as unknown as { postMessage(m: HazeAnswer): void }).postMessage(answer)));
  });
}
