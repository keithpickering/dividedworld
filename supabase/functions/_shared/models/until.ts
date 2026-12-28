/**
 * The one way a function builds its models: from the instance's settings, writing to the ledger, and always with a time by which every call has ended. A call with no such time can last about four minutes when a
 * provider takes the request and never answers, longer than the 150 seconds a function has, and then neither its ledger row nor what follows it is done (#2610). Each function's own time is a constant in its core.
 */
import type { Settings } from '../../../../engine/rules/types.ts';
import type { Models } from '../../../../engine/system/model.ts';
import { tokenCounter } from '../../../../engine/system/tokens.ts';
import type { Db } from '../rpc.ts';
import type { Env, ModelOptions } from './index.ts';
import { ledgerWriter, type RecordModelCall } from './ledger.ts';

/** The model layer (`models`, index.ts), with a deadline required. */
export type TimedModels = (env: Env, record: RecordModelCall, options: ModelOptions & { readonly deadline: number }) => Models;

/** What the models are built with: the layer, the environment their keys are read from and, where the function is handed one, the `fetch` they call through. */
export interface ModelSource {
  readonly models: TimedModels;
  readonly env: Env;
  readonly fetch?: typeof globalThis.fetch;
}

/** The instance's models, whose every call has ended by `deadline` (a time, as `Date.now()` gives it). */
export const modelsUntil = (deadline: number, from: ModelSource, db: Db, settings: Settings): Models =>
  from.models(from.env, ledgerWriter(db), {
    tiers: settings.modelTiers, oldVoice: { window: settings.oldVoiceWindow, count: tokenCounter(settings.oldVoiceTokenizer) }, fetch: from.fetch, deadline,
  });
