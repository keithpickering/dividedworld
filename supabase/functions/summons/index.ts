/**
 * The summons Edge Function: pg_cron's `kayfabb-summons` calls it, with the minute it fired, where `summons_tick()` says a summons waits (supabase/migrations/0810_summons.sql). The work is core.ts and the
 * wiring is handler.ts; this file reads only `Deno.env` and hands it over, so the same handler runs in the rehearsal. No secret is ever logged or returned.
 */
import { handle } from './handler.ts';
import { deployedDeps } from '../_shared/handler.ts';

Deno.serve((request) => handle(request, deployedDeps((name) => Deno.env.get(name))));
