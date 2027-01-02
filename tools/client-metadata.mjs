/**
 * The Vite plugin that writes /oauth-client-metadata.json, the public file an atproto app is known by
 * (docs/plans/2027-01-01-connected-accounts-plan.md, Task 8). The build emits it as a file of the site's own, under its
 * own name and no hash, since its address is the app's id; the dev server answers the same JSON at the same path. An
 * instance that does not offer atproto has neither. tools/check-web-bundle.mjs holds the built site to it.
 */
// @ts-ignore -- tsconfig.tools.json cannot import a .ts path; Vite and node both read it.
import { CLIENT_METADATA_PATH, clientMetadata } from '../engine/rules/providers.ts';

/**
 * @param {{ site: string, name: string, providers?: readonly string[] }} options
 * @returns {{ name: string, generateBundle: () => void, configureServer: (server: any) => void }}
 */
export function clientMetadataPlugin({ site, name, providers = [] }) {
  const offered = providers.includes('atproto');
  const body = () => JSON.stringify(clientMetadata(site, name), null, 2);
  return {
    name: 'client-metadata',
    /** @this {{ emitFile(file: object): unknown }} */
    generateBundle() {
      if (offered) this.emitFile({ type: 'asset', fileName: CLIENT_METADATA_PATH.slice(1), source: body() });
    },
    configureServer(server) {
      if (!offered) return;
      server.middlewares.use((req, res, next) => {
        if (req.url?.split('?')[0] !== CLIENT_METADATA_PATH) return next();
        res.setHeader('Content-Type', 'application/json');
        res.end(body());
      });
    },
  };
}
