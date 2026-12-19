/** The wiggler toy's stub (docs/plans/2026-12-19-adflock-toys-plan.md, Task 3): an empty stage, which a later task of the plan replaces with the toy. */
import type { Toy } from '../../ads.ts';
import type { ToyProps } from '../types.ts';

export default function WigglerToy(_props: ToyProps<Extract<Toy, { kind: 'wiggler' }>>) {
  return <div className="dw-ad-stage" />;
}
