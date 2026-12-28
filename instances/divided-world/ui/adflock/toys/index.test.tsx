/** The toy registry (toys/index.ts), not mocked: each kind's entry loads and draws its stage, which is all the stubs do until the toys replace them. */
import { Suspense, type ComponentType } from 'react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { TOY_ADS, type Toy } from '../ads.ts';
import { TOYS } from './index.ts';
import type { ToyProps } from './types.ts';

afterEach(cleanup);

describe('the toy registry', () => {
  test('there is an entry for each of the three kinds', () => {
    expect(Object.keys(TOYS).sort()).toEqual(['catch', 'keygen', 'wiggler']);
  });

  for (const kind of ['wiggler', 'keygen', 'catch'] as const) {
    test(`${kind}: its entry loads and draws a stage`, async () => {
      const ad = TOY_ADS.find((a) => a.toy?.kind === kind)!;
      const Component = TOYS[kind] as ComponentType<ToyProps<Toy>>;
      const view = render(
        <Suspense fallback={<p>loading</p>}>
          <Component toy={ad.toy!} ad={ad} reduced={false} random={() => 0} still={false} spawn={() => {}} setCta={() => {}} />
        </Suspense>,
      );
      expect(await view.findByText((_, el) => el?.classList.contains('dw-ad-stage') === true)).toBeTruthy();
      expect(view.queryByText('loading')).toBeNull();
    });
  }
});
