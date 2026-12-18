/* Stub: every behavior is wrong, so that the acceptance cases fail on their assertions. */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** @param {string} root @returns {string[]} */
export function checkFlags(root) {
  void root;
  return ['stub: checkFlags is not implemented'];
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  console.error('stub: checkFlags is not implemented');
  process.exit(1);
}
