/** Stub for the acceptance tests (Task 1): the build replaces this file. */
import type { ThrownObject } from './objects.ts';

export const VERTEX_BYTES = 12;
export const UNIT = 256;

export interface MeshPart {
  readonly name: string;
  readonly first: number; readonly count: number;
  readonly wrap: 'flat' | 'round';
  readonly box: readonly [number, number];
  readonly map: readonly [number, number, number, number] | null;
}
export interface Meshes {
  readonly materials: readonly string[];
  readonly under: readonly (readonly [number, number])[];
  readonly parts: ReadonlyMap<string, MeshPart>;
  readonly vertexCount: number;
  readonly vertices: ArrayBuffer;
  readonly indices: Uint16Array;
}
export function readMeshes(_index: unknown, _bytes: ArrayBuffer): Meshes {
  throw new Error('not built');
}
export function positionOf(_meshes: Meshes, _vertex: number): [number, number, number] {
  throw new Error('not built');
}
export function rigOf(_object: ThrownObject, _lidOn: boolean): readonly { readonly part: string; readonly piece: string | null; readonly lid: boolean }[] {
  throw new Error('not built');
}
