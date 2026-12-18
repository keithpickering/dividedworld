/**
 * A Vite plugin that keeps server-only data out of the web bundle: an instance's `system/calendar.json` resolves, in the
 * web build, to an empty array.
 *
 * The calendar is the staff meeting's: the entries "On this day" that The System reads on the server (the meet edge
 * function, `calendarDay` in supabase/functions/meet/core.ts) to pitch threads. The client never shows it. But the web app
 * imports the instance (instances/<name>/index.ts), whose system content carries `calendar`, which imports the JSON; left
 * alone the bundler writes the whole file, some 768 KB (about 135 KB gzipped), into the app every visitor downloads
 * (docs/plans/2026-12-18-staff-pitches-design.md). The engine names no instance, so this matches the path pattern
 * `instances/<name>/system/calendar.json`, never a name. tools/check-web-bundle.mjs fails a build that still holds it.
 */

/** The file this plugin replaces, as a resolved path (either slash). */
export const SERVER_ONLY = /(?:^|[\\/])instances[\\/][^\\/]+[\\/]system[\\/]calendar\.json$/u;

const EMPTY = '\0kayfabb-server-only:empty';

export function serverOnlyPlugin() {
  return {
    name: 'kayfabb-server-only',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      if (!importer || !/calendar\.json(?:\?|$)/u.test(source)) return null;
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      return resolved && SERVER_ONLY.test(resolved.id.split('?')[0]) ? EMPTY : null;
    },
    load(id) {
      return id === EMPTY ? 'export default [];' : null;
    },
  };
}
