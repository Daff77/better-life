# Full engineering audit

12 December 2026 · Git `bda66e7af474474a6a35e99a08caefed6c007749` · Better Life (Betterapa)

**NO-GO for the full documented production release.** The web client and API can complete login, profile, meals and basic analytics against real PostgreSQL. The same environment demonstrated missing activity writes, lost concurrent increments and older backups replacing newer data. Passing compilation and the backend suite do not address these release paths.

| Severity | Findings |
| --- | --- |
| Critical | 0 |
| High | 10 |
| Medium | 14 |
| Low | 5 |
| Informational | 0 |
| Total | 29 |

The baseline is the clean tracked Git tree. All 364 tracked paths were enumerated and all 200 application source, test, schema and configuration files matching the source inventory were indexed. Review combined file-wide searches, import/caller tracing, focused manual reading, executable checks and independent PostgreSQL/browser fixtures. Depth varies by surface. Assets and archived prototypes were inventoried. External systems and every visual/device state could not be inspected. Existing reports were evidence of prior claims only.

## Architecture and completeness

The repository contains a working vertical slice for account creation/login, profiles, journal entries, catalogs, activity, reminders, planning, subscriptions, analytics and assistant history. The server separates controllers, domain services, validation and persistence. The shared package keeps selected dietary and calendar rules consistent. The main architectural weakness is the independent implementation of account identity, conflict handling, pricing and save status across online and offline paths. Several defects only become visible when crossing those boundaries.

The seven-day planner optimizes candidate scores and can reuse a safe fallback category. Hard exclusions use recipe metadata and keyword rules. Clinical accuracy, exhaustive allergen coverage and regional price provenance were not established. The community screen provides local editorial content. The design prototypes and old calorie hooks are separate from the shipping navigation path.

## Scope and confidence

| Audit dimensions | Result and evidence |
| --- | --- |
| Architecture, structure, coupling, hygiene | Independent npm applications with a shared local package. The source and dependency inventory identifies oversized modules, stale lock and unused hooks (BA-024/025). |
| Functional behavior, API, integration | Tested account → profile → journal → digest/backup on PostgreSQL and web login → steps. Permanent and offline outcomes diverge in activity, plans and restore (BA-001/013/022). |
| Business rules and accuracy | Serving and macro arithmetic passed spot checks. Online/offline costs disagree, projections use the wrong baseline and planner inputs are selectively honored (BA-011/012/017/026/027/029). |
| DB, reliability and recovery | Migrations run and rerun serially. Multi-writer deltas, stale restore, non-atomic plan writes, startup DB selection and outage probes are unsafe (BA-002/003/004/006/010/014/015). |
| Auth, authorization, privacy and dependencies | Server ownership, sessions and entitlement tests provide concrete controls. Verification diagnostics, public membership responses, distributed premium content and processor disclosures remain material (BA-005/008/018/019/021/028). |
| Frontend, UX, accessibility | Real exported web login and step form rendered. Success feedback can disagree with persistence. Language mismatch reproduced. Native semantics, contrast across all states and assistive-technology interaction remain unverified. |
| Performance and scale | Short reports read all history and format responses in memory (BA-016). Existing indexes help bounded queries. Throughput, peak heap, multi-region latency and maximum safe concurrency are unknown. |
| Testing, delivery and documentation | Builds and typechecks passed, TypeScript lint coverage is absent, and Node 22 canceled two mobile tests twice. Repository claims conflict with actual commands and counts. |
| Production decision | Ten high-severity findings are full-scope release gates. Separate lower-severity issues have acceptance criteria below. No claimed live incident or clinical certification. |

## Reading the findings

Confirmed means directly demonstrated or established by a cited code path. Impacts that require external conditions are stated conditionally. Severity reflects the shipped service, affected users and recoverability. npm advisory severity is reported separately from engineering finding severity. All references use repository-relative paths and baseline line numbers.

| ID | Severity | Category | Finding |
| --- | --- | --- | --- |
| [BA-001](BETTERAPA_FULL_AUDIT_REPORT.md#ba-001) | High | Client integration and data integrity | Signed-in activity stays on one device |
| [BA-002](BETTERAPA_FULL_AUDIT_REPORT.md#ba-002) | High | Reliability and concurrency | Concurrent daily activity edits lose acknowledged updates |
| [BA-003](BETTERAPA_FULL_AUDIT_REPORT.md#ba-003) | High | Deployment and persistence | Production accepts a local database fallback |
| [BA-004](BETTERAPA_FULL_AUDIT_REPORT.md#ba-004) | High | Database migrations | Migration transaction statements use an unpinned pool |
| [BA-005](BETTERAPA_FULL_AUDIT_REPORT.md#ba-005) | High | Security and logging | Google verification errors can write identity tokens to logs |
| [BA-006](BETTERAPA_FULL_AUDIT_REPORT.md#ba-006) | High | Backup and synchronization | An older backup overwrites newer server meal edits |
| [BA-007](BETTERAPA_FULL_AUDIT_REPORT.md#ba-007) | High | CI and regression assurance | The mobile verification gate cancels tests on Node 22 |
| [BA-008](BETTERAPA_FULL_AUDIT_REPORT.md#ba-008) | High | Privacy and documentation | AI processing and storage disclosures conflict with shipping configuration |
| [BA-009](BETTERAPA_FULL_AUDIT_REPORT.md#ba-009) | High | Billing integration | Checkout returns customers to localhost |
| [BA-010](BETTERAPA_FULL_AUDIT_REPORT.md#ba-010) | High | Production observability and recovery | Readiness stays healthy after PostgreSQL goes offline |
| [BA-011](BETTERAPA_FULL_AUDIT_REPORT.md#ba-011) | Medium | Analytics accuracy | Online and offline spending use different denominators |
| [BA-012](BETTERAPA_FULL_AUDIT_REPORT.md#ba-012) | Medium | Meal planning and API contracts | Planner ignores declared preferences and drops some profile diets |
| [BA-013](BETTERAPA_FULL_AUDIT_REPORT.md#ba-013) | Medium | Data integrity and UX | Planner reports a remote save that may never have happened |
| [BA-014](BETTERAPA_FULL_AUDIT_REPORT.md#ba-014) | Medium | Database consistency | Active plan replacement spans independent commits |
| [BA-015](BETTERAPA_FULL_AUDIT_REPORT.md#ba-015) | Medium | Backup compatibility and capacity | Valid long-lived accounts outgrow their backup format |
| [BA-016](BETTERAPA_FULL_AUDIT_REPORT.md#ba-016) | Medium | Scalability | Short-range analytics loads all historical records |
| [BA-017](BETTERAPA_FULL_AUDIT_REPORT.md#ba-017) | Medium | Business logic | Weight projection treats a goal as maintenance |
| [BA-018](BETTERAPA_FULL_AUDIT_REPORT.md#ba-018) | Medium | Security and authentication | The signup length limit counts characters but bcrypt limits bytes |
| [BA-019](BETTERAPA_FULL_AUDIT_REPORT.md#ba-019) | Medium | Dependency security | The mobile lock resolves packages with registry advisories |
| [BA-020](BETTERAPA_FULL_AUDIT_REPORT.md#ba-020) | Medium | Engineering quality and CI | Passing lint skips the application TypeScript |
| [BA-021](BETTERAPA_FULL_AUDIT_REPORT.md#ba-021) | Medium | Privacy | Email availability discloses account membership |
| [BA-022](BETTERAPA_FULL_AUDIT_REPORT.md#ba-022) | Medium | Restore fidelity | Mobile restore drops spending and suppresses server errors |
| [BA-023](BETTERAPA_FULL_AUDIT_REPORT.md#ba-023) | Low | Accessibility | Indonesian screens declare English as the web document language |
| [BA-024](BETTERAPA_FULL_AUDIT_REPORT.md#ba-024) | Low | Documentation and repository hygiene | The root lock and operating instructions describe an older project |
| [BA-025](BETTERAPA_FULL_AUDIT_REPORT.md#ba-025) | Low | Maintainability and mock data | Unused calorie query hooks embed a sample journal entry |
| [BA-026](BETTERAPA_FULL_AUDIT_REPORT.md#ba-026) | Low | API and business rules | Custom analytics silently truncates at 731 days |
| [BA-027](BETTERAPA_FULL_AUDIT_REPORT.md#ba-027) | Low | Nutrition calculations and validation | Age changes on January 1 for every birthday |
| [BA-028](BETTERAPA_FULL_AUDIT_REPORT.md#ba-028) | Medium | Access control and licensed content | The client bundle contains complete premium recipe instructions |
| [BA-029](BETTERAPA_FULL_AUDIT_REPORT.md#ba-029) | Medium | Business logic and fixture data | Shopping estimates use fixed amounts per ingredient appearance |

## Detailed findings

<a id="ba-001"></a>

### BA-001 · Signed-in activity stays on one device

| Field | Audit record |
| --- | --- |
| Category | Client integration and data integrity |
| Severity | High |
| Verification | Reproduced in browser and PostgreSQL |
| Evidence locations | `mobile/hooks/useActivityQuery.ts:16`, `mobile/lib/api/activityApi.ts:98`, `mobile/lib/api/activityApi.ts:164`, `mobile/lib/api/activityApi.ts:258`, `mobile/stores/useAuthStore.ts:325` |
| Observation | Chrome displayed “Tersimpan. Total hari ini 4.321 langkah.” No activity call followed. The authenticated PostgreSQL backup held zero steps and no row for the save date. |
| Root cause | The UI keys activity by user ID first. Hydration and upload require that value to equal the signed-in email. Retry defaults to the email namespace. |
| Impact | Steps, water, server analytics and backups disagree across devices. Existing local entries require migration. |
| Remediation | Use one stable identity throughout reads, writes and retries, with an account-bound migration of both key formats. |
| Acceptance | A saved value appears in the server backup and on a clean device. Pending legacy days survive upgrade. |
| Regression tests | Browser login → save manual steps and water → restart → second device. Switch accounts during retry. |
| Dependencies | None identified |

<a id="ba-002"></a>

### BA-002 · Concurrent daily activity edits lose acknowledged updates

| Field | Audit record |
| --- | --- |
| Category | Reliability and concurrency |
| Severity | High |
| Verification | Reproduced on PostgreSQL |
| Evidence locations | `backend/src/routes/activity.ts:51`, `backend/src/routes/activity.ts:79`, `backend/src/repositories/index.ts:623`, `backend/src/repositories/index.ts:654` |
| Observation | Four concurrent +1 water requests for one fresh account/date all succeeded. Final counts included 1 and 2 across runs, expected 4. Steps and full snapshots share the read/merge/write implementation. |
| Root cause | The route computes a new total from an unlocked read. The repository writes an entire merged row. |
| Impact | Multiple clients can silently lose increments or overwrite unrelated fields. |
| Remediation | Apply deltas and bounds atomically in SQL. Define version/conflict semantics for replacing a whole snapshot. |
| Acceptance | Four accepted increments always add four below the cap. Independent water and step writes preserve both fields. |
| Regression tests | Real PostgreSQL concurrency at first insert, existing row, saturation and simultaneous snapshot. |
| Dependencies | None identified |

<a id="ba-003"></a>

### BA-003 · Production accepts a local database fallback

| Field | Audit record |
| --- | --- |
| Category | Deployment and persistence |
| Severity | High |
| Verification | Reproduced in compiled production-mode database initialization |
| Evidence locations | `backend/src/config/env.ts:23`, `backend/src/config/env.ts:41`, `backend/src/db/index.ts:43`, `backend/src/db/index.ts:73`, `render.yaml:15` |
| Observation | Calling the production environment parser with a random valid signing key and no DB setting selected pglite://./data/postgres. The runtime opens a local data directory. A test URL can also take precedence. The compiled DB initialization also succeeded with kind pglite under production mode. |
| Root cause | Production validates signing and CORS configuration without validating the effective database target. |
| Impact | An incorrectly provisioned instance can accept writes outside the intended durable PostgreSQL service. Replacement or multiple instances can lose or split data. |
| Remediation | Require an explicit supported PostgreSQL DSN at production startup and scope test overrides to tests. |
| Acceptance | Misconfiguration exits before serving. A disposable valid PostgreSQL configuration boots and migrates. |
| Regression tests | Boot matrix for absent, blank, local-file, test override and valid DSNs. |
| Dependencies | None identified |

<a id="ba-004"></a>

### BA-004 · Migration transaction statements use an unpinned pool

| Field | Audit record |
| --- | --- |
| Category | Database migrations |
| Severity | High |
| Verification | Confirmed by source inspection |
| Evidence locations | `backend/src/db/index.ts:101`, `backend/src/db/index.ts:111`, `backend/src/db/index.ts:135`, `backend/src/db/index.ts:158` |
| Observation | BEGIN, migration SQL, ledger insert and COMMIT use separate pool.query calls. Each process reads the ledger before applying its list. Serial migration and rerun both succeeded on PostgreSQL. |
| Root cause | No checked-out client spans a migration and no inter-process lock protects migration selection. node-postgres requires a single client per transaction. |
| Impact | Concurrent startup can race DDL. Connection changes can separate applied DDL from its ledger entry, compromising recovery. |
| Remediation | Use one checked-out client with rollback/release and serialize migrators using a DB lock or a single migration job. |
| Acceptance | Parallel boots converge on one ledger. A forced error rolls back both schema changes and ledger entry. |
| Regression tests | Two independent processes against disposable PostgreSQL, injected mid-file error and retry. |
| Dependencies | BA-003 |

<a id="ba-005"></a>

### BA-005 · Google verification errors can write identity tokens to logs

| Field | Audit record |
| --- | --- |
| Category | Security and logging |
| Severity | High |
| Verification | Confirmed by source inspection |
| Evidence locations | `backend/src/routes/auth.ts:254`, `backend/src/services/googleIdentity.ts:10`, `backend/package-lock.json:1736` |
| Observation | The non-test catch logs the provider error message. In the locked google-auth-library, build/src/auth/oauth2client.js:732 constructs an error containing the submitted JWT. |
| Root cause | The application treats an upstream verification diagnostic as safe log text. |
| Impact | Authentication material or identity claims can enter operational logs with different access and retention controls. Actual historical disclosure is unknown. |
| Remediation | Log a bounded error category and correlation identifier. Review access and retention for existing logs under controlled procedures. |
| Acceptance | Captured diagnostics never contain token text or decoded identity details, across all verification failures. |
| Regression tests | Stub verifier errors containing a synthetic sentinel and assert absence from all application log sinks. |
| Dependencies | None identified |

<a id="ba-006"></a>

### BA-006 · An older backup overwrites newer server meal edits

| Field | Audit record |
| --- | --- |
| Category | Backup and synchronization |
| Severity | High |
| Verification | Reproduced on PostgreSQL |
| Evidence locations | `backend/src/routes/profile.ts:362`, `backend/src/repositories/index.ts:510`, `mobile/lib/accountBackup.ts:451`, `backend/src/routes/meals.ts:50` |
| Observation | Restored an older 450 kcal record after saving a newer 600 kcal version. A fresh backup confirmed 600 before the restore and 450 afterward. The mobile merge compares timestamps while the restore route unconditionally upserts. |
| Root cause | Conflict ordering is enforced in selected callers instead of in the database write. Normal meal updates also separate their check and write. |
| Impact | Restore or racing writes can roll the journal backward, producing different records across devices. |
| Remediation | Define a common conflict order and enforce it atomically for regular saves and restore. Preserve the winning timestamps. |
| Acceptance | Replaying an older backup leaves 600 kcal on all clients. Replaying an equal event is idempotent. |
| Regression tests | Older, equal and newer restores, racing normal edit/restore, export and re-import. |
| Dependencies | None identified |

<a id="ba-007"></a>

### BA-007 · The mobile verification gate cancels tests on Node 22

| Field | Audit record |
| --- | --- |
| Category | CI and regression assurance |
| Severity | High |
| Verification | Reproduced twice on Windows with the CI Node major |
| Evidence locations | `mobile/package.json:72`, `.github/workflows/ci.yml:50`, `mobile/lib/__tests__/authAndSyncResilience.test.ts:513`, `mobile/lib/__tests__/remindersUxAndBackup.test.ts:9` |
| Observation | Two ordinary Node 22.24.0 runs ended with 58/60 passed and two canceled, reporting a pending promise after the event loop resolved. Node 26.10.0 passed 60/60. |
| Root cause | Both suites group many async scenarios into one test. One explicitly awaits an unbounded mock signal. The exact first unresolved operation in each run remains undetermined. |
| Impact | The designated runtime cannot reliably verify account changes, offline sync or restore. An actual hosted CI result was unavailable. |
| Remediation | Isolate async scenarios and instrument their awaited signals. Ensure every test drives its mock to a deterministic completion and cleans up. |
| Acceptance | Three consecutive clean Node 22 runs complete all tests, including under CI concurrency. |
| Regression tests | Run the two affected files individually, together and as part of the full suite on the CI image. |
| Dependencies | None identified |

<a id="ba-008"></a>

### BA-008 · AI processing and storage disclosures conflict with shipping configuration

| Field | Audit record |
| --- | --- |
| Category | Privacy and documentation |
| Severity | High |
| Verification | Confirmed by source inspection |
| Evidence locations | `README.md:406`, `README.md:414`, `render.yaml:27`, `backend/src/routes/assistant.ts:118`, `backend/src/routes/assistant.ts:209`, `mobile/app/(app)/assistant.tsx:117` |
| Observation | README identifies OpenAI and says chat is not stored, then documents database history. The Render blueprint selects a different gateway. The photo UI says AI processes the image. The route sends content to the configured processor and saves chat history via a separate endpoint. |
| Root cause | Provider selection, history persistence and privacy copy have diverged. |
| Impact | Users and operators cannot determine from the published description who processes chat/photos or what persists. Gateway ownership, retention and actual production settings are unverified. |
| Remediation | Specify the approved processor, purpose, fields, chat storage, deletion and retention in deployment-specific disclosures accessible before submission. Verify the provider agreement and configuration. |
| Acceptance | Reviewed disclosures match observed destinations and retention decisions for chat and photo independently. |
| Regression tests | Configuration/notice consistency check plus a mock provider capture of the approved input fields. No real user photo is required. |
| Dependencies | None identified |

<a id="ba-009"></a>

### BA-009 · Checkout returns customers to localhost

| Field | Audit record |
| --- | --- |
| Category | Billing integration |
| Severity | High |
| Verification | Confirmed by source inspection |
| Evidence locations | `mobile/app/(app)/upgrade.tsx:77`, `mobile/stores/useSubscriptionStore.ts:120`, `mobile/lib/api/subscriptionApi.ts:127`, `backend/src/services/subscriptionService.ts:376` |
| Observation | The normal upgrade path supplies no return URLs. The service posts localhost:8081 success and cancel URLs to Stripe in that case. |
| Root cause | Development defaults are used when the production client omits optional redirect fields. |
| Impact | Customers can finish paying and land on an unreachable local page. Webhook fulfillment may still succeed. |
| Remediation | Build return URLs from validated deployment configuration with an appropriate native return route. Require a configured destination when enabling paid checkout. |
| Acceptance | Both success and cancellation return to the intended app/host and the user sees the verified subscription state. |
| Regression tests | Mock Stripe form assertion, web and native return flows, delayed webhook and cancellation. |
| Dependencies | None identified |

<a id="ba-010"></a>

### BA-010 · Readiness stays healthy after PostgreSQL goes offline

| Field | Audit record |
| --- | --- |
| Category | Production observability and recovery |
| Severity | High |
| Verification | Reproduced after idle PostgreSQL shutdown |
| Evidence locations | `backend/src/index.ts:73`, `backend/src/index.ts:111`, `backend/src/db/index.ts:290`, `backend/src/db/index.ts:310`, `render.yaml:9` |
| Observation | After startup and pool idle, stopped the disposable PostgreSQL server. /health still returned status ok. A separate active-connection stop resulted in a refused connection in an earlier probe. |
| Root cause | The health endpoint reads initialization metadata. ensureDbReady short-circuits after startup. |
| Impact | A load balancer can keep routing traffic while data operations are unavailable. Active pool failure recovery also needs explicit verification. |
| Remediation | Separate process liveness from a bounded, live DB readiness check and handle idle pool errors. |
| Acceptance | Readiness returns 503 within a defined timeout during outage and recovers on reconnection. Liveness has documented semantics. |
| Regression tests | Stop and restart PostgreSQL with both leased and idle connections. Observe the probe and a real read. |
| Dependencies | BA-003 |

<a id="ba-011"></a>

### BA-011 · Online and offline spending use different denominators

| Field | Audit record |
| --- | --- |
| Category | Analytics accuracy |
| Severity | Medium |
| Verification | Reproduced with calculation fixture |
| Evidence locations | `backend/src/services/analyticsEngine.ts:335`, `mobile/lib/api/analyticsApi.ts:481`, `mobile/app/(app)/analytics.tsx:1260` |
| Observation | One priced meal at Rp 10,000 plus one without a price produced Rp 5,000 per meal on the server. The client calculation and UI explanation average only priced meals, implying Rp 10,000. |
| Root cause | Server divides the known cost total by all meals including unpriced entries. |
| Impact | The same journal appears cheaper when online. |
| Remediation | Match the documented priced-only denominator and preserve coverage separately. |
| Acceptance | Same dataset produces the same value online and offline, including zero-priced coverage. |
| Regression tests | Fixtures for zero, one and mixed priced meals across both engines. |
| Dependencies | None identified |

<a id="ba-012"></a>

### BA-012 · Planner ignores declared preferences and drops some profile diets

| Field | Audit record |
| --- | --- |
| Category | Meal planning and API contracts |
| Severity | Medium |
| Verification | Fixture for preferences, source-confirmed default diet mapping |
| Evidence locations | `backend/src/routes/mealPlans.ts:96`, `backend/src/schemas/validation.ts:313`, `backend/src/services/mealPlannerEngine.ts:95`, `backend/src/services/mealPlannerEngine.ts:156`, `mobile/app/(onboarding)/index.tsx:733` |
| Observation | With four slots, changing mealsPerDay from 1 to 6 and adding a macro target produced identical seven-day assignments. Generation reads slots but does not use explicit macro targets. Automatic personalized generation maps only Vegetarian from the saved diet, omitting Vegan and Pescatarian. |
| Root cause | The API accepts preferences its ranking and default-profile adapter do not implement. |
| Impact | The paid plan can disagree with requested meal count, macro targets and saved diet. |
| Remediation | Share the profile-to-preference adapter and honor supported preferences or reject inconsistent inputs. |
| Acceptance | Vegan and Pescatarian profiles retain their restrictions. Contradictory slots/counts have an explicit outcome. Macro settings affect an eligible tie or are unavailable. |
| Regression tests | Seeded fixture with alternative meals, compare identical calorie targets and different macros and diets. |
| Dependencies | None identified |

<a id="ba-013"></a>

### BA-013 · Planner reports a remote save that may never have happened

| Field | Audit record |
| --- | --- |
| Category | Data integrity and UX |
| Severity | Medium |
| Verification | Confirmed by source inspection |
| Evidence locations | `mobile/lib/api/mealPlannerApi.ts:314`, `mobile/lib/api/mealPlannerApi.ts:327`, `mobile/stores/useMealPlannerStore.ts:157`, `mobile/app/(app)/meal-planner.tsx:164` |
| Observation | The adapter caches in memory before POST and returns the input on HTTP failure or transport exception. The store clears unsaved state and the view confirms account persistence. |
| Root cause | Accepted-by-server and local-only results share one success type. |
| Impact | Users close the app and lose edits they believed were saved. A stale entitlement can also turn a denied generation into local fallback. |
| Remediation | Handle permanent errors explicitly. Persist a retryable draft or leave it unsaved until confirmed, preserving the account revision. |
| Acceptance | Only acknowledged saves claim account persistence. Denied saves remain visible as failures. |
| Regression tests | Exercise offline, 403, 422, 500, restart and retry with a changed account. |
| Dependencies | None identified |

<a id="ba-014"></a>

### BA-014 · Active plan replacement spans independent commits

| Field | Audit record |
| --- | --- |
| Category | Database consistency |
| Severity | Medium |
| Verification | Confirmed by source inspection |
| Evidence locations | `backend/src/repositories/index.ts:873`, `backend/src/repositories/index.ts:876`, `backend/src/repositories/index.ts:881`, `backend/src/repositories/index.ts:908` |
| Observation | The existing plan is archived before the new upsert, including the stable row targeted by the upsert. The response can substitute the generated plan.id for the persisted identifier. |
| Root cause | Related writes, re-read and identity mapping lack one commit boundary. |
| Impact | A failed insert can leave no active plan. A later GET can identify the same plan differently. |
| Remediation | Update the stable row atomically, or archive/replace transactionally. Return the persisted identity. |
| Acceptance | Forced replacement failure preserves the prior active plan and POST and GET agree on ID. |
| Regression tests | Failure between archive and insert, concurrent replacements, response identity and restart. |
| Dependencies | None identified |

<a id="ba-015"></a>

### BA-015 · Valid long-lived accounts outgrow their backup format

| Field | Audit record |
| --- | --- |
| Category | Backup compatibility and capacity |
| Severity | Medium |
| Verification | Confirmed schema boundary and source trace |
| Evidence locations | `backend/src/routes/profile.ts:227`, `backend/src/routes/profile.ts:270`, `backend/src/schemas/validation.ts:215`, `backend/src/schemas/validation.ts:235`, `mobile/lib/accountBackup.ts:147`, `mobile/lib/accountBackup.ts:280`, `backend/src/index.ts:88` |
| Observation | Export reads the complete account. Restore caps meals at 2,000, activities at 400 and favorites at 500, plus the 1 MB request ceiling. A 2,001-meal fixture failed the schema at meals. The mobile exporter validates against the same caps. |
| Root cause | Lifetime growth is allowed but the backup and restore contracts bound one whole account. |
| Impact | A regular customer can receive an unrestorable backup or lose the ability to export one. |
| Remediation | Version or chunk full backups with bounded transport and integrity checks. Retain v1 import support. |
| Acceptance | A populated account beyond each old threshold round-trips completely, with interrupted retries preserving previous state. |
| Regression tests | 2,000/2,001 meals, 400/401 days, large UTF-8 content and repeated import. |
| Dependencies | BA-006 |

<a id="ba-016"></a>

### BA-016 · Short-range analytics loads all historical records

| Field | Audit record |
| --- | --- |
| Category | Scalability |
| Severity | Medium |
| Verification | Confirmed by source inspection |
| Evidence locations | `backend/src/routes/analytics.ts:52`, `backend/src/routes/analytics.ts:124`, `backend/src/repositories/index.ts:428`, `backend/src/services/analyticsEngine.ts:196`, `backend/src/db/migrations/0003_analytics_meal_macros.sql:11` |
| Observation | Both weekly and advanced paths retrieve lifetime meals before filtering. Weekly activity does the same. The migrations already supply a user/date meal index. |
| Root cause | The repository boundary does not express a date interval. |
| Impact | A fixed seven-day request grows in database transfer, memory and CPU with account age. No production latency or capacity threshold was measured. |
| Remediation | Filter by owner and inclusive date range in SQL. Keep full exports separate. |
| Acceptance | Returned source rows are bounded by the window. Aged-account results and timezone boundaries match prior output. |
| Regression tests | Use EXPLAIN and row counts for seven days in a multi-year fixture, plus a semantic comparison against the existing engine. |
| Dependencies | None identified |

<a id="ba-017"></a>

### BA-017 · Weight projection treats a goal as maintenance

| Field | Audit record |
| --- | --- |
| Category | Business logic |
| Severity | Medium |
| Verification | Confirmed by source inspection |
| Evidence locations | `backend/src/services/analyticsEngine.ts:381`, `backend/src/routes/analytics.ts:188`, `mobile/lib/nutritionDomain.ts:66`, `backend/src/__tests__/analytics.test.ts:427` |
| Observation | The report converts intake minus the goal into kilograms. An account logging precisely its weight-loss target receives zero projected change even when the configured target is below its estimated expenditure. |
| Root cause | The projection substitutes the goal-adjusted target for an expenditure baseline. |
| Impact | The numeric estimate has a different meaning from the monthly weight-change field. |
| Remediation | Remove the projection or give it an evidence-backed baseline, explicit meaning and sufficient data criteria. |
| Acceptance | Goal adherence and estimated energy balance are distinct. No-data and insufficient-data cases have no misleading numeric result. |
| Regression tests | Fixed fixtures with equal intake and different goals, incomplete logs and no entries. |
| Dependencies | None identified |

<a id="ba-018"></a>

### BA-018 · The signup length limit counts characters but bcrypt limits bytes

| Field | Audit record |
| --- | --- |
| Category | Security and authentication |
| Severity | Medium |
| Verification | Confirmed by source inspection |
| Evidence locations | `backend/src/schemas/validation.ts:53`, `backend/src/routes/auth.ts:137`, `backend/src/routes/auth.ts:206` |
| Observation | Registration accepts a 72-character string limit. bcryptjs consumes at most 72 UTF-8 bytes, so some accepted multibyte passwords lose part of their input. |
| Root cause | Validation and hashing use different units. |
| Impact | Some users rely on password characters that do not contribute to credential verification. |
| Remediation | Enforce a UTF-8 byte limit for new passwords or introduce a versioned hashing scheme. Preserve login for existing records. |
| Acceptance | Every accepted new password is fully represented by the scheme. Historical hashes continue working. |
| Regression tests | Boundary fixtures at 71, 72 and 73 bytes, including multibyte characters and existing accounts. |
| Dependencies | None identified |

<a id="ba-019"></a>

### BA-019 · The mobile lock resolves packages with registry advisories

| Field | Audit record |
| --- | --- |
| Category | Dependency security |
| Severity | Medium |
| Verification | Confirmed by source inspection |
| Evidence locations | `mobile/package-lock.json:1906`, `mobile/package-lock.json:5225`, `mobile/package.json:43` |
| Observation | npm audit returned six affected package entries, five moderate and one low. The underlying advisory paths include css-what and minimatch. Counts include transitive parent packages. Backend returned zero. |
| Root cause | Locked dependency chains include affected versions of parser and matcher packages. |
| Impact | Potential exposure depends on whether untrusted selector or matching data reaches the installed versions. No runtime exploitability finding was established. |
| Remediation | Inspect production and build-time dependency paths, take compatible patched resolutions and rerun exports. Document residual reachability if upstream still blocks an upgrade. |
| Acceptance | Clean audit for applicable advisories or a reviewed, scoped exception with owner and review date. |
| Regression tests | npm ci, npm audit, typecheck and web/native asset builds with representative SVGs. |
| Dependencies | None identified |

<a id="ba-020"></a>

### BA-020 · Passing lint skips the application TypeScript

| Field | Audit record |
| --- | --- |
| Category | Engineering quality and CI |
| Severity | Medium |
| Verification | Confirmed by source inspection |
| Evidence locations | `mobile/eslint.config.js:3`, `mobile/eslint.config.js:14`, `mobile/package.json:70`, `.github/workflows/ci.yml:64`, `backend/package.json:6` |
| Observation | The npm lint script exits 0. Explicit eslint app/index.tsx reports “File ignored because no matching configuration was supplied”. Backend CI is titled lint but only builds and tests. |
| Root cause | No flat-config TypeScript file pattern/parser is registered. The backend has no lint script. |
| Impact | Most authored code is outside the advertised static analysis gate. |
| Remediation | Configure scoped TypeScript/TSX checks and make CI match the stated scope. Avoid mass formatting during the fix. |
| Acceptance | Representative TS and TSX receive an effective config. A controlled violation fails CI. |
| Regression tests | ESLint print-config and fixture rule violation for a screen, hook and backend controller. |
| Dependencies | None identified |

<a id="ba-021"></a>

### BA-021 · Email availability discloses account membership

| Field | Audit record |
| --- | --- |
| Category | Privacy |
| Severity | Medium |
| Verification | Confirmed by source inspection |
| Evidence locations | `backend/src/routes/auth.ts:51`, `backend/src/routes/auth.ts:89`, `backend/src/routes/auth.ts:98`, `mobile/app/(auth)/signup.tsx:88` |
| Observation | The anonymous signup precheck returns available based on a DB lookup. Registration also distinguishes an existing address. Per-IP limits reduce request volume. |
| Root cause | The signup flow exposes uniqueness before inbox ownership has been established. |
| Impact | An unauthenticated caller can learn whether a specific address is associated with a nutrition service. |
| Remediation | Move availability feedback to the verified inbox flow and align registration responses. |
| Acceptance | Existing and new accounts have equivalent public responses before verification while legitimate owners can finish signup. |
| Regression tests | Paired synthetic accounts, matched public status/body, cooldown, and successful verified registration. |
| Dependencies | None identified |

<a id="ba-022"></a>

### BA-022 · Mobile restore drops spending and suppresses server errors

| Field | Audit record |
| --- | --- |
| Category | Restore fidelity |
| Severity | Medium |
| Verification | Confirmed by source inspection |
| Evidence locations | `mobile/lib/accountBackup.ts:225`, `mobile/lib/accountBackup.ts:430`, `mobile/lib/accountBackup.ts:519`, `mobile/lib/accountBackup.ts:535` |
| Observation | Export includes estimatedCostIdr. The reconstructed journal entry omits it. The server restore call handles 401 but does not check other unsuccessful statuses or durably enqueue the failed restore here. |
| Root cause | Export/import mappings diverge and local and server completion are conflated. |
| Impact | Restored local spending can fall to zero, and a second device may miss changes accepted locally. |
| Remediation | Preserve cost and return separate local and remote outcomes with a durable retry path for recoverable failures. |
| Acceptance | Round-tripped IDR totals match. A refused or offline restore is distinguishable and can converge later. |
| Regression tests | Costed partial servings, offline and 413/500 responses, restart retry and cross-device totals. |
| Dependencies | BA-006, BA-015 |

<a id="ba-023"></a>

### BA-023 · Indonesian screens declare English as the web document language

| Field | Audit record |
| --- | --- |
| Category | Accessibility |
| Severity | Low |
| Verification | Observed in exported web client |
| Evidence locations | `mobile/app.json:27`, `mobile/app/(auth)/login.tsx:141` |
| Observation | Headless Chrome reported document language en while the visible login form, actions and errors were Indonesian. The export uses Expo’s default HTML shell. |
| Root cause | The web shell does not set the language of the primary interface. |
| Impact | Assistive technology can choose the wrong pronunciation rules. |
| Remediation | Set the generated HTML language to id and give genuinely different-language passages their own language where appropriate. |
| Acceptance | A fresh export serves lang=id before hydration. Check pronunciation on a login screen. |
| Regression tests | DOM assertion on root and direct login route, followed by a screen-reader check. |
| Dependencies | None identified |

<a id="ba-024"></a>

### BA-024 · The root lock and operating instructions describe an older project

| Field | Audit record |
| --- | --- |
| Category | Documentation and repository hygiene |
| Severity | Low |
| Verification | Confirmed by source inspection |
| Evidence locations | `package-lock.json:11`, `package.json:5`, `README.md:12`, `README.md:201`, `README.md:359`, `PRODUCT.md:36`, `mobile/AGENTS.md:3`, `mobile/STEP_TRACKING.md:9` |
| Observation | Root lock still declares Expo 57 despite a dependency-free root manifest. Root npm ci installed zero top-level package directories. The lock audit reports 15 affected entries there. README mixes SDK 54/58, documents a nonexistent activity sync POST, and still reports 99 tests. Mobile AGENTS points to SDK 57. |
| Root cause | Parallel package management and historical claims have drifted from current manifests and routes. |
| Impact | Operators can use the wrong Node/SDK, call an absent endpoint or incorrectly attribute two root-lock critical advisories to the deployed API. |
| Remediation | Regenerate the root lock from the actual manifest. Correct active setup, endpoint, supported Node, architecture and verification statements. Date historical evidence. |
| Acceptance | Fresh root install agrees with the manifest and docs point to supported versions and the mounted PUT /api/activity. |
| Regression tests | Clean checkout setup, route smoke and agreement between CI/runtime manifests and documented commands. |
| Dependencies | None identified |

<a id="ba-025"></a>

### BA-025 · Unused calorie query hooks embed a sample journal entry

| Field | Audit record |
| --- | --- |
| Category | Maintainability and mock data |
| Severity | Low |
| Verification | Confirmed by source inspection |
| Evidence locations | `mobile/hooks/useMealsQuery.ts:7`, `mobile/hooks/useMealsQuery.ts:11`, `mobile/hooks/useCaloriesQuery.ts:7`, `mobile/stores/useJournalStore.ts:174` |
| Observation | The older query hook initializes with meal-1. A repository-wide symbol search found only the companion hook consuming it and no screen consuming that companion or either mutation hook. The active journal uses useJournalStore. |
| Root cause | Two meal state paths remain after the screen moved to the journal store. |
| Impact | Reusing the older hook would temporarily present a fabricated meal and a second cache. No current screen exposure was established. |
| Remediation | Remove the unused hooks after checking exports or replace sample data with a tested real source before reuse. |
| Acceptance | No shipped hook seeds a user journal with sample meals. Active journal logging and reset continue working. |
| Regression tests | Compile all consumers, exercise a clean account and run the existing journal suite. |
| Dependencies | None identified |

<a id="ba-026"></a>

### BA-026 · Custom analytics silently truncates at 731 days

| Field | Audit record |
| --- | --- |
| Category | API and business rules |
| Severity | Low |
| Verification | Confirmed by source inspection |
| Evidence locations | `backend/src/routes/analytics.ts:110`, `backend/src/services/analyticsEngine.ts:146`, `shared/index.js:52` |
| Observation | The route accepts ordered dates without a span limit. The date walker stops after 731 entries and reports the shortened end date. |
| Root cause | A safety loop limit is invisible in the public request contract. |
| Impact | A report requested for a longer window omits the remainder without a validation error. |
| Remediation | Validate and describe the maximum inclusive span or implement pagination. |
| Acceptance | A request beyond the supported span explicitly fails or returns a continuation. Both engines agree at the boundary. |
| Regression tests | 730, 731 and 732 days, leap year and reversed range. |
| Dependencies | None identified |

<a id="ba-027"></a>

### BA-027 · Age changes on January 1 for every birthday

| Field | Audit record |
| --- | --- |
| Category | Nutrition calculations and validation |
| Severity | Low |
| Verification | Confirmed by source inspection |
| Evidence locations | `mobile/lib/nutritionDomain.ts:45`, `mobile/stores/useOnboardingStore.ts:246`, `backend/src/schemas/validation.ts:96` |
| Observation | Both age paths subtract birth year only. Before a birthday, the Mifflin age term changes BMR by 5 kcal/day prematurely before rounding/floors. The API also independently accepts day 1–31 and a free-text month. |
| Root cause | The implementation does not normalize a real birth date and compute completed years. |
| Impact | Some profile ages and derived targets are slightly inaccurate and invalid calendar dates can persist. |
| Remediation | Use a shared, format-aware birthday calculation and validate new dates while preserving legacy month forms. |
| Acceptance | Targets change on the correct birthday. Impossible dates receive field errors. |
| Regression tests | Day before/on/after birthday, leap day, older month labels and invalid month/day combinations. |
| Dependencies | None identified |

<a id="ba-028"></a>

### BA-028 · The client bundle contains complete premium recipe instructions

| Field | Audit record |
| --- | --- |
| Category | Access control and licensed content |
| Severity | Medium |
| Verification | Confirmed by source inspection |
| Evidence locations | `backend/src/routes/recipes.ts:41`, `mobile/data/mockRecipes.ts:465`, `mobile/data/mockRecipes.ts:479`, `mobile/app/(app)/(tabs)/index.tsx:61` |
| Observation | The API substitutes a locked instruction list for free accounts. The separately shipped recipe catalog includes premium entries and their steps, and the home screen imports that catalog. |
| Root cause | Access-controlled content is distributed as a public client asset. |
| Impact | API enforcement cannot provide confidentiality for those premium recipes. This does not indicate access to another user’s journal. |
| Remediation | Ship public previews only. Retrieve protected content through the entitlement-checked endpoint and define licensed offline caching. |
| Acceptance | A clean unauthenticated web/native artifact contains previews only, while a paid account receives the full content through the API. |
| Regression tests | Inspect release artifact membership, verify free and paid responses and test paid cache cleanup on account switch. |
| Dependencies | None identified |

<a id="ba-029"></a>

### BA-029 · Shopping estimates use fixed amounts per ingredient appearance

| Field | Audit record |
| --- | --- |
| Category | Business logic and fixture data |
| Severity | Medium |
| Verification | Confirmed by source inspection |
| Evidence locations | `backend/src/services/mealPlannerEngine.ts:314`, `backend/src/services/mealPlannerEngine.ts:319`, `backend/src/services/mealPlannerEngine.ts:324`, `backend/src/services/mealPlannerEngine.ts:277` |
| Observation | The list assigns Rp 10,000 for each first occurrence of an ingredient and Rp 5,000 for another occurrence regardless of ingredient, amount or recipe estimate. The same engine describes prices as calibrated from regional retail averages. |
| Root cause | Placeholder shopping-list prices are serialized as ordinary estimated costs. |
| Impact | Shopping amounts cannot support the claimed market-based budgeting accuracy and can disagree with recipe totals. |
| Remediation | Omit unpriced item costs or compute them from a maintained quantity/unit price source. State the coverage and provenance. |
| Acceptance | Every numeric item cost has a traceable estimate basis, and unavailable prices have an explicit representation. |
| Regression tests | Ingredient with two quantities, repeated ingredients across dishes and an item without a known price. |
| Dependencies | None identified |

## External technical reference

The transaction analysis uses the driver's documented requirement that all statements in a transaction run on one client. [node-postgres transaction documentation](https://node-postgres.com/features/transactions)

## Suspected risks and verification limits

The actual browser deployment may place the web UI and API on different sites. The client sends credentials and the server sets SameSite=Lax. Verify the real release topology before treating browser login as supported. A cross-origin localhost test establishes only same-site behavior. Production error paths can include nested database diagnostics. Review log redaction in the configured sink. Scope these follow-ups with synthetic records and inputs. Neither a hosted privacy breach nor third-party service failure was observed.

Live Google sign-in, email delivery, AI gateway behavior/retention, Stripe payment/settlement, production CORS/cookie topology, Render/Neon configuration, CI run history and disaster recovery were not exercised. Device sensors, permission revocation, background delivery and notification scheduling require native devices. TalkBack, VoiceOver, store distribution, sustained load and independent clinical validation remain open. No production account, credential, payment, deployment or user data was used.

[Verification evidence](BETTERAPA_TEST_COVERAGE_REPORT.md) · [Feature traceability](BETTERAPA_FEATURE_TRACEABILITY_MATRIX.md) · [Prioritized remediation](BETTERAPA_REMEDIATION_PLAN.md)
