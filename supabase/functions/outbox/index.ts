/**
 * The outbox function: sends the live updates waiting in the outbox. The database kicks it after each commit that queued
 * something, and the minute job calls it too (handler.ts). This file reads only `Deno.env` and hands it over.
 */
import { handle } from './handler.ts';
import { deployedDeps } from '../_shared/handler.ts';

Deno.serve((request) => handle(request, deployedDeps((name) => Deno.env.get(name))));
