/**
 * What Divided World's staff draw with (docs/plans/2027-01-02-staff-drawings-plan.md, Task 3): ready-made sprites cut
 * from the Wiggler sheet. It reaches the engine as `Instance.system.drawing`. The letters and colors are in
 * `wiggler-sprites.json`, which `make-wiggler-sprites.py` makes; what each one is, and the credit its maker is owed, are
 * here.
 */
import type { SystemContent } from '../../../engine/rules/types.ts';
import { deepFreeze } from '../../../engine/rules/instance.ts';
import cuts from './wiggler-sprites.json' with { type: 'json' };

const ABOUT: Readonly<Record<string, string>> = {
  wiggler: 'a whole Wiggler, calm, facing left',
  'wiggler-head': 'a calm Wiggler\'s head, with its flower, facing left',
  'wiggler-head-angry': 'an angry Wiggler\'s head, red, with its flower, facing left',
  'wiggler-body': 'one round segment of a calm Wiggler',
  'wiggler-body-angry': 'one round segment of an angry Wiggler',
  'wiggler-foot': 'one shoe with a short piece of leg, facing left',
};

export const drawing: NonNullable<SystemContent['drawing']> = deepFreeze({
  sprites: cuts.map((cut) => ({
    name: cut.name,
    // The file's own type has a key for each letter of any sprite, undefined where this one has no such letter.
    colors: cut.colors as unknown as Readonly<Record<string, string>>,
    rows: cut.rows,
    about: ABOUT[cut.name]!,
    credit: 'Wiggler sprite by Spritanium',
  })),
});
