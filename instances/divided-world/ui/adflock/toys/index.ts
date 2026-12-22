/** Each toy kind's component, loaded when a window of that kind is first drawn (`lazy`), so a flock without a toy carries none of them. */
import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import type { Toy } from '../ads.ts';
import type { ToyProps } from './types.ts';

export const TOYS: { readonly [K in Toy['kind']]: LazyExoticComponent<ComponentType<ToyProps<Extract<Toy, { kind: K }>>>> } = {
  wiggler: lazy(() => import('./wiggler/Toy.tsx')),
  keygen: lazy(() => import('./keygen/Toy.tsx')),
  catch: lazy(() => import('./catch/Toy.tsx')),
};
