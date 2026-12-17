Record, written 2026-12-17.

# The mutation check's sandbox reads node_modules: plan

Carries out `docs/plans/2026-12-17-mutation-sandbox-fs-design.md`. One PR from `main`, which closes #1821. Its
acceptance pack is `docs/plans/2026-12-17-mutation-sandbox-fs-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-17-mutation-sandbox-fs-acceptance`).

The builder writes its own failing test first and shows the red run before writing the code. During the task, run only
`node tools/test-mutants.mjs` and the task's acceptance test. Run `npm run typecheck` and `npm run build` once at the
end, and put the tail in the PR. No database, bucket or connector is touched.

**Release order.** Tools only; nothing ships in the bundle. One release.

**The layers.** Tools only. Nothing here names an instance, and nothing in the engine or an instance changes.

**The masks, ways out, screens, copy.** None: no player sees or reaches anything this changes.

## Task 1. Stryker's vitest runs read the sandbox's node_modules

Model: sonnet

**Files:** `tools/check-mutants.mjs` (`VITEST_SANDBOX_CONFIG` and `writeVitestConfig`, both new; `strykerConfig`'s
vitest config points `configFile` at the wrapper; `checkMutants` writes the wrapper into its scratch directory before
any run starts; the header paragraph on the scratch directory names the wrapper and why), `tools/test-mutants.mjs`
(`sampleRun` writes the wrapper into its own scratch; the new cases below), `tools/fixtures/mutants/` (the `?url`
module and its test, new).

The wrapper, written by `writeVitestConfig(scratch)` to `path.join(scratch, VITEST_SANDBOX_CONFIG)`, is an ES module.
It does these things:

- It imports `loadConfigFromFile`, `mergeConfig` and `searchForWorkspaceRoot` from Vite. It names Vite by the absolute
  file URL that `import.meta.resolve('vite')` gives in `check-mutants.mjs` when the file is written. A bare specifier
  does not resolve from os.tmpdir().
- It takes `root = process.cwd()` (the sandbox) and loads `path.join(root, 'vitest.config.ts')` with
  `loadConfigFromFile({ command: 'serve', mode: 'test' }, file, root)`.
- It exports `mergeConfig(loaded config, { server: { fs: { allow } } })`. `allow` is `searchForWorkspaceRoot(root)`
  (Vite's own default, which setting `allow` replaces), followed by `fs.realpathSync(path.join(root, 'node_modules'))`
  when that path exists.

The prototype in the design's section 2 was this file, and it turned both reproductions green.

Builder's tests in `tools/test-mutants.mjs`, each driven red first:

- **The fixture.** A new `vitestRepoWith`-like helper builds a repository whose `node_modules` is a real directory.
  Each entry of the project's `node_modules` (and its `.bin`) is symlinked into it, beside a package `fake-wasm`
  (`package.json`, and `enc.wasm` holding the eight bytes `\0asm\1\0\0\0`). The directory has to be real: Stryker gives
  a sandbox no `node_modules` when the project's is a symlink (design section 1). The repository's `vitest.config.ts`
  sets `test: { environment: 'jsdom', setupFiles: ['web/setup.ts'] }`, and `web/setup.ts` sets a global that the test
  asserts. The head adds `web/enc.ts`, which imports `fake-wasm/enc.wasm?url` dynamically and branches on its argument,
  and `web/enc.test.tsx`, which `vi.mock`s `fake-wasm/enc.wasm?url` and kills each of the module's mutants.
- **The case.** The real check (`checkMutants`, real Stryker, `workers: 1`) on that fixture has no problem, no survivor,
  and a non-empty `sample`. On main it is red, with a problem holding `Denied ID` (seen in this session).
- **Poison, main's config.** A `stryker` stand-in rewrites `cfg.vitest.configFile` to `'vitest.config.ts'` and then
  imports the real Stryker, as `stryker-ignores-picks.mjs` does for `plugins`. The case must go red with a problem
  holding `Denied ID`. This shows the fixture reaches the bug.
- **Poison, a wrapper that drops the repository's config.** A stand-in points `configFile` at a scratch module that
  exports only the `server.fs.allow`. The fixture's setup file then never runs, its test fails, and the case must go
  red. This shows the wrapper carries the repository's config.
- **The config.** `strykerConfig`'s vitest config has `vitest.configFile === path.join(scratch, VITEST_SANDBOX_CONFIG)`.
  The node config has no `vitest` key.

The existing real vitest sample runs (`sampleRun` with `'vitest'`) keep passing once `sampleRun` writes the wrapper.

Boundary: tools/check-mutants.mjs

Spec:

```js
// tools/check-mutants.mjs
/** The wrapper config's file name in a check's scratch directory. */
export const VITEST_SANDBOX_CONFIG = 'vitest.sandbox.config.mjs';
/**
 * Writes the wrapper config to path.join(scratch, VITEST_SANDBOX_CONFIG), replacing any file there, and returns that
 * path. The wrapper, loaded by vitest with the sandbox as its working directory, is the sandbox's vitest.config.ts
 * merged with server.fs.allow = [Vite's default for that root, the real path of <cwd>/node_modules when it exists].
 */
export function writeVitestConfig(scratch: string): string;
/** As today, except a vitest run's `vitest.configFile` is path.join(scratch, VITEST_SANDBOX_CONFIG). */
export function strykerConfig(o: {
  runner: 'vitest' | 'node', mutate: string[], tests: string[], scratch: string, name: string,
  dryRunTimeoutMinutes?: number, concurrency?: number,
}): object;
export async function checkMutants(o: { /* as today */ }): Promise<{ /* as today */ }>;
```

| call | result |
| --- | --- |
| `strykerConfig({ runner: 'vitest', scratch: S, … })` | `.vitest.configFile === path.join(S, VITEST_SANDBOX_CONFIG)`, an absolute path |
| `strykerConfig({ runner: 'node', scratch: S, … })` | no `vitest` key (as today) |
| `writeVitestConfig(S)` | returns `path.join(S, VITEST_SANDBOX_CONFIG)`; that file exists afterwards; a second call returns the same path |

`scratch` is always an absolute path (the check's own `mkdtemp`), so a relative one is not a case. What the wrapper
holds is judged by the real runs below, not by its text: its allow and its merge are held by the builder's poisons.

`checkMutants` with the real Stryker (no `stryker` option) on a scratch git repository:

- **The bug's reproduction.** The repository's `node_modules` is a real directory, with every entry of this project's
  `node_modules` symlinked into it, and a package `fake-wasm` (`package.json` with that name, and a file `enc.wasm`). It
  has `vitest.config.ts` with `test: { environment: 'jsdom' }`. The base commit holds these. The head adds
  `web/enc.ts`, which awaits `import('fake-wasm/enc.wasm?url')` and returns its `default` in a branch on its argument,
  and `web/enc.test.tsx`, which `vi.mock`s `'fake-wasm/enc.wasm?url'` with a factory and asserts both branches.
  `checkMutants({ base, root, workers: 1 })` resolves with `problems` empty, `survivors` empty and `sample`
  non-empty. No problem holds `Denied ID` or `left no report`.
- **The repository's config is the one that runs [holds].** This is a separate repository with no `?url` import and
  a `node_modules` built the same way. Its `vitest.config.ts` sets `test: { environment: 'jsdom', setupFiles:
  ['web/setup.ts'] }`, and `web/setup.ts` sets a global. The head adds a module and a test that asserts the global and
  kills the module's mutants. `checkMutants({ base, root, workers: 1 })` resolves with `problems` and `survivors`
  empty. This passes on main, and it holds that the wrapper still carries the repository's config.
- Nothing is written into the repository: after the run, `git status --porcelain` in it is empty.

Acceptance: tools/check-mutants-sandbox-fs.acceptance.test.ts

## Review focus

- The wrapper loads the sandbox's config, never the repository's. Check that a vitest group's `vitest.config.ts`
  imports (`./tools/vitest-sequencer.ts`, the theme preview plugin) resolve inside the sandbox, and that `projects` with
  `extends: true` (the `screens` project and the a11y parts) inherit the merged `server.fs.allow`. Run the issue's own
  case (`engine/ui/profile-edit/wasm-webp.ts` sampled) through the real check once, and put the tail in the PR.
- `server.fs.allow` widens only to the project's own `node_modules`. Check that it never resolves to a directory above
  the project (a hoisted or global `node_modules`), and say in the PR what it resolves to in CI.
- Per-worker cost: each vitest worker loads the config twice (the wrapper, then the base config inside it). Compare
  one group's dry-run time before and after on a PR that samples a large file, so #1795 is not made worse.
