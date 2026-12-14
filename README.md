# 🌱 Better Life — Nutrition & Healthy Living Ecosystem

[![CI / Production Readiness Checks](https://github.com/Daff77/better-life/actions/workflows/ci.yml/badge.svg)](https://github.com/Daff77/better-life/actions/workflows/ci.yml)
[![Node.js](https://img.shields.io/badge/Node.js-v22-0e7a52.svg)](https://nodejs.org/)
[![React Native](https://img.shields.io/badge/React%20Native-0.88-blue.svg)](https://reactnative.dev/)
[![Expo](https://img.shields.io/badge/Expo%20SDK-58-black.svg)](https://expo.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x%20Strict-3178c6.svg)](https://www.typescriptlang.org/)
[![Design System](https://img.shields.io/badge/Design%20System-Impeccable%20Craft-0e7a52.svg)](DESIGN.md)

**Better Life** adalah aplikasi pelacak nutrisi, kalori harian, hidrasi, langkah aktivitas, dan perencanaan menu sehat berbasis **React Native (Expo SDK 58 / Web & Mobile)**, **Express + TypeScript**, dan **PostgreSQL (Drizzle ORM)**.

Aplikasi ini dirancang agar mudah dipakai sehari-hari: perhitungan target kalori **Mifflin-St Jeor**, katalog resep & rencana makan yang menyesuaikan **anggaran pasar lokal (Rp)**, **Asisten AI nutrisi & scan foto makanan**, serta desain tenang berstandar [`DESIGN.md`](DESIGN.md).

---

## 📱 Preview UI Aplikasi

Seluruh tampilan di bawah diambil langsung dari build web **Better Life** (Expo Web) dengan tata letak mobile-first:

| Mulai & Onboarding | Masuk (Email & Google) | Beranda Harian |
| :---: | :---: | :---: |
| <img src="docs/images/preview-get-started.png" alt="Get Started" width="240" /> | <img src="docs/images/preview-login.png" alt="Login" width="240" /> | <img src="docs/images/preview-dashboard.png" alt="Dashboard Beranda" width="240" /> |
| *Pengenalan target kalori, catat cepat, & menu hemat* | *Login email/username & Google Sign-In* | *Kalori, makro, langkah, air minum, & pengingat adaptif* |

| Perencana Makan 7 Hari | Asisten AI Nutrisi & Foto | Pengingat Minum & Makan |
| :---: | :---: | :---: |
| <img src="docs/images/preview-meal-planner.png" alt="Meal Planner" width="240" /> | <img src="docs/images/preview-assistant.png" alt="Asisten AI" width="240" /> | <img src="docs/images/preview-reminders.png" alt="Pengingat" width="240" /> |
| *Jadwal makan sesuai kalori, alergi, & budget lokal* | *Konsultasi gizi & estimasi kalori foto makanan* | *Pengingat minum berkala, bangun tidur, & jam makan* |

---

## 📌 Daftar Isi
- [Preview UI Aplikasi](#-preview-ui-aplikasi)
- [Fitur Lengkap Better Life](#-fitur-lengkap-better-life)
- [Mengapa Better Life?](#-mengapa-better-life)
- [Arsitektur & Alur Data](#-arsitektur--alur-data)
- [Design System & Craft](#-design-system--craft)
- [Tech Stack](#-tech-stack)
- [Struktur Repositori](#-struktur-repositori)
- [Instalasi & Menjalankan Lokal](#-instalasi--menjalankan-lokal)
- [Konfigurasi Environment](#-konfigurasi-environment)
- [Migrasi Database](#-migrasi-database)
- [Pengujian Otomatis & Type Safety](#-pengujian-otomatis--type-safety)
- [Referensi API](#-referensi-api)
- [Deployment & Audit](#-deployment--audit)
- [Lisensi](#-lisensi)

---

## ✨ Fitur Lengkap Better Life

### 1. Personalisasi Kalori & Makro (Mifflin-St Jeor)
- **Survei Onboarding Biometrik:** Menghitung **BMR** dan **TDEE** berdasarkan usia (tanggal lahir akurat), jenis kelamin, tinggi badan, berat badan saat ini, serta target tujuan (*Turunkan BB*, *Jaga Keseimbangan*, atau *Naikkan Massa Otot*).
- **Batas Aman Klinis:** Menjaga target minimal kalori aman (**1.200 kcal** untuk wanita, **1.500 kcal** untuk pria) dengan pembagian target harian **Protein**, **Karbohidrat**, dan **Lemak** otomatis.

### 2. Jurnal Makanan & Pelacakan Harian
- **Pencatatan 4 Waktu Makan:** Sarapan, Makan Siang, Makan Malam, dan Camilan.
- **Skala Porsi Fleksibel:** Mendukung porsi desimal (mis. `0,5x`, `1,25x`) serta konversi gram per-100g.
- **Menu Favorit & Catat Ulang:** Simpan menu favorit per akun, cari menu cepat, dan ulangi catatan terakhir dalam satu ketukan.
- **Sinkronisasi Aman Lintas Sesi:** Pembaruan jurnal memakai resolusi konflik `updatedAt` (Last-Write-Wins), pembersihan antrean hapus lintas sesi, serta pemulihan data yang konsisten.

### 3. Langkah, Aktivitas & Hidrasi
- **Pelacakan Langkah & Kalori Terbakar:** Mendukung sensor langkah perangkat (Android/iOS) maupun koreksi manual dengan penghitungan estimasi pembakaran kalori (`~0,04 kcal/langkah`) tanpa penjumlahan ganda.
- **Pelacakan Air Minum:** Pencatatan per gelas (`250 ml`) dengan endpoint delta atomik (`POST /api/activity/water`) yang aman terhadap penulisan paralel antar-sesi.

### 4. Katalog Resep & Perencana Makan 7 Hari
- **Katalog Resep Lokal & Internasional:** Lengkap dengan rincian kalori, makro, bahan, estimasi harga (Rp), waktu masak, dan instruksi langkah memasak (langkah chef eksklusif untuk akun Premium).
- **Perencana Makan 7 Hari (Premium):** Menyusun jadwal makan mingguan secara otomatis sesuai target kalori, preferensi diet (*Omnivore, Vegetarian, Vegan, Halal*, dll.), pengecualian alergen, serta batas anggaran harian.

### 5. Asisten AI Nutrisi & Scan Foto Makanan
- **Chat Nutrisi Real-Time:** Tanya jawab singkat seputar gizi, ide sarapan tinggi protein, dan pilihan menu hemat (`POST /api/assistant/chat`).
- **Estimasi Kalori dari Foto (Premium):** Unggah atau ambil foto makanan (JPEG, PNG, atau WebP hingga **4,5 MB**) untuk mendapatkan estimasi judul, porsi, rentang kalori, dan makro yang bisa dikoreksi sebelum masuk ke jurnal hari ini (`POST /api/assistant/photo`).
- **Privasi & Riwayat Server:** Riwayat percakapan disimpan terisolasi per akun di PostgreSQL (`assistant_chats`) dengan opsi buat chat baru, muat ulang, dan hapus permanen. Foto makanan tidak disimpan ke riwayat chat.

### 6. Analitik Nutrisi & Tren Kesehatan
- **Ringkasan Mingguan (7 Hari):** Rata-rata kalori, makro, total langkah, konsumsi air, dan rentetan hari tercatat secara langsung di Beranda & Analitik.
- **Analitik Lanjut & Ekspor (Premium):** Tren kalori, distribusi makro, pemantauan berat badan, metrik pengeluaran makan, jendela analitik multi-rentang (**7 hari, 30 hari, hingga custom 731 hari**), dan ekspor laporan JSON/CSV tersanitasi.

### 7. Pengingat Pintar & Adaptif
- **Jadwal Terstruktur:** Pengingat minum berkala (tiap 1, 2, atau 3 jam), bangun tidur, serta pengingat jam sarapan, makan siang, dan makan malam.
- **Pengingat Adaptif:** Kartu pengingat kontekstual di Beranda ketika asupan harian belum tercatat.

### 8. Keamanan Akun, Backup & Keanggotaan
- **Autentikasi Modern:** Login email/username + kata sandi (`bcrypt`, batas aman panjang byte UTF-8), **Google Sign-In** (web same-tab redirect & Android native), dan verifikasi email 12 karakter via **Resend**.
- **Sesi Terproteksi:** Sesi web memakai cookie **`HttpOnly; Secure; SameSite=Lax`** dengan pencabutan sesi di server; native mobile memakai **Expo SecureStore** terpecah (*chunked*).
- **Backup & Restore JSON v1:** Ekspor dan impor cadangan data akun bertahap (*chunked batch*) dengan validasi kepemilikan akun (`403 ACCOUNT_MISMATCH`), kelanjutan batch saat koneksi putus, dan perlindungan data yang lebih baru (`STG-001`).
- **Keanggotaan Premium:** Katalog paket (*Monthly*, *Annual*, *Lifetime*) dengan pengecekan hak akses (*entitlement*) sisi server dan integrasi **Stripe Checkout + Webhook** terverifikasi HMAC.

---

## 🎯 Mengapa Better Life?

| Masalah Umum Pelacak Kalori | Solusi di Better Life |
| :--- | :--- |
| Target kalori statis tanpa memperhitungkan biometrik dan batas minimum aman | Kalkulasi otomatis **Mifflin-St Jeor** dengan batas aman **1.200 / 1.500 kcal** |
| Rekomendasi bahan impor yang mahal & sulit dicari | Resep & *Meal Planner* dengan estimasi harga pasar lokal (**Rp**) |
| Pencatatan berantakan antara per-100g vs per-porsi & konflik sinkronisasi | Skala porsi konsisten, `tabular-nums`, dan sinkronisasi LWW + delta atomik |

---

## 🏗 Arsitektur & Alur Data

```mermaid
graph TD
    subgraph Client["Mobile & Web Client (React Native 0.88 / Expo SDK 58)"]
        UI["UI Screens & Components (NativeWind / Reanimated)"]
        ZStore["Zustand Stores (Auth, Journal, Onboarding, Activity, Subscription)"]
        TQ["TanStack Query v5 (Caching, Invalidation & Optimistic Updates)"]
        SecStore["SecureStore (Native) / HttpOnly Cookie (Web)"]
        DomLogic["Nutrition Domain Engine (Mifflin-St Jeor / Per-100g / Scaling)"]
    end

    subgraph Backend["REST API Service (Node.js / Express / TypeScript 5)"]
        SecMiddle["Security Middleware (Helmet, COOP/CSP, CORS, Rate Limit)"]
        AuthMiddle["Auth Middleware (JWT / Cookie Session & Revocation)"]
        ZodVal["Zod Schema Validation"]
        Routes["REST Controllers (Auth, Profile, Meals, Recipes, Activity, Analytics, AI, Billing)"]
        Drizzle["Drizzle ORM & SQL Migrations"]
    end

    subgraph External["External Integrations & Database"]
        DB[(PostgreSQL 14+ / PGlite Dev)]
        Providers["Google OAuth · Resend · OpenAI · Stripe"]
    end

    UI --> ZStore
    UI --> DomLogic
    ZStore --> SecStore
    UI --> TQ
    TQ -->|HTTPS JSON| SecMiddle
    SecMiddle --> AuthMiddle
    AuthMiddle --> ZodVal
    ZodVal --> Routes
    Routes --> Drizzle
    Routes --> Providers
    Drizzle --> DB
```

---

## 🎨 Design System & Craft

Better Life mengikuti estetika kesehatan organik yang terdokumentasi di [`DESIGN.md`](DESIGN.md):
- **Palet Warna:** Primary Emerald (`#0e7a52`), Deep Pine (`#0a6544`), Sage Mist (`#e0ede6`), Canvas Base (`#edf1ee`), Warm Card (`#fbfdfc`), Ink Block (`#141c18`), Amber Block (`#f3b23c`).
- **Tipografi:** Keluarga font `Urbanist` (`Regular` hingga `ExtraBold`) dengan `fontVariant: ["tabular-nums"]` pada seluruh angka kalori, makro, langkah, timer, dan harga Rupiah.
- **Animasi & Aksesibilitas:** Spring physics terkalibrasi (`damping: 22, stiffness: 300`), target sentuh minimal `44 x 44 px`, dan kepatuhan penuh terhadap aturan anti-slop (`zero em-dash`, bebas indikator sinkronisasi yang mengganggu).

---

## 🛠 Tech Stack

| Layer | Teknologi |
| :--- | :--- |
| **Client Web & Mobile** | React Native `0.88`, Expo SDK `58`, Expo Router, NativeWind v4, Zustand v5, TanStack Query v5, Reanimated v4 |
| **Backend API** | Node.js `22`, Express, TypeScript `5.x` (Strict), Helmet, Express Rate Limit, Zod, Bcrypt.js, JWT |
| **Database & ORM** | PostgreSQL `14+` (produksi/staging) & PGlite (lokal dev/test), Drizzle ORM, migrasi SQL bertahap |
| **Integrasi Eksternal** | Google Auth Library (OAuth2), Resend (email verifikasi), OpenAI API (chat & vision), Stripe (checkout & webhook) |
| **Testing & CI** | Node Native Test Runner (`node:test`) via `tsx`, Supertest, ESLint, GitHub Actions |

---

## 📁 Struktur Repositori

```text
better-life/
├── .github/workflows/ci.yml   # Pipeline CI (backend + mobile)
├── backend/                   # Express + TypeScript REST API
│   ├── src/
│   │   ├── __tests__/         # 96 tes integrasi & keamanan backend
│   │   ├── config/            # Validasi env & CORS/redirect allowlist
│   │   ├── db/                # Schema Drizzle, migrasi SQL & seedData
│   │   ├── middleware/        # Auth, entitlement gating & error handler
│   │   ├── repositories/      # Lapisan akses data PostgreSQL
│   │   ├── routes/            # auth, profile, meals, recipes, activity, analytics, mealPlans, assistant, subscription
│   │   ├── schemas/           # Validasi Zod
│   │   ├── services/          # Google identity, Resend email, subscription/Stripe
│   │   └── index.ts           # Entry point & static web router (SERVE_EXPO_WEB)
│   └── .env.example
├── mobile/                    # Aplikasi Expo (Web, Android, iOS)
│   ├── app/                   # File-based routes ((auth), (onboarding), (app), callback)
│   ├── components/            # Komponen UI & Asisten AI
│   ├── hooks/                 # React Query hooks (activity, weeklySummary, dll.)
│   ├── lib/                   # Domain engine, sync queue, backup, Google Auth & 62 unit tes
│   ├── stores/                # Zustand stores
│   └── .env.example
├── shared/                    # Konstanta, validasi & helper bersama mobile-backend
├── docs/
│   ├── images/                # Screenshot preview UI untuk README
│   ├── audit/                 # Laporan audit, remediasi & verifikasi staging terbaru
│   ├── audits/                # Catatan audit historis
│   └── reports/               # Laporan proyek
├── DEPLOYMENT.md              # Panduan deployment Railway & Render
├── DESIGN.md                  # Panduan desain & motion system
├── PRODUCT.md                 # Definisi produk
├── render.staging.yaml        # Blueprint Render khusus staging
└── package.json               # Skrip orkestrasi monorepo
```

---

## ⚙️ Instalasi & Menjalankan Lokal

### Prasyarat
- **Node.js** `22.13+` & **npm** `10+`
- **PostgreSQL 14+** *(opsional di lokal karena development mendukung PGlite tersemat di disk)*
- **Expo Go** atau browser modern untuk mode web

### Langkah Menjalankan
```bash
# 1. Clone repositori
git clone https://github.com/Daff77/better-life.git
cd better-life

# 2. Pasang seluruh dependensi workspace, backend, dan mobile
npm install
npm install --prefix backend
npm install --prefix mobile

# 3. Salin template environment
cp backend/.env.example backend/.env
cp mobile/.env.example mobile/.env

# 4. Jalankan backend (port 4000) dan Expo dev server (port 8081) bersamaan
npm run dev
```

Skrip terpisah:
```bash
npm run dev:backend       # Jalankan API backend saja
npm run dev:mobile        # Jalankan Metro / Expo Go
npm run dev:mobile:web    # Jalankan versi Web di browser
```

---

## 🔑 Konfigurasi Environment

### Backend ([`backend/.env.example`](backend/.env.example))
```env
PORT=4000
NODE_ENV=development
DATABASE_URL=pglite://./data/postgres
JWT_SECRET=replace_with_random_secret_at_least_32_characters_long
CORS_ORIGIN=http://localhost:8085,http://localhost:8081,http://localhost:8082,http://localhost:3000

# Verifikasi email pendaftaran (Resend)
RESEND_API_KEY=
EMAIL_VERIFICATION_FROM=

# Google OAuth Client IDs (comma-separated)
GOOGLE_CLIENT_IDS=340702974194-mqp84cjopen5b8rh4jaqt06g8o2t1c0g.apps.googleusercontent.com

# Asisten AI (khusus server, jangan pernah memakai prefix EXPO_PUBLIC_)
OPENAI_API_KEY=
OPENAI_MODEL=gpt-4.1-mini

# Stripe (opsional untuk checkout Premium)
# STRIPE_SECRET_KEY=
# STRIPE_WEBHOOK_SECRET=
# STRIPE_PRICE_MONTHLY=
# STRIPE_PRICE_ANNUAL=
# STRIPE_PRICE_LIFETIME=
# STRIPE_CHECKOUT_RETURN_URL=https://app.example.invalid/checkout-return
```

> **Aturan Keamanan Produksi (`NODE_ENV=production`):** Server menolak start jika `DATABASE_URL` bukan PostgreSQL, `JWT_SECRET` < 32 karakter/placeholder, atau `CORS_ORIGIN` kosong / berisi `*`. Endpoint AI di produksi dibatasi khusus ke `https://api.openai.com/v1`.

### Mobile ([`mobile/.env.example`](mobile/.env.example))
```env
EXPO_PUBLIC_GOOGLE_CLIENT_ID=your-google-oauth-client-id.apps.googleusercontent.com
EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID=
EXPO_PUBLIC_API_URL=http://localhost:4000
```

> Untuk pengujian via **Expo Go / perangkat fisik**, ganti `localhost` dengan IP LAN komputer Anda (mis. `http://192.168.1.15:4000`).

---

## 🗄 Migrasi Database

Migrasi SQL non-destruktif (`0000_base_schema.sql` hingga `0007_assistant_history_paging.sql`) dicatat di `_schema_migrations` dan dijalankan otomatis saat startup backend dengan *advisory lock*, atau secara manual melalui:

```bash
npm run db:migrate
```

---

## 🧪 Pengujian Otomatis & Type Safety

```bash
# Jalankan seluruh tes (96 tes backend + 62 tes mobile = 158 tes)
npm test

# Jalankan tes per paket
npm run test:backend
npm run test:mobile

# Pemeriksaan TypeScript strict seluruh monorepo
npm run typecheck

# Analisis statis ESLint pada mobile
npm run lint --prefix mobile
```

---

## 🔌 Referensi API

Seluruh rute API berada di bawah prefix `/api` (plus probe `/live` dan `/health`):

- **Auth (`/api/auth`):** `POST /email-verification`, `POST /check-email`, `POST /register`, `POST /login`, `POST /google`, `POST /logout`, `GET /me`
- **Profil & Cadangan (`/api/profile`):** `GET /me`, `PUT /personalization`, `GET|PUT /reminders`, `GET|POST|DELETE /favorites`, `GET /backup`, `POST /restore`
- **Jurnal Makanan (`/api/meals`):** `GET /`, `POST /`, `PUT /:id`, `DELETE /:id`, `POST /reset`, `POST /reset-all`
- **Aktivitas (`/api/activity`):** `GET /`, `PUT /`, `POST /steps`, `POST /water`
- **Resep & Meal Planner (`/api/recipes`, `/api/meal-plans`):** `GET /recipes`, `GET /recipes/:id`, `GET /meal-plans/preview`, `POST /meal-plans/generate`, `POST /meal-plans/save`, `GET /meal-plans/active`
- **Analitik (`/api/analytics`):** `GET /weekly-summary`, `GET /advanced`, `GET /reports`, `GET /export`
- **Asisten AI (`/api/assistant`):** `POST /chat`, `POST /photo`, `GET /history`, `POST /history`, `PUT /history/:id`, `DELETE /history/:id`
- **Langganan (`/api/subscription`):** `GET /plans`, `GET /status`, `POST /checkout`, `POST /verify`, `POST /cancel`, `POST /restore`, `POST /webhook`

---

## 🚢 Deployment & Audit

- Panduan hosting HTTPS satu origin (`SERVE_EXPO_WEB=true`) di Railway dan Render tersedia di [`DEPLOYMENT.md`](DEPLOYMENT.md).
- Laporan audit, remediasi, dan status verifikasi staging terbaru tersedia di [`docs/audit/BETTERAPA_AUDIT_AND_STAGING_REPORT.md`](docs/audit/BETTERAPA_AUDIT_AND_STAGING_REPORT.md).

---

## 📄 Lisensi

Root workspace menggunakan lisensi **ISC** (`package.json`), sedangkan direktori `mobile/` mempertahankan [lisensi template Expo](mobile/LICENSE).
