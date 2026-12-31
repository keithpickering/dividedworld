/** Each toy kind's component, loaded when a window of that kind is first drawn (`lazy`), so a flock without a toy carries none of them. */
import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import { loadTwice } from '../../../../../engine/ui/cards/effect-code.ts';
import type { Toy } from '../ads.ts';
import type { ToyProps } from './types.ts';

export const TOYS: { readonly [K in Toy['kind']]: LazyExoticComponent<ComponentType<ToyProps<Extract<Toy, { kind: K }>>>> } = {
  wiggler: lazy(() => loadTwice(() => import('./wiggler/Toy.tsx'))),
  keygen: lazy(() => loadTwice(() => import('./keygen/Toy.tsx'))),
  catch: lazy(() => loadTwice(() => import('./catch/Toy.tsx'))),
};
