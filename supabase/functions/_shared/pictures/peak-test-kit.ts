/** Runs a few lines in a Node process of their own, so that its peak of memory and its processor time are theirs, and gives what they print and both. */
import { execFileSync } from 'node:child_process';

interface Peak { readonly said: unknown; readonly megabytes: number; readonly seconds: number }

/** `lines` read their input from `input`, a Uint8Array, and call `say` once. `imports` is a file beside this one, whose exports are `it`. */
export function peakOf(imports: string, lines: string, input: Uint8Array = new Uint8Array(0)): Peak {
  const source = `const it = await import(process.argv[1]);
    const input = new Uint8Array((await import('node:fs')).readFileSync(0));
    const say = (said) => console.log(JSON.stringify({ said, megabytes: Math.round(process.resourceUsage().maxRSS / 1024), seconds: (process.cpuUsage().user + process.cpuUsage().system) / 1e6 }));
    ${lines}`;
  const printed = execFileSync(process.execPath, ['--experimental-strip-types', '--no-warnings', '--input-type=module', '-e', source, new URL(imports, import.meta.url).href], { input, encoding: 'utf8' });
  return JSON.parse(printed) as Peak;
}
