Record, written 2026-12-17.

# The mutation check's sandbox reads node_modules: design

Issue #1821. The mutation check (`tools/check-mutants.mjs`) runs Stryker with `inPlace: false`. Stryker copies the
project into a sandbox under the check's scratch directory (in os.tmpdir()) and symlinks the project's `node_modules`
into it. Vitest's root, and so Vite's default `server.fs.allow`, is the sandbox. A test that `vi.mock`s a
`node_modules` import with a `?url` query (`engine/ui/profile-edit/wasm-webp.test.tsx` mocks
`@jsquash/webp/codec/enc/webp_enc.wasm?url`) makes Vite transform that id. Vite resolves it to its real path, which is
in the project's `node_modules`, outside the sandbox, so Vite refuses it: `Denied ID …/webp_enc.wasm?url`. The group's
initial test run fails, Stryker leaves no report, and `mutation` goes red for any PR whose sample reaches that test.
A plain `npx vitest run` passes, because there `node_modules` is inside the root.

## 1. What was reproduced

Both reproductions ran in this session on main (fe170074), through `strykerConfig` as it stands.

- **The issue's case.** `strykerConfig` was given `engine/ui/profile-edit/wasm-webp.ts` and its test, and real Stryker
  10.1.1 (Vitest 5.0.5, Vite 8.3.5) ran from the repository. It failed in the initial test run with `Denied ID
  /home/user/dividedworld/node_modules/@jsquash/webp/codec/enc/webp_enc.wasm?url` and left no report.
- **A fixture with the same shape.** This is a scratch repository whose `node_modules` is a real directory: each of the
  project's packages is symlinked into it, beside a small local package `fake-wasm` that holds a real `enc.wasm`. Its
  `web/enc.ts` imports `fake-wasm/enc.wasm?url`, and its test `vi.mock`s that id. A plain vitest run passes, and the
  Stryker run fails with `Denied ID …/repo/node_modules/fake-wasm/enc.wasm?url`.

  The fixture's `node_modules` must be a real directory. Stryker does not symlink a `node_modules` that is itself a
  symlink: the self-test's `vitestRepoWith` uses one, and its sandbox gets no `node_modules` at all. The test then
  fails with "Failed to resolve import" instead, which is a different failure.

## 2. The choice: where the allow lives

The issue proposed two fixes.

1. **In `vitest.config.ts`, for every run**: `server.fs.allow: [root, realpath('node_modules')]`. This is one line
   with no new moving parts. But it puts a sandbox's concern into the repository's test config, which every run of the
   suite reads, though only the mutation check makes a sandbox. Setting `allow` also replaces Vite's default
   (`searchForWorkspaceRoot(root)`), so the line has to restate that default to keep it. Worst of all, the check's
   self-test cannot hold it. `tools/test-mutants.mjs` runs the check on fixture repositories with configs of their own,
   so a fix in this repository's config is never under test there. Removing the line later would leave the self-test
   green and the next PR that samples wasm-webp red. That is the guard that has never been red (CLAUDE.md).
2. **A wrapper config the check writes in its scratch directory.** It loads the sandbox's `vitest.config.ts` with
   Vite's own `loadConfigFromFile` and `mergeConfig`s Vite's default allow with the real path of the sandbox's
   `node_modules`. Stryker's vitest runner is pointed at the wrapper (`vitest.configFile`). The repository's config is
   unchanged, and plain runs are unchanged. The fix lives in the tool that makes the sandbox, beside `VITEST_ENV`,
   the check's earlier fix for what its sandbox and workers lose. The self-test can drive it red on any fixture.

**Decided: 2.** This was not taken to the owner. Both options give the owner the same result, and option 1 cannot be
held by the check's self-test, which CLAUDE.md requires of a check. The wrapper was prototyped in this session, and it
turns both reproductions green. On the issue's case the initial run ran both tests and the report scored five mutants
(three killed). On the fixture every mutant was placed and killed.

How the wrapper reaches Vite: the scratch directory is outside the project, so a bare `import 'vite'` there resolves to
nothing. The check resolves Vite from its own location when it writes the wrapper (`import.meta.resolve('vite')`), and
the wrapper imports that absolute URL. That is the same Vite the repository's vitest uses.

The base config is read from the run's working directory, which is the sandbox (Stryker's runner starts vitest there,
and Vite's root defaults to `process.cwd()`). So the wrapper loads the sandbox's copy and never the repository's. The
copy's relative imports (`./tools/theme-preview.mjs`, `./tools/vitest-sequencer.ts`) resolve inside the sandbox, as they
do today.

## 3. What it leaves alone

- **#1795** (dry-run timeouts when `engine/ui/data/fake.ts` is sampled) and **#1810** (one file dominating the sample)
  are out of scope. The wrapper is written once per check and shared by every vitest group. It changes neither the
  groups, the budget nor the sample. Loading the base config through the wrapper adds one config load for each vitest
  worker Stryker starts, a fraction of a second against minutes of dry run, so it does not make #1795 harder.
- `VITEST_ENV` stays. The wrapper could set `test.env`, but Stryker's runner was found not to pass that to its workers
  (the reason `VITEST_ENV` exists), and moving it would be a separate change with its own red run.
- The node run (`testRunner: 'command'`) has no Vite and does not change.

## 4. Open

Nothing is waiting on the owner.
