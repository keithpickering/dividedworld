import type { Instance } from '../../rules/types.ts';

/** The pip style a character starts with and a profile falls back to: the instance's first, else "default". One place, so New character and Edit profile agree. */
export const defaultPip = (instance: Pick<Instance, 'pipStyles'>): string => instance.pipStyles[0]?.key ?? 'default';
