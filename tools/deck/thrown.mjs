/**
 * What a Steel Chair play threw: nine plays in ten a chair, the rest a can, a ladder or an extinguisher, rolled from the play's id
 * (instances/divided-world/ui/steel-chair/objects.ts `objectOf`). A take that wants the chair asks, once the play has an id, and `deck.spare(n)` spends ids
 * before the play when it does not get one. Plain node cannot import the .ts, so the answer is the engine's own, asked of a child node that strips its types.
 */
import { spawnSync } from 'node:child_process';

export function thrownObject(playId) {
  const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings=ExperimentalWarning', '--input-type=module', '-e',
    `import { objectOf } from './instances/divided-world/ui/steel-chair/objects.ts'; console.log(objectOf(process.argv[1]));`, playId], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`could not ask objectOf for ${playId}: ${r.stderr}`);
  return r.stdout.trim();
}
