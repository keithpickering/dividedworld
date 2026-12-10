/**
 * A Stryker reporter plugin for tools/check-mutants.mjs's `dryRunOnly` pass: when the dry run completes, it writes what
 * Stryker's own mutant test planner (@stryker-mutator/core, mutants/mutant-test-planner.js) prices a mutant from, to the
 * file named by the STRYKER_PLAN_FILE environment variable (the one place a value reaches a Stryker plugin without being
 * a Stryker option):
 *
 *   { tests: [{ id, timeSpentMs }], perTest: { <test id>: [<mutant id>, ...] }, static: [<mutant id>, ...] }
 *
 * `perTest` lists the mutants a test hit (hits above 0); `static` the mutants that ran when the module loaded, so that
 * only a full run of every test tells whether a test kills them. `planCostMs` in check-mutants.mjs reads the file. It is
 * outside the build (loaded by Stryker in a child), and tools/test-mutants.mjs drives it through a real dry run.
 */
import fs from 'node:fs';
import { declareClassPlugin, PluginKind, tokens, commonTokens } from '@stryker-mutator/api/plugin';

export class PlanWriter {
  static inject = tokens(commonTokens.logger);
  constructor(logger) { this.logger = logger; }
  onDryRunCompleted({ result }) {
    const file = process.env.STRYKER_PLAN_FILE;
    if (!file) return;
    const cov = result.mutantCoverage;
    const perTest = {};
    for (const [testId, hits] of Object.entries(cov?.perTest ?? {})) perTest[testId] = Object.keys(hits).filter((id) => hits[id] > 0);
    const plan = {
      tests: result.tests.map((t) => ({ id: t.id, timeSpentMs: t.timeSpentMs })),
      perTest,
      static: Object.keys(cov?.static ?? {}).filter((id) => cov.static[id] > 0),
    };
    fs.writeFileSync(file, JSON.stringify(plan));
  }
}

export const strykerPlugins = [declareClassPlugin(PluginKind.Reporter, 'plan-writer', PlanWriter)];
