/**
 * The Front Door's thread (instances/divided-world/ui/front-door.ts), read for a take that shows it: `{ title, cast: { <key>: <name> }, posts: [{ by, body,
 * plays }] }`, the words as the file has them. Plain node cannot import that file: it imports .ts modules and pictures with `?url`, which a bundler answers.
 * So a child node strips the types and answers every `?url` picture with an empty string (a post's `[img]` is then `[img][/img]`: the take names the address
 * the camera serves), as tools/deck/thrown.mjs asks the engine. The file is found from this one, not the working directory.
 */
import { spawnSync } from 'node:child_process';

const FRONT_DOOR = new URL('../../instances/divided-world/ui/front-door.ts', import.meta.url).href;

const CHILD = `
import { registerHooks } from 'node:module';
registerHooks({
  resolve: (specifier, context, next) => (specifier.endsWith('?url') ? { url: 'data:text/javascript,export default ""', shortCircuit: true } : next(specifier, context)),
});
const { frontDoor: { title, cast, posts } } = await import(${JSON.stringify(FRONT_DOOR)});
console.log(JSON.stringify({
  title,
  cast: Object.fromEntries(cast.map((c) => [c.key, c.name])),
  posts: posts.map(({ by, body, plays = [] }) => ({ by, body, plays })),
}));
`;

export function frontDoorThread() {
  const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings=ExperimentalWarning', '--input-type=module', '-e', CHILD], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`could not read the Front Door's thread: ${r.stderr}`);
  return JSON.parse(r.stdout);
}
