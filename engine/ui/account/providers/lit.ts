/** The connected accounts flag's one read (docs/plans/2027-01-01-connected-accounts-plan.md): the row, `/connect` and the read behind them ask it. */
import { engineFlags } from '../../../flags.ts';
import { WHERE } from '../../where.ts';

export function connectsLit(): boolean {
  return engineFlags.lit('connected-accounts', WHERE);
}
