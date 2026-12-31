/**
 * A stub: the guard over how a wait is drawn, not built yet.
 *
 * @typedef {'meter' | 'disabled' | 'aria-busy' | 'words'} WaitRule
 */

/**
 * @param {Record<string, string>} _files
 * @param {readonly { readonly file: string, readonly rule: WaitRule, readonly why: string }[]} _exempt
 * @returns {{ readonly faults: { readonly file: string, readonly line: number, readonly rule: WaitRule }[], readonly unused: { readonly file: string, readonly rule: WaitRule }[] }}
 */
export function waitFaults(_files, _exempt) {
  throw new Error('not built');
}
