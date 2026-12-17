/* What the bench takes from the engine, as it is built: the screen's entrants, their beats, and the named moves' keyframes. build.mjs bundles this into the page. */
import { readEntrants } from '../../../engine/ui/glass/entrants.ts';
import { entrance } from '../../../engine/ui/glass/entrance.ts';
import { move, CLEAR } from '../../../engine/ui/glass/moves.ts';
import { DEFAULT_FEELS } from '../../../engine/ui/glass/motion-tokens.ts';

(globalThis as unknown as { KB: unknown }).KB = { readEntrants, entrance, move, CLEAR, FEELS: DEFAULT_FEELS };
