/**
 * The banner's right side: the address the board is at, and the loading meter beside it. Its behavior is
 * `useMeter` (meter.ts); this draws it.
 *
 * The text is the host at rest and `Opening {host}{path}…` while a click's load is out. A path segment
 * that is a UUID is cut to its first eight characters and an ellipsis, and the query and the fragment
 * are never shown. The status is read aloud when a load lands and is empty otherwise. The words stand on one line of a fixed width, cut
 * with an ellipsis where they run long, so a click's `Opening …` moves nothing around them (frame.css, .kb-address).
 */
import { shortenPath } from './address.ts';
import { useMeter } from './meter.ts';

export function Loading({ host = globalThis.location?.host ?? '' }: { readonly host?: string }) {
  const { value, loaded, to } = useMeter();
  const opening = to !== null ? `Opening ${host}${shortenPath(to)}`.replace(/…?$/u, '…') : host;
  return (
    <span className="kb-address">
      <span className="kb-address-text">{opening}</span>
      <span className="kb-meter" role="progressbar" aria-label="Loading the page" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value)}>
        <span className="kb-meter-fill" style={{ width: `${value}%` }} />
      </span>
      <span className="kb-visually-hidden" role="status">{loaded ? 'Page loaded' : ''}</span>
    </span>
  );
}
