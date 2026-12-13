# Prioritized remediation plan

12 December 2026 · Git `bda66e7af474474a6a35e99a08caefed6c007749` · Better Life (Betterapa)

This plan contains all 29 confirmed findings. The ten High findings block the documented full release. Dependencies are implementation prerequisites or shared verification prerequisites. Independent security and product fixes can proceed concurrently. Each ID links to its source lines, required regression tests and acceptance criteria.

## 1 · Establish the data and regression baseline

QA and backend/platform. Make the target runtime repeatable and migrations observable before shipping schema or write-path changes. Scope and redact the operational logs in parallel (wave 3).

| Priority within wave | Severity / ID | Action | Depends on | Regression impact and exit evidence |
| --- | --- | --- | --- | --- |
| 1 | High [BA-007](BETTERAPA_FULL_AUDIT_REPORT.md#ba-007) | Isolate async scenarios and instrument their awaited signals. Ensure every test drives its mock to a deterministic completion and cleans up. | Independent | Session/sync and reminders regression gates. Three consecutive clean Node 22 runs complete all tests, including under CI concurrency. |
| 2 | High [BA-003](BETTERAPA_FULL_AUDIT_REPORT.md#ba-003) | Require an explicit supported PostgreSQL DSN at production startup and scope test overrides to tests. | Independent | Every production startup and dev/test DB selection. Misconfiguration exits before serving. A disposable valid PostgreSQL configuration boots and migrates. |
| 3 | High [BA-004](BETTERAPA_FULL_AUDIT_REPORT.md#ba-004) | Use one checked-out client with rollback/release and serialize migrators using a DB lock or a single migration job. | BA-003 | Fresh install, upgrade, concurrent deploy and rollback. Parallel boots converge on one ledger. A forced error rolls back both schema changes and ledger entry. |
| 4 | High [BA-010](BETTERAPA_FULL_AUDIT_REPORT.md#ba-010) | Separate process liveness from a bounded, live DB readiness check and handle idle pool errors. | BA-003 | Render probes, failover and restart behavior. Readiness returns 503 within a defined timeout during outage and recovers on reconnection. Liveness has documented semantics. |

## 2 · Preserve customer data

Mobile and backend. Publish compatible server behavior first, migrate existing local keys on the owning account, then exercise the old and new clients against the same disposable database.

| Priority within wave | Severity / ID | Action | Depends on | Regression impact and exit evidence |
| --- | --- | --- | --- | --- |
| 1 | High [BA-001](BETTERAPA_FULL_AUDIT_REPORT.md#ba-001) | Use one stable identity throughout reads, writes and retries, with an account-bound migration of both key formats. | Independent | Existing local activity, backup, analytics and two-device sync. A saved value appears in the server backup and on a clean device. Pending legacy days survive upgrade. |
| 2 | High [BA-002](BETTERAPA_FULL_AUDIT_REPORT.md#ba-002) | Apply deltas and bounds atomically in SQL. Define version/conflict semantics for replacing a whole snapshot. | Independent | Legacy increments and full-day snapshots. Four accepted increments always add four below the cap. Independent water and step writes preserve both fields. |
| 3 | High [BA-006](BETTERAPA_FULL_AUDIT_REPORT.md#ba-006) | Define a common conflict order and enforce it atomically for regular saves and restore. Preserve the winning timestamps. | Independent | All meal upserts, offline queue and imports. Replaying an older backup leaves 600 kcal on all clients. Replaying an equal event is idempotent. |

## 3 · Clear identity, disclosure and billing gates

Identity, privacy/product and billing owners. These high-risk fixes can start immediately in parallel with waves 1 and 2; the numbering controls release verification order. Verify disclosures before sending any real provider data.

| Priority within wave | Severity / ID | Action | Depends on | Regression impact and exit evidence |
| --- | --- | --- | --- | --- |
| 1 | High [BA-005](BETTERAPA_FULL_AUDIT_REPORT.md#ba-005) | Log a bounded error category and correlation identifier. Review access and retention for existing logs under controlled procedures. | Independent | All failed Google logins and operations telemetry. Captured diagnostics never contain token text or decoded identity details, across all verification failures. |
| 2 | High [BA-008](BETTERAPA_FULL_AUDIT_REPORT.md#ba-008) | Specify the approved processor, purpose, fields, chat storage, deletion and retention in deployment-specific disclosures accessible before submission. Verify the provider agreement and configuration. | Independent | Chat, images, history and provider configuration. Reviewed disclosures match observed destinations and retention decisions for chat and photo independently. |
| 3 | High [BA-009](BETTERAPA_FULL_AUDIT_REPORT.md#ba-009) | Build return URLs from validated deployment configuration with an appropriate native return route. Require a configured destination when enabling paid checkout. | Independent | All paid plans and web/native navigation. Both success and cancellation return to the intended app/host and the user sees the verified subscription state. |

## 4 · Repair recovery and paid feature semantics

Backend and mobile feature owners. Use corrected reconciliation and existing schema compatibility before changing derived values or enforcing new client/server contracts.

| Priority within wave | Severity / ID | Action | Depends on | Regression impact and exit evidence |
| --- | --- | --- | --- | --- |
| 1 | Medium [BA-015](BETTERAPA_FULL_AUDIT_REPORT.md#ba-015) | Version or chunk full backups with bounded transport and integrity checks. Retain v1 import support. | BA-006 | Large v1 backups, transport limits and replay. A populated account beyond each old threshold round-trips completely, with interrupted retries preserving previous state. |
| 2 | Medium [BA-022](BETTERAPA_FULL_AUDIT_REPORT.md#ba-022) | Preserve cost and return separate local and remote outcomes with a durable retry path for recoverable failures. | BA-006, BA-015 | Existing backups and multi-device recovery. Round-tripped IDR totals match. A refused or offline restore is distinguishable and can converge later. |
| 3 | Medium [BA-014](BETTERAPA_FULL_AUDIT_REPORT.md#ba-014) | Update the stable row atomically, or archive/replace transactionally. Return the persisted identity. | Independent | Current plan reads and replaces. Forced replacement failure preserves the prior active plan and POST and GET agree on ID. |
| 4 | Medium [BA-013](BETTERAPA_FULL_AUDIT_REPORT.md#ba-013) | Handle permanent errors explicitly. Persist a retryable draft or leave it unsaved until confirmed, preserving the account revision. | Independent | Offline drafts and entitlement changes. Only acknowledged saves claim account persistence. Denied saves remain visible as failures. |
| 5 | Medium [BA-012](BETTERAPA_FULL_AUDIT_REPORT.md#ba-012) | Share the profile-to-preference adapter and honor supported preferences or reject inconsistent inputs. | Independent | Existing profiles, strict diets and saved plans. Vegan and Pescatarian profiles retain their restrictions. Contradictory slots/counts have an explicit outcome. Macro settings affect an eligible tie or are unavailable. |
| 6 | Medium [BA-028](BETTERAPA_FULL_AUDIT_REPORT.md#ba-028) | Ship public previews only. Retrieve protected content through the entitlement-checked endpoint and define licensed offline caching. | Independent | Recipe catalog, premium display and offline access. A clean unauthenticated web/native artifact contains previews only, while a paid account receives the full content through the API. |

## 5 · Correct reports and measurable exposure

Analytics, security and QA. Preserve historical values, rate-limit behavior and reproducible installs while fixing calculations, affected dependency paths and CI coverage.

| Priority within wave | Severity / ID | Action | Depends on | Regression impact and exit evidence |
| --- | --- | --- | --- | --- |
| 1 | Medium [BA-011](BETTERAPA_FULL_AUDIT_REPORT.md#ba-011) | Match the documented priced-only denominator and preserve coverage separately. | Independent | Historical spending reports and offline parity. Same dataset produces the same value online and offline, including zero-priced coverage. |
| 2 | Medium [BA-017](BETTERAPA_FULL_AUDIT_REPORT.md#ba-017) | Remove the projection or give it an evidence-backed baseline, explicit meaning and sufficient data criteria. | Independent | Reports API clients and no-data states. Goal adherence and estimated energy balance are distinct. No-data and insufficient-data cases have no misleading numeric result. |
| 3 | Medium [BA-029](BETTERAPA_FULL_AUDIT_REPORT.md#ba-029) | Omit unpriced item costs or compute them from a maintained quantity/unit price source. State the coverage and provenance. | Independent | Shopping lists, weekly budget and missing-price displays. Every numeric item cost has a traceable estimate basis, and unavailable prices have an explicit representation. |
| 4 | Medium [BA-016](BETTERAPA_FULL_AUDIT_REPORT.md#ba-016) | Filter by owner and inclusive date range in SQL. Keep full exports separate. | Independent | Timezone boundaries, existing data and database plans. Returned source rows are bounded by the window. Aged-account results and timezone boundaries match prior output. |
| 5 | Medium [BA-018](BETTERAPA_FULL_AUDIT_REPORT.md#ba-018) | Enforce a UTF-8 byte limit for new passwords or introduce a versioned hashing scheme. Preserve login for existing records. | Independent | New registrations and legacy password compatibility. Every accepted new password is fully represented by the scheme. Historical hashes continue working. |
| 6 | Medium [BA-021](BETTERAPA_FULL_AUDIT_REPORT.md#ba-021) | Move availability feedback to the verified inbox flow and align registration responses. | Independent | Signup UX, rate limiting and verification delivery. Existing and new accounts have equivalent public responses before verification while legitimate owners can finish signup. |
| 7 | Medium [BA-019](BETTERAPA_FULL_AUDIT_REPORT.md#ba-019) | Inspect production and build-time dependency paths, take compatible patched resolutions and rerun exports. Document residual reachability if upstream still blocks an upgrade. | Independent | JS bundling, SVG transformations and native assets. Clean audit for applicable advisories or a reviewed, scoped exception with owner and review date. |
| 8 | Medium [BA-020](BETTERAPA_FULL_AUDIT_REPORT.md#ba-020) | Configure scoped TypeScript/TSX checks and make CI match the stated scope. Avoid mass formatting during the fix. | Independent | CI time, legacy code and developer feedback. Representative TS and TSX receive an effective config. A controlled violation fails CI. |

## 6 · Finish lower-impact contract and hygiene work

Client, API and documentation maintainers. Bundle changes with the nearest owning component when that reduces repeated regression work.

| Priority within wave | Severity / ID | Action | Depends on | Regression impact and exit evidence |
| --- | --- | --- | --- | --- |
| 1 | Low [BA-026](BETTERAPA_FULL_AUDIT_REPORT.md#ba-026) | Validate and describe the maximum inclusive span or implement pagination. | Independent | Custom report clients and calendar boundaries. A request beyond the supported span explicitly fails or returns a continuation. Both engines agree at the boundary. |
| 2 | Low [BA-027](BETTERAPA_FULL_AUDIT_REPORT.md#ba-027) | Use a shared, format-aware birthday calculation and validate new dates while preserving legacy month forms. | Independent | Existing profiles, goal recalculation and leap days. Targets change on the correct birthday. Impossible dates receive field errors. |
| 3 | Low [BA-023](BETTERAPA_FULL_AUDIT_REPORT.md#ba-023) | Set the generated HTML language to id and give genuinely different-language passages their own language where appropriate. | Independent | Export shell, direct navigation and assistive technology. A fresh export serves lang=id before hydration. Check pronunciation on a login screen. |
| 4 | Low [BA-024](BETTERAPA_FULL_AUDIT_REPORT.md#ba-024) | Regenerate the root lock from the actual manifest. Correct active setup, endpoint, supported Node, architecture and verification statements. Date historical evidence. | Independent | Clean checkout, CI, deploy and onboarding instructions. Fresh root install agrees with the manifest and docs point to supported versions and the mounted PUT /api/activity. |
| 5 | Low [BA-025](BETTERAPA_FULL_AUDIT_REPORT.md#ba-025) | Remove the unused hooks after checking exports or replace sample data with a tested real source before reuse. | Independent | New-account empty states, query consumers and reset. No shipped hook seeds a user journal with sample meals. Active journal logging and reset continue working. |

## Verification and rollout

Run fixes against a restored disposable copy with synthetic user pairs, legacy local keys, old backup formats and multi-year histories. Keep data migrations additive where possible, compare before/after counts and values, and exercise a failed deployment and retry before rollout. Preserve the hashes and semantics of already-applied migration files.

The regression minimum is the pinned Node suite and configured lint, a real PostgreSQL migration/restore/concurrency run, and a browser flow through login, logging, step persistence, subscription return and backup. Use separate native device checks for sensor/notification behaviors. Provider validation needs approved test identities and keys. Reassess the full product at a specific commit when the exit evidence is available.

[Release decision](BETTERAPA_PRODUCTION_READINESS.md) · [Complete finding records](BETTERAPA_FULL_AUDIT_REPORT.md)

## Remediation verification · 12 December 2026

The audit reports describe the original commit. The workspace implementation follows the six waves above and preserves the existing SQL migration files. Production startup now requires an explicit PostgreSQL URL. Stripe production checkout requires an HTTPS return route on the configured web origin. The shipped production assistant uses OpenAI. The runtime configuration and provider requirements are in [Deployment](../../DEPLOYMENT.md).

PostgreSQL 17.12 on loopback serialized concurrent first-time migrations, rolled back an injected migration failure and returned readiness from 200 to 503 to 200 across a database stop and restart. Four concurrent water increments all persisted. A restore of an older 450 kcal record retained the newer 600 kcal meal. A fresh browser session read the 4,321 steps saved by another browser session. The browser also exercised the checkout return page. The Stripe return URL and webhook tests used provider fixtures.

Node 22.24.0 passed 93 backend tests and 61 mobile tests locally. Typechecking and scoped mobile lint passed, and the TSX lint probe rejected a controlled rule violation. The npm registry audit reported zero advisories for the three current lockfiles. A backup fixture exceeded the old 2,000-meal and 400-day thresholds and resumed from the last acknowledged batch after an interrupted upload.

Live provider credentials, the hosted web/API cookie topology, data retention settings, deployment rollback, and signed device testing require staging or release infrastructure. Release sign-off remains pending those checks.

### Follow-up release verification

The workflow run for `fef6091` passed both jobs and flagged the Node 20 runtime used by the v4 checkout and setup actions. The updated workflow uses Node 24-based actions and retains Node 22 for application checks. Backend build and integration tests, plus mobile typecheck, lint, domain tests and web export, passed on `1155c8b` with zero job annotations. [Run for `fef6091`](https://github.com/Daff77/better-life/actions/runs/48954752344) · [Run for `1155c8b`](https://github.com/Daff77/better-life/actions/runs/48986531130)

On disposable PostgreSQL 17.12 with the backend in production mode and an Expo release web export, two separate Chrome contexts logged in over HTTPS on sibling domains. The API set a host-only, Secure, HttpOnly, SameSite=Lax cookie. The second account could not read the first account's journal or server backup. A JSON download and same-account restore succeeded through the UI, and a different-account restore was rejected by the UI and by the API with `403 ACCOUNT_MISMATCH`. Logout cleared the signed-out browser's session, and the other browser remained signed in.

On an unrelated HTTPS site with its CORS origin explicitly allowed, login returned 200 and the browser's subsequent `/api/auth/me` returned 401. [Deployment](../../DEPLOYMENT.md#aplikasi) records the same-site hosting requirement. A cold snapshot of the disposable database was restored and both journals were rechecked in 5.5 seconds with a two-account fixture. This measurement applies to the local fixture. Managed backup restores and deployment rollback still need staging evidence.

Backend build and Expo web export passed on Node 22.24.0. The focused tests for Google sign-in, email verification, sessions, AI and Stripe passed 27 checks using fixtures. Hosted staging with its actual domain and CORS settings, provider test accounts and retention settings, sustained load, and signed-device QA remain open.

### Release candidate `1155c8b` · 13 December 2026

The Render build command passed from a clean export of `1155c8b` with `NODE_ENV=production`, Node 22.24.0 and npm 11.19.1. The install reported zero known advisories in the backend dependency tree. npm also reported transitive deprecations and lifecycle approval notices for the installed esbuild versions.

The production-mode API and disposable PostgreSQL 17.12 handled 540 authenticated loopback reads in 179.7 seconds at about 3 requests per second. Two synthetic accounts each held 2,190 meal entries across 730 days. Every response returned HTTP 200 and matched the expected account, date window, or activity value.

| Endpoint | Requests | p95 | Max |
| --- | ---: | ---: | ---: |
| Activity by date | 180 | 18.1 ms | 25.8 ms |
| Journal by date | 150 | 18.2 ms | 22.1 ms |
| Weekly summary | 180 | 19.3 ms | 70.8 ms |
| Full account backup | 30 | 37.4 ms | 44.8 ms |

The largest backup response was 608,681 bytes. Two subsequent bursts of 12 concurrent step writes persisted all 24 increments on the owning account. The second account's count stayed at zero. This workload measured local API and database behavior over three minutes. Cloud capacity, cold starts, and long-running load remain unverified.

A separate API instance configured with a nonexistent database exited before listening while the healthy instance continued to pass readiness. Relaunching the same build with the working configuration restored readiness in 1.03 seconds. Both pre-existing sessions remained valid, the journals and activity counters matched, and all eight migration ledger entries were unchanged. This exercised local configuration recovery. Managed restore and rollback between deployed builds still require staging.

The full release remains **NO-GO** pending verification on the actual HTTPS staging web and API origins, Google/Resend/OpenAI/Stripe test environments and applicable retention settings, managed backup restore and deployment rollback, load against the hosted topology, and signed Android/iOS device QA. This workspace had no verified staging endpoints or signed devices for these checks.
