# awaresmith-zitadel — Aware Smith fork of `zitadel/zitadel`

Fleet member since 2026-09-09. Exists for ONE reason: to build our Login V2 image
`awaresmith/zitadel-login:<zitadel tag>-as.N`. Everything outside `apps/login` is untouched upstream.

**Branch:** `awaresmith/v4.20.0-textcodes` (as.8, 2026-12-08) — `awaresmith/v4.20.0` (as.6) + the text-code patch.
as.8.4 (2026-12-14) is on `fix/login-a11y` (= as.8.3 + the accessibility fixes; also pushed as `release/sales-update-14`),
for a fast-forward of `awaresmith/v4.20.0-textcodes` when sales update 14 ships, as as.8.3's `fix/login-otp-refusal` was.
`awaresmith/v4.20.0` (as.6, 2026-11-14) is upstream tag `v4.20.0` + the patches below up to as.6. `awaresmith/v4.20.3`
holds as.7 (not on dev yet). `awaresmith/v4.17.3` (the default branch) holds as.2-as.5 and stays as the rollback build
until sales moves. N keeps counting across Zitadel tags (as.6 is the first build on v4.20.0, as.7 the first on v4.20.3,
as.8 the text codes on v4.20.0; the same patch on v4.20.3 will be as.9).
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
| `apps/login/src/lib/server/text-code.ts` (**new**, + `text-code.test.ts`), `apps/login/src/components/login-otp.tsx` (+ its test), `apps/login/src/app/(login)/otp/[method]/page.tsx` | SMS sign-in codes go out through the gateway: the server action `sendTextCode` asks Zitadel for the code with `returnCode` on the server, posts it to `AWARESMITH_TEXT_CODE_URL` with the key from `AWARESMITH_TEXT_CODE_KEY_FILE`, and answers only `{ error? }`. The OTP page passes a flag (the URL is set); the SMS step calls it on load and on "Resend code". URL unset: upstream's path | as.8 |
| `apps/login/package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml` | npm security bumps (cve-deps, 2026-12-10): `@opentelemetry/sdk-node` and `api-logs` 0.218 → 0.222, `auto-instrumentations-node` 0.76 → 0.80, `winston-transport` 0.28 → 0.32, `moment` 2.30.1 → 2.31.0; overrides `protobufjs@<7.6.6` → 7.6.6, `systeminformation@<5.33.16` → 5.33.16, `gaxios@7.1.3` → 7.1.4 (drops rimraf 5 and its glob, minimatch, brace-expansion and cross-spawn); lock made with `minimum-release-age` 14 days | as.8.2 |
| `apps/login/src/lib/server/session.ts` (+ `session.test.ts`), `apps/login/src/components/login-otp.test.tsx`, `apps/login/locales/en.json` | a refused sign-in code (TOTP, SMS or email: wrong, already used, expired, or the account locked) is answered like a wrong password, with plain words, instead of HTTP 500; new English words `otp.errors.codeAlreadyUsed`, `codeExpired`, `accountLocked` (other locales fall back to English) | as.8.3 |
| `apps/login/src/app/(login)/layout.tsx`, `apps/login/src/app/global-error.tsx`, `apps/login/src/lib/server/flow-initiation.ts`, `apps/login/src/components/user-avatar.tsx`, `alert.tsx`, `password-form.tsx`, `ldap-username-password-form.tsx`, `register-form.tsx`, `register-form-idp-incomplete.tsx`, `apps/login/locales/en.json` (+ `login-a11y.test.tsx`) | the login's own accessibility (axe on sales, memlayer #19620): `<html lang>` from the request's locale (English on the error and SAML auto-post pages); the account-switch chevron named "Switch account" (new `accounts.switchAccount`, other locales fall back to English), its icon aria-hidden; the error box's text `text-yellow-800` (2.71:1 -> 6.28:1 measured); autocomplete `current-password` (was `password`), `given-name`/`family-name` (were `firstname`/`lastname`) | as.8.4 |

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

**as.8 (2026-12-08) sends SMS sign-in codes through the gateway**, the first UI change of ours since as.3. Before it,
the SMS step asked Zitadel for an `otpSms` challenge, and Zitadel texted the code through its own provider. That
can't carry our guards. Zitadel's HTTP SMS provider can't reach the gateway: its HTTP client deny list
(`ZITADEL_HTTPCLIENT_DENYLIST` defaults) refuses every private address. And Zitadel sends notifications from its
queue, after the request returns, so a refusal could never reach the login screen. Now a new server action,
`sendTextCode` (`lib/server/text-code.ts`), does the asking. It finds the session cookie the way
`updateOrCreateSession` does. It reads the session and refuses unless it has a user id and a verified first factor
(upstream's `hasVerifiedPrimaryFactor`: password, passkey or IdP). An identify-only session can't make us text anyone,
so a typed login name is no SMS-pumping tool. Then it asks Zitadel for the challenge with `otpSms.returnCode` on the
server, keeps the cookie's token current, and posts `{userId, code, purpose: "sign-in", sessionId}` to
`AWARESMITH_TEXT_CODE_URL` with a bearer key from `AWARESMITH_TEXT_CODE_KEY_FILE` (5-second timeout, no redirects).
The gateway runs the abuse guards, sends the text, and answers at once. `{sent: false, message}` shows the gateway's
words in the error alert ("Text codes are busy right now. ..."). Any other failure shows one plain fallback. The
action answers `{ error? }` and nothing else: the code never reaches the browser, and no log line carries the code or
the key. GHSA-3gwm-5wx8-4gm6's guards are untouched: `sanitizeChallenges` still strips `returnCode` from every
browser-supplied challenge, and `updateOrCreateSession` still projects only webAuthN back. `setSessionAndUpdateCookie`
sanitizes inside, and on v4.20.0 it sits in a `"use server"` module, so any bypass flag there would be callable from
the browser. So `text-code.ts` mirrors its cookie update in a module-private function; its one export is the action.
The page passes only a flag (`textCodeViaGateway`), never the URL or the key. With the URL unset, the SMS step keeps
upstream's path (Zitadel's own SMS provider: the Twilio Verify fallback). Email and TOTP don't change. **Cherry-pick:** the source
change is ONE commit (`e7f515dee`), so it moves onto `awaresmith/v4.20.3` as as.9. v4.20.3 moved the modules: the action goes to
`lib/actions/text-code.ts` (`"use server"`), and the imports to `@/lib/server/{cookies,logger,service-url,session,zitadel}`.
A trial merge onto v4.20.3 conflicts only in `login-otp.tsx` and its test (upstream moved the imports and dropped `host`).
Proven on the box (`~/sms2fa-as8`, the as.6 phases plus `focus` and `check`): the touched tests 28/28, among them
the code in no answer and no log line, identify-only, U2F-only, TOTP-only and expired sessions refused with no text
sent, the gateway's refusal shown, and 500/401/400/timeout/non-JSON answering the fallback. Removing the
first-factor check fails 4 of them. `vitest --run` 72 files / 1059 tests (as.6: 71 / 1034). Prettier and eslint
clean on the touched files; `tsc --noEmit` finds none of its 52 upstream errors in them. `next build` clean with
as.6's same 3 Edge Runtime warnings. The client bundle carries neither the env names nor the action's text. Image
`awaresmith/zitadel-login:v4.20.0-as.8` `sha256:efd1345089414bd5b0c913877ff4e6d85efc3ebfae22f83045d74ce13d492664`
(amd64). A standalone probe matches as.6: `/otp/sms` 200, `/_next/image` 404. Trivy 0.74.0 (DB 2026-12-08):
**0 CRITICAL, 7 HIGH**, all in the alpine 3.24.4 base and fixable, and as.6 scans the same 7 on that DB (busybox
CVE-2026-140044 ×3, fixed 1.37.0-r32; openssl libcrypto3/libssl3 CVE-2026-107494, fixed 3.5.10-r0, and CVE-2026-124709,
fixed 3.5.9-r2). The app's node packages: 0. The change adds nothing; the base needs a re-pin (its own as.N).
Not yet proven on dev: the gateway's `/internal/text-codes/send`, the compose env and a real text sign-in.

**as.8.1 (2026-12-10, lane cve-images) is as.8 with the Alpine packages refreshed**, nothing else: `apps/login/Dockerfile`
runs `apk upgrade --no-cache` after dropping npm (`APK_REFRESH`), which takes busybox 1.37.0-r32 and OpenSSL 3.5.10-r0 from
Alpine's signed repository. Every node:24-alpine digest that ships them was under 14 days old. On the box it was built from
as.8's own `/app` (the same `.next/standalone`; the app files hash the same, 348bd8e9…), so no Next build ran:
`awaresmith/zitadel-login:v4.20.0-as.8.1` `sha256:7916e23115ec4b8ed5903da6f5c2afed6646c868bf60ac9df359c524dffbfdf9` (amd64).
Trivy 0.74.0 (DB 2026-12-10): **0 CRITICAL, 0 HIGH** (as.8: 7 HIGH). Infra CI builds the same tag from this commit.

**as.8.2 (2026-12-10, lane cve-deps) is as.8.1 with the login's npm findings fixed by updating**, no UI or code change. `pnpm audit --prod` on as.8's lock listed 23 advisory lines under `apps/login`; the as.8 image itself held the moderate ones (instrumentation-http 0.218.0 GHSA-3v2p-hm54-8qcq, instrumentation-pg and -mysql2 GHSA-qqmp-wf37-98f9, protobufjs 7.6.5 GHSA-vr58-973w-rrxh, moment 2.30.1 GHSA-4p3w-j4w9-5jqw), while the HIGH and CRITICAL lines (cross-spawn, glob, minimatch, brace-expansion, all under gaxios 7.1.3's rimraf) never reached `.next/standalone`. The bumps are in the table above; the lock ran `pnpm install --lockfile-only --config.minimum-release-age=20160`, and each of the 78 new package versions was checked at 14 days or older. After: `pnpm audit --prod`, 0 lines under `apps/login`. The other workspace packages (console, docs) still carry findings; we don't build or ship them.

**as.8.3 (2026-12-11, lane two-bugs) answers a refused sign-in code as a refusal, not HTTP 500** (memlayer #19613). A wrong or
already-used TOTP code made the code step's server action (`POST /ui/v2/login/otp/time-based`) fail with HTTP 500, and the
person saw the client's catch-all "Could not verify OTP code". The cause is upstream, older than as.8: `updateOrCreateSession`
(`lib/server/session.ts`, untouched by this fork and the same in v4.17.3 and v4.20.3) treats ANY error from `setSession` as a
stale session. It retries the same checks on a new session (`listUsers`, then `createSessionAndUpdateCookie`), Zitadel refuses
the code again, and the second error is thrown. Now a code check that Zitadel refuses as the person's input (a classified user
error carrying `Errors.User.MFA.OTP.InvalidCode`/`EVENT-8isk2`, `Errors.User.MFA.OTP.Reused`/`TOTP-Auw0a`,
`Errors.User.Code.Invalid`/`CODE-woT0xc`, `Errors.User.Code.Empty`, `Errors.User.Code.Expired`/`CODE-QvUQ4P` or
`Errors.User.Locked`) returns `{ error }` at once, before that retry. Zitadel translates its messages ("Invalid code
(EVENT-8isk2)"), so the error id matches as well as the key. The words: a wrong code keeps "Could not verify OTP code"; a reused
one says "This code was already used. Wait for the next code, then enter it."; an expired SMS or email code says "This code has
expired. Ask for a new code."; a locked account says "Too many wrong codes. Your account is locked. Contact your administrator
to unlock it." A stale session (`Errors.Session.Terminated`, `Expired`, `NotExisting`), a check with no code, and a real server
failure keep upstream's path. Like a wrong password, the refusal travels in the server action's answer, so the POST answers 200:
a Next.js server action has no 4xx short of throwing, and throwing is the 500. Tests: 11 new (`session.test.ts` 10,
`login-otp.test.tsx` 1); the 7 refusal tests fail on as.8.2's `session.ts`, and the 3 guards pass on both. `vitest --run`
72 files / 1070 tests (as.8: 1059). Prettier and eslint clean on the touched files; `tsc --noEmit` finds none of its 52 upstream
errors in them. `next build` clean with the same 3 Edge Runtime warnings. No dependency moved: a frozen install of as.8.2's lock
(`--config.minimum-release-age=20160`), from `~/wt/login-otp-as83.sh` on the box (`~/wt/cve-deps-login.sh`'s phases plus
`focus` and `check`). Image `awaresmith/zitadel-login:v4.20.0-as.8.3`
`sha256:bb3ef72b21c78e3ef67ed9f1c615de672b951f7c94e57354893a1889ea3943f5` (amd64). Trivy 0.74.0 (DB 2026-12-11 01:20Z, and as.8.2's
DB of 2026-12-10): **0 at every severity** over 19 Alpine and 168 Node packages, the same as as.8.2. Walk
(`awaresmith-workspace/dev-frontendtesting/run-login-otp.sh`, focus-aihidden on Zitadel v4.20.6, only the login container
swapped): as.8 and as.8.2 answer 500 for the wrong and the reused code in Chromium and Firefox (13/0 each); as.8.3 answers 200
with the words above, and the right code then signs in to the app, in both browsers (15/0 each).

**as.8.4 (2026-12-14, sales update 14) fixes the login's own accessibility findings**, all older than our patches: axe-core
4.14.0 on sales' login (memlayer #19620; the update-7 walk let them through as known upstream ones) found no `lang` on
`<html>`, the account-switch icon link with no name, the error box at 2.71:1 (#d08700 on #fbf7d7), and the password field's
`autocomplete="password"`, which is no token. The table row above has the fixes. Tests: `login-a11y.test.tsx`, 7 (the link's
name and hidden icon, none without the dropdown, the English words, the box's colour, `current-password`, every autocomplete
token in the forms is a spec token, every page says its language). `vitest --run` 73 files / 1077 tests. Prettier and eslint
clean on the touched files; `tsc --noEmit` finds none of its 52 upstream errors in them. `next build` clean. No dependency moved:
built on as.8.3's installed tree (`~/wt/su14-login.sh` on the box, as.8.3's phases). Image `awaresmith/zitadel-login:v4.20.0-as.8.4`
`sha256:6e5632729bb506bb838bf40213a9280d144e2689c2a773fc6986c618651f57c4` (amd64). Trivy 0.74.0 (DB 2026-12-15 01:13Z): **0 at every
severity** over 19 Alpine and 168 Node packages, the same as as.8.3 on that DB. Walks on focus-su14 (Zitadel v4.20.6, the login
by digest): `run-zitadel-upgrade.sh` before/after/fresh (password + TOTP in Chromium and Firefox; password + security key ×3 in
Chromium) 6/0, 8/0, 5/0 + 5/0; `run-login-a11y.sh` (strict axe on every screen, the four fixes read off each page) Chromium 35/0,
Firefox 29/0; the same walk on as.8.3 (`PW_EXPECT=bug`, only the login swapped) sees all four findings, Chromium 17/0, Firefox 15/0.

## Build (what `apps/login/Dockerfile` does NOT do)

The Dockerfile only packages a prebuilt `.next/standalone`. Build it in a node:24 container from
the repo root (no Node on the host):

```
pnpm install --frozen-lockfile --filter "." --filter "@zitadel/login..."
pnpm --filter @zitadel/proto generate
pnpm --filter @zitadel/client build
pnpm --filter @zitadel/login build
```

Then `docker build -f apps/login/Dockerfile -t awaresmith/zitadel-login:v4.20.0-as.N apps/login`.
as.6 ran these as phases on the box (lock, install, prep, test, build, image) in the same container as the CI step
(`awaresmith-infra/.github/workflows/ci.yml`, "Build the login fork image"); the lock phase was
`pnpm install --lockfile-only`, and the test phase `pnpm --filter @zitadel/login test-unit`.
as.8 used the same phases (no lock: no dependency moved) from `~/sms2fa-as8/build-login-as8.sh` on the box.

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

- `awaresmith-infra/docker-compose.yml`: `image: ${ZITADEL_LOGIN_IMAGE:-awaresmith/zitadel-login:v4.20.0-as.6@sha256:77e5edcd…}`.
  The default is this fork's build by digest (T-197, 2026-11-08), not the stock ghcr image (T-281). Infra CI builds
  the same tag from the same commit and scans it (`ci.yml` `LOGIN_FORK_TAG` and the checkout ref move with the digest).
- dev: `awaresmith-infra/.env` → `ZITADEL_LOGIN_IMAGE=awaresmith/zitadel-login:v4.20.0-as.6` (or unset: the compose default
  is the same build, by digest)
- as.8 env (the login container): `AWARESMITH_TEXT_CODE_URL` (compose: `http://gateway:8080/internal/text-codes/send`)
  and `AWARESMITH_TEXT_CODE_KEY_FILE` (compose: `/machinekey/text-code-login-key.txt`, from the `.zitadel-secrets`
  mount). The URL unset leaves SMS on Zitadel's own provider.
- sales: `deploy-sales-slice.sh env` writes the tag into `sales.env` (as.5 until the T-278 window on 11-19); the image is shipped with
  `docker save | ssh … docker load` (no registry). See TEST-HARNESS → sales slice.

Trivy (as.8.4, 2026-12-14, every severity, trivy 0.74.0, DB 2026-12-15 01:13Z): 0. Trivy (as.8.3, 2026-12-11, every severity, trivy 0.74.0, DB 2026-12-11): 0. Trivy (as.8, 2026-12-08, HIGH/CRITICAL, trivy 0.74.0, `--ignore-unfixed`, DB 2026-12-08): 0 CRITICAL, 7 HIGH, all in the
alpine 3.24.4 base (as.6 scans the same 7 on that DB; details in the as.8 paragraph). Trivy (as.5, 2026-11-07, HIGH/CRITICAL, trivy 0.74.0, fresh DB): 0/0. Before that, as.4 (2026-10-06): 0 CRITICAL. All 8 HIGHs are in the
base image's bundled npm (`/usr/local/lib/node_modules/npm`): brace-expansion 5.0.7 ×4, http-cache-semantics,
ip-address, tar and undici. The app doesn't run npm. Nothing in the app's own `node_modules` is flagged.
as.4 clears GHSA-2xp9-vwfh-vxw4, GHSA-vcvr-r3jv-pc5j, CVE-2026-75604, CVE-2026-101916, both sharp HIGHs
and openssl CVE-2026-14456 (alpine 3.24.2). Tracked in `CI-DEFERRED.md`.
