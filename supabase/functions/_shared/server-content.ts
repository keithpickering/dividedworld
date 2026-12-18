/**
 * The composition root's server-only content: the content the deployed instance gives the server alone (`ServerContent`,
 * engine/rules/types.ts), which the web app must never import ("KayfaBB never knows which instance it runs"). Like
 * instance.ts, this is where the engine and an instance meet, and tools/check-engine-boundary.mjs holds engine/ to never
 * importing it. Only the edge functions that need the content import this file (today the meet, supabase/functions/meet/handler.ts), so
 * no other function bundles it. It is checked once per isolate, and a content that is not whole throws, as
 * withDatabaseSettings does for the instance.
 */
import { server } from '../../../instances/divided-world/server.ts';
import { serverContentProblems } from '../../../engine/rules/instance.ts';
import type { ServerContent } from '../../../engine/rules/types.ts';

/** A reader that checks `read()` the first time it is asked, throws when the content is not whole, and returns the same content after. */
export function onceChecked(read: () => ServerContent): () => ServerContent {
  let checked: ServerContent | undefined;
  return () => {
    if (checked) return checked;
    const content = read();
    const problems = serverContentProblems(content);
    if (problems.length) throw new Error(`the instance's server content is not whole: ${problems.join('; ')}`);
    checked = content;
    return content;
  };
}

export const serverContent: () => ServerContent = onceChecked(() => server);
