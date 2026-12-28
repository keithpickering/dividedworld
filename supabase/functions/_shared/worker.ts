/**
 * How long this worker has been up, and the longest it can be: what a function that makes several long calls in one run reads before it starts one
 * (docs/plans/2026-12-24-old-voice-pieces-design.md, section 3.3). The platform ends an Edge Function's worker 150 seconds after it started on the
 * Free plan, whatever it is doing, and a request may reach a worker that has already served others, so the time is counted from the module's load
 * and never from the request. It is the shortest limit the platform has: a plan with a longer one only hands on earlier than it must.
 */
export const WORKER_LIFE_MS = 150_000;

const LOADED = performance.now();
/** Milliseconds since this module loaded. */
export const workerAge = (): number => performance.now() - LOADED;
