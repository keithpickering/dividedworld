/**
 * The Mod Bots' handler (index.ts serves it), with two doors. The filing run: pg_cron calls it at the instance's `modBots.filingCron` with the minute it fired
 * (supabase/migrations/0106_mod_moves.sql), and it accepts only the jobs key (kayfabb_jobs, in apikey). A player's report: the client calls it with the player's own
 * session (Authorization), as it calls the act function; nothing is done as the service before the database has taken the report AS THE PLAYER (`open_report` verifies the
 * session, that the caller plays the character, and that it is not banned), and a request with no session is answered 401 the same whoever its target is. A player's appeal is
 * the same door at `/staff/appeal` (`open_appeal`, which does not refuse a banned character: a ban is appealed by the banned). The work is
 * core.ts (the filing run), patrol.ts (the patrol run, on the same schedule: each patrol due is claimed once, judged, and its findings start visits), apology.ts (the apology run, on the same schedule: each waiting apology is judged by the move's staff member and ruled on or returned), owed.ts (the owed lines, on the same schedule: a move's end, a request's lapse and a Boss's arrival are owed by their speaker when they happen, and each is voiced here by its persona with one light call, or paid from that persona's own stock set, the instance's being the last resort; the tick's grace pays from stock what this run did not reach), banlist.ts (the Banlist entries, after the filings: a ban's entry is a line owed for an act that has happened, voiced by the Mod whose infraction filled the bar, or posted from stock), adoption.ts (the agency's rulings on the Pound's due files, after the ban entries: one light call a file, or closed `off` with The System off), report.ts (the report) and appeal.ts (the appeal), through door.ts; this is the edge: the environment, the model adapters
 * (supabase/functions/_shared/models/) and an answer that says what happened. No secret is ever logged or returned: the model key is read by the adapter from the environment accessor it is given
 * and appears in no message.
 *
 * The database client does not repeat a write after a failure that may have followed its commit (`safeToRepeat`). Of this run's writes the ledger's row and the call's
 * record are not idempotent (`record_staff_call` and `record_patrol_call` number each call they are sent, and `claim_patrol` hands out the next patrol each time it is asked): `file_visit` finds a visit already ended and `apply_mod_move` finds the move of its cause, so a repeat of either writes nothing a second time and is sent again.
 */
import { RUN_BUDGET_MS, runFilings } from './core.ts';
import { runQuizzes } from './quiz.ts';
import { runConcessions } from './concession.ts';
import { runPatrolsAfterFilings } from './patrol.ts';
import { runApologiesAfterFilings } from './apology.ts';
import { runOwedLinesAfterFilings } from './owed.ts';
import { runBanEntriesAfterFilings } from './banlist.ts';
import { runAdoptionsAfterFilings } from './adoption.ts';
import { WHERE } from '../_shared/where.ts';
import { appealDoor } from './appeal.ts';
import { DOOR_BUDGET_MS } from './door.ts';
import { reportDoor } from './report.ts';
import { chooseInstance } from '../_shared/instance.ts';
import { postgrest } from '../_shared/rpc.ts';
import { environment, fromTheService, json, notTheService } from '../_shared/serve.ts';
import { ledgerWriter } from '../_shared/models/ledger.ts';
import { withDatabaseSettings } from '../_shared/settings.ts';
import { tokenCounter } from '../../../engine/system/tokens.ts';
import type { JobDeps } from '../_shared/handler.ts';
import { asJob } from '../_shared/job.ts';

/** The calls that write and are not idempotent: not sent again after an answer that may have been lost on the way back. */
const WRITES = new Set(['record_model_call', 'record_staff_call', 'record_patrol_call', 'claim_patrol', 'pay_owed_line', 'post_ban_entry']);

export const handle = asJob('kayfabb-staff', async (request: Request, deps: JobDeps): Promise<Response> => {
  const env = environment(deps.env);
  // One clock for the whole invocation: a door's judgment and every job of the run share its time.
  const begun = Date.now();
  if (!fromTheService(request, env.jobs)) {
    // Not the service: a player's report or appeal, with the player's session, by the path (`/staff/appeal`; anything else is a report). Nothing is read as the service until
    // open_report or open_appeal, as the player, has taken it (report.ts, appeal.ts, both through door.ts).
    const door = new URL(request.url).pathname.replace(/\/+$/, '').endsWith('/appeal') ? appealDoor : reportDoor;
    return door(request, {
      instance: chooseInstance(deps.env('KAYFABB_PROFILE')),
      // The player's calls are sent once (a report or an appeal is paid for: a lost answer is told, not repeated); the service's, as the run's are.
      dbs: (session) => ({
        player: postgrest({ url: env.url, key: env.publishable, bearer: session, safeToRepeat: () => false }),
        service: deps.db(env, { safeToRepeat: (fn) => !WRITES.has(fn) }),
      }),
      models: async (service) => {
        const { settings } = await withDatabaseSettings(chooseInstance(deps.env('KAYFABB_PROFILE')), service);
        return deps.models(deps.env, ledgerWriter(service), { tiers: settings.modelTiers, oldVoice: { window: settings.oldVoiceWindow, count: tokenCounter(settings.oldVoiceTokenizer) }, fetch: deps.fetch, deadline: begun + DOOR_BUDGET_MS });
      },
    });
  }
  const body = (await request.json().catch(() => ({}))) as { slot?: unknown };
  // The schedule sends the minute it fired; a call without one is refused rather than guessed.
  if (typeof body.slot !== 'string' || Number.isNaN(Date.parse(body.slot))) return json(400, { error: 'slot: the scheduled minute, as a time' });
  const slot = body.slot;
  try {
    const db = deps.db(env, { safeToRepeat: (fn) => !WRITES.has(fn) });
    const instance = chooseInstance(deps.env('KAYFABB_PROFILE'));
    // The tiers are the instance's `modelTiers` setting as the database holds it now; the model adapter names no model of its own.
    const { settings } = await withDatabaseSettings(instance, db);
    // One deadline for every duty's calls, so a provider that never answers costs the run its model time and no more: the ledger row and the later jobs come after it (#2602).
    const modelsNow = deps.models(deps.env, ledgerWriter(db), { tiers: settings.modelTiers, oldVoice: { window: settings.oldVoiceWindow, count: tokenCounter(settings.oldVoiceTokenizer) }, fetch: deps.fetch, deadline: begun + RUN_BUDGET_MS });
    // The questions waited on by characters at a visit, before the filings and on their own terms: a question is wanted sooner than a filing line (quiz.ts).
    const quizzes = await runQuizzes(db, modelsNow, instance, slot, Date.now, begun);
    if (quizzes.quizzes.some((q) => q.status === 'left' || q.why !== undefined || q.trims.length > 0)) console.warn('quizzes from the bank, left, or trimmed', slot, JSON.stringify(quizzes.quizzes.filter((q) => q.status === 'left' || q.why !== undefined || q.trims.length > 0)));
    // The concessions of the talk-downs (a quiz answered, a bribe, a distraction), after the questions and before the filings, on their own terms (concession.ts).
    const concessions = await runConcessions(db, modelsNow, instance, slot, Date.now, begun);
    if (concessions.concessions.some((c) => c.status !== 'posted' || c.trims.length > 0)) console.warn('concessions not posted, or trimmed', slot, JSON.stringify(concessions.concessions.filter((c) => c.status !== 'posted' || c.trims.length > 0)));
    const outcome = await runFilings(db, modelsNow, instance, slot, Date.now, begun);
    // The bans' entries in the Banlist, after the filings (a filing that bans in this run owes its entry by now) and on their own: an entry's failure costs the filings nothing, and the tick's grace posts the stock (banlist.ts).
    const banEntries = await runBanEntriesAfterFilings(db, modelsNow, instance, slot, Date.now, begun);
    if (banEntries.status === 'ok') {
      const odd = banEntries.entries.filter((b) => b.source !== 'model' || b.status !== 'posted' || b.trims.length > 0);
      if (odd.length) console.warn('ban entries from stock, left, or trimmed', slot, JSON.stringify(odd));
    }
    // The Pound's due files, after the ban entries and on their own: a ruling's failure costs the filings nothing (a ledger failure is rethrown, as theirs is). Dark until the Pound opens (adoption.ts).
    const adoptions = await runAdoptionsAfterFilings(db, modelsNow, instance, slot, WHERE, Date.now, begun);
    if (adoptions.status === 'ok' || adoptions.status === 'off') {
      const odd = adoptions.files.filter((f) => f.verdict === 'failed' || f.verdict === 'waits');
      if (odd.length) console.warn('adoption files failed or left waiting', slot, JSON.stringify(odd));
    }
    // The patrols due, after the filings and on their own: a patrol's failure costs the filings nothing, and a filing run's failure is thrown before any patrol is claimed.
    const patrols = await runPatrolsAfterFilings(db, modelsNow, instance, Date.now, begun, slot);
    // The apologies waiting for their judge, after the patrols and on their own: an apology's failure costs the filings nothing (a ledger failure is rethrown, as theirs is).
    const apologies = await runApologiesAfterFilings(db, modelsNow, instance, slot, Date.now, begun);
    if (apologies.status === 'ok') {
      const odd = apologies.apologies.filter((a) => a.status === 'returned' || a.status === 'waits' || a.trims.length > 0);
      if (odd.length) console.warn('apologies returned, left or trimmed', slot, JSON.stringify(odd));
    }
    // The lines owed for acts that have happened, after the apologies and on their own: a line's failure costs the filings nothing (a ledger failure is rethrown, as theirs is).
    const owed = await runOwedLinesAfterFilings(db, modelsNow, instance, slot, Date.now, begun);
    if (owed.status === 'ok') {
      const odd = owed.lines.filter((l) => l.status !== 'voiced' || l.trims.length > 0);
      if (odd.length) console.warn('owed lines paid from stock, left, failed or trimmed', slot, JSON.stringify(odd));
    }
    if (patrols.status === 'ok') {
      const odd = patrols.patrols.filter((p) => p.status !== 'judged' || p.trims.length > 0 || p.dropped.length > 0 || p.capped > 0);
      if (odd.length) console.warn('patrols with a skip, a failure, a trim, a drop or a cap', slot, JSON.stringify(odd.map((p) => ({ patrol: p.patrol, staff: p.staff, status: p.status, why: p.why, trims: p.trims, dropped: p.dropped, capped: p.capped }))));
    }
    if (outcome.status === 'ok') {
      const odd = outcome.filings.filter((f) => f.status === 'failed' || f.trims.length > 0 || f.dropped.length > 0 || f.why !== undefined);
      if (odd.length) console.warn('filings with a trim, a drop, a stock line or a failure', slot, JSON.stringify(odd.map((f) => ({ visit: f.visit, staff: f.staff, status: f.status, why: f.why, trims: f.trims, dropped: f.dropped }))));
    }
    return json(200, { ...outcome, quizzes, concessions, banEntries, adoptions, patrols, apologies, owed });
  } catch (e) {
    // The details go to the function's log; the answer says only that it failed, and for which slot.
    console.error('staff failed', slot, e instanceof Error ? e.message : 'unknown');
    return json(500, { error: 'the filing run failed', slot });
  }
});
