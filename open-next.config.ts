// OpenNext → Cloudflare Workers adapter config (plan Task 4).
// Defaults only — incremental cache / queue overrides are added when a
// measured requirement appears, never speculatively.
//
// ── Why `pg-cloudflare` is patched (patches/pg-cloudflare@1.4.0.patch) ──
// `pg-cloudflare` declares conditional exports where the real
// implementation exists ONLY under the `workerd` condition:
//
//     "workerd": { "require": "./dist/index.js" }
//     "default":              "./dist/empty.js"
//
// OpenNext's dependency-copy step resolves that package under the
// DEFAULT condition, so only `dist/empty.js` was copied into
// `.open-next/server-functions/default/…/pg-cloudflare/dist/`. The
// following esbuild pass targets workerd and therefore asked for
// `dist/index.js` — a file that was never copied:
//
//     pg/lib/stream.js: ERROR Could not resolve "pg-cloudflare"
//
// That failed `opennextjs-cloudflare build` outright, which is the
// build-side cause of the live 1101 "Worker threw exception": the
// deployed script predates the `pg` dependency, so production kept
// serving a broken worker while every new build died here.
//
// The fix is the pnpm patch, which points `default` at `dist/index.js`
// as well, so the copy step ships the file esbuild resolves under
// `workerd`. Node is unaffected: `pg` only reaches for `pg-cloudflare`
// when `navigator.userAgent === 'Cloudflare-Workers'`, and its
// `index.js` imports `cloudflare:sockets` lazily inside `connect()`.
//
// `edgeExternals`/aliasing `pg-cloudflare` to `empty.js`, or disabling
// `useWorkerdCondition`, would make the build pass while silently
// removing TCP sockets — turning a build error into a runtime failure
// on the external-source and integration query paths.
// ───────────────────────────────────────────────────────────────────────
import { defineCloudflareConfig } from '@opennextjs/cloudflare';

export default defineCloudflareConfig({});
