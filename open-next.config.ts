// OpenNext → Cloudflare Workers adapter config (plan Task 4).
// Defaults only — incremental cache / queue overrides are added when a
// measured requirement appears, never speculatively.
import { defineCloudflareConfig } from '@opennextjs/cloudflare';

const config = defineCloudflareConfig({});

/**
 * Keep `pg` (and its optional Workers socket shim) out of the esbuild
 * bundle so the Workers runtime resolves them at request time instead.
 *
 * Why this is required — the failure it fixes is non-obvious:
 *
 *   `pg-cloudflare` declares conditional exports where the real
 *   implementation exists ONLY under the `workerd` condition:
 *
 *       "workerd": { "require": "./dist/index.js" }
 *       "default":              "./dist/empty.js"
 *
 *   OpenNext's dependency-copy step resolves that package under the
 *   DEFAULT condition, so only `dist/empty.js` is copied into
 *   `.open-next/server-functions/default/…/pg-cloudflare/dist/`.
 *   The subsequent esbuild pass, however, targets workerd and therefore
 *   asks for `dist/index.js` — a file that was never copied. Result:
 *
 *       pg/lib/stream.js: ERROR Could not resolve "pg-cloudflare"
 *
 *   …which fails `opennextjs-cloudflare build` outright. That is the
 *   build-side cause of the deployed 1101 "Worker threw exception":
 *   the last green deploy predates the `pg` dependency, so production
 *   was serving a stale worker while every new build died here.
 *
 * Marking them external is correct rather than a workaround: `pg` reaches
 * for `pg-cloudflare` inside a runtime branch (`getCloudflareStreamFuncs`)
 * that is only taken on workerd, so the resolution must be deferred to
 * the runtime that actually has the right export condition. Aliasing
 * `pg-cloudflare` to `empty.js` instead would silently disable TCP
 * sockets and turn this into a runtime failure on the external-source
 * and integration query paths.
 */
config.edgeExternals = [...(config.edgeExternals ?? []), 'pg-cloudflare'];

export default config;
