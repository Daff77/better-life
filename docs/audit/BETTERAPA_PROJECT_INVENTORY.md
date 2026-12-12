# Project inventory

12 December 2026 · Git `bda66e7af474474a6a35e99a08caefed6c007749` · Better Life (Betterapa)

The baseline is the clean tracked Git tree. All 364 tracked paths were enumerated and all 200 application source, test, schema and configuration files matching the source inventory were indexed. Review combined file-wide searches, import/caller tracing, focused manual reading, executable checks and independent PostgreSQL/browser fixtures. Depth varies by surface. Assets and archived prototypes were inventoried. External systems and every visual/device state could not be inspected. Existing reports were evidence of prior claims only.

## Deployment units and responsibilities

| Unit | Entry and configuration | Runtime responsibility |
| --- | --- | --- |
| Root | `package.json:5` | Script dispatcher for two separately installed npm packages. The stale root lock is analyzed in BA-024. |
| API | `backend/src/index.ts:19`, `backend/package.json:6` | Express REST monolith. Helmet, CORS, IP and account rate limits, JSON limits, session middleware, nine controller modules, Drizzle repository and SQL migrations. |
| Persistence | `backend/src/db/index.ts:43`, `backend/src/db/schema.ts:1` | PostgreSQL via pg.Pool, PGlite for development/tests. Startup applies lexically ordered SQL migrations, records filenames, then upserts reference recipes. |
| Client | `mobile/package.json:4`, `mobile/app/_layout.tsx:1` | Expo Router on React Native and React Native Web, Zustand stores, TanStack Query, NativeWind, Reanimated and platform adapters. EAS development/preview profiles specify internal Android builds. |
| Shared package | `shared/package.json:4`, `shared/index.js:10`, `shared/index.d.ts:1` | Local npm file dependency for both applications. Calendar keys, dietary exclusion and explanation helpers in JS with TypeScript declarations. |
| Deployment | `render.yaml:2`, `.github/workflows/ci.yml:9`, `DEPLOYMENT.md:3` | Render API and separately provisioned PostgreSQL. CI has independent backend and mobile jobs. The repository includes no evidence of a particular live deployment. |
| Historical/non-shipping | `prototypes/`, `docs/audits/`, `docs/reports/` | HTML/CSS/JS prototypes, images/fonts, audits and academic reports. These are outside application entry points. Developer-local ignored files and tooling are outside the Git artifact. |

## Data and external boundaries

Browser → credentialed API calls using an HttpOnly cookie and session marker. Native → bearer credential in SecureStore. Both → session-checked routes → owner-scoped queries. Journals and preferences also persist in platform storage. Client mutations may complete before the server acknowledges them. Activity, meal plans and restore have distinct replay and failure semantics.

Eight SQL migrations (0000–0007) create or evolve users, profiles, recipes, logged meals, activity stats, subscriptions, payment events, meal plans, reminder settings, user favorites, assistant chats, email verifications and auth sessions. The migration runner owns an additional schema ledger. Foreign keys and scoped unique keys support ownership. Meals have a user/date index and assistant history has an active-row cursor index. Plan payloads and history include JSON. Cascading foreign keys are useful for lifecycle management, but backup and restore paths need separate verification.

Google verifies identity, Resend sends verification codes, Stripe creates and verifies payments, and a configured OpenAI-compatible endpoint processes assistant requests. Native adapters call Core Motion/Pedometer, Health Connect, notifications and image selection. Expo/EAS, Metro and GitHub Actions are build/development surfaces. Actual settings, secrets, remote processor contracts and signing identities were excluded.

## Source footprint

| Area | Directory | Source files | Lines |
| --- | --- | --- | --- |
| REST controllers | `backend/src/routes/` | 9 | 2296 |
| DB runtime, schema, SQL | `backend/src/db/` | 11 | 771 |
| Persistence | `backend/src/repositories/` | 1 | 1061 |
| Server services | `backend/src/services/` | 5 | 1758 |
| Mobile routes | `mobile/app/` | 25 | 11069 |
| Shared UI & layout | `mobile/components/` | 41 | 7975 |
| State stores | `mobile/stores/` | 12 | 3460 |
| Client APIs | `mobile/lib/api/` | 8 | 1879 |
| Client hooks | `mobile/hooks/` | 6 | 390 |
| Reference food data | `mobile/data/` | 3 | 1579 |
| Shared rules | `shared/` | 2 | 690 |

The largest active modules include the analytics screen (1,371 lines), home (1,344), repository module (1,061) and planner screen (1,053). The material maintenance cost is visible in duplicated online/offline calculation and identity logic. Address those specific seams as their findings are fixed.

## Installed package inputs

The versions below come from the checked-in package locks. Local shared is resolved by file reference.

| Package | Scope | Dependency | Locked version or local source |
| --- | --- | --- | --- |
| backend | dependencies | @better-life/shared | file:../shared |
| backend | dependencies | @electric-sql/pglite | 0.5.16 |
| backend | dependencies | bcryptjs | 3.0.3 |
| backend | dependencies | cors | 2.8.6 |
| backend | dependencies | dotenv | 16.6.1 |
| backend | dependencies | drizzle-orm | 0.45.4 |
| backend | dependencies | express | 4.22.3 |
| backend | dependencies | express-rate-limit | 8.7.1 |
| backend | dependencies | google-auth-library | 11.3.4 |
| backend | dependencies | helmet | 8.3.0 |
| backend | dependencies | jsonwebtoken | 9.0.3 |
| backend | dependencies | pg | 8.23.0 |
| backend | dependencies | zod | 4.6.7 |
| backend | devDependencies | @types/bcryptjs | 2.4.6 |
| backend | devDependencies | @types/cors | 2.8.19 |
| backend | devDependencies | @types/express | 4.17.25 |
| backend | devDependencies | @types/jsonwebtoken | 9.0.10 |
| backend | devDependencies | @types/node | 20.19.43 |
| backend | devDependencies | @types/pg | 8.23.1 |
| backend | devDependencies | @types/supertest | 7.2.1 |
| backend | devDependencies | drizzle-kit | 0.31.11 |
| backend | devDependencies | supertest | 7.3.1 |
| backend | devDependencies | tsx | 4.23.13 |
| backend | devDependencies | typescript | 5.9.3 |
| mobile | dependencies | @better-life/shared | file:../shared |
| mobile | dependencies | @react-native-google-signin/google-signin | 17.0.0 |
| mobile | dependencies | @tanstack/react-query | 5.102.8 |
| mobile | dependencies | expo | 58.0.26 |
| mobile | dependencies | expo-auth-session | 58.0.19 |
| mobile | dependencies | expo-build-properties | 58.0.12 |
| mobile | dependencies | expo-constants | 58.0.16 |
| mobile | dependencies | expo-crypto | 58.0.8 |
| mobile | dependencies | expo-dev-client | 58.0.22 |
| mobile | dependencies | expo-font | 58.0.12 |
| mobile | dependencies | expo-image-picker | 58.0.10 |
| mobile | dependencies | expo-linking | 58.0.17 |
| mobile | dependencies | expo-notifications | 58.1.9 |
| mobile | dependencies | expo-router | 58.0.32 |
| mobile | dependencies | expo-secure-store | 58.0.3 |
| mobile | dependencies | expo-sensors | 58.0.5 |
| mobile | dependencies | expo-splash-screen | 58.0.14 |
| mobile | dependencies | expo-status-bar | 58.0.5 |
| mobile | dependencies | expo-web-browser | 58.1.0 |
| mobile | dependencies | nativewind | 4.2.6 |
| mobile | dependencies | react | 19.3.0 |
| mobile | dependencies | react-dom | 19.3.0 |
| mobile | dependencies | react-native | 0.88.1 |
| mobile | dependencies | react-native-gesture-handler | 3.3.0 |
| mobile | dependencies | react-native-health-connect | 4.1.3 |
| mobile | dependencies | react-native-reanimated | 4.7.1 |
| mobile | dependencies | react-native-safe-area-context | 5.11.1 |
| mobile | dependencies | react-native-screens | 4.30.1 |
| mobile | dependencies | react-native-svg | 15.16.0 |
| mobile | dependencies | react-native-svg-transformer | 1.5.3 |
| mobile | dependencies | react-native-web | 0.21.4 |
| mobile | dependencies | react-native-worklets | 0.13.0 |
| mobile | dependencies | tailwindcss | 3.4.19 |
| mobile | dependencies | zod | 4.6.7 |
| mobile | dependencies | zustand | 5.0.15 |
| mobile | devDependencies | @expo/ngrok | 4.1.3 |
| mobile | devDependencies | @types/node | 26.6.5 |
| mobile | devDependencies | @types/react | 19.3.0 |
| mobile | devDependencies | babel-preset-expo | 58.0.26 |
| mobile | devDependencies | eslint | 10.15.0 |
| mobile | devDependencies | eslint-config-prettier | 10.1.8 |
| mobile | devDependencies | prettier | 3.9.6 |
| mobile | devDependencies | tsx | 4.23.15 |
| mobile | devDependencies | typescript | 6.0.3 |

## Mounted route inventory

58 route declarations plus the root health check. Prefix each controller with /api and its mount at `backend/src/index.ts:83` and `backend/src/index.ts:123`. The mealPlans controller mounts at /api/meal-plans. Middleware and aliases are reflected in the feature and security reports.

| Controller and declaration | Method | Path relative to mount |
| --- | --- | --- |
| `backend/src/routes/activity.ts:34` | GET | `/` |
| `backend/src/routes/activity.ts:35` | GET | `/stats` |
| `backend/src/routes/activity.ts:38` | POST | `/steps` |
| `backend/src/routes/activity.ts:66` | POST | `/water` |
| `backend/src/routes/activity.ts:91` | PUT | `/` |
| `backend/src/routes/analytics.ts:39` | GET | `/weekly-summary` |
| `backend/src/routes/analytics.ts:94` | GET | `/advanced` |
| `backend/src/routes/analytics.ts:149` | GET | `/reports` |
| `backend/src/routes/analytics.ts:211` | GET | `/export` |
| `backend/src/routes/assistant.ts:178` | GET | `/history` |
| `backend/src/routes/assistant.ts:194` | PUT | `/history/:id` |
| `backend/src/routes/assistant.ts:217` | DELETE | `/history/:id` |
| `backend/src/routes/assistant.ts:267` | POST | `/chat` |
| `backend/src/routes/assistant.ts:281` | POST | `/photo` |
| `backend/src/routes/auth.ts:75` | POST | `/email-verification` |
| `backend/src/routes/auth.ts:86` | POST | `/check-email` |
| `backend/src/routes/auth.ts:106` | POST | `/register` |
| `backend/src/routes/auth.ts:181` | POST | `/login` |
| `backend/src/routes/auth.ts:237` | POST | `/google` |
| `backend/src/routes/auth.ts:332` | POST | `/logout` |
| `backend/src/routes/auth.ts:338` | GET | `/me` |
| `backend/src/routes/mealPlans.ts:23` | GET | `/preview` |
| `backend/src/routes/mealPlans.ts:71` | GET | `/personalized` |
| `backend/src/routes/mealPlans.ts:125` | POST | `/generate` |
| `backend/src/routes/mealPlans.ts:157` | GET | `/saved` |
| `backend/src/routes/mealPlans.ts:183` | POST | `/save` |
| `backend/src/routes/mealPlans.ts:223` | POST | `/substitute` |
| `backend/src/routes/mealPlans.ts:267` | POST | `/replace-meal` |
| `backend/src/routes/mealPlans.ts:305` | GET | `/budget-recommendations` |
| `backend/src/routes/meals.ts:26` | GET | `/` |
| `backend/src/routes/meals.ts:27` | GET | `/logged` |
| `backend/src/routes/meals.ts:80` | POST | `/` |
| `backend/src/routes/meals.ts:81` | POST | `/log` |
| `backend/src/routes/meals.ts:84` | PUT | `/:id` |
| `backend/src/routes/meals.ts:145` | DELETE | `/:id` |
| `backend/src/routes/meals.ts:175` | POST | `/reset` |
| `backend/src/routes/meals.ts:193` | POST | `/reset-all` |
| `backend/src/routes/profile.ts:65` | GET | `/` |
| `backend/src/routes/profile.ts:66` | GET | `/me` |
| `backend/src/routes/profile.ts:69` | PUT | `/personalization` |
| `backend/src/routes/profile.ts:111` | PATCH | `/me` |
| `backend/src/routes/profile.ts:145` | GET | `/reminders` |
| `backend/src/routes/profile.ts:154` | PUT | `/reminders` |
| `backend/src/routes/profile.ts:175` | GET | `/favorites` |
| `backend/src/routes/profile.ts:184` | POST | `/favorites` |
| `backend/src/routes/profile.ts:201` | DELETE | `/favorites/:itemId` |
| `backend/src/routes/profile.ts:218` | GET | `/backup` |
| `backend/src/routes/profile.ts:299` | POST | `/restore` |
| `backend/src/routes/recipes.ts:13` | GET | `/premium-collections` |
| `backend/src/routes/recipes.ts:30` | GET | `/` |
| `backend/src/routes/recipes.ts:60` | GET | `/:id` |
| `backend/src/routes/subscription.ts:24` | GET | `/plans` |
| `backend/src/routes/subscription.ts:32` | GET | `/status` |
| `backend/src/routes/subscription.ts:43` | POST | `/checkout` |
| `backend/src/routes/subscription.ts:81` | POST | `/verify` |
| `backend/src/routes/subscription.ts:120` | POST | `/cancel` |
| `backend/src/routes/subscription.ts:152` | POST | `/restore` |
| `backend/src/routes/subscription.ts:173` | POST | `/webhook` |

## Source index

Paths and line counts from the baseline, including tests and build configuration. This index describes inspection scope, and does not assign behavioral coverage to a file.

| Source path | Lines | Review surface |
| --- | --- | --- |
| `backend/drizzle.config.ts` | 13 | Implementation or project configuration |
| `backend/src/__tests__/activity.test.ts` | 59 | Test suite |
| `backend/src/__tests__/analytics.test.ts` | 431 | Test suite |
| `backend/src/__tests__/assistant.test.ts` | 60 | Test suite |
| `backend/src/__tests__/auth.test.ts` | 91 | Test suite |
| `backend/src/__tests__/chatHistory.test.ts` | 71 | Test suite |
| `backend/src/__tests__/googleAuth.test.ts` | 46 | Test suite |
| `backend/src/__tests__/mealPlans.test.ts` | 370 | Test suite |
| `backend/src/__tests__/meals.test.ts` | 175 | Test suite |
| `backend/src/__tests__/persistenceAndProduction.test.ts` | 603 | Test suite |
| `backend/src/__tests__/profile.test.ts` | 85 | Test suite |
| `backend/src/__tests__/securityAudit.test.ts` | 430 | Test suite |
| `backend/src/__tests__/sessionSecurity.test.ts` | 38 | Test suite |
| `backend/src/__tests__/subscription.test.ts` | 448 | Test suite |
| `backend/src/config/env.ts` | 151 | Implementation or project configuration |
| `backend/src/data/seedData.ts` | 639 | Implementation or project configuration |
| `backend/src/db/index.ts` | 324 | Implementation or project configuration |
| `backend/src/db/migrate.ts` | 20 | Implementation or project configuration |
| `backend/src/db/migrations/0000_base_schema.sql` | 77 | SQL migration |
| `backend/src/db/migrations/0001_premium_subscriptions.sql` | 45 | SQL migration |
| `backend/src/db/migrations/0002_meal_plans.sql` | 20 | SQL migration |
| `backend/src/db/migrations/0003_analytics_meal_macros.sql` | 12 | SQL migration |
| `backend/src/db/migrations/0004_persistence_complete.sql` | 48 | SQL migration |
| `backend/src/db/migrations/0005_assistant_chats.sql` | 5 | SQL migration |
| `backend/src/db/migrations/0006_auth_security.sql` | 14 | SQL migration |
| `backend/src/db/migrations/0007_assistant_history_paging.sql` | 3 | SQL migration |
| `backend/src/db/schema.ts` | 203 | Implementation or project configuration |
| `backend/src/index.ts` | 157 | Implementation or project configuration |
| `backend/src/middleware/asyncHandler.ts` | 9 | Implementation or project configuration |
| `backend/src/middleware/auth.ts` | 120 | Implementation or project configuration |
| `backend/src/middleware/entitlement.ts` | 57 | Implementation or project configuration |
| `backend/src/middleware/errorHandler.ts` | 45 | Implementation or project configuration |
| `backend/src/repositories/index.ts` | 1061 | Implementation or project configuration |
| `backend/src/routes/activity.ts` | 107 | Implementation or project configuration |
| `backend/src/routes/analytics.ts` | 243 | Implementation or project configuration |
| `backend/src/routes/assistant.ts` | 336 | Implementation or project configuration |
| `backend/src/routes/auth.ts` | 365 | Implementation or project configuration |
| `backend/src/routes/mealPlans.ts` | 324 | Implementation or project configuration |
| `backend/src/routes/meals.ts` | 202 | Implementation or project configuration |
| `backend/src/routes/profile.ts` | 404 | Implementation or project configuration |
| `backend/src/routes/recipes.ts` | 97 | Implementation or project configuration |
| `backend/src/routes/subscription.ts` | 218 | Implementation or project configuration |
| `backend/src/schemas/validation.ts` | 480 | Implementation or project configuration |
| `backend/src/services/analyticsEngine.ts` | 489 | Implementation or project configuration |
| `backend/src/services/emailVerification.ts` | 59 | Implementation or project configuration |
| `backend/src/services/googleIdentity.ts` | 15 | Implementation or project configuration |
| `backend/src/services/mealPlannerEngine.ts` | 511 | Implementation or project configuration |
| `backend/src/services/subscriptionService.ts` | 684 | Implementation or project configuration |
| `backend/src/types/mealPlan.ts` | 111 | Implementation or project configuration |
| `backend/src/types/subscription.ts` | 171 | Implementation or project configuration |
| `mobile/app/(app)/(tabs)/_layout.tsx` | 282 | Screen or layout |
| `mobile/app/(app)/(tabs)/index.tsx` | 1344 | Screen or layout |
| `mobile/app/(app)/(tabs)/meals.tsx` | 521 | Screen or layout |
| `mobile/app/(app)/(tabs)/profile.tsx` | 989 | Screen or layout |
| `mobile/app/(app)/(tabs)/recipes.tsx` | 319 | Screen or layout |
| `mobile/app/(app)/_layout.tsx` | 49 | Screen or layout |
| `mobile/app/(app)/analytics.tsx` | 1371 | Screen or layout |
| `mobile/app/(app)/assistant.tsx` | 145 | Screen or layout |
| `mobile/app/(app)/community.tsx` | 199 | Screen or layout |
| `mobile/app/(app)/meal-planner.tsx` | 1053 | Screen or layout |
| `mobile/app/(app)/recipe-detail.tsx` | 723 | Screen or layout |
| `mobile/app/(app)/reminders.tsx` | 674 | Screen or layout |
| `mobile/app/(app)/steps.tsx` | 225 | Screen or layout |
| `mobile/app/(app)/upgrade.tsx` | 656 | Screen or layout |
| `mobile/app/(auth)/_layout.tsx` | 17 | Screen or layout |
| `mobile/app/(auth)/get-started.tsx` | 108 | Screen or layout |
| `mobile/app/(auth)/login.tsx` | 216 | Screen or layout |
| `mobile/app/(auth)/signup.tsx` | 462 | Screen or layout |
| `mobile/app/(onboarding)/_layout.tsx` | 33 | Screen or layout |
| `mobile/app/(onboarding)/index.tsx` | 879 | Screen or layout |
| `mobile/app/(onboarding)/plan.tsx` | 304 | Screen or layout |
| `mobile/app/+not-found.tsx` | 22 | Screen or layout |
| `mobile/app/_layout.tsx` | 83 | Screen or layout |
| `mobile/app/google-auth-callback.tsx` | 225 | Screen or layout |
| `mobile/app/index.tsx` | 170 | Screen or layout |
| `mobile/babel.config.js` | 16 | Implementation or project configuration |
| `mobile/components/AssistantChat.tsx` | 530 | Implementation or project configuration |
| `mobile/components/layout/ResponsiveTabBar.tsx` | 492 | Implementation or project configuration |
| `mobile/components/layout/ScreenWrapper.tsx` | 77 | Implementation or project configuration |
| `mobile/components/ui/AnimatedHeart.tsx` | 43 | Implementation or project configuration |
| `mobile/components/ui/AnimatedNumber.tsx` | 44 | Implementation or project configuration |
| `mobile/components/ui/AnimatedTabIcon.tsx` | 110 | Implementation or project configuration |
| `mobile/components/ui/AppButton.tsx` | 63 | Implementation or project configuration |
| `mobile/components/ui/AppText.tsx` | 33 | Implementation or project configuration |
| `mobile/components/ui/Avatar.tsx` | 45 | Implementation or project configuration |
| `mobile/components/ui/Badge.tsx` | 51 | Implementation or project configuration |
| `mobile/components/ui/BottomNavigation.tsx` | 52 | Implementation or project configuration |
| `mobile/components/ui/BrandLogo.tsx` | 99 | Implementation or project configuration |
| `mobile/components/ui/Button.tsx` | 143 | Implementation or project configuration |
| `mobile/components/ui/Card.tsx` | 60 | Implementation or project configuration |
| `mobile/components/ui/CreateRecipeModal.tsx` | 1037 | Implementation or project configuration |
| `mobile/components/ui/Divider.tsx` | 28 | Implementation or project configuration |
| `mobile/components/ui/DonutChart.tsx` | 186 | Implementation or project configuration |
| `mobile/components/ui/FadeInView.tsx` | 43 | Implementation or project configuration |
| `mobile/components/ui/FilterChip.tsx` | 38 | Implementation or project configuration |
| `mobile/components/ui/Flow.tsx` | 428 | Implementation or project configuration |
| `mobile/components/ui/FoodCard.tsx` | 75 | Implementation or project configuration |
| `mobile/components/ui/GoogleSignInModal.tsx` | 182 | Implementation or project configuration |
| `mobile/components/ui/Header.tsx` | 89 | Implementation or project configuration |
| `mobile/components/ui/IconButton.tsx` | 66 | Implementation or project configuration |
| `mobile/components/ui/Input.tsx` | 180 | Implementation or project configuration |
| `mobile/components/ui/LineIcon.tsx` | 348 | Implementation or project configuration |
| `mobile/components/ui/MealCard.tsx` | 209 | Implementation or project configuration |
| `mobile/components/ui/MealLogModal.tsx` | 763 | Implementation or project configuration |
| `mobile/components/ui/ModalSheet.tsx` | 309 | Implementation or project configuration |
| `mobile/components/ui/NutritionCard.tsx` | 223 | Implementation or project configuration |
| `mobile/components/ui/OptionCard.tsx` | 100 | Implementation or project configuration |
| `mobile/components/ui/PressableScale.tsx` | 55 | Implementation or project configuration |
| `mobile/components/ui/ProgressBar.tsx` | 104 | Implementation or project configuration |
| `mobile/components/ui/ProgressRing.tsx` | 169 | Implementation or project configuration |
| `mobile/components/ui/RecipeCard.tsx` | 155 | Implementation or project configuration |
| `mobile/components/ui/SearchField.tsx` | 76 | Implementation or project configuration |
| `mobile/components/ui/SectionHeader.tsx` | 51 | Implementation or project configuration |
| `mobile/components/ui/SkeletonPulse.tsx` | 80 | Implementation or project configuration |
| `mobile/components/ui/Surface.tsx` | 880 | Implementation or project configuration |
| `mobile/components/ui/WelcomeSplash.tsx` | 225 | Implementation or project configuration |
| `mobile/components/ui/index.ts` | 34 | Implementation or project configuration |
| `mobile/constants/AnimationTokens.ts` | 157 | Implementation or project configuration |
| `mobile/constants/Assets.tsx` | 653 | Implementation or project configuration |
| `mobile/constants/DesignTokens.ts` | 166 | Implementation or project configuration |
| `mobile/constants/MealLabels.ts` | 20 | Implementation or project configuration |
| `mobile/constants/Theme.ts` | 40 | Implementation or project configuration |
| `mobile/data/ingredientsDatabase.ts` | 896 | Implementation or project configuration |
| `mobile/data/mockRecipes.ts` | 640 | Implementation or project configuration |
| `mobile/data/nutritionData.ts` | 43 | Implementation or project configuration |
| `mobile/eslint.config.js` | 19 | Implementation or project configuration |
| `mobile/hooks/useActivityQuery.ts` | 66 | Implementation or project configuration |
| `mobile/hooks/useCaloriesQuery.ts` | 26 | Implementation or project configuration |
| `mobile/hooks/useMealsQuery.ts` | 54 | Implementation or project configuration |
| `mobile/hooks/useNutritionPlan.ts` | 21 | Implementation or project configuration |
| `mobile/hooks/useRecipesQuery.ts` | 72 | Implementation or project configuration |
| `mobile/hooks/useStepTracking.ts` | 151 | Implementation or project configuration |
| `mobile/lib/__tests__/accountSession.test.ts` | 186 | Test suite |
| `mobile/lib/__tests__/activityDomain.test.ts` | 57 | Test suite |
| `mobile/lib/__tests__/activityStorage.test.ts` | 64 | Test suite |
| `mobile/lib/__tests__/analyticsDomain.test.ts` | 97 | Test suite |
| `mobile/lib/__tests__/analyticsMidnightAndDietary.test.ts` | 227 | Test suite |
| `mobile/lib/__tests__/auditRegressions.test.ts` | 297 | Test suite |
| `mobile/lib/__tests__/authAndSyncResilience.test.ts` | 543 | Test suite |
| `mobile/lib/__tests__/chatHistory.test.ts` | 154 | Test suite |
| `mobile/lib/__tests__/journalReset.test.ts` | 44 | Test suite |
| `mobile/lib/__tests__/mealPlannerDomain.test.ts` | 48 | Test suite |
| `mobile/lib/__tests__/nutrition.test.ts` | 235 | Test suite |
| `mobile/lib/__tests__/remindersUxAndBackup.test.ts` | 375 | Test suite |
| `mobile/lib/__tests__/securityAndSilentSync.test.ts` | 952 | Test suite |
| `mobile/lib/__tests__/stepSensor.test.ts` | 107 | Test suite |
| `mobile/lib/__tests__/subscriptionDomain.test.ts` | 102 | Test suite |
| `mobile/lib/__tests__/uiMinimalismAndSyncRemoval.test.ts` | 329 | Test suite |
| `mobile/lib/accountBackup.ts` | 544 | Implementation or project configuration |
| `mobile/lib/accountLifecycle.ts` | 56 | Implementation or project configuration |
| `mobile/lib/accountScope.ts` | 18 | Implementation or project configuration |
| `mobile/lib/activityDomain.ts` | 47 | Implementation or project configuration |
| `mobile/lib/adaptiveReminderDomain.ts` | 157 | Implementation or project configuration |
| `mobile/lib/analyticsDomain.ts` | 173 | Implementation or project configuration |
| `mobile/lib/api/activityApi.ts` | 275 | Implementation or project configuration |
| `mobile/lib/api/analyticsApi.ts` | 504 | Implementation or project configuration |
| `mobile/lib/api/config.ts` | 127 | Implementation or project configuration |
| `mobile/lib/api/mealPlannerApi.ts` | 550 | Implementation or project configuration |
| `mobile/lib/api/mealsApi.ts` | 104 | Implementation or project configuration |
| `mobile/lib/api/recipesApi.ts` | 62 | Implementation or project configuration |
| `mobile/lib/api/subscriptionApi.ts` | 244 | Implementation or project configuration |
| `mobile/lib/api/transport.ts` | 13 | Implementation or project configuration |
| `mobile/lib/authToken.ts` | 77 | Implementation or project configuration |
| `mobile/lib/backgroundSync.ts` | 95 | Implementation or project configuration |
| `mobile/lib/chatHistory.ts` | 386 | Implementation or project configuration |
| `mobile/lib/confirm.ts` | 36 | Implementation or project configuration |
| `mobile/lib/googleAuth.ts` | 319 | Implementation or project configuration |
| `mobile/lib/imagePicker.ts` | 179 | Implementation or project configuration |
| `mobile/lib/journalReset.ts` | 17 | Implementation or project configuration |
| `mobile/lib/journalStorage.ts` | 328 | Implementation or project configuration |
| `mobile/lib/journalSync.ts` | 784 | Implementation or project configuration |
| `mobile/lib/mealPlannerDomain.ts` | 166 | Implementation or project configuration |
| `mobile/lib/nativewindInterop.ts` | 82 | Implementation or project configuration |
| `mobile/lib/notificationScheduler.ts` | 491 | Implementation or project configuration |
| `mobile/lib/nutritionDomain.ts` | 205 | Implementation or project configuration |
| `mobile/lib/queryClient.ts` | 10 | Implementation or project configuration |
| `mobile/lib/schemas.ts` | 187 | Implementation or project configuration |
| `mobile/lib/sessionStorage.ts` | 200 | Implementation or project configuration |
| `mobile/lib/stepSensor.ts` | 49 | Implementation or project configuration |
| `mobile/lib/subscriptionDomain.ts` | 232 | Implementation or project configuration |
| `mobile/lib/tabSwipeGuard.ts` | 54 | Implementation or project configuration |
| `mobile/metro.config.js` | 99 | Implementation or project configuration |
| `mobile/nativewind-env.d.ts` | 19 | Implementation or project configuration |
| `mobile/stores/useAnalyticsStore.ts` | 77 | Implementation or project configuration |
| `mobile/stores/useAuthStore.ts` | 686 | Implementation or project configuration |
| `mobile/stores/useCustomRecipesStore.ts` | 59 | Implementation or project configuration |
| `mobile/stores/useFavoritesStore.ts` | 506 | Implementation or project configuration |
| `mobile/stores/useJournalStore.ts` | 695 | Implementation or project configuration |
| `mobile/stores/useMealPlannerStore.ts` | 266 | Implementation or project configuration |
| `mobile/stores/useOnboardingStore.ts` | 330 | Implementation or project configuration |
| `mobile/stores/usePreferencesStore.ts` | 41 | Implementation or project configuration |
| `mobile/stores/useReminderStore.ts` | 503 | Implementation or project configuration |
| `mobile/stores/useStepTrackerStore.ts` | 25 | Implementation or project configuration |
| `mobile/stores/useSubscriptionStore.ts` | 255 | Implementation or project configuration |
| `mobile/stores/useUIStore.ts` | 17 | Implementation or project configuration |
| `mobile/styles/global.css` | 72 | Implementation or project configuration |
| `mobile/tailwind.config.js` | 85 | Implementation or project configuration |
| `mobile/types/navigation.ts` | 10 | Implementation or project configuration |
| `shared/index.d.ts` | 95 | Implementation or project configuration |
| `shared/index.js` | 595 | Implementation or project configuration |
