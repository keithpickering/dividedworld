/**
 * Divided World's server-only content: what the instance gives the server alone (`ServerContent`, engine/rules/types.ts).
 * The web app must never import this file, directly or through another: the calendar's JSON is 768 KB (about 135 KB
 * gzipped), and an import from the web app writes all of it into the bundle every visitor downloads. It reaches the
 * edge functions that need it through the composition root, supabase/functions/_shared/server-content.ts, and
 * tools/check-web-bundle.mjs fails a web build that still holds it.
 */
import type { ServerContent } from '../../engine/rules/types.ts';
import { deepFreeze } from '../../engine/rules/instance.ts';
import { calendar } from './system/calendar.ts';

export const server: ServerContent = deepFreeze({ calendar });
