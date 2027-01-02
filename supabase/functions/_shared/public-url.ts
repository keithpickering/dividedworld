/** Which addresses a stranger may have the server open: https on its usual port to a public name. */
/** Names that lead inside a network, which no public name ends in. */
const PRIVATE = ['localhost', 'local', 'internal', 'lan', 'home.arpa', 'localdomain', 'svc', 'intranet', 'home', 'corp'];

/**
 * The address as a URL, or null where it may not be opened. The parser has already lowercased the name and written any
 * form of an IPv4 address as four numbers, so those are what is judged. An IPv6 address has no dot.
 */
export function publicUrl(address: string, base?: URL): URL | null {
  let url: URL;
  try {
    url = new URL(address, base);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.port !== '' || url.username !== '' || url.password !== '') return null;
  const host = url.hostname.replace(/\.$/, '');
  const labels = host.split('.');
  // An empty label is a second final dot or a doubled one, which would hide a name from the checks below.
  if (labels.length < 2 || labels.includes('') || /^\d+(\.\d+){3}$/.test(host)) return null;
  return PRIVATE.some((name) => host === name || host.endsWith(`.${name}`)) ? null : url;
}
