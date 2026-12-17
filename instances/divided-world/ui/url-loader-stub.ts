/**
 * For the node:test files that import `sounds.ts`: it imports each file as `?url`, which Vite resolves and Node does not. Importing this module registers a loader hook that
 * answers those imports with `vite-url:` and the file's path, so a test can tell a bundler URL from a bare path string, as a production build would give a hashed asset URL.
 */
import { register } from 'node:module';

register(
  'data:text/javascript,' +
    encodeURIComponent(`
export async function resolve(specifier, context, next) {
  if (specifier.endsWith('.mp3?url') || specifier.endsWith('.wav?url')) return { url: 'data:text/javascript,' + encodeURIComponent('export default ' + JSON.stringify('vite-url:' + specifier.slice(0, -4))), shortCircuit: true };
  return next(specifier, context);
}`),
  import.meta.url,
);
