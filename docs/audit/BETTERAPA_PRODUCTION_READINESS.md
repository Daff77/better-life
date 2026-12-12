# Production readiness decision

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

## Release decision and scope

The decision covers the publicly described native/web nutrition product, paid tier, assistant and API as one release. Basic account and meal logging work. A release owner could separately define a narrower product, but that would require its own verified scope. The current decision remains NO-GO.

## Confirmed release blockers

| Gate | Affected release surface | Exit evidence |
| --- | --- | --- |
| [BA-001](BETTERAPA_FULL_AUDIT_REPORT.md#ba-001) | Signed-in activity stays on one device | A saved value appears in the server backup and on a clean device. Pending legacy days survive upgrade. |
| [BA-002](BETTERAPA_FULL_AUDIT_REPORT.md#ba-002) | Concurrent daily activity edits lose acknowledged updates | Four accepted increments always add four below the cap. Independent water and step writes preserve both fields. |
| [BA-003](BETTERAPA_FULL_AUDIT_REPORT.md#ba-003) | Production accepts a local database fallback | Misconfiguration exits before serving. A disposable valid PostgreSQL configuration boots and migrates. |
| [BA-004](BETTERAPA_FULL_AUDIT_REPORT.md#ba-004) | Migration transaction statements use an unpinned pool | Parallel boots converge on one ledger. A forced error rolls back both schema changes and ledger entry. |
| [BA-005](BETTERAPA_FULL_AUDIT_REPORT.md#ba-005) | Google verification errors can write identity tokens to logs | Captured diagnostics never contain token text or decoded identity details, across all verification failures. |
| [BA-006](BETTERAPA_FULL_AUDIT_REPORT.md#ba-006) | An older backup overwrites newer server meal edits | Replaying an older backup leaves 600 kcal on all clients. Replaying an equal event is idempotent. |
| [BA-007](BETTERAPA_FULL_AUDIT_REPORT.md#ba-007) | The mobile verification gate cancels tests on Node 22 | Three consecutive clean Node 22 runs complete all tests, including under CI concurrency. |
| [BA-008](BETTERAPA_FULL_AUDIT_REPORT.md#ba-008) | AI processing and storage disclosures conflict with shipping configuration | Reviewed disclosures match observed destinations and retention decisions for chat and photo independently. |
| [BA-009](BETTERAPA_FULL_AUDIT_REPORT.md#ba-009) | Checkout returns customers to localhost | Both success and cancellation return to the intended app/host and the user sees the verified subscription state. |
| [BA-010](BETTERAPA_FULL_AUDIT_REPORT.md#ba-010) | Readiness stays healthy after PostgreSQL goes offline | Readiness returns 503 within a defined timeout during outage and recovers on reconnection. Liveness has documented semantics. |

## Assessment by operating concern

| Concern | Decision evidence |
| --- | --- |
| Functional completeness | Core journaling and account flows are implemented. Signed-in activity cannot reach the server, older backups overwrite newer meals, and the paid checkout return path is incomplete. No percentage of features is asserted. |
| Architecture and maintainability | Modular API, real migrations and a shared domain package are workable. Align account identity, persistence acknowledgement and money/date calculations at existing seams. A framework replacement is unnecessary. |
| Security and privacy | Existing owner/session and entitlement checks are meaningful. Token-bearing diagnostics, conflicting AI disclosures and client-bundled paid content need attention. No production breach was observed. |
| Reliability and DB | A genuine PostgreSQL run confirms serial startup and selected HTTP flows, plus lost updates, stale restore and false-positive readiness. Multi-process migration safety is missing. |
| UX and accessibility | Web authentication and step entry rendered on a narrow viewport. Receipt text can overstate durability. Indonesian page language is incorrect in the web shell. Screen-reader and full-device checks remain open. |
| Performance | A bounded seven-day report reads an unbounded user history. Baseline service capacity and provider latency are unknown. |
| Build and verification | Both typechecks and builds succeeded. 87 backend tests passed on both Node versions. Mobile completed 60 on Node 26 and only 58 on two Node 22 runs. Native bundle exports succeeded; no binary was signed or installed. |
| Operations | The Render recipe starts the compiled backend and probes /health. CORS defaults to local development origins. Live domain routing, TLS, monitoring, database backups, restore time and rollback procedures were not demonstrated. |

## Evidence required for a new decision

1. Close BA-001 through BA-010 with the individual acceptance criteria and real PostgreSQL/browser regressions. Record whether paid checkout and AI processing are enabled in the release under review.
2. Resolve or explicitly disposition the remaining medium and low findings for that release. Cite the impacted workflow, owner, regression evidence and residual risk for each deferral. Nutrition and dietary claims should match implemented constraints and verified data sources.
3. Verify the actual browser host/API topology with two isolated accounts; check credentialed login, logout, journal, export and restore. Test calibrated production-equivalent provider configuration using approved non-customer accounts.
4. Install native release candidates on supported Android/iOS devices and exercise sensor permissions, step recovery, local notifications, accessibility, app restart and account switching. Exercise a PostgreSQL restore and deployment rollback in staging and measure the required recovery time.
5. Record the exact commit, lockfiles, node/runtime versions, CI results and release approver. Resolve the CI cancellations and TypeScript lint gap before relying on the green check.

Live Google sign-in, email delivery, AI gateway behavior/retention, Stripe payment/settlement, production CORS/cookie topology, Render/Neon configuration, CI run history and disaster recovery were not exercised. Device sensors, permission revocation, background delivery and notification scheduling require native devices. TalkBack, VoiceOver, store distribution, sustained load and independent clinical validation remain open. No production account, credential, payment, deployment or user data was used.

[Build, coverage and integration results](BETTERAPA_TEST_COVERAGE_REPORT.md) · [Remediation order](BETTERAPA_REMEDIATION_PLAN.md)
