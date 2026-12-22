# Prompt untuk Codex — Penerapan Semua Aset & Build APK Better Life

Seluruh aset visual (ikon aplikasi, splash screen, logo/wordmark, hero onboarding, 5 ilustrasi menu makanan, dan 4 pose maskot transparan) sudah disatukan ke dalam folder [`mobile/assets/`](../mobile/assets/) dengan pratinjau lengkap di [`docs/images/better-life-asset-pack.png`](images/better-life-asset-pack.png).

Salin seluruh prompt di dalam kotak di bawah ini dan tempel langsung ke **Codex**:

````markdown
Terapkan seluruh paket aset visual baru Better Life yang sudah disatukan di `mobile/assets/` ke dalam kode aplikasi React Native / Expo (`mobile/`), pastikan semua layar dan referensi aset konsisten dengan `DESIGN.md`, verifikasi build & tes, lalu bangun dan verifikasi APK Android rilis.

## 1. Inventaris Aset yang Sudah Tersedia di `mobile/assets/`
Semua aset berikut sudah ada dan siap dipakai (jangan buat ulang dari awal, gunakan file-file ini):

- **App Icons & Splash (`mobile/assets/`):**
  - `icon.png` (1024x1024 RGB, latar emerald `#0e7a52` + simbol putih `#fbfdfc`)
  - `splash-icon.png` (1024x1024 RGBA transparan, simbol `#0e7a52` untuk latar `#edf1ee`)
  - `android-icon-foreground.png` (512x512 RGBA, simbol `#fbfdfc` dalam safe zone)
  - `android-icon-background.png` (512x512 RGB solid `#0e7a52`)
  - `android-icon-monochrome.png` (432x432 RGBA siluet putih dalam safe zone)
  - `favicon.png` (48x48 RGBA)

- **Brand & Onboarding (`mobile/assets/images/`):**
  - `better-life-symbol.png` (512x512 RGBA transparan)
  - `better-life-wordmark.png` (960x300 RGBA transparan, Urbanist + simbol)
  - `get started 1.png` (960x720 RGB, ilustrasi onboarding editorial)

- **Ilustrasi Kategori Menu (`mobile/assets/images/meals/`):**
  - `breakfast.png` (960x640)
  - `lunch.png` (960x640)
  - `dinner.png` (960x640)
  - `snacks.png` (960x640)
  - `drinks.jpg` (960x640)

- **Maskot Better Life (`mobile/assets/images/mascot/`, semua 512x512 RGBA transparan):**
  - `mascot-wave.png` (melambai ramah — untuk Asisten AI & sapaan)
  - `mascot-water.png` (memegang gelas air — untuk pengingat hidrasi)
  - `mascot-celebrate.png` (melompat ceria dengan bintang amber — untuk pencapaian/selesai onboarding)
  - `mascot-bowl.png` (duduk memegang mangkuk sehat — untuk empty state & not found)

## 2. Tugas Implementasi di Kode (`mobile/`)

1. **Daftarkan aset maskot secara statis di `mobile/constants/Assets.tsx`:**
   - Tambahkan `MascotImages` dengan static `require(...)` literal untuk keempat file di `../assets/images/mascot/`:
     - `wave`, `water`, `celebrate`, `bowl`
   - Rapikan komentar usang di atas `MealIllustrations` agar sesuai dengan file aktual (`breakfast.png`, `lunch.png`, `dinner.png`, `snacks.png`, `drinks.jpg`).

2. **Pasang maskot secara proporsional di layar target (patuhi `DESIGN.md`):**
   - `mobile/components/AssistantChat.tsx`: pada `ListEmptyComponent` (kondisi `ready && !messages.length`), ganti kotak ikon daun dengan `MascotImages.wave` (`resizeMode="contain"`, `fadeDuration={Platform.OS === "android" ? 0 : undefined}`, ukuran proporsional ~96x96).
   - `mobile/app/(app)/reminders.tsx`: pada kartu `"Air minum"`, tampilkan `MascotImages.water` secara ringkas di sebelah header/card caption (`resizeMode="contain"`, tanpa mengganggu `ToggleSwitch` atau layout responsif layar kecil).
   - `mobile/app/(onboarding)/plan.tsx`: tampilkan `MascotImages.celebrate` sebagai aksen visual ramah pada layar hasil rencana personalisasi langkah 8/8 (tetap jaga hierarki tombol footer `Mulai Better Life` tetap terlihat nyaman di layar mobile).
   - `mobile/app/+not-found.tsx`: tambahkan `MascotImages.bowl` di atas judul `"Halaman tidak ditemukan"`.
   - `mobile/app/(app)/(tabs)/meals.tsx` dan `mobile/app/(app)/(tabs)/recipes.tsx`: pada state kosong (`listEmpty` saat tidak error), ganti lingkaran ikon kosong menjadi `MascotImages.bowl` (`~84x84`, `resizeMode="contain"`).
   - Pastikan seluruh `Image` baru menggunakan `Platform.OS === "android" ? 0 : undefined` pada `fadeDuration`, `resizeMode="contain"`, tidak memakai em dash (`—`) atau emoji dekoratif pada teks UI baru, dan memenuhi target sentuh/aksesibilitas (`accessibilityElementsHidden` atau `accessibilityLabel` yang jelas).

3. **Pastikan konfigurasi `mobile/app.json` konsisten:**
   - Verifikasi `expo.icon`, `expo.web.favicon`, `expo.android.adaptiveIcon` (`backgroundColor: "#0e7a52"`, `foregroundImage`, `backgroundImage`, `monochromeImage`), dan plugin `expo-splash-screen` (`image: "./assets/splash-icon.png"`, `backgroundColor: "#edf1ee"`).

## 3. Verifikasi Kode, Bundle & Build APK

Jalankan seluruh perintah dari direktori `mobile/`:

1. **Cek statis & unit test:**
   - `npm run typecheck`
   - `npm run lint`
   - `npm test`

2. **Ukur bundel export & pastikan aset baru ikut terpaket (output harus di OS temp, bukan di dalam repo):**
   - `node scripts/measure-export.mjs --export --phase2-baseline`

3. **Bangun file `.apk` Android rilis:**
   - Cek terlebih dahulu apakah lingkungan lokal memiliki Android SDK & Java (`ANDROID_HOME` / `adb` / `gradlew`) atau memakai EAS CLI:
   - **Jika membangun lokal (Android SDK tersedia):**
     1. Pastikan variabel `EXPO_PUBLIC_API_URL` (dari `.env` atau environment) sesuai target backend agar APK tidak bergantung Metro laptop.
     2. Jalankan `npx expo prebuild --platform android --clean` agar `icon.png`, `splash-icon.png`, dan `android-icon-*` terkompilasi ke resource native `android/app/src/main/res/`.
     3. Jalankan Gradle release build: di PowerShell `Push-Location android; .\gradlew assembleRelease; Pop-Location` (atau `./gradlew assembleRelease` di bash).
     4. Catat path APK hasil build (`mobile/android/app/build/outputs/apk/release/app-release.apk`).
   - **Jika Android SDK lokal tidak tersedia dan EAS tersedia:**
     - Jalankan build APK menggunakan profil `production-apk` (atau `preview`) di `mobile/eas.json`: `npx eas build -p android --profile production-apk`.
   - Jika kedua tooling build APK (SDK lokal & autentikasi EAS) belum tersedia di environment saat ini, laporkan kekurangannya secara jujur tanpa memalsukan output build, lalu selesaikan verifikasi `measure-export.mjs` dan `typecheck`/`lint`/`test`.

4. **Verifikasi isi arsip APK (jika file `.apk` berhasil terbentuk):**
   - Jalankan `node scripts/analyze-android-archive.mjs "<path-ke-apk>" --verify-entries` untuk memastikan seluruh aset drawable, font `Urbanist-*.ttf`, dan `assets/index.android.bundle` valid tanpa file korup.
   - Laporkan ringkasan file yang diubah, hasil `typecheck`/`lint`/`test`, hasil `measure-export.mjs`, lokasi `.apk`, dan hasil `analyze-android-archive.mjs`.
````
