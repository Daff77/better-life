# Test coverage and verification

12 December 2026 · Git `bda66e7af474474a6a35e99a08caefed6c007749` · Better Life (Betterapa)

## Result

The CI-pinned Node major produced **87/87 backend passes and 58/60 mobile passes with two cancellations**. Node 26 passed 87/87 and 60/60 respectively. Normal production builds, typechecks and JS exports completed. Independent browser and database checks exposed defects after the green Node 26 run.

## Environment and execution

Windows x64, PowerShell, npm 11.19.1, host Node 26.10.0 and temporary Node 22.24.0. Git archive of the clean commit, separate backend/mobile npm installs, synthetic identities, isolated test-process environment, no working-copy .env files. The npm registry supplied packages and advisories. Where a build needed a public URL it used localhost and a dummy client ID. Docker Desktop had no available engine, psql/adb were unavailable on PATH, and there was no attached phone or Xcode. A temporary PostgreSQL 17.12 installation on a random loopback port with password authentication allowed real-DB testing independently of Docker.

Each command ran in its named package in the archived copy. Root scripts delegate to these same leaf scripts. Backend has no declared lint command. The full automated suites ran on their ordinary embedded/test setup. The separate PostgreSQL exercise ran selected flows through the built server, with test auth policy and real SQL. It did not run the test suite against an existing database.

| Working directory and command | Node 26 | Node 22 / additional detail |
| --- | --- | --- |
| backend & mobile, `npm ci --no-audit --no-fund` | Success, 186 and 776 packages added | Same installed locks used with the isolated Node 22 executable. npm warned about uncovered esbuild install scripts. Builds were subsequently exercised. |
| backend, `npm run build` and `npm run typecheck` | Both exit 0 | Both exit 0 |
| mobile, `npm run typecheck` | Exit 0 | Exit 0. Includes dedicated test TS config. |
| mobile, `npm run lint` | Exit 0 | Exit 0. Direct ESLint check for app/index.tsx warned file ignored, BA-020. |
| backend, `npm test` | 87 pass, 0 fail/cancel/skip | 87 pass, 0 fail/cancel/skip |
| mobile, `npm test` | 60 pass, 0 fail/cancel/skip | Exit 1 twice. Each run 58 passed, 0 assertion failures, 2 canceled, 0 skipped. |
| mobile, `npm run build` | Expo web export succeeded | Expo web export succeeded. 30 JS bundles, main entry approximately 1.1 MB as reported by Expo. No transfer-compression or performance measurement implied. |
| mobile, `expo export --platform android --platform ios` (local CLI) | — | Both Hermes bundles produced, about 6.1 MB each. No signing or device installation. |
| each lock, `npm audit --json` | Backend exit 0; mobile and root exit 1 | See security report for advisory populations and installed-vs-stale distinction. |
| clean root-only copy, `npm ci --ignore-scripts --no-audit --no-fund` | Exit 0; zero top-level package directories | Root package has scripts and no runtime dependencies. |

Both canceled Node 22 suites reported “Promise resolution is still pending but the event loop has already resolved.” The affected files were authAndSyncResilience.test.ts and remindersUxAndBackup.test.ts. A retry after the initial concurrent checks produced the same two cancellations. No hosted Linux CI run was inspected.

## Coverage measurement

A separate Node 22 run used `node --import tsx --experimental-test-coverage --test`, scoped to source TypeScript and excluding tests and node_modules. Backend used `src/**/*.ts` and test concurrency 3. Mobile used `**/*.ts`. These are Node/V8 percentages over files included in the runner's report. Unloaded modules, TSX screens, generated artifacts, native code and actual UI coverage are outside that denominator.

| Suite | Lines | Branches | Functions | Run outcome |
| --- | ---: | ---: | ---: | --- |
| Backend | 86.19% | 71.78% | 85.14% | 87 passed, exit 0 |
| Mobile, partial instrumented run | 80.68% | 71.44% | 80.98% | 59 passed, 1 canceled, exit 1. Counts differ from the two ordinary Node 22 runs. |

There is no defensible repository-wide coverage percentage from these commands. Mobile tests combine pure computations, module/transport mocks and source-text assertions. A passing source scan can establish a pattern or guard string, but cannot demonstrate event handling, server persistence, native permission effects or visual accessibility. The ordinary CI workflow does not run a real PostgreSQL service, browser login or signed-device tests.

## Independent observations

| Fixture | Expected | Observed | Interpretation |
| --- | --- | --- | --- |
| Empty PostgreSQL plus second migration invocation | Usable schema, safe sequential rerun | Compiled migration command exited 0 both times; /health reported pg; subsequent writes succeeded | Fresh startup and serial replay demonstrated. Concurrent migration and preexisting customer-scale upgrades open. |
| Synthetic registration, bearer /me, profile, meal, digest and backup | Same owner, target and meal | /me matched; saved 2,150 kcal target; logged 450 kcal meal; weekly mean 450; backup had one meal | Working SQL/HTTP integration. Test signup bypasses live inbox delivery. |
| Four concurrent water +1 requests for a new date | Four glasses | Final value 1 or 2 on multiple runs; each response returned successfully | Confirmed BA-002. |
| Save 600 kcal after 450, then restore an older snapshot | Newer data retained under merge semantics | Fresh backup confirmed 600 kcal before restore and 450 kcal after | Confirmed BA-006. |
| Stop disposable PostgreSQL after connections idle | Readiness reflects DB outage | /health still returned ok | Confirmed BA-010. Stopping with active connections also produced a refused connection in one trial. Exact active-pool recovery sequence is unverified. |
| Headless Chrome, 390 × 844, fresh browser context | Login and show personal home | Two inputs; login and authenticated API calls returned 200. Home showed target 2,150. No page exceptions in completed flow. Login scrollWidth 390. | Web smoke. Browser external requests were blocked, and the compiled localhost API origin was routed to the disposable listener. This is not a hosted CORS/TLS test. |
| Browser steps form, enter 4,321 | UI and server agree | Local success “Tersimpan. Total hari ini 4.321 langkah.” No activity call among observed API requests. Backup held only the earlier water fixture row with zero steps. | BA-001. Reloading the steps page also exercised web session resumption. |
| Indonesian login document | Matching language metadata | Exported html lang=en, rendered Indonesian labels | BA-023. Screen-reader speech not assessed. |
| 70 kg, 175 cm, age 30, male, maintenance, default factor | Rounded BMR 1,649, TDEE 2,226 | BMR 1,649; TDEE/target 2,226; P/C/F 139/278/62 g | Formula implementation agrees with hand calculation. |
| 240 kcal, P/C/F/fiber 10/30/8/2 g base | ×1.5 serving, or 50 g at per-100 g basis | 360 kcal and 15/45/12/3 g; 120 kcal and 5/15/4/1 g | Scaling agrees. Floors and invalid inputs also have domain tests. |
| Rp 10,000 priced meal plus one unpriced | Priced-only mean Rp 10,000 | Backend Rp 5,000 with pricing coverage 50% | BA-011. |
| Four slots, change declared count from 1 to 6 and add macro targets | Input respected or rejected | Four meals each day; same generated assignments | BA-012. |
| 2,001 meal records in v1 restore schema | Support the full exported dataset | meals collection returns too_big | BA-015. |
| Compiled database initialization in production mode with a valid signing key and no database URL | Fail closed | Initialized a PGlite directory inside the audit copy | BA-003. |

Two preliminary browser probes did not complete: the first used an incorrect submit label and the second opened the export directory during a rebuild. The completed rerun used the actual rendered label and finished export. A test HTTP server shutdown diagnostic occurred after the completed browser actions. These were harness issues and are excluded from product finding counts.

## Test file inventory

Techniques are detected from file content and may overlap.

| Suite | Source techniques observed |
| --- | --- |
| `backend/src/__tests__/activity.test.ts:1` | in-process HTTP |
| `backend/src/__tests__/analytics.test.ts:1` | in-process HTTP |
| `backend/src/__tests__/assistant.test.ts:1` | in-process HTTP |
| `backend/src/__tests__/auth.test.ts:1` | in-process HTTP |
| `backend/src/__tests__/chatHistory.test.ts:1` | in-process HTTP |
| `backend/src/__tests__/googleAuth.test.ts:1` | in-process HTTP, test doubles |
| `backend/src/__tests__/mealPlans.test.ts:1` | in-process HTTP |
| `backend/src/__tests__/meals.test.ts:1` | in-process HTTP |
| `backend/src/__tests__/persistenceAndProduction.test.ts:1` | domain or integration assertions |
| `backend/src/__tests__/profile.test.ts:1` | in-process HTTP |
| `backend/src/__tests__/securityAudit.test.ts:1` | in-process HTTP |
| `backend/src/__tests__/sessionSecurity.test.ts:1` | in-process HTTP, test doubles |
| `backend/src/__tests__/subscription.test.ts:1` | in-process HTTP, test doubles |
| `mobile/lib/__tests__/accountSession.test.ts:1` | test doubles |
| `mobile/lib/__tests__/activityDomain.test.ts:1` | domain or integration assertions |
| `mobile/lib/__tests__/activityStorage.test.ts:1` | test doubles |
| `mobile/lib/__tests__/analyticsDomain.test.ts:1` | domain or integration assertions |
| `mobile/lib/__tests__/analyticsMidnightAndDietary.test.ts:1` | test doubles |
| `mobile/lib/__tests__/auditRegressions.test.ts:1` | test doubles |
| `mobile/lib/__tests__/authAndSyncResilience.test.ts:1` | test doubles |
| `mobile/lib/__tests__/chatHistory.test.ts:1` | test doubles |
| `mobile/lib/__tests__/journalReset.test.ts:1` | domain or integration assertions |
| `mobile/lib/__tests__/mealPlannerDomain.test.ts:1` | domain or integration assertions |
| `mobile/lib/__tests__/nutrition.test.ts:1` | domain or integration assertions |
| `mobile/lib/__tests__/remindersUxAndBackup.test.ts:1` | test doubles |
| `mobile/lib/__tests__/securityAndSilentSync.test.ts:1` | reads files/source, test doubles |
| `mobile/lib/__tests__/stepSensor.test.ts:1` | test doubles |
| `mobile/lib/__tests__/subscriptionDomain.test.ts:1` | domain or integration assertions |
| `mobile/lib/__tests__/uiMinimalismAndSyncRemoval.test.ts:1` | reads files/source |

## Remaining evidence

Live Google sign-in, email delivery, AI gateway behavior/retention, Stripe payment/settlement, production CORS/cookie topology, Render/Neon configuration, CI run history and disaster recovery were not exercised. Device sensors, permission revocation, background delivery and notification scheduling require native devices. TalkBack, VoiceOver, store distribution, sustained load and independent clinical validation remain open. No production account, credential, payment, deployment or user data was used.

[Risk-ordered regression plan](BETTERAPA_REMEDIATION_PLAN.md) · [Findings and acceptance criteria](BETTERAPA_FULL_AUDIT_REPORT.md)
