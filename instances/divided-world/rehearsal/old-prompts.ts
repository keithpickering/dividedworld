/**
 * Divided World's staff prompts as they stood before the new ones (docs/plans/2026-12-28-staff-meeting-plan.md, Task 2), so the same meeting or post can be held with
 * both and read side by side. `old-prompts.json` holds the three offices and each persona's `title`, `selfPrompt` and `officeLines`, written once by a script from
 * commit 4aa3fcc74 and not edited since.
 */
import type { Instance, OfficeFrame, Persona } from '../../../engine/rules/types.ts';
import type { PostingOffice } from '../../../engine/system/pool.ts';
import { deepFreeze } from '../../../engine/rules/instance.ts';
import saved from './old-prompts.json' with { type: 'json' };

type Said = Pick<Persona, 'title' | 'selfPrompt' | 'officeLines'>;
const old = saved as unknown as { readonly offices: Readonly<Record<PostingOffice, OfficeFrame>>; readonly personas: Readonly<Record<string, Said>> };

/** The instance with the old words over it, as a new object. The never-amplify list is emptied: it was in no prompt then. */
export function withOldPrompts<I extends Instance>(instance: I): I {
  const roster = instance.system.roster.map((p) => {
    if (!Object.hasOwn(old.personas, p.key)) return p;
    // A persona that had no line for any office gets none, whatever it has been given since.
    const { officeLines: _since, ...rest } = p;
    return { ...rest, ...old.personas[p.key] } as Persona;
  });
  return { ...instance, system: { ...instance.system, offices: old.offices, roster: deepFreeze(roster), realWorld: deepFreeze([] as string[]) } };
}
