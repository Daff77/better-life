# Prompt untuk Codex — Penerapan 15 Aset Ekspansi Kreatif Better Life ke APK

Seluruh **15 aset baru** telah ditambahkan ke `mobile/assets/images/` **tanpa mengubah satu pun aset yang sudah ada** (lihat pratinjau lengkap di [`docs/images/better-life-creative-expansion.png`](images/better-life-creative-expansion.png)).

Salin seluruh prompt di dalam kotak di bawah ini untuk diberikan kepada **Codex**:

````markdown
Terapkan 15 aset visual ekspansi baru Better Life di `mobile/assets/images/` ke dalam aplikasi React Native / Expo (`mobile/`) secara aditif (**JANGAN ubah atau timpa aset yang sudah ada** seperti `icon.png`, `splash-icon.png`, `meals/*`, `dashboard-meals/*`, `better-life-*`, maupun 4 pose maskot awal `wave`/`water`/`celebrate`/`bowl`). Setelah itu verifikasi kualitas kode dan bangun APK Android rilis.

## 1. Inventaris 15 Aset Baru di `mobile/assets/images/`

1. **4 Pose Maskot Tunas Tambahan (`mobile/assets/images/mascot/`, 512x512 RGBA transparan):**
   - `mascot-chef.png` — Maskot memakai topi koki, memegang sendok kayu & mangkuk hangat
   - `mascot-runner.png` — Maskot memakai ikat kepala amber & sepatu lari, pose berlari aktif
   - `mascot-sleep.png` — Maskot memakai topi tidur, memeluk bantal bulan sabit sambil menguap
   - `mascot-scan.png` — Maskot berkacamata bulat memegang kaca pembesar emas memeriksa alpukat + sparkle AI

2. **5 Lencana Enamel Pencapaian (`mobile/assets/images/badges/`, 512x512 RGBA transparan):**
   - `badge-streak-7.png` — Api Konsistensi 7 Hari (rosette emerald + 7 titik emas)
   - `badge-hydration-8.png` — Penjaga Hidrasi 8 Gelas (tetes kristal + daun mint)
   - `badge-steps-6k.png` — Penjelajah 6.000 Langkah (kompas lintasan bukit sage + matahari amber)
   - `badge-macro-balance.png` — Harmoni Makro (mandala 3 warna DESIGN.md + daun zaitun)
   - `badge-chef-hemat.png` — Koki Pasar Lokal (sendok kayu silang + cloche emerald)

3. **4 Cover Poster Editorial Artikel (`mobile/assets/images/articles/`, 960x540 RGB):**
   - `article-isi-piringku.png` — Untuk artikel `art-1` ("5 Trik Defisit Kalori Tanpa Rasa Lapar untuk Pemula")
   - `article-hydration.png` — Untuk artikel `art-2` ("Mengapa Hidrasi 8 Gelas Sehari Mendukung Kinerja Tubuh?")
   - `article-meal-prep.png` — Untuk artikel `art-3` ("Panduan Meal Prep Hemat Bahan Lokal di Bawah Rp 25.000")
   - `article-walking.png` — Untuk artikel `art-4` ("Sinergi Aktivitas Jalan Kaki Harian & Pola Makan Seimbang")

4. **2 Ilustrasi Fitur Unggulan (`mobile/assets/images/features/`, 960x640 RGB):**
   - `feature-ai-scanner.png` — Ilustrasi viewfinder pemindai kalori foto makanan + mikro-kartu makro
   - `feature-weekly-planner.png` — Ilustrasi kartu bento ColorBlock 7 hari + keranjang belanja pasar lokal

## 2. Langkah Integrasi Kode (`mobile/`)

1. **Daftarkan aset baru secara statis di `mobile/constants/Assets.tsx`:**
   - Tambahkan ke `MascotImages` yang sudah ada (jangan ubah key lama `wave`, `water`, `celebrate`, `bowl`):
     `chef`, `runner`, `sleep`, `scan` -> static `require(...)` ke `mascot-chef.png`, `mascot-runner.png`, `mascot-sleep.png`, `mascot-scan.png`.
   - Tambahkan export baru:
     - `BadgeImages`: `streak7`, `hydration8`, `steps6k`, `macroBalance`, `chefHemat`
     - `ArticleCoverImages`: `isiPiringku`, `hydration`, `mealPrep`, `walking`
     - `FeatureArtwork`: `aiScanner`, `weeklyPlanner`

2. **Pasang ke layar aplikasi dengan tetap mematuhi `DESIGN.md` (bersih, tidak menumpuk kartu di dalam kartu, tanpa em-dash `—` atau emoji dekoratif di teks UI, `fadeDuration={Platform.OS === "android" ? 0 : undefined}`):**
   - `mobile/components/ui/Mascot.tsx`: tipe `pose` otomatis mendukung `chef | runner | sleep | scan` karena berasal dari `keyof typeof MascotImages`.
   - `mobile/app/(app)/community.tsx`: tambahkan `cover` pada setiap item `ARTICLES_AND_TIPS` (`art-1` s.d. `art-4`) memakai `ArticleCoverImages`, lalu tampilkan thumbnail cover `rounded-[16px]` (`aspect-[16/9]` / tinggi proporsional) di dalam kartu artikel.
   - `mobile/app/(app)/steps.tsx`: tampilkan `<Mascot pose="runner" size={64} />` di samping angka target langkah atau kartu status pelacakan langkah.
   - `mobile/app/(app)/assistant.tsx`: tampilkan `FeatureArtwork.aiScanner` pada kartu mode foto makanan (`Estimasi foto untuk Premium` & banner kartu foto) dan `<Mascot pose="scan" size={56} />` di header atau empty state hasil scan.
   - `mobile/app/(app)/meal-planner.tsx`: tampilkan `FeatureArtwork.weeklyPlanner` secara rapi di bagian atas kartu teaser Premium (`!isPremium`) atau kartu pengantar penyusun menu 7 hari.
   - `mobile/app/(app)/(tabs)/recipes.tsx`: tampilkan `<Mascot pose="chef" size={68} />` saat daftar resep custom/filter atau bagian header resep kreasi, serta pertahankan `bowl` bila lebih sesuai untuk empty state nihil.
   - `mobile/app/(app)/analytics.tsx` dan/atau `mobile/app/(app)/(tabs)/profile.tsx`: tambahkan bagian ringkas **"Pencapaian"** (*Milestones*) yang menampilkan 5 lencana `BadgeImages` (`streak7`, `hydration8`, `steps6k`, `macroBalance`, `chefHemat`) beserta status aktif/terkunci berdasarkan data real jurnal/langkah/hidrasi pengguna (jangan pakai angka palsu).
   - `mobile/app/(app)/(tabs)/index.tsx`: pada kartu pengingat adaptif malam (`PENGINGAT ADAPTIF`), opsional tampilkan `<Mascot pose="sleep" size={52} />` bila ruang kartu memadai tanpa merusak tata letak tombol CTA.

## 3. Verifikasi & Build APK

Jalankan seluruh perintah dari direktori `mobile/`:
1. `npm run typecheck`
2. `npm run lint`
3. `npm test`
4. `node scripts/measure-export.mjs --export --phase2-baseline`
5. Bangun APK Android rilis:
   - Lokal: `npx expo prebuild --platform android --clean` lalu `Push-Location android; .\gradlew assembleRelease; Pop-Location`
   - Atau EAS Cloud: `npx eas build -p android --profile production-apk` (atau `--profile preview`)
6. Verifikasi arsip APK:
   - `node scripts/analyze-android-archive.mjs "<path-ke-apk>" --verify-entries`
   - Laporkan ringkasan file berubah, hasil tes, ukuran bundle/APK, dan path `.apk` final.
````
