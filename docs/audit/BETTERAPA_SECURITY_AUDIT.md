# Security and privacy audit

12 December 2026 · Git `bda66e7af474474a6a35e99a08caefed6c007749` · Better Life (Betterapa)

**Security sign-off is withheld.** The backend has substantive session, owner and entitlement controls. Authentication diagnostics can still disclose submitted identity material, and shipping privacy claims conflict with configured processing and stored history. No live service was probed.

## Trust boundaries and existing controls

| Surface | Controls and evidence | Residual verification |
| --- | --- | --- |
| HTTP ingress | Helmet, explicit production CORS, per-IP limits, no-store headers, bounded JSON bodies and centralized validation errors (`backend/src/index.ts:28`, :42, :59, :86). | Confirm proxy hops and trusted origins in the actual topology. In-memory limiters count per process and reset at restart. |
| Account creation | Normalized email, password hashing, time-limited HMAC verification code, cooldown and transactional consume (`backend/src/routes/auth.ts:129`, `backend/src/services/emailVerification.ts:18`). | BA-018/021. Production email sender and transport never received audit traffic. |
| Session | HS256, issuer, audience, expiry and persisted session ID. Production uses a Secure HttpOnly host cookie; native uses a bearer token. Logout deletes the matching row (`backend/src/middleware/auth.ts:27`, :43, :51). | Test-only sessionless tokens are accepted under test configuration. Deployed configuration and client cookie policy need a same-site/cross-site review. |
| Ownership | Meal and activity operations derive user ID from authentication. Favorites scope user and item. Backup restore checks authenticated email. Chat pages filter owner and tombstones. Cross-owner and session regression cases ran in the backend suite. | Account switches in native background paths and live production tenancy were not exercised. |
| External identity | Verified Google token and audience, verified email and subject, reauthentication for linking plus conditional DB update (`backend/src/services/googleIdentity.ts:6`, `backend/src/routes/auth.ts:296`). | BA-005. Library source inspected without replaying tokens or reading logs from users. |
| Premium | Server entitlement middleware, signed Stripe webhook, provider verification of checkout and prices, idempotent payment event, production sandbox disabled (`backend/src/routes/subscription.ts:173`, `backend/src/services/subscriptionService.ts:108`, :142). | Real Stripe configuration, webhook ordering and provider operations remain open. Client assets include some protected content, BA-028. |
| Assistant | Requests require auth; photo route also requires entitlement. Bounded bodies, image signature/type checks, quota and server-side provider credentials. History is account scoped (`backend/src/routes/assistant.ts:142`, :194, :281). | BA-008. Provider identity, retention, DPA and deletion from backups are deployment questions. |
| Local personal data | Account-specific storage names, revision checks and cache clearing (`mobile/lib/accountScope.ts:13`, `mobile/lib/accountLifecycle.ts:4`). Web local storage contains application data and native secure storage is used for local persistence. | Namespacing prevents accidental account mixing inside the app. It does not establish encryption of browser storage, shared-device erasure or a legal retention period. |

## Security findings

| Canonical record | Severity | Issue | Security action |
| --- | --- | --- | --- |
| [BA-005](BETTERAPA_FULL_AUDIT_REPORT.md#ba-005) | High | Google verification errors can write identity tokens to logs | Log a bounded error category and correlation identifier. Review access and retention for existing logs under controlled procedures. |
| [BA-008](BETTERAPA_FULL_AUDIT_REPORT.md#ba-008) | High | AI processing and storage disclosures conflict with shipping configuration | Specify the approved processor, purpose, fields, chat storage, deletion and retention in deployment-specific disclosures accessible before submission. Verify the provider agreement and configuration. |
| [BA-018](BETTERAPA_FULL_AUDIT_REPORT.md#ba-018) | Medium | The signup length limit counts characters but bcrypt limits bytes | Enforce a UTF-8 byte limit for new passwords or introduce a versioned hashing scheme. Preserve login for existing records. |
| [BA-019](BETTERAPA_FULL_AUDIT_REPORT.md#ba-019) | Medium | The mobile lock resolves packages with registry advisories | Inspect production and build-time dependency paths, take compatible patched resolutions and rerun exports. Document residual reachability if upstream still blocks an upgrade. |
| [BA-021](BETTERAPA_FULL_AUDIT_REPORT.md#ba-021) | Medium | Email availability discloses account membership | Move availability feedback to the verified inbox flow and align registration responses. |
| [BA-028](BETTERAPA_FULL_AUDIT_REPORT.md#ba-028) | Medium | The client bundle contains complete premium recipe instructions | Ship public previews only. Retrieve protected content through the entitlement-checked endpoint and define licensed offline caching. |

The full finding records give exact lines, impact, dependencies, acceptance and regression tests. Database integrity hazards BA-001/002/003/004/006 and lost restore fidelity BA-022 also affect the protection of user data.

## Dependency and secret checks

| Lock audited | npm audit exit | Package entries by registry severity | Interpretation |
| --- | --- | --- | --- |
| backend/package-lock.json | 0 | 0 | Registry snapshot for this lock. |
| mobile/package-lock.json | 1 | 5 moderate, 1 low | css-what via SVG/selector dependencies and minimatch. Aggregated parents are counted by npm. BA-019. |
| package-lock.json | 1 | 2 critical, 5 high, 8 moderate | Stale root dependency graph. Root-only clean install added zero top-level package directories. CI/Render install the application locks. BA-024. |

Examples from the registry responses include [css-what advisory](https://github.com/advisories/GHSA-2xp8-p559-r942) and [minimatch advisory](https://github.com/advisories/GHSA-3924-r96c-gp9w). Actual reachability from untrusted input was unverified. The npm registry was queried for advisories, and no automatic fixes were applied.

A tracked text scan found zero matches for private-key block headers, AWS access-key ID patterns and Stripe live-secret patterns. The inspected snapshot omitted the ignored local mobile environment file. These checks cover the present tree and three explicit indicator families. Historical commits, actual environment values, external accounts and secret rotation were outside the evidence. No secret values appear in these reports.

## Open security evidence

Before launch, verify deployed production mode, DB target, session-cookie behavior on the actual web origin, credential redaction, gateway retention/disclosure and signed build ownership. Inspect operational access using approved internal procedures. No live breach, exploitable advisory, cross-tenant data access or legal compliance determination is claimed.

[Canonical findings with test and acceptance criteria](BETTERAPA_FULL_AUDIT_REPORT.md)
