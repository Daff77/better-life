# Laporan audit, perubahan, dan verifikasi staging Betterapa

Disusun 14 Desember 2026, WIB. Laporan ini merangkum pekerjaan sejak audit awal hingga verifikasi operasional dan kesiapan integrasi di staging Railway.

## Ringkasan

Betterapa menggunakan aplikasi Expo/React Native untuk web dan native, API Express/TypeScript, PostgreSQL melalui Drizzle, serta paket domain bersama. Audit awal mencatat **29 temuan** pada commit `bda66e7`, terdiri dari 10 High, 14 Medium, dan 5 Low. Tidak ada temuan Critical atau Informational dalam audit awal. Pekerjaan berikutnya memperbaiki temuan kode secara bertahap, memperkuat CI, menyiapkan staging HTTPS dengan database tersendiri, memperbaiki temuan staging `STG-001` (`ba93177`) serta regresi sinkronisasi dua sesi (`57b1769`), dan memverifikasi restart, rollback antar-build, serta uji beban di Railway. [Inventaris proyek](BETTERAPA_PROJECT_INVENTORY.md) · [Temuan audit awal](BETTERAPA_FULL_AUDIT_REPORT.md)

**Keputusan untuk rilis penuh tetap NO-GO.** Di staging Railway, alur akun, `STG-001`, regresi harian web & sinkronisasi dua sesi, restart layanan, rollback antar-build, dan uji beban skala staging sudah lulus. Namun pemulihan backup PostgreSQL terkelola ke database terpisah terblokir paket `trial` Railway, integrasi eksternal (Google Sign-In, Resend, Stripe test mode, OpenAI) belum memiliki kredensial uji terpasang di staging, dan QA perangkat fisik Android/iOS belum memiliki perangkat maupun konfigurasi build produksi.

## Riwayat perubahan yang dikirim

| Commit | Tujuan | Perubahan |
| --- | --- | --- |
| `fef6091` | `main` | Menambahkan tujuh laporan audit dan menerapkan remediasi kode, pengujian, dependensi, serta dokumentasi. [Commit](https://github.com/Daff77/better-life/commit/fef6091102eb04ec0e4613946f5b4d77f4848fa7) |
| `1155c8b` | `main` | Memperbarui GitHub Actions checkout dan setup Node dari v4 ke versi yang memakai Node 24. Job aplikasi tetap memakai Node 22. Mendokumentasikan syarat origin HTTPS untuk sesi web dan bukti verifikasi lanjutan. [Commit](https://github.com/Daff77/better-life/commit/1155c8bcbc8a6f456cfec429bd3faa6917e9fe27) |
| `40591ad` | `main` | Mencatat hasil CI, uji beban lokal, dan pemulihan konfigurasi pada rencana remediasi. [Commit](https://github.com/Daff77/better-life/commit/40591ad92cfcffcc2b396ad66d839f9e5dfbc1e5) |
| `57ef515` | `better-life-staging` | Menambahkan mode opsional agar API menyajikan ekspor Expo dari origin yang sama, Blueprint Render khusus staging, serta instruksi Railway dan Render. Commit ini dipakai untuk staging awal di Railway. [Commit](https://github.com/Daff77/better-life/commit/57ef51541fc524d44b015e958d25fc35ef8523e2) |
| `ba93177` | `better-life-staging` | Memperbaiki `STG-001`: restore backup v1 tanpa versi entri hanya mengisi bagian yang belum ada, serta menunggu konfirmasi server sebelum memperbarui profil, pengingat, dan favorit. |
| `57b1769` | `better-life-staging` | Mengirim pembaruan aktivitas per field (`POST /api/activity/water` & delta langkah), merekonsiliasi penghapusan jurnal lintas sesi, serta menyegarkan ringkasan 7 hari pasca-mutasi server. |
| `11cd504` | `better-life-staging` | Menambahkan header `Cross-Origin-Opener-Policy: same-origin-allow-popups` pada router web `SERVE_EXPO_WEB` agar popup Google OAuth mempertahankan `window.opener` saat kembali ke `/google-auth-callback`. |
| `2c7d2df` | `better-life-staging` | Mengalihkan Google Sign-In web ke same-tab redirect agar tidak terputus `popup.closed` akibat COOP, dan memproses callback langsung di `/google-auth-callback`. |

### Perubahan aplikasi dan infrastruktur

| Area | Yang diubah | Temuan awal |
| --- | --- | --- |
| Database dan kesiapan layanan | Produksi memerlukan URL PostgreSQL eksplisit. Migrasi memakai satu koneksi, transaksi, dan advisory lock untuk mencegah dua proses menerapkan migrasi bersamaan. `/live` memeriksa proses dan `/health` memeriksa koneksi database dengan batas waktu. | BA-003, BA-004, BA-010 |
| Aktivitas dan jurnal | Penyimpanan dan antrean sinkronisasi aktivitas memakai identitas akun yang konsisten. Penambahan langkah dan air memakai transaksi. Ubah jurnal dan pemulihan jurnal membandingkan `updatedAt` agar versi yang lebih baru bertahan. | BA-001, BA-002, BA-006 |
| Backup akun | Impor JSON v1 dibagi menjadi batch sesuai batas request. Browser menyimpan posisi terakhir yang dikonfirmasi server, melanjutkannya saat koneksi pulih, dan membedakan hasil lokal dari hasil server. Nilai biaya makanan ikut dipulihkan. | BA-015, BA-022 |
| Autentikasi dan keamanan | Kegagalan Google sign-in dicatat tanpa token. Pendaftaran membatasi panjang kata sandi berdasarkan byte UTF-8 sambil mempertahankan login untuk hash lama. Respons publik pendaftaran mengurangi pengungkapan keberadaan akun. | BA-005, BA-018, BA-021 |
| Integrasi dan Premium | Endpoint serta pengungkapan asisten AI diselaraskan dengan OpenAI. Stripe memerlukan URL HTTPS untuk kembali dari checkout, dan status Premium ditentukan server. Detail resep Premium diambil melalui API dengan pemeriksaan hak akses. | BA-008, BA-009, BA-028 |
| Meal planner dan analitik | Preferensi diet dan makro diterapkan saat memilih rencana. Aplikasi menunggu konfirmasi server sebelum melaporkan penyimpanan. Penggantian rencana aktif dilakukan secara atomik. Analitik menyaring tanggal di SQL, memakai pembagi yang konsisten untuk data berharga, dan memvalidasi rentang. Proyeksi berat yang memakai target kalori sebagai asumsi pemeliharaan dihapus. Estimasi harga ditampilkan sesuai ketersediaan sumber data. | BA-011–BA-014, BA-016, BA-017, BA-026, BA-029 |
| Pengujian dan pemeliharaan | CI memeriksa TypeScript/TSX sesuai cakupan lint. Lockfile dan dependensi diperbaiki. Hook tidak terpakai yang memuat contoh jurnal dihapus. Shell web memakai `lang=id`, dan usia dihitung sesuai tanggal ulang tahun. | BA-007, BA-019, BA-020, BA-023–BA-025, BA-027 |

## Pekerjaan verifikasi yang sudah selesai

### Lokal dan GitHub Actions

- Node 22.24.0 menjalankan **93 tes backend dan 61 tes mobile** dengan hasil lulus. Build, typecheck, lint mobile, serta ekspor bundel Expo diverifikasi. Kedua job GitHub Actions untuk `1155c8b` selesai tanpa anotasi. Integrasi Google, email, OpenAI, dan Stripe diuji dengan fixture. [GitHub Actions #63](https://github.com/Daff77/better-life/actions/runs/48986531130) · [Bukti remediasi](BETTERAPA_REMEDIATION_PLAN.md#remediation-verification--12-december-2026)
- PostgreSQL 17.12 sementara lulus uji migrasi bersamaan, rollback perubahan migrasi saat terjadi kegagalan, dan pemulihan readiness dari HTTP 200 ke 503 lalu kembali ke 200. Pemulihan snapshot lokal pada fixture dua akun memakan waktu 5,5 detik. Pemulihan konfigurasi API lokal memakan waktu 1,03 detik.
- Uji lokal memproses **540 dari 540** permintaan dalam 179,7 detik. p95 ringkasan mingguan 19,3 ms dan backup 37,4 ms. Dua gelombang penulisan paralel menyimpan seluruh 24 penambahan langkah pada akun pemilik. Angka ini mengukur lingkungan lokal dengan sekitar tiga permintaan per detik. [Rincian uji lokal](BETTERAPA_REMEDIATION_PLAN.md#release-candidate-1155c8b--13-december-2026)

### Staging Railway

Render meminta verifikasi kartu untuk workspace yang digunakan, sehingga setup dilanjutkan di Railway. Proyek **Betterapa Staging** memiliki PostgreSQL privat dan domain HTTPS untuk web serta API. Commit dari branch staging diunggah melalui Railway CLI. Dua akun sintetis disiapkan melalui deployment sementara. Setelah itu layanan kembali menjalankan build asli `57ef515`. Pemeriksaan `/health` pada build aktif mengembalikan HTTP 200 dengan `status: ok` dan `database.kind: pg`. [Dashboard Railway](https://railway.com/project/c8fd1051-3a02-4af2-9e0a-fa78386c5a4f) · [Deployment yang diuji](https://railway.com/project/c8fd1051-3a02-4af2-9e0a-fa78386c5a4f/service/2fdc3fc1-f622-43e5-bc84-89463c832e78?id=5e2deda8-06eb-4c61-8dc5-623c23f1b239) · [Health check](https://poetic-exploration-production-6d57873a.up.railway.app/health)

| Skenario staging | Hasil dan bukti |
| --- | --- |
| Login dan refresh | Lulus. Dua konteks Chrome mendapatkan cookie sesi berbeda dengan `Secure`, `HttpOnly`, dan `SameSite=Lax`. Kedua sesi tetap mengenali pengguna yang benar setelah refresh. |
| Logout | Lulus. Logout akun A mengembalikan HTTP 204 dan akun B tetap aktif. Setelah logout masing-masing, akses ke profil, jurnal, dan backup mengembalikan HTTP 401. |
| Jurnal dan ekspor backup | Lulus. Setiap akun memperoleh entri miliknya saat membaca jurnal lengkap atau memfilter tanggal. JSON yang diunduh dari antarmuka hanya berisi identitas dan jurnal akun pemilik. |
| Restore di akun asal | Lulus. Impor JSON v1 melalui antarmuka menambahkan satu entri 420 kkal yang kemudian terbaca dari backup server. |
| Restore di akun lain | Lulus. Antarmuka menolak file dan API mengembalikan `403 ACCOUNT_MISMATCH`. Backup akun penerima sebelum dan sesudah percobaan sama setelah waktu ekspor dikecualikan. |
| Restore setelah koneksi terputus | Lulus. Staging mengonfirmasi batch metadata dan jurnal dengan HTTP 200. Setelah gangguan jaringan disimulasikan di browser dan koneksi pulih, aplikasi hanya mengirim batch aktivitas yang tertunda. Semua data tercatat di server dan entri jurnal tetap satu. |
| Restore backup lama | Awalnya gagal sebagian pada `57ef515`; **Lulus** setelah perbaikan `ba93177`. Jurnal **600 kkal**, **3.200 langkah**, **5 gelas air**, berat **71 kg**, pengingat **08.00**, dan favorit **220 kkal** bertahan, sedangkan entri yang kosong terisi tanpa duplikasi. |
| Alur harian web & sinkronisasi dua sesi | Awalnya gagal pada `ba93177` (hapus jurnal & aktivitas tertimpa lintas sesi); **Lulus** pada `57b1769` (termasuk verifikasi ulang setelah siklus rollback). Tambah/edit/hapus jurnal, langkah, air (`731/1` -> `732/2`), ringkasan 7 hari, dan tulis paralel langkah (`802`) + air (`+1`) di dua sesi Chrome semuanya konsisten. |
| Restart & rollback antar-build | **Lulus.** `railway restart` memulihkan `/health` HTTP 200. `deploymentRollback` ke `ba93177` (`79919933` -> `b0832991`) menyajikan bundel `entry-95bbe4dc049f020c085ed12427f83552.js`, lalu rollback kembali ke `57b1769` (`1e8acf1b` -> `04ceec0a`) memulihkan `entry-0d58468438f47ef6661f4e8b76057ff3.js` dengan `/health` HTTP 200. |
| Uji beban terukur di staging | **Lulus (skala VM `trial`: 2 vCPU, 1 GB RAM, 1 replika).** `/health`: 60/60 HTTP 200 (`22,94 rps`, p95 `433,14 ms`). Baca terautentikasi campuran: 200/200 HTTP 200 (`15,6 rps`, p95 `792,43 ms`, p99 `1601,82 ms`, max `4701,1 ms`). Tulis paralel 20 `POST /api/activity/water`: 20/20 HTTP 200 (`8,28 rps`, p95 `1093,47 ms`, integritas `0 -> 20` tepat). |
| Backup & pemulihan PostgreSQL terkelola | **Terblokir paket.** `volumeInstanceBackupCreate` ditolak Railway (`"Manual backups and backup schedules are only available for Pro workspaces"`), dengan `PITR: off`, `HA cluster: no`, dan `Archive bucket: not connected`. |
| Google Sign-In (web staging) | **Lulus.** Pada `2c7d2df` (`1f5fb3ce-edd7-4990-bbb5-b2c1a5873a49`), origin HTTPS staging sudah terdaftar di Google Cloud Console dan login Google nyata via same-tab redirect berhasil masuk di browser. |
| Kesiapan integrasi eksternal & perangkat native | **Terblokir konfigurasi/perangkat (selain Google Sign-In web).** `RESEND_*`, `STRIPE_*`, dan `OPENAI_API_KEY` belum terpasang di Railway (`email-verification` 503, `webhook` 503, `assistant/chat` 503, `plans.canCheckout: false`); `NODE_ENV=production` juga memblokir `livemode !== true` Stripe dan `AI_BASE_URL` non-OpenAI. Secara lokal tidak ada `adb`/`xcrun` atau perangkat fisik terhubung, `app.json` belum punya konfigurasi iOS/versionCode Android, dan `eas.json` belum punya profil `production`. |

Seluruh penulisan pada staging menggunakan akun dan data sintetis. Uji dua akun tidak memakai data pengguna produksi. Pengujian backup akun JSON dan pemulihan database terkelola memiliki cakupan yang berbeda. Bukti di atas mencakup backup akun JSON.

## Temuan STG-001 (Selesai diperbaiki pada `ba93177`)

**Kategori** integritas data dan pemulihan akun. **Severity** High. **Status** ditutup di Railway pada `ba93177` dan tetap terverifikasi pada `57b1769`.

| Data sintetis | Nilai terbaru sebelum restore | Setelah restore backup lama |
| --- | ---: | ---: |
| Entri jurnal | 600 kkal | 600 kkal |
| Aktivitas langkah | 3.200 | 1.200 |
| Konsumsi air | 5 gelas | 2 gelas |
| Berat badan pada profil | 71 kg | 70 kg |
| Jadwal pengingat air pagi | 08.00 | 07.00 |
| Kalori makanan favorit | 220 kkal | 120 kkal |

**Akar masalah.** Restore membandingkan waktu pembaruan pada jurnal. Jalur profil, pengingat, favorit, dan aktivitas menyimpan nilai dari file ke entri yang sudah ada tanpa perlindungan versi yang setara. [Profil](../../backend/src/routes/profile.ts#L332) · [Pengingat dan favorit](../../backend/src/routes/profile.ts#L352) · [Aktivitas](../../backend/src/routes/profile.ts#L392) · [Pembanding versi jurnal](../../backend/src/repositories/index.ts#L533)

**Dampak.** Restore bisa mengembalikan metrik kesehatan serta preferensi akun ke nilai lama sambil melaporkan bahwa server berhasil menerima backup. Jurnal sudah terlindungi dalam skenario ini. Dampak teramati pada data sintetis staging.

**Remediasi yang diusulkan.** Terapkan aturan konflik per jenis data yang konsisten antara browser dan server. Gunakan versi entri yang dapat dibandingkan untuk memutuskan data mana yang lebih baru. Untuk bagian backup v1 yang tidak menyertakan versi entri, tentukan perilaku yang mempertahankan perubahan akun yang sudah ada dan masih memungkinkan pengisian data yang hilang.

**Kriteria penerimaan dan regresi.** Backup lama mempertahankan kelima kelompok data yang diedit setelah ekspor, termasuk kedua nilai aktivitas. Data yang kosong dapat diisi dari backup. Pengujian mencakup data lama tanpa versi, restore ulang, retry setelah batch terputus, dan percobaan restore lintas akun. Ulangi skenario dari antarmuka browser staging dan bandingkan hasil dengan pembacaan API. Gunakan cakupan pemisahan akun dan retry yang sudah lulus sebagai regresi.

**Kaitan.** BA-006 sudah memperbaiki konflik versi jurnal. STG-001 mencakup jenis data lain di dalam file yang sama. BA-015 dan BA-022 terkait karena perubahan harus tetap bekerja pada restore bertahap dan pelaporan hasil server. [Rencana remediasi](BETTERAPA_REMEDIATION_PLAN.md)

## Urutan pekerjaan tersisa sebelum rilis

1. ~~Perbaiki STG-001 dan ulangi empat skenario restore pada dua akun sintetis.~~ *(Selesai pada `ba93177`)*
2. ~~Selesaikan regresi alur harian web di staging. Uji tambah, edit, hapus jurnal, langkah, air, ringkasan, dan sinkronisasi ke sesi browser kedua.~~ *(Selesai pada `57b1769`)*
3. Uji integrasi yang ikut rilis dengan akun dan konfigurasi uji (**Google Sign-In web sudah lulus**; Resend, Stripe test mode, dan OpenAI masih terblokir kredensial uji & kebijakan staging). Cakup pengiriman email Resend (`RESEND_API_KEY`, `EMAIL_VERIFICATION_FROM`), checkout dan webhook Stripe test mode (`STRIPE_*` + peninjauan aturan `livemode` di staging), serta chat dan foto OpenAI (`OPENAI_API_KEY` + kebijakan retensi yang berlaku).
4. Selesaikan pemulihan backup PostgreSQL terkelola ke database terpisah (**terblokir paket `trial` Railway -> perlu Pro / PITR / archive bucket**) dan ulangi uji beban pada konfigurasi hosting produksi yang layak untuk rilis. *(Restart dan rollback antar-build sudah lulus di staging)*
5. Jika Android dan iOS ikut dirilis, lengkapi konfigurasi build rilis di `mobile/app.json` dan `mobile/eas.json`, lalu verifikasi build bertanda tangan pada perangkat fisik untuk login, izin sensor, pemulihan langkah, pengingat, aksesibilitas, dan pergantian akun (**belum ada perangkat fisik atau build bertanda tangan di workspace ini**).

## Dokumen audit awal

- [Inventaris proyek](BETTERAPA_PROJECT_INVENTORY.md) dan [laporan audit lengkap](BETTERAPA_FULL_AUDIT_REPORT.md)
- [Matriks fitur](BETTERAPA_FEATURE_TRACEABILITY_MATRIX.md) dan [audit keamanan](BETTERAPA_SECURITY_AUDIT.md)
- [Cakupan pengujian](BETTERAPA_TEST_COVERAGE_REPORT.md), [kesiapan produksi awal](BETTERAPA_PRODUCTION_READINESS.md), dan [rencana remediasi](BETTERAPA_REMEDIATION_PLAN.md)
