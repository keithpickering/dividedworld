/** Stub (acceptance pack): seededScript has the right shape and the wrong behavior. */
export function seededScript(seed) {
  return `const orig = Math.random; Math.random = () => orig() * 2; crypto.randomUUID = () => '';`;
}
