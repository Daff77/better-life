# 🌱 Better Life — Nutrition & Healthy Living Ecosystem

[![CI / Production Readiness Checks](https://github.com/Daff77/better-life/actions/workflows/ci.yml/badge.svg)](https://github.com/Daff77/better-life/actions/workflows/ci.yml)
[![Node.js](https://img.shields.io/badge/Node.js-v22-green.svg)](https://nodejs.org/)
[![React Native](https://img.shields.io/badge/React%20Native-0.88-blue.svg)](https://reactnative.dev/)
[![Expo](https://img.shields.io/badge/Expo%20SDK-58-black.svg)](https://expo.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x%20%2F%20Strict-blue.svg)](https://www.typescriptlang.org/)
[![CI](https://github.com/Daff77/better-life/actions/workflows/ci.yml/badge.svg)](https://github.com/Daff77/better-life/actions/workflows/ci.yml)
[![Design System](https://img.shields.io/badge/Design%20System-Impeccable%20Craft-emerald.svg)](DESIGN.md)

> **Better Life** is a nutrition and daily calorie management app built with **React Native (Expo SDK 58 / RN 0.88)**, **Express**, **TypeScript (Strict)**, and **PostgreSQL with Drizzle ORM**. It features calorie estimates based on Mifflin-St Jeor, budget-aware local meal planning, tactile spring animations, security-hardened authentication, and a calm Vialo-inspired design system architecture.

---

## 📌 Table of Contents
- [Project Overview](#-project-overview)
- [Problem Statement & Target Users](#-problem-statement--target-users)
- [Architecture & Data Flow](#-architecture--data-flow)
- [Key Features & Verification Status](#-key-features--verification-status)
- [Design System & AI Craft Integration](#-design-system--ai-craft-integration)
- [Technology Stack](#-technology-stack)
- [Repository Structure](#-repository-structure)
- [Prerequisites & System Requirements](#-prerequisites--system-requirements)
- [Installation & Quick Start](#-installation--quick-start)
- [Environment Configuration](#-environment-configuration)
- [Database Migrations](#-database-migrations)
- [Automated Testing & Type Safety](#-automated-testing--type-safety)
- [API Reference](#-api-reference)
- [Production Deployment Guidelines](#-production-deployment-guidelines)
- [Audit & Compliance Report](#-audit--compliance-report)
- [License](#-license)

---

## 📖 Project Overview

**Better Life** helps users log meals, estimate nutrition targets, and plan meals around a budget. Unlike typical calorie trackers that force static estimates or western grocery budgets, Better Life:
1. **Personalizes Metablism:** Automatically derives Basal Metabolic Rate (BMR) and Total Daily Energy Expenditure (TDEE) using the Mifflin-St Jeor formula with goals for fat loss, maintenance, or muscle hypertrophy.
2. **Respects Local Economics:** Offers tailored meal planning categorized by realistic local budget tiers (e.g. Under Rp 20,000 / Under Rp 35,000 per meal).
3. **Enforces Design Craft:** Adheres to a strict design system ([`DESIGN.md`](DESIGN.md)) with Apple-grade tactile spring feedback, tabular numeral formatting, and zero AI-slop visual standards.

---

## 🎯 Problem Statement & Target Users

### The Problem
- **Generic Calorie Targets:** Static calorie prescriptions fail to account for individual bio-metrics, activity frequency, and healthy nutritional minimums (e.g. 1,200 kcal floor for females, 1,500 kcal for males).
- **Unrealistic Grocery Recommendations:** Suggesting obscure ingredients alienates everyday users, university students, and busy workers living in Southeast Asia.
- **Data Inconsistencies:** Serving confusion (per-100g vs per-portion) leads to inaccurate logging and metric drift.

### Target Users
- **Everyday Wellness Seekers & Students:** Seeking affordable, nutrient-dense Indonesian and international meals within accessible daily budgets.
- **Fitness Enthusiasts:** Demanding macro-nutrient control (Protein, Carbohydrates, Healthy Fats, Dietary Fiber) with zero-friction logging.
- **Mindful Habit Trackers:** Looking for calm, distraction-free visual progress without sensory overload or manipulative dark patterns.

---

## 🏗 Architecture & Data Flow

```mermaid
graph TD
    subgraph Client["Mobile & Web Client (React Native 0.88 / Expo SDK 58)"]
        UI["UI Screens & Components (NativeWind / Reanimated)"]
        ZStore["Zustand Client Stores (useJournalStore, useAuthStore, useOnboardingStore)"]
        TQ["TanStack Query v5 (Server State Caching & Optimistic Updates)"]
        SecStore["Expo SecureStore (JWT Token & Session Storage)"]
        DomLogic["Nutrition Domain Engine (Mifflin-St Jeor / Per-100g / Scaling)"]
    end

    subgraph Backend["REST API Service (Node.js / Express / TypeScript 5)"]
        SecMiddle["Security Middleware (Helmet, CORS, Express Rate Limit)"]
        AuthMiddle["Auth Middleware (JWT Bearer Verification & Expiration)"]
        ZodVal["Zod Schema Validation (Strict Input Normalization)"]
        Routes["API Controllers (Auth, Profile, Meals, Recipes, Activity, Analytics)"]
        Drizzle["Drizzle ORM / Persistence Layer"]
    end

    subgraph Database["PostgreSQL 14+"]
        DB[(Users, Profiles, Meals, Activities, Recipes, Meal Plans)]
    end

    UI --> ZStore
    UI --> DomLogic
    ZStore --> SecStore
    UI --> TQ
    TQ -->|Bearer Token HTTP Request| SecMiddle
    SecMiddle --> AuthMiddle
    AuthMiddle --> ZodVal
    ZodVal --> Routes
    Routes --> Drizzle
    Drizzle --> DB
```

---

## ✨ Key Features & Verification Status

| Feature | Description | Implementation Status | Verification |
| :--- | :--- | :---: | :--- |
| **Mifflin-St Jeor Engine** | Calculates BMR, TDEE, goal-adjusted calorie targets, and macro splits. | **Implemented** | Nutrition domain tests |
| **Macronutrient Tracking** | Tracks Protein, Carbs, Fat, and Fiber proportionately with serving scale. | **Implemented** | Verified in store and UI |
| **Budget-Aware Meal Planning** | Filter recipes by slot and local price tiers (Under Rp 20k, Under Rp 35k). | **Implemented** | Recipe catalog price estimates |
| **JWT Authentication** | Bcrypt password hashing (10 rounds), signed sessions, and server-side revocation. | **Implemented** | Authentication integration tests |
| **IDOR Protected Meals API** | Meal deletion strictly verifies ownership against the authenticated JWT userId. | **Implemented** | Meal isolation integration tests |
| **Step & Activity Tracking** | Logs daily steps with estimated kcal burn (~0.04 kcal/step) and duration. | **Implemented** | Activity integration tests |
| **Advanced Nutrition Analytics** | Multi-range (7d, 30d, custom up to 731 days) calorie trends, spending metrics, and report generation. | **Implemented** | Analytics integration tests |
| **Premium Membership System** | Plan tier entitlements, active/canceled lifecycle states, and gating security. | **Implemented** | Subscription integration tests |
| **CI Verification** | GitHub Actions workflow for build, typecheck, tests and mobile lint. | **Implemented** | `.github/workflows/ci.yml` |

---

## 🎨 Design System & AI Craft Integration

Better Life follows a Scandinavian organic health aesthetic documented in [`DESIGN.md`](DESIGN.md):
- **Brand Colors:** Primary Emerald (`#0e7a52`), Deep Pine (`#0a6544`), Sage Mist (`#e0ede6`), Canvas Base (`#edf1ee`), Warm Card (`#fbfdfc`), Ink Block (`#141c18`), Amber Block (`#f3b23c`).
- **Typography:** `Urbanist` font family (`Regular` to `ExtraBold`) with strictly enforced `fontVariant: ["tabular-nums"]` on all calories, timers, macro grams, and currency amounts to eliminate layout jitter.
- **Physics & Motion:** Critically damped spring curves (`damping: 22, stiffness: 300`) on touch down (`scale: 0.96`), following Apple Fluid Motion and Emil Kowalski design engineering principles.
- **Impeccable Skill Integration:** Integrated [`pbakaus/impeccable`](https://github.com/pbakaus/impeccable) (`.agents/skills/impeccable`) with cross-platform compiled Rust engine and 28 specialized reference playbooks (`shape`, `critique`, `audit`, `polish`, `craft-floor`).
- **Antislop Rules (R-01 to R-38):**
  - No decorative emojis in UI buttons, badges, or headers.
  - Zero em dashes (`—`) in user-facing copy.
  - Accessible touch targets of $\ge 44 \times 44\text{ px}$.
  - Strict concentric radius geometry ($\text{Radius}_{\text{outer}} = \text{Radius}_{\text{inner}} + \text{Padding}$).

---

## 🛠 Technology Stack

### Mobile Client (`/mobile`)
- **Runtime & Framework:** [React Native](https://reactnative.dev/) 0.88 + [Expo SDK 58](https://expo.dev/)
- **Navigation:** [Expo Router](https://docs.expo.dev/router/introduction/) (File-based routing)
- **Styling:** [NativeWind v4](https://www.nativewind.dev/) (Tailwind CSS engine)
- **State Management:** [Zustand v5](https://github.com/pmndrs/zustand)
- **Server Caching:** [TanStack Query v5](https://tanstack.com/query/latest)
- **Gestures & Animations:** React Native Reanimated v4 + React Native Gesture Handler
- **Storage:** Expo SecureStore for encrypted credentials and auth tokens

### Backend Service (`/backend`)
- **Runtime:** [Node.js](https://nodejs.org/) 22.13+ / TypeScript 5.x
- **Server Framework:** [Express.js](https://expressjs.com/)
- **Security:** Helmet, Express Rate Limit, Bcrypt.js, JsonWebToken
- **Database & ORM:** PostgreSQL 14+ with [Drizzle ORM](https://orm.drizzle.team/)
- **Validation:** [Zod](https://zod.dev/)
- **Testing:** Node.js Native Test Runner (`node:test` + `node:assert/strict`) via `tsx`

---

## 📁 Repository Structure

```text
better-life/
├── .github/
│   └── workflows/ci.yml      # Continuous Integration pipeline
├── docs/
│   ├── audits/               # Historical audit and verification reports
│   └── reports/              # Project and coursework reports
├── assets/                   # Project branded icons and splash assets
├── backend/                  # REST API Express TypeScript service
│   ├── src/
│   │   ├── __tests__/        # Backend integration tests
│   │   ├── config/           # Environment variable schema validation
│   │   ├── db/               # Drizzle schemas and database client
│   │   ├── middleware/       # Auth (JWT verification) & Centralized error handler
│   │   ├── routes/           # REST endpoints (auth, meals, profile, activity, recipes, etc.)
│   │   ├── schemas/          # Zod validation schemas
│   │   ├── services/         # State store and business logic
│   │   └── index.ts          # Server entry point
│   ├── .env.example          # Backend environment template
│   └── package.json
├── mobile/                   # React Native Expo application (SDK 58)
│   ├── app/                  # File-based routes (Expo Router)
│   │   ├── (auth)/           # Authentication screens (Login, Register)
│   │   ├── (onboarding)/     # Mifflin-St Jeor onboarding survey
│   │   └── (app)/            # Authenticated application tabs and modals
│   ├── components/ui/        # Reusable design system components
│   ├── lib/
│   │   ├── __tests__/        # Mobile domain unit tests
│   │   ├── nutritionDomain.ts# Mifflin-St Jeor & macro calculation engine
│   │   ├── schemas.ts        # Client/Server Zod schemas
│   │   └── sessionStorage.ts # SecureStore credential management
│   ├── stores/               # Zustand state stores
│   ├── .env.example          # Mobile environment template
│   └── package.json
├── shared/                   # Domain code shared by mobile and backend
├── prototypes/
│   ├── better-life-design.html # Standalone design showcase
│   ├── legacy-web/           # Archived web screens, images, and fonts
│   └── reference/            # Archived design reference
├── DEPLOYMENT.md              # Backend deployment guide
├── DESIGN.md                  # Design system and motion guidelines
├── PRODUCT.md                 # Product definition
├── package.json              # Monorepo root workspace orchestration
└── README.md                 # Documentation
```

---

## ⚙️ Prerequisites & System Requirements

- **Node.js:** 22.13+ on the CI Node 22 line ([Download Node.js](https://nodejs.org/))
- **npm:** v10.x+
- **PostgreSQL:** v14+ (Local service or cloud-hosted via Neon/Supabase)
- **Expo Go:** Installed on your physical device (iOS / Android) or Android Studio / iOS Simulator.

---

## 🚀 Installation & Quick Start

### 1. Clone Repository
```bash
git clone https://github.com/Daff77/better-life.git
cd better-life
```

### 2. Install Dependencies
```bash
# Install root workspace tooling
npm install

# Install backend dependencies
npm install --prefix backend

# Install mobile dependencies
npm install --prefix mobile
```

### 3. Start Development Servers
```bash
# Concurrently start backend API (port 4000) and Expo dev server (port 8081)
npm run dev

# Or run separately:
npm run dev:backend       # Backend API
npm run dev:mobile        # Mobile Expo Go / Metro
npm run dev:mobile:web    # Mobile Web in browser
```

---

## 🔑 Environment Configuration

### Backend (`backend/.env`)
Create `backend/.env` from `backend/.env.example`:
```env
PORT=4000
NODE_ENV=development
# Embedded persistent PostgreSQL 16 (PGlite) on disk — or set postgresql://user:pass@host:5432/db for external PostgreSQL
DATABASE_URL=pglite://./data/postgres
JWT_SECRET=your_super_secret_jwt_key_at_least_32_characters_long
CORS_ORIGIN=http://localhost:8081,http://localhost:8082,http://localhost:8085,http://localhost:3000

# Optional Verified Stripe Payment Integration (required for live Premium checkout)
# STRIPE_SECRET_KEY=sk_live_...
# STRIPE_WEBHOOK_SECRET=whsec_...
# STRIPE_PRICE_MONTHLY=price_...
# STRIPE_PRICE_ANNUAL=price_...
# ENABLE_PAYMENT_SANDBOX=false
```

For email/password registration, set `RESEND_API_KEY` and `EMAIL_VERIFICATION_FROM` on the backend. Use a sender on a verified Resend domain. Existing users can sign back in after migration. Linking an existing password account to Google requires its Better Life password.

Serve Expo Web over HTTPS with the API on the same site and add the web origin to `CORS_ORIGIN`. Web sessions use an HttpOnly cookie. Android and iOS use SecureStore. Deploy the updated API and app together because existing tokens must be replaced by signing in again.

> **Production Security Rules (`NODE_ENV=production`):** The server refuses to start if `JWT_SECRET` uses a default placeholder or is shorter than 32 characters, or if `CORS_ORIGIN` contains `*` or is empty.

### Mobile (`mobile/.env`)
Create `mobile/.env` from `mobile/.env.example`:
```env
EXPO_PUBLIC_GOOGLE_CLIENT_ID=your-google-oauth-client-id.apps.googleusercontent.com
EXPO_PUBLIC_API_URL=http://localhost:4000
```

> **Testing on Physical Devices:** Replace `http://localhost:4000` with your machine's local LAN IP (e.g., `http://192.168.1.15:4000`) so your smartphone reaches the backend over local Wi-Fi.

---

## 🗄 Database Migrations

Safe, non-destructive SQL migrations (`backend/src/db/migrations/0000_base_schema.sql` through `0004_persistence_complete.sql`) are tracked in `_schema_migrations` so existing user data is never dropped or overwritten:
```bash
# Run safe SQL migrations & reference recipe seed from workspace root
npm run db:migrate

# Or directly inside backend/
npm run db:migrate --prefix backend
```
Migrations also run automatically on backend server startup before accepting HTTP requests.

---

## 🧪 Automated Testing & Type Safety

The test suite runs using Node's native test runner without peer-dependency friction:

```bash
# Run all tests (68 backend + 46 mobile = 114 tests total)
npm test

# Run backend API integration tests only
npm run test:backend

# Run mobile domain & store unit tests only
npm run test:mobile

# Perform full monorepo TypeScript typecheck (0 errors)
npm run typecheck

# Run mobile ESLint static analysis
npm run lint --prefix mobile
```

### Test Suite Highlights
- **Nutrition Calculations (`mobile/lib/__tests__/nutrition.test.ts`):** Validates Mifflin-St Jeor formulas, goal offsets, safe minimum floors, fractional serving scalings, per-100g calculations, and daily aggregations.
- **Analytics & Trends (`backend/src/__tests__/analytics.test.ts`):** Validates multi-day windows, macro breakdowns, average daily calculations, and honest reporting on empty logs.
- **Auth & IDOR Security (`backend/src/__tests__/`):** Validates registration, bcrypt hashing, JWT verification, and strict ownership checks preventing IDOR attacks.
- **Entitlements & Plans (`backend/src/__tests__/mealPlans.test.ts` & `subscriptions.test.ts`):** Validates feature gating, allergen filtering, and subscription lifecycle state management.

---

## 🔌 API Reference

All backend endpoints are prefixed with `/api`. Protected routes require an `Authorization: Bearer <token>` header.

### Authentication
- `POST /api/auth/register` — Create account with `{ name, email, phone?, password }`.
- `POST /api/auth/login` — Login with `{ email, password }`.
- `POST /api/auth/google` — Verify Google ID token signature, audience, and expiry.
- `GET /api/auth/me` — *(Protected)* Fetch authenticated user profile and onboarding status.

### Meals & Nutrition Journal
- `GET /api/meals` — *(Protected)* Retrieve logged meals (optional `?dateKey=YYYY-MM-DD`).
- `POST /api/meals` — *(Protected)* Idempotent meal upsert with Last-Write-Wins conflict handling.
- `PUT /api/meals/:id` — *(Protected)* Update an entry owned by the authenticated user.
- `DELETE /api/meals/:id` — *(Protected)* Delete an entry owned by the authenticated user.
- `POST /api/meals/reset` — *(Protected)* Clear meals logged for a specific `dateKey`.
- `POST /api/meals/reset-all` — *(Protected)* Permanently clear all logged meals owned by the authenticated user.

### Profile, Reminders, Favorites & Backup
- `GET /api/profile/me` — *(Protected)* Retrieve user details and personalization metrics.
- `PUT /api/profile/personalization` — *(Protected)* Update biometric & dietary targets.
- `GET / PUT /api/profile/reminders` — *(Protected)* Read/update per-account reminder schedules.
- `GET / POST / DELETE /api/profile/favorites` — *(Protected)* Manage favorite food items.
- `GET /api/profile/backup` & `POST /api/profile/restore` — *(Protected)* Export/restore validated account backup JSON with strict user isolation.

### Recipes & Suggestions
- `GET /api/recipes` — Fetch culinary catalog recipes (unlocks Premium chef steps when Bearer token has active Premium entitlement).
- `GET /api/recipes/:id` — Fetch full recipe details, ingredients list, and instructions.

### Analytics, Meal Plans & Subscriptions
- `GET /api/analytics/weekly-summary` — *(Protected)* Real 7-day nutrition and activity summary.
- `GET /api/analytics/advanced` — *(Protected, Premium)* Fetch 7d/30d/custom calorie, macro, and spending trends.
- `GET /api/analytics/reports` & `GET /api/analytics/export` — *(Protected, Premium)* Generate reports and sanitized CSV/JSON exports.
- `GET /api/meal-plans/preview` & `POST /api/meal-plans/generate` — Sample preview & Premium 7-day allergen-safe meal plan engine.
- `GET /api/subscription/plans`, `GET /api/subscription/status`, `POST /api/subscription/checkout`, `POST /api/subscription/verify`, `POST /api/subscription/webhook` — Membership & verified payment lifecycle.

### Activity & Steps
- `GET /api/activity` — *(Protected)* Fetch daily steps, hydration glasses, and calorie expenditure.
- `PUT /api/activity`, `POST /api/activity/steps`, `POST /api/activity/water` — *(Protected)* Sync daily steps and water intake.

---

## 🚢 Production Deployment Guidelines

### Backend Deployment (Docker / VPS / PaaS)
```bash
# Build TypeScript to production dist
npm run build:backend

# Run in production
NODE_ENV=production node backend/dist/index.js
```

### Mobile Web & Native Builds
```bash
# Export static web bundle to mobile/dist/
npm run build:mobile

# Native Android / iOS builds using Expo EAS
npx eas-cli build -p android --profile production
npx eas-cli build -p ios --profile production
```

---

## 📋 Audit & Compliance Report

A previous production audit is available in the [project report](docs/reports/REPORT.md), covering:
- Zero TypeScript compiler diagnostics (`tsc --noEmit`).
- Run the current suites to verify the checked-out revision. Historical counts are recorded in docs/audit/.
- Sanitized input validation through Zod schemas.
- Complete adherence to Antislop rules and Impeccable UI standards.

---

## 📄 License

The root package manifest lists ISC. The mobile directory retains the [Expo template license](mobile/LICENSE).

## Asisten AI

Buka Asisten AI dari bagian perencanaan dashboard. Chat nutrisi dan foto kamera/galeri tersedia; hasil foto dapat dikoreksi sebelum ditambahkan ke jurnal hari ini. Kalori dan makro mengikuti jumlah porsi serta antrean sinkronisasi jurnal existing.

Atur `OPENAI_API_KEY` dan opsional `OPENAI_MODEL=gpt-4.1-mini` di `backend/.env`, lalu restart backend. Jangan menaruh key di variabel EXPO_PUBLIC_. Tanpa key, UI menampilkan pesan konfigurasi, tanpa hasil palsu.

Endpoint terautentikasi: POST /api/assistant/chat dan POST /api/assistant/photo, dibatasi 10 permintaan/menit per akun. Foto JPEG/PNG/WebP maksimal sekitar 4 MB. Pesan/foto dikirim ke OpenAI saat pengguna menjalankan aksi, tanpa otomatis mengirim profil kesehatan. Riwayat chat disimpan di akun dan dapat dihapus melalui menu riwayat. Apple atau Android dapat menyimpan cache perangkat. Foto dan keterangan permintaan foto tidak ditambahkan ke riwayat chat. Chat memberi informasi umum; estimasi foto tidak memastikan keamanan alergi.

Referensi integrasi: https://developers.openai.com/api/reference/resources/chat

Di lingkungan pengembangan, provider pengganti yang kompatibel dapat digunakan melalui `AI_BASE_URL`, `AI_API_KEY`, dan `AI_MODEL` di backend/.env. `AI_VISION_MODEL` dapat diisi dengan model penerima gambar yang berbeda. Produksi menggunakan endpoint OpenAI. Sebelum peluncuran, konfirmasi kebijakan retensi chat, dan foto sesuai kontrak dan pengaturan API yang digunakan.

Chat Asisten AI menggunakan gelembung pesan dan composer di bawah. Riwayat percakapan disimpan per akun pada perangkat melalui penyimpanan existing, dengan chat baru, buka ulang, hapus, serta kirim ulang pesan yang belum mendapat jawaban. Riwayat belum disinkronkan antarperangkat; data lokal hilang jika penyimpanan aplikasi dihapus. Pesan pengguna disimpan sebelum request AI.

Riwayat Asisten AI kini disimpan di tabel assistant_chats (migrasi 0005), diakses melalui GET /api/assistant/history, PUT/DELETE /api/assistant/history/:id dengan autentikasi dan isolasi akun. Saat membuka halaman, riwayat dimuat dari server; riwayat lokal lama dimigrasikan sekali. Cache lokal digunakan ketika server tidak terjangkau. Perubahan chat membutuhkan koneksi server agar sinkronisasi terkonfirmasi.
