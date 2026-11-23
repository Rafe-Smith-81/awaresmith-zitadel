# awaresmith-zitadel — Aware Smith fork of `zitadel/zitadel`

Fleet member since 2026-09-09. Exists for ONE reason: to build our Login V2 image
`awaresmith/zitadel-login:<zitadel tag>-as.N`. Everything outside `apps/login` is untouched upstream.

**Branch:** `awaresmith/v4.20.3` (as.7, 2026-11-23) — upstream tag `v4.20.3` + the patches below.
`awaresmith/v4.20.0` holds as.6 (dev until the as.7 move); `awaresmith/v4.17.3` (the default branch) holds as.2-as.5
and stays as the rollback build until sales moves. N keeps counting across Zitadel tags (as.7 is the first build on
v4.20.3). Core is upstream's release image: Rafe put Zitadel on notice on 2026-11-23, so the fork does not patch or
build core (see "Idle writes" below for what was measured instead).
**Temporary by design:** drop this fork, the `ZITADEL_LOGIN_IMAGE` env and the image tag the moment
upstream fixes the race. Rebase + rebuild on every Zitadel version bump (login UI and core are
versioned together).

## The patches

| File | Change | Since |
|---|---|---|
| `apps/login/src/components/awaresmith-stale.tsx` | **new** — "Your sign-in went stale", 3-second countdown, then `/account/signin` on the same origin; optional blank delay | as.3 |
| `apps/login/src/app/(login)/error.tsx` | route error boundary: blank 1.5 s, then the stale component | as.2 → as.3 |
| `apps/login/src/app/global-error.tsx` | root error boundary: same | as.2 → as.3 |
| `apps/login/src/app/(login)/stale/page.tsx` | **new** — themed page that renders the stale component | as.3 |
| `apps/login/src/app/login/route.ts` | missing / unknown / already-finished / unreadable login request → redirect to `/stale` instead of raw JSON 400/500 | as.3 |
| `apps/login/package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `apps/login/next.config.mjs`, `apps/login/Dockerfile` | `next` + `@next/eslint-plugin-next` 16.2.11 → 16.3.8; override `sharp@<0.35.5` → `^0.35.5` (resolves 0.35.5); override `@grpc/grpc-js@<1.14.5` → `^1.14.5` (resolves 1.14.5); `images: { unoptimized: true }`; `experimental.useTypeScriptCli: false`; base image pinned `node:24-alpine@sha256:ebfe2f90…ec1c1` | as.4 |
| `apps/login/package.json`, `pnpm-lock.yaml`, `apps/login/Dockerfile` | `next` + `@next/eslint-plugin-next` 16.3.8 → 16.4.5; base re-pinned `node:24-alpine@sha256:a34ab6d7…867c8` (node 24.22.2, alpine 3.24.4); the runtime image deletes npm, npx, corepack and yarn | as.5 |
| all of the above | rebased onto `v4.20.0`: the five source patches cherry-picked unchanged; next 16.3.6 → 16.4.5, the sharp and grpc-js overrides and `images.unoptimized` re-applied; `experimental.useTypeScriptCli` dropped (upstream's `typescript.tsconfigPath: tsconfig.build.json` now skips `*.test.ts`); grpc-js resolves 1.14.7 | as.6 |
| all of the above | rebased onto `v4.20.3`: four source commits cherry-picked, `route.ts` and `stale/page.tsx` import from `lib/server/` (upstream moved the modules); next 16.4.3 → 16.4.5, `images.unoptimized` and the Dockerfile re-applied; the sharp and grpc-js overrides dropped (v4.20.3's lock resolves sharp 0.35.5 and grpc-js 1.14.6 on its own) | as.7 |

**as.2 (2026-09-10) was presentational only**: both boundaries rendered nothing, to hide Next.js's
transient "Error in input stream" on the security-key step while the browser was already navigating
to the app. That also hid REAL errors — a stale login request showed a blank page with no way out.

**as.3 (2026-09-16) is not presentational only.** It changes what a failure DOES: the boundaries wait
1.5 s (the navigation wins, so the flash still never shows), then show the stale page and restart
sign-in at the app; `/login` redirects known-stale requests there too. The app's loop guard
(gateway `SigninRecovery`) stops restarts after two, so an outage cannot loop.
Plan: `awaresmith-gateway/SIGNIN-RECOVERY-PLAN.md` (K6, scenarios C1–C5).

**as.4 (2026-10-06) is a security rebuild, with no UI change.** The login app shipped next 16.2.11, which has
GHSA-2xp9-vwfh-vxw4. That's a CRITICAL unauthenticated RCE: a libheif heap overflow, reached through `sharp`
when `/_next/image` optimizes an AVIF. `/ui/v2/login/_next/image` is public. as.3 was safe only by accident,
because its glibc `sharp` prebuilt can't load on Alpine musl. as.4 moves next to 16.3.8 and sharp to 0.35.5.
A first as.4 cut on 16.3.3 still had GHSA-vcvr-r3jv-pc5j (CRITICAL, `next/og` RCE, fixed 16.3.6), so as.4
took 16.3.8, the latest 16.3.x (2026-09-30, no GitHub advisories). The same cut had `@grpc/grpc-js` 1.14.4,
with CVE-2026-101916 (HIGH, fixed 1.14.5). A workspace override now forces 1.14.5, which has no advisories.
It also sets `images.unoptimized` (the app never uses `next/image`), so `/_next/image` is a 404 whatever sharp
does. A standalone probe proved it: as.4 answers 404, and as.3 answered 400 from the live optimizer. The
`node:24-alpine` base is now pinned by its multi-arch index digest. `experimental.useTypeScriptCli: false`
keeps 16.2's build type check. 16.3 switched to plain `tsc` over the whole tsconfig, which fails on type
errors in upstream `*.test.ts` files that 16.2 skipped. 16.3.8 still defaults it to true: a plain `tsc`
run found 50 errors, all in `*.test.ts(x)` and none in app code. The lockfile changed only next, `@next/*`,
sharp, `@img/*` and `@grpc/grpc-js`, plus next's own `postcss@8.5.23` and the lint plugin's
`@eslint-community/eslint-utils@4.9.1`. The rest is pnpm peer-context re-keys with no version changes.
The lockfile integrity of next 16.3.8, sharp 0.35.5 and grpc-js 1.14.5 matches the npm registry's
`dist.integrity`.

**as.5 (2026-11-06) is a security rebuild, with no UI change** (T-164). The early fleet scan found next 16.3.8
with GHSA-2464-fhr4-w9xw (unauthenticated RCE in the image optimizer through SVG) and GHSA-673q-mjm6-r5xr
(unauthenticated RCE in `use cache` returning typed arrays), both CRITICAL and fixed in 16.4.1, plus
CVE-2026-94482. as.5 takes 16.4.5, the latest 16.4.x and itself a security release (seven moderate advisories,
some for self-hosted apps); `gh api /advisories?affects=next@16.4.5` lists none. The lockfile changed only
next, `@next/env`, `@next/eslint-plugin-next` and the `@next/swc-*` binaries (plus pnpm's deprecation notes); all
11 integrities match the npm registry. The new `node:24-alpine` digest clears musl, zlib, tar and ip-address,
but its bundled npm still carried undici 6.28.0 and brace-expansion 5.0.9 (6 HIGH). The app never runs a package
manager (`entrypoint.sh` → `node apps/login/server.js`), so the Dockerfile now deletes npm, npx, corepack and
yarn from the runtime image. Trivy 0.74.0 (fresh DB 2026-11-07): **0 HIGH/CRITICAL** over both targets (alpine,
node packages), from 16 (2 CRITICAL) on as.4. Proven on dev: `run-signin-recovery.sh` 19/19 (a full password +
TOTP sign-in included), `pw.sh login` 6/6, `/ui/v2/login/login?authRequest=<bogus>` → 307 `/stale`, `/stale`
renders the countdown, `/_next/image` 404. `pw.sh login-full` reaches the password step and stops at `/u2f` on
as.4 and as.5 alike: force-MFA, and the seeded dev human holds a hardware key.

**as.6 (2026-11-14) is the rebase onto v4.20.0** (T-278), with no UI change of ours. Upstream's own login moved a
lot between v4.17.3 and v4.20.0, and two of those changes are security fixes we need: v4.19.2 signs the Login V2
session cookie (GHSA-jh92-5mrj-p2w2, HIGH, account takeover through the unsigned cookie) and v4.19.5 signs the
verification and IdP-link proofs. Upgrading core alone would leave the login on the unsigned cookie. v4.20.0, not
v4.20.1: the fleet waits 14 days after a release, and v4.20.1 (11-03) was 11 days old; Trivy scans both cores the
same (2 HIGH). Upstream's stock login at v4.20.0 still ships next 16.3.6 (GHSA-2464-fhr4-w9xw and GHSA-673q-mjm6-r5xr,
CRITICAL), sharp 0.35.4 and grpc-js 1.14.4 (one HIGH each), so as.5's dependency moves stay. Signing key:
`ZITADEL_SESSION_COOKIE_SECRET` (32+ characters, comma list to rotate); unset, the login derives it from its PAT and
logs a deprecation warning (dev today). Proven on the box: `vitest --run` 71 files / 1034 tests, `next build` clean
(3 upstream Edge Runtime warnings from `src/instrumentation.ts`), Trivy 0.74.0 (DB 2026-11-14) **0 HIGH/CRITICAL**.
Dev sign-in proofs: CRUNCH-PLAN T-278.

**as.7 (2026-11-23) is the rebase onto v4.20.3** (T-396), with no UI change of ours. v4.20.3 (2026-11-13) carries
Login V2 security fixes (server actions restricted and session data derived on the server, IdP sign-in bound to the
browser that started it, no OIDC/SAML completion with an invalid session, the IdP error back link limited to login
paths, OTP by email or SMS needs confirmation, a rejected session cookie token treated as no session) and core ones
(public host headers validated before links are built, Login V1 authorization codes bound to the user, the local
authentication policy enforced on password checks, go-jose 4.1.7). The fleet's 14-day rule clears v4.20.3 on 2026-11-27.
Upstream's stock login at v4.20.3 ships next 16.4.3 (seven moderate GitHub advisories), so as.7 keeps 16.4.5 (none).
The lockfile changed only next, `@next/env`, `@next/eslint-plugin-next` and the eight `@next/swc-*` binaries (all 11
integrities match the npm registry), plus next's caniuse-lite and baseline-browser-mapping moving to versions already in
the lock; apps/docs keeps upstream's next 16.4.3 (not built). Proven on the box: `vitest` 84 files / 1191 tests, `next
build` clean, Trivy 0.74.0 (DB 2026-11-23) **0 HIGH/CRITICAL**; image `sha256:efb96e5f…a0953` (amd64). Focus-stack
proofs against core v4.20.3: see the zitadel-idle report (CI-DEFERRED 2026-11-23).

**Idle writes (2026-11-23, zitadel-idle).** The Login V2 container writes nothing to its own filesystem: on a focus
stack, 10 idle minutes and a full sign-in walk left its cgroup `io.stat` wbytes and `/proc/1/io` write_bytes at 0,
no file newer than the process, and no `.next/cache` (the app has no ISR route, no cached fetch, and
`images.unoptimized` keeps the image cache off). So as.7 carries no write fix; a tmpfs for the cache is harmless but
not what cuts writes. Core's idle writes are projection bookmark rewrites and River's leader heartbeat; the fork does
not patch them (Zitadel on notice). Settings only: `ZITADEL_PROJECTIONS_REQUEUEEVERY` and
`ZITADEL_PROJECTIONS_HANDLEACTIVEINSTANCES` (awaresmith-infra). River's 5 s leader re-election has no setting in v4.20.x.

## Build (what `apps/login/Dockerfile` does NOT do)

The Dockerfile only packages a prebuilt `.next/standalone`. Build it in a node:24 container from
the repo root (no Node on the host):

```
pnpm install --frozen-lockfile --filter "." --filter "@zitadel/login..."
pnpm --filter @zitadel/proto generate
pnpm --filter @zitadel/client build
pnpm --filter @zitadel/login build
```

Then `docker build -f apps/login/Dockerfile -t awaresmith/zitadel-login:v4.20.3-as.N apps/login`.
as.6 ran these as phases on the box (lock, install, prep, test, build, image) in the same container as the CI step
(`awaresmith-infra/.github/workflows/ci.yml`, "Build the login fork image"); the lock phase was
`pnpm install --lockfile-only`, and the test phase `pnpm --filter @zitadel/login test-unit`.

as.4 was built in this container on the dev box (amd64), from an rsync of the tree without
`node_modules`, `.git` or `.next`:

- image `node:24@sha256:3d27e5c11e5786e309ec3e03f93ae536eb36e6e5eb3714d5eb3300a36157add0`
- `--user 1000:1000`, the tree mounted at `/src` as the workdir, `HOME` set to a writable `/tmp` dir
  (it must be OUTSIDE `/src`: with `HOME` inside the workspace, Next ignores `pnpm-workspace.yaml` and the
  login build fails with "Could not find the Next.js package", as.5 2026-11-06)
- corepack pnpm 10.30.3 (the root `packageManager`). Nested scripts call `pnpm` directly, so run
  `corepack enable --install-directory <dir>` (create `<dir>` first) and put that dir on `PATH`.
- `NODE_OPTIONS=--max-old-space-size=6144`
- for the login build: `NEXT_PUBLIC_BASE_PATH=/ui/v2/login`, `NEXT_OUTPUT_MODE=standalone`

as.4 ran its install with `--no-frozen-lockfile` to regenerate the lock, then copied `pnpm-lock.yaml` back.
The exact container invocation also lives in the wiki (gateway → "Login V2 image"). Peak ~1.2 GB RAM,
~10 min; cap `NODE_OPTIONS=--max-old-space-size` on the 4 GB Docker VM.

**Arch:** the bundle is NOT portable — `pnpm install` pulls `sharp`'s native module for the build
host (`@img/sharp-linux-arm64` on a Mac). Build the bundle AND the image on the target arch: on the
sales box (amd64) run the same node:24 container against the rsynced source, then `docker build`
there. A `--platform linux/amd64` image built from a Mac bundle would ship arm64 `sharp`.

## Where it is used

- `awaresmith-infra/docker-compose.yml`: `image: ${ZITADEL_LOGIN_IMAGE:-awaresmith/zitadel-login:v4.20.0-as.6@sha256:77e5edcd…}`
  on main; branch `zitadel-idle` moves it to `v4.20.3-as.7@sha256:efb96e5f…` with core v4.20.3 (merge on or after 11-27).
  The default is this fork's build by digest (T-197, 2026-11-08), not the stock ghcr image (T-281). Infra CI builds
  the same tag from the same commit and scans it (`ci.yml` `LOGIN_FORK_TAG` and the checkout ref move with the digest).
- dev: `awaresmith-infra/.env` → `ZITADEL_LOGIN_IMAGE=awaresmith/zitadel-login:v4.20.0-as.6` (or unset: the compose default
  is the same build, by digest)
- sales: `deploy-sales-slice.sh env` writes the tag into `sales.env` (as.5 until the T-278 window on 11-19); the image is shipped with
  `docker save | ssh … docker load` (no registry). See TEST-HARNESS → sales slice.

Trivy (as.7, 2026-11-23, HIGH/CRITICAL, trivy 0.74.0 pinned, DB 2026-11-23): 0/0; the stock core v4.20.3 it pairs with
scans 1 HIGH (golang.org/x/net 0.61.0 CVE-2026-78661, fixed 0.62.0). Trivy (as.5, 2026-11-07, HIGH/CRITICAL, trivy 0.74.0, fresh DB): 0/0. Before that, as.4 (2026-10-06): 0 CRITICAL. All 8 HIGHs are in the
base image's bundled npm (`/usr/local/lib/node_modules/npm`): brace-expansion 5.0.7 ×4, http-cache-semantics,
ip-address, tar and undici. The app doesn't run npm. Nothing in the app's own `node_modules` is flagged.
as.4 clears GHSA-2xp9-vwfh-vxw4, GHSA-vcvr-r3jv-pc5j, CVE-2026-75604, CVE-2026-101916, both sharp HIGHs
and openssl CVE-2026-14456 (alpine 3.24.2). Tracked in `CI-DEFERRED.md`.
