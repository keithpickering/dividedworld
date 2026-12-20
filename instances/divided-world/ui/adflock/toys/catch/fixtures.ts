/** The toy tests' two ads: the catching ads as the deal has them. */
import { TOY_ADS, type Ad, type Toy } from '../../ads.ts';

type Catching = Ad & { readonly toy: Extract<Toy, { kind: 'catch' }> };
const find = (key: string): Catching => {
  const ad = TOY_ADS.find((a) => a.key === key);
  if (!ad || ad.toy?.kind !== 'catch') throw new Error(`no catching ad ${key}`);
  return ad as Catching;
};
export const PUNCH = find('punch');
export const DUCK = find('duck');
