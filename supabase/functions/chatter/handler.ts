/**
 * The posting pool's handler (index.ts serves it): pg_cron calls it at the instance's `pool.chatterCron` with the minute it fired
 * (supabase/migrations/0089_pool_spends.sql). The work is core.ts; this is the edge: the jobs key it accepts (kayfabb_jobs, in apikey), the
 * environment, the model adapters (supabase/functions/_shared/models/) and an answer that says what happened. No secret is ever logged or
 * returned: the model key is read by the adapter from the environment accessor it is given and appears in no message.
 *
 * The database client does not repeat a write after a failure that may have followed its commit (`safeToRepeat`): a post or a spend repeated
 * on a guess is a post twice (and a claim repeated would be refused by its own first try). A read is repeated; a write is thrown, and the next run of the day finds what was written (core.ts, `pool_orphans`).
 */
import { POOL_DEADLINE_MS, runChatter } from './core.ts';
import { OUT_OF_TIME } from '../_shared/models/index.ts';
import { chooseInstance } from '../_shared/instance.ts';
import { environment, fromTheService, json, notTheService } from '../_shared/serve.ts';
import { ledgerWriter } from '../_shared/models/ledger.ts';
import { withDatabaseSettings } from '../_shared/settings.ts';
import { tokenCounter } from '../../../engine/system/tokens.ts';
import type { JobDeps } from '../_shared/handler.ts';
import { asJob } from '../_shared/job.ts';

/** The calls that write: not sent again after an answer that may have been lost on the way back. The ledger's own writer is one. */
const WRITES = new Set(['write_staff_act', 'write_staff_thread', 'staff_play_card', 'staff_set_card', 'write_staff_note', 'record_pool_spend', 'claim_pool_run', 'claim_pool_round', 'write_staff_turn', 'write_sessions', 'keep_pick', 'record_model_call']);

/** `choose` is the instance-choosing seam (a test hands it an instance with its own roster); deployed, it is the composition root's. */
export const handle = asJob('kayfabb-chatter', async (request: Request, deps: JobDeps, choose: typeof chooseInstance = chooseInstance): Promise<Response> => {
  const begun = Date.now();
  const env = environment(deps.env);
  if (!fromTheService(request, env.jobs)) return notTheService(env.jobs, 'the pool is run by the service');
  const body = (await request.json().catch(() => ({}))) as { slot?: unknown };
  // The schedule sends the minute it fired; a call without one is refused rather than guessed.
  if (typeof body.slot !== 'string' || Number.isNaN(Date.parse(body.slot))) return json(400, { error: 'slot: the scheduled minute, as a time' });
  const slot = body.slot;
  try {
    const db = deps.db(env, { safeToRepeat: (fn) => !WRITES.has(fn) });
    const instance = choose(deps.env('KAYFABB_PROFILE'));
    // The tiers are the instance's `modelTiers` setting as the database holds it now; the model adapter names no model of its own.
    const { settings } = await withDatabaseSettings(instance, db);
    const outcome = await runChatter(db, deps.models(deps.env, ledgerWriter(db), { tiers: settings.modelTiers, oldVoice: { window: settings.oldVoiceWindow, count: tokenCounter(settings.oldVoiceTokenizer) }, fetch: deps.fetch, deadline: begun + POOL_DEADLINE_MS }), instance, slot, Date.now, begun);
    if (outcome.status === 'ok') {
      const unspent = outcome.picks.filter((p) => p.status === 'rejected' || p.status === 'failed' || p.why === OUT_OF_TIME);
      if (unspent.length) console.warn('chatter picks that spent nothing', slot, JSON.stringify(unspent.map((p) => ({ staff: p.staff, status: p.status, why: p.why }))));
      const unanswered = outcome.turns.filter((t) => t.status !== 'taken');
      if (unanswered.length) console.warn('chatter turns that wrote nothing', slot, JSON.stringify(unanswered.map((t) => ({ staff: t.staff, thread: t.thread, status: t.status, why: t.why }))));
    }
    return json(200, outcome);
  } catch (e) {
    // The details go to the function's log; the answer says only that it failed, and for which slot.
    console.error('chatter failed', slot, e instanceof Error ? e.message : 'unknown');
    return json(500, { error: 'the chatter failed', slot });
  }
});
