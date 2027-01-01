/** Runs a few lines in a Node process of their own, so that its peak of memory is theirs, and gives what they print and that peak. */
import { spawnSync } from 'node:child_process';

/** `lines` read their input from `input`, a Uint8Array, and call `say` once. `imports` is a file beside this one, whose exports are `it`. */
export function peakOf(imports: string, lines: string, input: Uint8Array = new Uint8Array(0)): { said: unknown; megabytes: number } {
  const source = `const it = await import(process.argv[1]);
    const input = new Uint8Array((await import('node:fs')).readFileSync(0));
    const say = (said) => console.log(JSON.stringify({ said, megabytes: Math.round(process.resourceUsage().maxRSS / 1024) }));
    ${lines}`;
  const child = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', '--input-type=module', '-e', source, new URL(imports, import.meta.url).href], { input, encoding: 'utf8' });
  if (child.status !== 0) throw new Error(child.stderr);
  return JSON.parse(child.stdout) as { said: unknown; megabytes: number };
}
