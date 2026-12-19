# Panduan Prompt Aset, Maskot & Penerapan ke APK — Better Life

Dokumen ini berisi kumpulan prompt siap pakai untuk membuat aset visual (maskot, ilustrasi menu, cover artikel, dan badge) yang selaras dengan [DESIGN.md](../DESIGN.md), sekaligus panduan lengkap memasangnya ke kode aplikasi (`mobile/`) hingga membangun file `.apk` Android.

---

## 1. Standar Desain & Palet Warna (`DESIGN.md`)

Seluruh aset visual Better Life mengikuti estetika **editorial wellness** bergaya Scandinavian *lineless flat-gouache* yang tenang dan bersih:

| Token | Kode Hex | Peran Visual |
| --- | --- | --- |
| `canvas` | `#edf1ee` | Latar aplikasi utama (cool sage-grey) |
| `surface-card` | `#fbfdfc` | Latar k1000000artu utama |
| `surface-card-2` | `#f0f4f1` | Latar input & tile sekunder |
| `primary` | `#0e7a52` | Aksen emerald utama, daun, elemen aktif |
| `primary-dark` | `#0b6b47` | Tekanan aksen emerald gelap |
| `primary-light` | `#e2f2ec` | Latar lembut mint |
| `block-amber` | `#f3b23c` | Pipi hangat, cahaya pagi, bintang, aksen madu/sitrus |
| `ink` | `#141c18` / `#121a16` | Mata maskot, mangkuk stoneware gelap, kontras utama |
| `block-mist` | `#dfe6e1` | Bayangan lembut & latar netral |

**Aturan Wajib di Semua Prompt:**
- **Tanpa teks, huruf, angka, atau watermark** di dalam gambar.
- **Tanpa garis tepi hitam kasar** (*no harsh black outlines*); gunakan kontras bentuk matte atau kontur hijau gelap sangat lembut bila perlu untuk karakter.
- **Margin aman (15–20%)** di sekeliling subjek agar tetap utuh saat dirender dengan `resizeMode="cover"` maupun `"contain"`.

---

## 2. Kumpulan Prompt Siap Pakai (Copy-Paste)

### A. Prompt Master Maskot Better Life (*Tunas / Sprout Buddy*)

Gunakan prompt ini untuk menjaga karakter maskot konsisten di semua pose.

#### 1) Character Sheet 2×2 (4 Pose Sekaligus)
```text
Generate a clean 2x2 character concept sheet showcasing an adorable, charming mascot for "Better Life", a calm editorial health & nutrition mobile app.
Mascot design: A chubby, round, soft minimalist botanical sprout buddy (a plump soft mint-sage seed/avocado sprout with two cute symmetrical emerald leaves #0e7a52 sprouting from the top of its head echoing a heart-sprout brand mark, tiny stubby arms and legs, sweet minimalist pine-ink dot eyes #141c18 and a warm smile, soft warm amber #f3b23c rosy cheeks). Cute like Headspace/Duolingo forest spirit meets Scandinavian editorial design.
Art style: Flat-gouache editorial illustration matching Kinfolk/Vialo UI aesthetics — soft matte textures, NO harsh black outlines, NO messy 3D shading, NO text, NO labels, NO letters.
Color palette: Uniform calm sage background (#edf1ee), rich emerald (#0e7a52), soft mint (#a9dec7 / #e2f2ec), warm amber (#f3b23c), pine charcoal (#141c18).
Show 4 clean poses arranged neatly in a spacious 2x2 layout with generous spacing between poses:
- Top-left: Mascot waving cheerfully (AI assistant welcome pose)
- Top-right: Mascot hugging a clear glass of water with a mint sprig (hydration reminder pose)
- Bottom-left: Mascot jumping joyfully with tiny golden amber stars #f3b23c (goal/streak celebration pose)
- Bottom-right: Mascot sitting peacefully holding a small matte cream ceramic healthy green bowl (empty state / journal pose)
Aspect ratio: 1:1 square.
```

#### 2) Prompt Pose Tunggal (Jika Ingin Generate Satu per Satu Resolusi Tinggi)

- **Pose 1 — Asisten AI Menyapa (`mascot-wave.png`):**
  ```text
  Single isolated character illustration on a pure flat solid white (#ffffff) background: the adorable chubby mint-sage sprout mascot (#a9dec7 body, #e2f2ec belly) with two symmetrical emerald green leaves (#0e7a52) on top of its head, tiny pine-charcoal dot eyes (#141c18), warm amber cheeks (#f3b23c), waving warmly with one hand and holding a tiny golden sparkle (#f3b23c) in the other. Lineless flat-gouache Scandinavian editorial style, no black outlines, no text, generous 20% empty margin around the character. Aspect ratio 1:1.
  ```

- **Pose 2 — Pengingat Hidrasi (`mascot-water.png`):**
  ```text
  Single isolated character illustration on a pure flat solid white (#ffffff) background: the adorable chubby mint-sage sprout mascot with two emerald leaves (#0e7a52) on top of its head, warm amber cheeks (#f3b23c), hugging a clear glass of fresh water with a green mint leaf sprig. Lineless flat-gouache Scandinavian editorial style, no black outlines, no text, generous 20% empty margin around the character. Aspect ratio 1:1.
  ```

- **Pose 3 — Selebrasi Target & Streak (`mascot-celebrate.png`):**
  ```text
  Single isolated character illustration on a pure flat solid white (#ffffff) background: the adorable chubby mint-sage sprout mascot with two emerald leaves (#0e7a52) on top of its head, happy curved smiling eyes, warm amber cheeks (#f3b23c), jumping joyfully with arms raised surrounded by 3 small golden amber stars (#f3b23c). Lineless flat-gouache Scandinavian editorial style, no black outlines, no text, generous 20% empty margin around the character. Aspect ratio 1:1.
  ```

- **Pose 4 — Santai / Empty State (`mascot-bowl.png`):**
  ```text
  Single isolated character illustration on a pure flat solid white (#ffffff) background: the adorable chubby mint-sage sprout mascot with two emerald leaves (#0e7a52) on top of its head, warm amber cheeks (#f3b23c), sitting peacefully holding a small matte cream ceramic bowl filled with fresh leafy greens. Lineless flat-gouache Scandinavian editorial style, no black outlines, no text, generous 20% empty margin around the character. Aspect ratio 1:1.
  ```

---

### B. Prompt Aset Pendukung Lainnya (Non-Ikon)

#### 1) Cover Editorial Artikel Komunitas (`mobile/app/(app)/community.tsx`)
Ubah topik di dalam kurung siku `[...]` sesuai judul artikel:
```text
Generate a calm Scandinavian editorial flat-gouache spot illustration for a nutrition & wellness article card.
Subject: [contoh 1: A balanced healthy plate divided cleanly with grilled salmon, leafy greens, and steamed rice beside a glass of water / contoh 2: A sleek glass water carafe with lemon slices and mint leaves next to an open minimalist notebook / contoh 3: Fresh local market produce in a woven tote bag — tempeh, eggs, spinach, tomatoes, and brown rice / contoh 4: Minimalist white running sneakers beside a botanical green leaf path under a warm amber morning sun].
Style: Lineless flat-gouache editorial illustration, soft matte textures, NO black outlines, NO text, NO numbers, NO borders.
Color palette: Calm sage-mint background (#edf1ee and #e2f2ec), deep emerald (#0e7a52), warm amber (#f3b23c), pine charcoal (#141c18).
Aspect ratio: 16:9 horizontal landscape, clean composition with breathing room.
```

#### 2) Badge Pencapaian & Streak (`mobile/app/(app)/analytics.tsx`)
```text
Generate a clean minimalist circular enamel-badge illustration on a pure flat solid white (#ffffff) background for a wellness achievement milestone.
Subject: A matte circular emerald (#0e7a52) and cream (#fbfdfc) medallion featuring [contoh: a golden amber flame #f3b23c / a sprouting two-leaf emblem / a clear water droplet with mint leaf / minimalist walking footsteps] in the center with a thin warm amber (#f3b23c) accent ring.
Style: Flat editorial vector-gouache aesthetic, subtle matte texture, NO 3D metallic bevels, NO text, NO numbers, NO drop shadows outside the badge. Aspect ratio 1:1.
```

#### 3) Ilustrasi Meal Planner 7 Hari & Premium (`mobile/app/(app)/meal-planner.tsx` & `upgrade.tsx`)
```text
Generate a clean editorial wellness illustration for a 7-day meal planning card in a health app.
Subject: A neat flat-lay composition of three small matte ceramic meal bowls (oatmeal berry, herb chicken rice bowl, warm tofu curry), a linen napkin, and a small Kraft paper market list with a sprig of herbs on a pale oak tray.
Style: Lineless flat-gouache editorial illustration, soft matte textures, NO black outlines, NO readable text, NO labels.
Color palette: Cool sage-mint backdrop (#e2f2ec and #edf1ee), deep emerald (#0e7a52), warm amber (#f3b23c), cream (#fbfdfc).
Aspect ratio: 3:2 horizontal landscape.
```

#### 4) Prompt untuk Coding Agent — Maskot SVG Vektor + Animasi Reanimated
Jika ingin maskot super ringan, tajam di resolusi apa pun, dan bergerak lembut tanpa menambah ukuran APK:
```text
Buatkan komponen React Native `SproutMascot.tsx` di `mobile/components/ui/` menggunakan `react-native-svg` dan `react-native-reanimated`.
Spesifikasi:
- Karakter: maskot tunas bundar lucu dengan 2 daun emerald (#0e7a52) di atas kepala, badan mint (#bce6d2) dengan perut lembut (#e2f2ec), mata titik (#141c18), senyum tipis (#141c18), dan pipi amber (#f3b23c).
- Props: `pose: "wave" | "water" | "celebrate" | "bowl"`, `size?: number`, `animate?: boolean`.
- Animasi (wajib hormati `useReducedMotion()`): napas halus naik-turun (`translateY` 2px dengan `withRepeat` + `Easing.inOut(Easing.sin)`) dan goyang daun lembut (`rotate` ±3 deg).
- Pastikan tidak menggunakan teks/emoji dan tetap ramah aksesibilitas (`accessible={false}` atau `accessibilityLabel`).
```

---

## 3. Persiapan & Optimasi File Aset Sebelum Masuk APK

Setelah gambar selesai digenerate:

1. **Samakan format, dimensi, dan transparansi:**
   - **Maskot & Badge** (`mascot-*.png`, `badge-*.png`): Format **PNG RGBA transparan** ukuran **`512×512` px** (cukup tajam untuk layar 3x tanpa membebani APK). Hapus latar putih/abu di sekitar karakter agar menyatu mulus di atas kartu `#fbfdfc` maupun kanvas `#edf1ee`.
   - **Cover Artikel / Meal / Hero** (`*.png` atau `*.jpg`): Ukuran **`960×640` px (3:2)** atau **`960×540` px (16:9)**. Untuk foto/ilustrasi penuh tanpa transparansi, JPEG kualitas `90–92` atau PNG terkompresi menjaga ukuran APK tetap ramping.
   - **App Icon & Splash**:
     - `mobile/assets/icon.png`: `1024×1024` px (RGB tanpa transparan untuk iOS/launcher).
     - `mobile/assets/splash-icon.png`: `1024×1024` px PNG transparan.
     - `mobile/assets/android-icon-foreground.png`: `512×512` px PNG transparan (pastikan objek berada di dalam area aman **~52–60% tengah** agar tidak terpotong mask lingkaran/squircle Android).
     - `mobile/assets/android-icon-background.png`: `512×512` px RGB solid `#0e7a52`.
     - `mobile/assets/android-icon-monochrome.png`: `432×432` px PNG transparan putih solid.

2. **Simpan aset ke folder yang tepat di `mobile/assets/`:**
   - Maskot: `mobile/assets/images/mascot/` (`wave.png`, `water.png`, `celebrate.png`, `bowl.png`)
   - Cover artikel / badge: `mobile/assets/images/editorial/` atau `mobile/assets/images/badges/`
   - Ilustrasi makan: `mobile/assets/images/meals/`

3. **Daftarkan aset secara statis di `mobile/constants/Assets.tsx`:**
   Metro bundler **hanya** membundel gambar yang dipanggil dengan `require("...")` literal statis (jangan memakai variabel dinamis di dalam `require(...)`). Contoh penambahan di [Assets.tsx](../mobile/constants/Assets.tsx#L512-L532):

   ```ts
   export const MascotImages = {
     wave: require("../assets/images/mascot/wave.png"),
     water: require("../assets/images/mascot/water.png"),
     celebrate: require("../assets/images/mascot/celebrate.png"),
     bowl: require("../assets/images/mascot/bowl.png"),
   } as const;
   ```

---

## 4. Pemasangan di Layar Aplikasi (`mobile/`)

Jika ingin memasang maskot & aset baru ke layar yang sudah ada:

| Lokasi File | Cara Pemasangan |
| --- | --- |
| [AssistantChat.tsx](../mobile/components/AssistantChat.tsx#L270-L288) | Ganti kotak ikon daun pada empty state chat dengan `<Image source={MascotImages.wave} style={{ width: 96, height: 96 }} resizeMode="contain" />` |
| [plan.tsx](../mobile/app/(onboarding)/plan.tsx#L97-L108) | Tampilkan `MascotImages.celebrate` di samping ringkasan rencana nutrisi langkah 8/8 |
| [reminders.tsx](../mobile/app/(app)/reminders.tsx) | Tambahkan `MascotImages.water` di kartu pengaturan pengingat air minum |
| [+not-found.tsx](../mobile/app/+not-found.tsx#L7-L20) | Tambahkan `MascotImages.bowl` di atas judul "Halaman tidak ditemukan" |
| [community.tsx](../mobile/app/(app)/community.tsx) | Tambahkan properti `image` opsional per artikel dan render thumbnail cover di atas judul artikel |

> **Catatan SVG:** Konfigurasi [metro.config.js](../mobile/metro.config.js#L16-L53) sudah memakai `react-native-svg-transformer`, sehingga file `.svg` yang diletakkan di `mobile/assets/images/` bisa langsung di-import sebagai komponen React (`import MascotSvg from "../assets/images/mascot.svg";`).

---

## 5. Cara Penerapan & Build Menjadi `.apk`

Setelah aset dipasang dan direferensikan di kode, ikuti alur berikut dari folder `mobile/`:

### Langkah 1 — Verifikasi Kode & Aset
Pastikan tidak ada import salah, error TypeScript, atau lint error sebelum proses build:

```powershell
cd "C:\DaffaP\VSC Daff\better life\mobile"
npm run typecheck
npm run lint
npm test
```

### Langkah 2 — Pastikan Variabel Lingkungan API Tersedia
Seperti dicatat di [DEPLOYMENT.md](../DEPLOYMENT.md#L46-L53), APK mandiri tidak membaca Metro laptop, jadi atur `EXPO_PUBLIC_API_URL` (URL HTTPS backend) pada `.env` atau *EAS Environment Variables* sebelum build.

### Langkah 3 — Pilih Metode Build `.apk`

#### Opsi A: Build Cloud via EAS (Direkomendasikan)
Profil build APK sudah tersedia di [eas.json](../mobile/eas.json#L6-L32):
- `preview`: APK internal testing (`buildType: "apk"`).
- `production-apk`: APK release siap pasang langsung di perangkat (`buildType: "apk"`).
- `production`: App Bundle `.aab` untuk Google Play Store (`buildType: "app-bundle"`).

Jalankan dari `mobile/`:

```powershell
# Login EAS jika belum
npx eas login

# 1) Build APK Preview (pengujian internal)
npx eas build -p android --profile preview

# 2) Atau build APK Production (signed release)
npx eas build -p android --profile production-apk
```

Saat build selesai, EAS memberi tautan unduh file `.apk` yang bisa langsung diinstal ke HP Android. Konfigurasi di [app.json](../mobile/app.json#L34-L49) otomatis menjalankan `enablePngCrunchInReleaseBuilds`, `enableShrinkResourcesInReleaseBuilds`, dan dukungan `webpEnabled` untuk menekan ukuran aset gambar di dalam APK.

#### Opsi B: Build APK Lokal (Gradle / Android SDK di Komputer)
Cocok bila Anda ingin mengompilasi `.apk` langsung di mesin sendiri tanpa antre cloud:

```powershell
cd "C:\DaffaP\VSC Daff\better life\mobile"

# Generate ulang proyek native android/ agar icon, adaptiveIcon, dan splash-icon terbaru ikut masuk
npx expo prebuild --platform android --clean

# Build APK Release
Push-Location android
.\gradlew assembleRelease
Pop-Location
```

Hasil APK lokal akan berada di:
`mobile/android/app/build/outputs/apk/release/app-release.apk`

> **Penting:** Setiap kali mengubah aset di `app.json` (`icon.png`, `splash-icon.png`, atau `android-icon-*`), wajib jalankan ulang `npx expo prebuild --platform android --clean` (atau build ulang lewat `eas build`) karena aset launcher & splash dikompilasi ke resource native Android (`res/mipmap-*` / `res/drawable-*`), bukan hanya JS bundle.

### Langkah 4 — Verifikasi Isi APK, Instal, & Uji Performa
Project ini sudah memiliki script verifikasi khusus di [RELEASE_PROFILING.md](../mobile/RELEASE_PROFILING.md):

```powershell
cd "C:\DaffaP\VSC Daff\better life\mobile"

# 1. Periksa isi arsip APK (cek ukuran font, bundle Hermes, dan drawable aset)
node scripts/analyze-android-archive.mjs "<path-ke-file.apk>" --verify-entries

# 2. Instal ke HP Android via USB Debugging
adb install -r "<path-ke-file.apk>"

# 3. Ukur startup time, RAM, dan frame rate di perangkat asli
node scripts/adb-profile.mjs --package com.daff77.betterlife --iterations 5
```
