# Audit pengaturan profil Better Life

21 Desember 2026 · Tinjauan kode [layar Profil](../../mobile/app/%28app%29/%28tabs%29/profile.tsx) dan [penyimpanan personalisasi](../../mobile/stores/useOnboardingStore.ts). Audit ini tidak menguji perangkat atau layanan penghapusan data.

Pertahankan ringkasan target makro dan pratinjau kalori sebelum menyimpan. Prioritas utama adalah memastikan pengguna dapat menghapus akun dan memahami perubahan data yang memengaruhi target.

## Navigasi yang disarankan

Gunakan ikon roda gigi berlabel aksesibilitas **Pengaturan** di kanan atas Profil, seperti [Lifesum](https://help.lifesum.com/en/article/where-can-i-find-my-settings-10hht1y/). Pindahkan pensil **Ubah data dan target** ke kartu identitas agar tetap bisa dibuka dengan satu ketukan. Pertahankan gaya visual Better Life dan baris tanpa subjudul. Sesuai [panduan Apple](https://developer.apple.com/design/human-interface-guidelines/settings), batasi jumlah pilihan dan ikuti preferensi sistem.

| Menu | Isi saat dibuka |
| --- | --- |
| Pola makan dan alergi | Pilihan diet dan bahan yang dihindari |
| Pengingat | Jadwal makan dan minum dari [layar pengingat](../../mobile/app/%28app%29/reminders.tsx) |
| Langkah dan perangkat | Status sensor, izin aktivitas dan Health Connect dari [layar Langkah](../../mobile/app/%28app%29/steps.tsx). Pertahankan pembaruan otomatis. |
| Akun dan data | Ekspor, pemulihan, keluar akun dan area terpisah untuk tindakan penghapusan |
| Bantuan | Panduan, kontak dan informasi aplikasi |

## P0 · Sebelum rilis ke toko aplikasi

**Pisahkan penghapusan akun dari pengosongan jurnal.** Profil menyediakan ekspor, pemulihan, pengosongan jurnal, dan keluar akun, tetapi tidak menampilkan cara meminta penghapusan akun (baris 583–612). Untuk aplikasi yang mendukung pembuatan akun, [Apple](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion) mewajibkan pengguna dapat memulai penghapusan di aplikasi. [Google Play](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en) juga meminta jalur web untuk mengajukan penghapusan akun dan data terkait.

Tambahkan **Akun dan data → Hapus akun**. Jelaskan data yang dihapus, data yang harus disimpan beserta alasannya, dan waktu penyelesaian sebelum konfirmasi. Verifikasi jalur web saat pengguna sudah mencopot aplikasi. Pastikan **Kosongkan jurnal** tetap mempertahankan akun.

## P1 · Perbaiki penyuntingan profil

- **Edit tanggal lahir secara langsung.** Formulir mengubah tahun lahir berdasarkan selisih usia sambil mempertahankan hari dan bulan. Jika hasilnya tidak valid, pengguna diminta mengulang personalisasi (baris 171–188). Gunakan tanggal lahir sebagai satu-satunya masukan dan tampilkan usia hasil perhitungan. Uji tanggal 29 Februari dan hari sebelum ulang tahun.
- **Jelaskan dasar target kalori.** [MyFitnessPal](https://support.myfitnesspal.com/hc/en-us/articles/360032625391-How-does-MyFitnessPal-calculate-my-initial-goals/) memperhitungkan aktivitas dan laju perubahan berat. [Cronometer](https://support.cronometer.com/hc/en-us/articles/31975503009044-Energy-Target) menampilkan hubungan sasaran berat, laju perubahan, dan target energi. Di Better Life, berat sasaran disimpan tetapi tidak diteruskan ke perhitungan pratinjau maupun saat menyimpan (Profil baris 120–126 dan penyimpanan baris 250–256). Beri keterangan **“Berat sasaran dipakai untuk memantau progres. Mengubah angka ini saja tidak mengubah target kalori.”** Tampilkan target lama dan baru sebelum konfirmasi.
- **Beri akses langsung ke pola makan dan alergi.** Data ini sudah tersimpan dalam `dietType` dan `allergies`, tetapi Profil hanya menyediakan jalur kalibrasi ulang (baris 559–565). Tambahkan baris **Pola makan dan alergi** dengan ringkasan pilihan. Pastikan penyuntingannya mempertahankan data tubuh dan tujuan.

## P2 · Rapikan daftar

[Android Developers](https://developer.android.com/design/ui/mobile/guides/patterns/settings) menyarankan kelompok kecil yang relevan dan teks pendamping untuk pilihan aktif. Daftar saat ini mencampur Premium, analitik, artikel, pengingat, bantuan, dan tindakan akun (baris 519–613). Gunakan lima menu di atas. Tampilkan status pengingat di layar jadwal. Letakkan pintasan Premium, analitik, dan artikel di luar daftar pengaturan.
