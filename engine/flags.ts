/**
 * Build-time flags: how a feature that lands over several PRs stays dark on a deployed instance.
 *
 * A dark flag names a half-built feature. Every flag in a registry is dark: `lit(name, where)` is true only where `where`
 * is `'dev'` (tests, stories, the dev server, the e2e build and the fake), never `'deployed'`. Main deploys daily, so
 * without a flag each merged PR of a plan's chain would reach a deployed instance half-built. Nothing is stored and no setting
 * changes: an admin cannot light a flag on a running instance (docs/plans/2026-12-18-smaller-prs-design.md, section 2.2).
 *
 * Two kinds of registry share this factory: the engine's own, `engineFlags` below, and each instance's, beside its
 * content. The engine never sees an instance's flag names. Each runtime decides `where` once, at its edge
 * (engine/ui/where.ts for the web build, supabase/functions/_shared/where.ts for the edge functions). On the server a
 * flag is dark by what the code leaves out (section 2.3).
 *
 * A flag is lifted by the plan's last PR (section 2.4). The plan names its flags on a `Flags: <name>[, <name>]` line,
 * and one task of its last PR carries `Lifts: <name>`. Lifting deletes the registry entry; `lit`'s name is typed from the
 * registry, so every read left behind fails the type check and no dead branch survives. tools/check-flags.mjs holds
 * the rest: a flag's plan exists, lists it and lifts it in its last PR, and no name is in two registries.
 */
export type Where = 'deployed' | 'dev';
export const WHERES: readonly Where[] = Object.freeze(['deployed', 'dev'] as Where[]);

const NAME = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const PLAN = /^docs\/plans\/\d{4}-\d{2}-\d{2}-[a-z0-9-]+-plan\.md$/;

export function flags<N extends string>(defs: Record<N, { plan: string }>): { names: readonly N[]; planOf(name: N): string; lit(name: N, where: Where): boolean } {
  const names = (Object.keys(defs) as N[]).sort();
  const plans = new Map<string, string>();
  for (const name of names) {
    const plan = defs[name].plan;
    if (!NAME.test(name)) throw new Error(`flag "${name}": a name is lowercase words of letters and digits joined by single hyphens`);
    if (typeof plan !== 'string' || !PLAN.test(plan)) throw new Error(`flag "${name}": plan "${plan}" is not docs/plans/YYYY-MM-DD-<slug>-plan.md`);
    plans.set(name, plan);
  }
  const known = (name: string): void => {
    if (!plans.has(name)) throw new Error(`flag "${name}" is not in this registry`);
  };
  return Object.freeze({
    names: Object.freeze(names) as readonly N[],
    planOf(name: N): string {
      known(name);
      return plans.get(name)!;
    },
    lit(name: N, where: Where): boolean {
      known(name);
      if (!WHERES.includes(where)) throw new Error(`flag "${name}": where "${String(where)}" is neither deployed nor dev`);
      return where === 'dev';
    },
  });
}

export const engineFlags = flags({
  'connected-accounts': { plan: 'docs/plans/2027-01-01-connected-accounts-plan.md' },
  'glass-loading': { plan: 'docs/plans/2026-12-30-glass-loading-plan.md' },
  'landscape-phone': { plan: 'docs/plans/2026-12-30-landscape-phone-plan.md' },
  'picture-descriptions': { plan: 'docs/plans/2027-01-01-picture-descriptions-plan.md' },
});
