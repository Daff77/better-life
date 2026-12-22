# Better Life

[![CI / Production Readiness Checks](https://github.com/Daff77/better-life/actions/workflows/ci.yml/badge.svg)](https://github.com/Daff77/better-life/actions/workflows/ci.yml)
[![Node.js](https://img.shields.io/badge/Node.js-22-0e7a52.svg)](https://nodejs.org/)
[![React Native](https://img.shields.io/badge/React%20Native-0.88.1-blue.svg)](https://reactnative.dev/)
[![Expo](https://img.shields.io/badge/Expo%20SDK-58-black.svg)](https://expo.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.5%20API%20%7C%206.0%20Mobile-3178c6.svg)](https://www.typescriptlang.org/)
[![Design System](https://img.shields.io/badge/Design%20System-DESIGN.md-0e7a52.svg)](DESIGN.md)

**Better Life** adalah aplikasi pelacak nutrisi, kalori harian, hidrasi, langkah aktivitas, resep, dan komunitas makan sehat berbasis **React Native (Expo SDK 58 / Android, iOS, dan Web)**, **Express + TypeScript**, serta **PostgreSQL (Drizzle ORM)**.

Aplikasi ini menggabungkan estimasi target kalori **Mifflin-St Jeor** di sisi klien, katalog resep dan perencana makan 7 hari dengan estimasi harga lokal (Rp), **Asisten AI nutrisi dan estimasi foto makanan**, penyimpanan jurnal lokal terenkripsi di perangkat native, tampilan **Terang / Gelap / Sistem**, serta dukungan **Bahasa Indonesia dan Inggris**.

---

## Preview UI

Tangkapan layar di bawah ini berasal dari build **Expo Web (mode terang)** yang diambil pada **14 Desember 2026** (commit `e18f5c9`). Gambar ini **belum diambil ulang** setelah pembaruan tema Gelap/adaptif, maskot Tunas, rating dan ulasan resep, feed komunitas, serta penyederhanaan pengaturan profil pada merge PR #1 (`5073038`).

| Mulai dan Onboarding | Masuk (Email dan Google) | Beranda Harian |
| :---: | :---: | :---: |
| <img src="docs/images/preview-get-started.png" alt="Get Started" width="240" /> | <img src="docs/images/preview-login.png" alt="Login" width="240" /> | <img src="docs/images/preview-dashboard.png" alt="Dashboard Beranda" width="240" /> |
| *Pengenalan aplikasi dan alur onboarding awal* | *Login email/username dan Google Sign-In* | *Kalori, makro, langkah, air minum, dan pengingat* |

| Perencana Makan 7 Hari | Asisten AI Nutrisi dan Foto | Pengingat Minum dan Makan |
| :---: | :---: | :---: |
| <img src="docs/images/preview-meal-planner.png" alt="Meal Planner" width="240" /> | <img src="docs/images/preview-assistant.png" alt="Asisten AI" width="240" /> | <img src="docs/images/preview-reminders.png" alt="Pengingat" width="240" /> |
| *Jadwal makan sesuai kalori, alergi, dan anggaran* | *Chat gizi dan estimasi foto makanan* | *Pengingat minum berkala, bangun, dan jam makan* |

---

## Daftar Isi

- [Preview UI](#preview-ui)
- [Fitur Utama](#fitur-utama)
- [Arsitektur dan Penyimpanan Lokal](#arsitektur-dan-penyimpanan-lokal)
- [Tampilan dan Bahasa](#tampilan-dan-bahasa)
- [Tech Stack](#tech-stack)
- [Struktur Repositori](#struktur-repositori)
- [Instalasi dan Menjalankan Lokal](#instalasi-dan-menjalankan-lokal)
- [Konfigurasi Environment](#konfigurasi-environment)
- [Migrasi Database](#migrasi-database)
- [Pengujian CI dan Profiling](#pengujian-ci-dan-profiling)
- [Referensi API](#referensi-api)
- [Deployment dan Audit](#deployment-dan-audit)
- [Lisensi](#lisensi)

---

## Fitur Utama

### Personalisasi Kalori, Makro, dan Jurnal
- **Target kalori dan makro.** Aplikasi menghitung estimasi target harian menggunakan Mifflin?St Jeor berdasarkan profil dan tujuan pengguna.
- **Jurnal makanan.** Catat sarapan, makan siang, makan malam, camilan, dan minuman. Porsi dapat disesuaikan, menu dapat ditandai sebagai favorit, dan catatan memakai waktu pembaruan untuk rekonsiliasi lintas perangkat.

### Langkah, Health Connect, dan Hidrasi
- **Pelacakan langkah.** Setelah izin diberikan, langkah diperbarui otomatis. Aplikasi memakai total harian tertinggi dari nilai tersimpan dan hasil sensor untuk menghindari penghitungan ganda.
- **Dukungan Per Platform:**
  - **Android (native dev/standalone build):** sensor langkah perangkat (`expo-sensors`) dan agregasi **Health Connect** (`READ_STEPS`). Aplikasi tidak menjalankan layanan hitung langkah latar belakang setelah ditutup; langkah yang terlewat dibaca dari riwayat Health Connect saat aplikasi dibuka kembali (memerlukan sumber/aplikasi lain yang menulis ke Health Connect).
  - **iOS (native build):** membaca total **Core Motion** sejak tengah malam saat aplikasi aktif kembali.
  - **Web:** tidak membaca sensor perangkat secara langsung; menampilkan langkah yang disinkronkan dari server dan melakukan polling tiap 1 menit saat tab aktif.
- **Hidrasi.** Catat air per gelas dengan target harian. Server menerapkan penambahan atau pengurangan secara atomik. [Panduan pelacakan langkah](mobile/STEP_TRACKING.md)

### Resep, Rating, Ulasan, Substitusi, dan Timer Memasak
- **Katalog dan resep pribadi.** Jelajahi resep dengan foto, bahan, petunjuk memasak, dan estimasi harga lokal. Buat resep pribadi dan bagikan ke komunitas. Server memeriksa akses ke instruksi resep Premium.
- **Rating dan ulasan.** Setiap akun dapat memberi satu rating 1?5 bintang yang bisa diperbarui, serta menulis komentar pada resep katalog atau komunitas. Tab Makan dan Resep dapat diurutkan berdasarkan terbaru, rating tertinggi, atau populer.
- **Substitusi bahan dan foto.** Mengganti bahan memperbarui estimasi gizi per bahan dan total per porsi. Ilustrasi kategori tampil di navigasi kategori. Kartu resep dan postingan memakai foto masing-masing jika tersedia.
- **Timer memasak.** Jalankan timer resep dan timer per langkah, dengan jeda, lanjut, dan reset. Timer menghitung sisa waktu dari tenggat saat aplikasi kembali aktif. Pengguna dapat menerima notifikasi selesai jika izin perangkat tersedia.
- **Perencana makan 7 hari (Premium).** Susun menu berdasarkan target kalori, anggaran, pilihan diet, dan pengecualian alergen. Ganti menu per slot dan lihat rekomendasi hemat.

### Komunitas, Artikel, dan Moderasi
- **Artikel dan Tips Sehat:** Halaman komunitas (`mobile/app/(app)/community.tsx`) menampilkan 4 artikel edukasi kurasi dengan pencarian dan sampul editorial Tunas.
- **Postingan makanan dan resep.** Publikasikan foto makanan atau resep, cari postingan, beri rating dan komentar, atau langsung catat satu porsi ke jurnal.
- **Verifikasi dan moderasi.** Chef yang diberi akses dapat memverifikasi resep. Pengguna dapat melaporkan postingan. Moderator meninjau laporan dan dapat menyembunyikan atau memulihkan postingan melalui **Profil ? Pengaturan ? Moderasi**.

### Asisten AI, Analitik, dan Pengingat
- **Asisten AI dan estimasi foto.** Chat nutrisi menyimpan riwayat per akun. Pengguna Premium dapat mengunggah foto makanan, meninjau hasil per item, dan mengoreksinya sebelum mencatat ke jurnal. Foto tidak dimasukkan ke riwayat chat.
- **Analitik.** Lihat ringkasan tujuh hari di Beranda dan Analitik. Akun Premium dapat memilih rentang lanjutan dan mengekspor laporan CSV atau JSON.
- **Pengingat.** Atur jadwal minum, waktu bangun, dan jam makan. Notifikasi memakai ikon Tunas dan membuka layar terkait saat diketuk. Pengingat web berjalan saat tab aktif.

### Profil, Keamanan Akun, dan Privasi
- **Profil dan pengaturan.** Ubah foto profil, personalisasi target, cek BMI, serta atur preferensi pola makan, alergi, pengingat, tema, dan bahasa.
- **Autentikasi dan sesi.** Masuk dengan email dan sandi atau Google. Sesi web memakai cookie HttpOnly, sedangkan aplikasi native memakai Expo SecureStore. Server dapat mencabut sesi.
- **Cadangan dan penghapusan akun.** Ekspor atau pulihkan data dengan cadangan JSON yang diverifikasi per akun. Penghapusan akun tersedia di **Profil ? Pengaturan ? Akun dan data**, atau melalui halaman web `/hapus-akun`.
- **Keanggotaan Premium.** Paket bulanan, tahunan, dan seumur hidup menggunakan Stripe Checkout dengan pemeriksaan hak akses di server.

---

## Arsitektur dan Penyimpanan Lokal

```mermaid
graph TD
    subgraph Client["Client (React Native 0.88.1 / Expo SDK 58)"]
        UI["Screens & Components (NativeWind v4 / Reanimated 4)"]
        Theme["ThemeProvider (Terang / Gelap / Sistem + Reduced Motion)"]
        ZStore["Zustand Stores & Cooking Timer Loop"]
        TQ["TanStack Query v5"]
        LocalDB["Native: SQLCipher (expo-sqlite) · Web: localStorage"]
        SecStore["Native: SecureStore · Web: HttpOnly Cookie"]
    end

    subgraph Backend["REST API (Node.js 22 / Express / TypeScript 5.5)"]
        SecMiddle["Helmet, CSP/COOP, CORS, Rate Limit"]
        AuthMiddle["JWT + auth_sessions Revocation"]
        Routes["REST Routes & Web Account Deletion"]
        Sharp["sharp (avatar 320px · post ≤960px JPEG)"]
        Drizzle["Drizzle ORM & SQL Migrations (0000–0012)"]
    end

    subgraph External["Database & Layanan Eksternal"]
        DB[(PostgreSQL 14+ / PGlite Dev)]
        Providers["Google OAuth · Resend · AI Provider · Stripe"]
    end

    UI --> Theme
    UI --> ZStore
    UI --> TQ
    ZStore --> LocalDB
    ZStore --> SecStore
    TQ -->|HTTPS JSON| SecMiddle
    SecMiddle --> AuthMiddle
    AuthMiddle --> Routes
    Routes --> Sharp
    Routes --> Drizzle
    Routes --> Providers
    Drizzle --> DB
```

### Ringkasan Fase 1 sampai 3 (Jurnal, Penyimpanan, dan Performa)
- **Fase 1 (Startup dan aktivitas):** Memisahkan identitas akun aktivitas dan jam tanggal lokal (`mobile/lib/activityDateClock.ts`), menambahkan `ActivityMetricsGrid`, serta membatasi penulisan sensor (tiap `10 detik` atau `25 langkah`; sinkronisasi rutin tiap `20 detik`; flush saat background/stop).
- **Fase 2 (Jurnal lokal terenkripsi dan sinkronisasi):** Pada **Android/iOS**, jurnal disimpan di **`expo-sqlite` dengan SQLCipher** (`betterlife_journal_v2.db`, kunci acak 256-bit di `expo-secure-store`, `PRAGMA journal_mode = WAL`, `foreign_keys = ON`, hidrasi default `30` hari, migrasi transaksional dari SecureStore chunked lama). Pada **Web**, penyimpanan jatuh kembali ke `localStorage`/in-memory (`mobile/lib/sqlite/journalDb.web.ts`). Antrean `journal_sync_queue_v2` memakai timeout `8 detik`, backoff `1–30 detik`, dan rekonsiliasi LWW (`updatedAt`) dengan prioritas aksi lokal yang masih tertunda.
- **Fase 3 (Build rilis, virtualisasi, dan profiling):** Konfigurasi rilis Android (`minSdkVersion: 26`, R8 minify/shrink, aturan ProGuard untuk SQLCipher, Google Sign-In, Health Connect, Worklets, dan Notifications), optimasi `metro.config.js` (`inlineRequires: false` untuk menekan ukuran Hermes `.hbc`, hapus log non-error), virtualisasi `FlatList` di `meals`, `recipes`, dan `FoodPostFeed`, serta skrip profiling di `mobile/scripts/`.

---

## Tampilan dan Bahasa

- **Tema.** Pilih **Terang**, **Gelap**, atau **Sistem** di **Profil ? Pengaturan ? Tampilan**. Pilihan disimpan otomatis. Web menerapkannya sebelum render pertama. [Panduan desain](DESIGN.md) ? [Token warna](mobile/constants/Theme.ts)
- **Animasi Peluncuran dan Transisi Tema:**
  - `LaunchTransition.tsx` berjalan **khusus Android** (`1300 ms`, dapat dilewati dengan ketukan, pengaman splash `2000 ms`).
  - `WelcomeSplash.tsx` menampilkan sapaan sesuai waktu sekali per cold start atau login baru.
  - Perpindahan tema memakai animasi reveal melingkar `250 ms` (View Transitions API di web; `react-native-view-shot` + SVG mask di native).
- **Pengurangan gerakan.** Transisi tema berganti seketika saat pengaturan kurangi gerakan aktif. Browser tanpa View Transitions API juga menerapkan tema seketika.
- **Bahasa.** Bahasa Indonesia dan Inggris tersedia melalui **Profil ? Pengaturan ? Bahasa**. Pilihan disimpan dan digunakan untuk teks antarmuka serta notifikasi.
- **Maskot Tunas.** Ilustrasi Tunas digunakan untuk keadaan kosong, artikel, pengingat, dan ikon notifikasi.

---

## Tech Stack

| Layer | Teknologi |
| :--- | :--- |
| **Client Mobile dan Web** | React Native `0.88.1`, Expo SDK `58` (`~58.0.23`), Expo Router `~58.0.32`, React `19.3.0`, NativeWind v4, Zustand v5, TanStack Query v5, Reanimated `4.7.1`, SQLCipher (`expo-sqlite`), `react-native-health-connect`, `react-native-view-shot`, TypeScript `~6.0.3` |
| **Backend API** | Node.js `22`, Express `4`, TypeScript `^5.5.3` (Strict), Helmet, Express Rate Limit, Zod `4`, Bcrypt.js, JWT, `sharp` `0.35`, Drizzle ORM |
| **Database** | PostgreSQL `14+` (produksi/staging; Blueprint staging memakai PG 17) dan PGlite `0.5` (lokal dev/test) |
| **Integrasi Eksternal** | Google Sign-In / `google-auth-library`, Resend (email verifikasi), OpenAI atau endpoint `/v1` kompatibel, Stripe Checkout + Webhook |
| **Testing dan CI** | Node Test Runner (`node:test`) via `tsx`, Supertest, ESLint `10` (flat config di `mobile/`), GitHub Actions |

---

## Struktur Repositori

```text
better-life/
├── .github/workflows/ci.yml       # Pipeline CI (backend-checks + mobile-checks, Node 22)
├── .easignore                     # Filter arsip build EAS
├── backend/                       # Express + TypeScript REST API
│   ├── src/
│   │   ├── __tests__/             # Tes integrasi dan keamanan backend
│   │   ├── config/                # Validasi env, CORS, dan allowlist peran moderasi/chef
│   │   ├── data/                  # 19 resep katalog seed (seedData.ts)
│   │   ├── db/                    # Schema Drizzle, 13 migrasi SQL (0000–0012), seed
│   │   ├── middleware/            # Auth sesi/cookie, entitlement, error handler
│   │   ├── repositories/          # Lapisan akses database
│   │   ├── routes/                # Rute auth, profil, jurnal, resep, dan komunitas
│   │   ├── schemas/               # Validasi Zod
│   │   ├── services/              # Google, email, meal planner engine, langganan/Stripe
│   │   └── index.ts               # Entry point, static web (SERVE_EXPO_WEB), probe /live & /health
│   └── .env.example
├── mobile/                        # Aplikasi Expo (Android, iOS, Web)
│   ├── app/                       # File-based routes: (auth), (onboarding), (app), (tabs), callbacks
│   ├── assets/                    # Ikon, font, maskot Tunas, 5 foto kategori, foto bahan
│   ├── components/                # UI bertema, ThemeProvider, Timer, FoodPost, Review, AppDialog
│   ├── constants/                 # Theme.ts, DesignTokens.ts, Assets.tsx, TunasCovers.ts
│   ├── hooks/                     # React Query & sensor/aktivitas hooks
│   ├── lib/                       # Domain engine, i18n, sqlite/, sync, cadangan, dan tes domain
│   ├── public/                    # index.html & appearance.js (web pre-paint theme)
│   ├── scripts/                   # measure-export.mjs, analyze-android-archive.mjs, adb-profile.mjs
│   ├── stores/                    # Zustand stores (auth, journal, preferences, timer, dll.)
│   ├── app.json                   # Konfigurasi Expo, izin Health Connect & SQLCipher
│   ├── eas.json                   # Profil build: development, preview, production, production-apk
│   ├── LICENSE                    # Lisensi MIT template Expo
│   ├── RELEASE_PROFILING.md       # Panduan pengukuran bundel & profiling ADB
│   ├── STEP_TRACKING.md           # Arsitektur sensor langkah & Health Connect
│   └── .env.example
├── shared/                        # Aturan diet/alergen, penjelasan menu, tanggal lokal
├── scripts/
│   └── check_mobile_layout.py     # Skrip bantu pemeriksaan layout mobile
├── docs/
│   ├── images/                    # Screenshot preview & aset referensi
│   ├── audit/                     # Laporan audit dan staging (baseline 14 Desember 2026)
│   ├── audits/                    # Audit lanjutan (termasuk 20–21 Desember 2026)
│   ├── preview/                   # Preview HTML statis
│   └── reports/                   # Laporan proyek
├── DEPLOYMENT.md                  # Panduan deploy Railway & Render
├── DESIGN.md                      # Panduan desain & token warna
├── PRODUCT.md                     # Definisi produk
├── render.yaml                    # Blueprint Render produksi (API)
├── render.staging.yaml            # Blueprint Render staging (API + web satu origin)
└── package.json                   # Skrip orkestrasi root
```

---

## Instalasi dan Menjalankan Lokal

### Prasyarat
- **Node.js 22.13 atau versi 22 yang lebih baru** dan **npm 10+**. CI memakai Node 22.
- **PostgreSQL `14+`** (opsional di lokal; development mendukung **PGlite** tersemat di disk)
- **Browser modern** untuk mode web, atau **toolchain native** (Android Studio/SDK + perangkat/emulator untuk Android; macOS/Xcode atau EAS untuk iOS)

### Web dan build native

| Target | Perintah / Profil | Cakupan Fitur |
| :--- | :--- | :--- |
| **Web (Expo Web)** | `npm run dev:mobile:web` | Cepat untuk UI, API, AI, komunitas, dan alur akun. **Tidak** memiliki SQLCipher, sensor langkah perangkat, atau pengiriman notifikasi saat tab ditutup. |
| **Native Dev Build / Standalone** | Dari `mobile/`: `npx expo run:android`, atau EAS (`development`, `preview`, `production`, `production-apk` di [`mobile/eas.json`](mobile/eas.json)) | Mengaktifkan modul **Health Connect**, **SQLCipher**, **Google Sign-In native Android**, dan notifikasi perangkat. |

> **Catatan iOS:** `mobile/app.json` belum menetapkan `ios.bundleIdentifier`, dan Google Sign-In native iOS saat ini belum tersedia di kode. Build iOS memerlukan macOS/Xcode atau layanan build EAS.

### Langkah Menjalankan

```bash
# 1. Clone repositori
git clone https://github.com/Daff77/better-life.git
cd better-life

# 2. Pasang dependensi root, backend, dan mobile
npm ci
npm ci --prefix backend
npm ci --prefix mobile

# 3. Salin template environment
cp backend/.env.example backend/.env
cp mobile/.env.example mobile/.env

# 4. Jalankan backend di terminal pertama
npm run dev:backend

# 5. Buka Expo Web dari terminal kedua
npm run dev:mobile:web
```

Di PowerShell, gunakan `Copy-Item backend/.env.example backend/.env` dan `Copy-Item mobile/.env.example mobile/.env` untuk menyalin template. Buka alamat yang dicetak Expo. Backend lokal menggunakan port `4000`.

Untuk membangun dan membuka aplikasi Android di emulator atau HP, jalankan dari root dengan Android SDK dan perangkat yang siap. Gunakan development build untuk menguji fitur yang memerlukan modul native.

```bash
cd mobile
npx expo run:android
```

Skrip lain yang tersedia dari root.

```bash
npm run dev:mobile        # Jalankan Metro (expo start --tunnel ngrok)
npm run lan --prefix mobile   # Jalankan Metro via LAN lokal
npm start                 # Alias untuk npm run dev
```

---

## Konfigurasi Environment

### Backend ([`backend/.env.example`](backend/.env.example))

Variabel utama:
- `PORT=4000`, `NODE_ENV=development`
- `DATABASE_URL=pglite://./data/postgres` (lokal) atau URL `postgresql://...` (produksi/staging)
- `JWT_SECRET` (minimal 32 karakter acak; bukan placeholder)
- `CORS_ORIGIN` (daftar origin dipisahkan koma; wajib eksplisit tanpa `*` di produksi)
- `RESEND_API_KEY`, `EMAIL_VERIFICATION_FROM` (verifikasi email pendaftaran via Resend)
- `GOOGLE_CLIENT_IDS` (daftar OAuth Client ID dipisahkan koma)
- `AI_BASE_URL` (default `https://api.openai.com/v1`), `AI_MODEL` (di `.env.example` tercantum `deepseek-v4-pro`, fallback kode `gpt-4.1-mini`), `AI_API_KEY`, `AI_VISION_MODEL`, serta fallback `OPENAI_API_KEY` / `OPENAI_MODEL` (khusus server, jangan memakai prefix `EXPO_PUBLIC_`)
- `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_MONTHLY`, `STRIPE_PRICE_ANNUAL`, `STRIPE_PRICE_LIFETIME`, `STRIPE_CHECKOUT_RETURN_URL` (opsional untuk pembayaran Premium; `ENABLE_PAYMENT_SANDBOX=false`)
- `BETTER_LIFE_CHEF_IDS` (ID `users.id` untuk template chef dan verifikasi resep/postingan)
- `BETTER_LIFE_MODERATOR_IDS` (ID `users.id` untuk akses moderasi; independen dari chef)

Variabel tambahan yang didukung kode (tidak ada di `.env.example`):
- `SERVE_EXPO_WEB=true` (menyajikan bundel statis `mobile/dist` dari origin API)
- `TRUST_PROXY_HOPS` (default `0`; set `1` di balik proxy Railway/Render)
- `AI_ALLOW_CUSTOM_BASE_URL=true` (opt-in di produksi untuk mengizinkan endpoint AI HTTPS `/v1` non-OpenAI; host lokal/internal tetap diblokir)
- `BETTER_LIFE_PREMIUM_TEST_IDS` (daftar `users.id` untuk QA Premium virtual di staging)
- `ENABLE_DEV_DEMO_USERS`, `DEV_DEMO_USER_PASSWORD` (khusus development)

> **Aturan keamanan `NODE_ENV=production`:** Server menolak start bila `DATABASE_URL` bukan `postgres://`/`postgresql://`, `JWT_SECRET` < 32 karakter atau memakai placeholder, atau `CORS_ORIGIN` kosong / mengandung `*`. Di produksi, `ENABLE_PAYMENT_SANDBOX` dipaksa `false`, Stripe mensyaratkan `livemode === true` serta `STRIPE_CHECKOUT_RETURN_URL` HTTPS pada origin allowlist, dan `AI_BASE_URL` dibatasi ke `https://api.openai.com/v1` kecuali `AI_ALLOW_CUSTOM_BASE_URL=true`.

### Mobile ([`mobile/.env.example`](mobile/.env.example))

```env
EXPO_PUBLIC_GOOGLE_CLIENT_ID=your-google-oauth-client-id.apps.googleusercontent.com
EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID=
EXPO_PUBLIC_API_URL=http://localhost:4000
```

> `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID` tercantum di template tetapi **belum dibaca** oleh kode TS/TSX saat ini; Google Sign-In native Android menggunakan `EXPO_PUBLIC_GOOGLE_CLIENT_ID` sebagai `webClientId`. Untuk pengujian perangkat fisik ke backend lokal, ganti `localhost` dengan IP LAN komputer Anda (mis. `http://192.168.1.15:4000`).

---

## Migrasi Database

Tersedia **13 migrasi SQL** non-destruktif (`0000_base_schema.sql` hingga `0012_recipe_ratings_comments_and_verification.sql`) di `backend/src/db/migrations/`, dicatat di `_schema_migrations` dan dijalankan otomatis dalam transaksi saat startup backend (memakai `pg_advisory_xact_lock` di PostgreSQL). Untuk menjalankan secara manual:

```bash
npm run db:migrate
```

---

## Pengujian CI dan Profiling

Jalankan dari root untuk memeriksa kode dan membangun versi web.

```bash
# Jalankan seluruh tes backend dan mobile
npm test

# Jalankan tes per paket
npm run test:backend
npm run test:mobile

# Pemeriksaan TypeScript strict (backend, mobile, dan tsconfig tes mobile)
npm run typecheck

# Build backend dan ekspor web Expo
npm run build

# ESLint mobile (termasuk berkas .ts/.tsx)
npm run lint --prefix mobile
```

### Profiling mobile

Jalankan dari root. Untuk argumen dan contoh tambahan, lihat [panduan profiling](mobile/RELEASE_PROFILING.md).

```bash
npm run measure:export --prefix mobile -- --export
npm run analyze:android --prefix mobile -- /path/to/better-life.apk
npm run profile:adb --prefix mobile
```

### Pipeline CI
Workflow [`.github/workflows/ci.yml`](.github/workflows/ci.yml) menjalankan dua job di Node `22`:
1. **`backend-checks`:** `npm ci`, `npm run build` (TypeScript + kompilasi), dan `npm test`.
2. **`mobile-checks`:** `npm ci`, `npm run typecheck`, `npm run lint`, `npm test`, dan `npm run build` (`expo export -p web`).

Pemeriksaan backend dan mobile lulus setelah merge PR #1 (`5073038`) ke `main`. [Hasil GitHub Actions](https://github.com/Daff77/better-life/actions/runs/50973479887)

---

## Referensi API

Seluruh rute API berada di bawah prefix `/api` (dengan header `Cache-Control: no-store`). Di root server tersedia probe **`GET /live`** (status proses) dan **`GET /health`** (cek koneksi DB dengan batas waktu), serta halaman web penghapusan akun **`GET /hapus-akun`** dan **`GET /delete-account`**.

- **Auth (`/api/auth`):** `POST /email-verification`, `POST /check-email`, `POST /register`, `POST /login`, `POST /google`, `POST /logout`, `GET /me`, `GET /account/deletion-info`, `DELETE /account`, `POST /account/delete`
- **Profil dan Cadangan (`/api/profile`):** `GET /` (`GET /me`), `PATCH /me` (nama, telepon, `photoUrl`), `PUT /personalization`, `GET|PUT /reminders`, `GET|POST /favorites`, `DELETE /favorites/:itemId`, `GET /backup`, `POST /restore`
- **Jurnal Makanan (`/api/meals`):** `GET /` (`/logged`), `POST /` (`/log`), `PUT /:id`, `DELETE /:id`, `POST /reset`, `POST /reset-all`
- **Aktivitas (`/api/activity`):** `GET /` (`/stats`), `PUT /`, `POST /steps`, `POST /water`
- **Resep (`/api/recipes`):** `GET /` (`?sort=newest|highest_rated|popular`), `GET /premium-collections`, `GET /:id`, `PUT|DELETE /:id/rating`, `GET|POST /:id/comments`, `DELETE /:id/comments/:commentId`, `POST /:id/verify` (chef)
- **Komunitas (`/api/food-posts`):** `POST /`, `GET /` (`?view=all|meals|recipes|chef|verified|mine|reports|hidden`, `?q=`, `?cursor=`), `GET /:id/photo`, `DELETE /:id`, `POST /:id/reports`, `POST /:id/review` (moderator), `POST /:id/verify` (chef), `GET|POST /:id/comments`, `DELETE /:id/comments/:commentId`, `PUT|DELETE /:id/rating`
- **Perencana Makan (`/api/meal-plans`):** `GET /preview`, `GET /personalized`, `POST /generate`, `GET /saved`, `POST /save`, `POST /substitute`, `POST /replace-meal`, `GET /budget-recommendations`
- **Analitik (`/api/analytics`):** `GET /weekly-summary`, `GET /advanced`, `GET /reports`, `GET /export` (`?format=csv|json`)
- **Asisten AI (`/api/assistant`):** `POST /chat`, `POST /photo`, `GET /history`, `PUT /history/:id`, `DELETE /history/:id`
- **Langganan (`/api/subscription`):** `GET /plans`, `GET /status`, `POST /checkout`, `POST /verify`, `POST /cancel`, `POST /restore`, `POST /webhook`

---

## Deployment dan Audit

- **Panduan Deploy:** [`DEPLOYMENT.md`](DEPLOYMENT.md) mencakup hosting satu origin (`SERVE_EXPO_WEB=true`) di Railway dan Render, termasuk [`render.yaml`](render.yaml) (API produksi) dan [`render.staging.yaml`](render.staging.yaml) (staging API + web).
  - *Catatan:* Bagian moderasi di `DEPLOYMENT.md` masih menyebut jalur lama "Komunitas -> Tinjau laporan"; pada aplikasi saat ini antrean moderasi berada di **Pengaturan -> Moderasi** (`/moderation`).
- **Dokumen Audit dan Verifikasi:**
  - Baseline staging 14 Desember 2026: [`docs/audit/BETTERAPA_AUDIT_AND_STAGING_REPORT.md`](docs/audit/BETTERAPA_AUDIT_AND_STAGING_REPORT.md)
  - Audit alur, fitur, dan UI (21 Desember 2026): [`docs/audits/AUDIT_ALUR_FITUR_DAN_UI_2026-12-21.md`](docs/audits/AUDIT_ALUR_FITUR_DAN_UI_2026-12-21.md)
  - Audit alur memasak dan logika (21 Desember 2026): [`docs/audits/ALUR_MEMASAK_DAN_LOGIKA_BETTER_LIFE_2026-12-21.md`](docs/audits/ALUR_MEMASAK_DAN_LOGIKA_BETTER_LIFE_2026-12-21.md)
  - Audit pengaturan profil (21 Desember 2026): [`docs/audits/PENGATURAN_PROFIL.md`](docs/audits/PENGATURAN_PROFIL.md)

---

## Lisensi

- Root workspace (`package.json`): **ISC**.
- Direktori `mobile/`: **MIT** (template Expo, lihat [`mobile/LICENSE`](mobile/LICENSE)).
- `backend/package.json` dan `shared/package.json` belum mencantumkan field `license` tersendiri.
