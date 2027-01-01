/** Stub for the acceptance tests (docs/plans/2027-01-01-deplatformer-plan.md, Task 8): types and signatures only. */
import type { ReactElement } from 'react';
import type { EffectProps } from '../../../../engine/ui/cards/types.ts';

export function DeplatformerEffect(props: EffectProps): ReactElement | null {
  void props;
  throw new Error('not built');
}
