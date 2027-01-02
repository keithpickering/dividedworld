/**
 * The picture job's Edge Function. The work is core.ts and the wiring is handler.ts; this file reads only `Deno.env` and hands it over.
 */
import { handle } from './handler.ts';
import { deployedDeps } from '../_shared/handler.ts';

Deno.serve((request) => handle(request, deployedDeps((name) => Deno.env.get(name))));
