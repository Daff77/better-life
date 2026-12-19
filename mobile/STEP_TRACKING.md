# Pelacakan langkah

Kartu Langkah di Beranda membuka `/steps`. Pengguna dapat mengaktifkan sensor, menyinkronkan riwayat, menghentikan pelacakan, atau memasukkan total harian.

- Saat aplikasi aktif, hitungan berubah setiap kali sensor mengirim data. Beberapa HP mengirim beberapa langkah sekaligus. Perubahan disimpan setiap 10 detik atau setelah 25 langkah, mana yang lebih dulu. Sinkronisasi sensor rutin dibatasi sekali setiap 20 detik. Saat aplikasi masuk latar belakang atau pelacakan berhenti, aplikasi segera mencoba menyimpan dan mengirim perubahan tersisa.
- iOS: Core Motion menyediakan total sejak tengah malam, dibaca kembali saat aplikasi aktif.
- Android: Health Connect dibaca dengan izin `READ_STEPS`, menggunakan agregasi total untuk menghindari penjumlahan record tumpang tindih dari beberapa sumber. Riwayat memerlukan penyedia data langkah yang menulis ke Health Connect; ketersediaan Health Connect saja tidak menjamin ada data.
- Di Android tanpa sensor penghitung langkah, Better Life masih bisa membaca total dari Health Connect saat aplikasi dibuka kembali atau pengguna mengetuk **Perbarui langkah**. Sumbernya bisa berupa jam tangan yang mengirim data ke Health Connect.
- Expo Sensors 58 di Android mengirim nilai awal 1 setiap kali sensor didaftarkan. Better Life memakai nilai itu sebagai titik awal sehingga membuka ulang sensor saat HP diam tidak menaikkan total. Periksa lagi perilaku ini saat memperbarui Expo Sensors.
- Tidak ada layanan penghitung langkah milik Better Life yang berjalan terus setelah aplikasi ditutup. Langkah yang terlewat dilengkapi dari riwayat yang tersedia ketika aplikasi dibuka kembali. Tanpa riwayat, aplikasi hanya menjamin penghitungan selama sensor aktif.
- Data tersimpan lokal per akun dan tanggal kalender perangkat: SecureStore di Android/iOS dan localStorage di web. Perangkat menyimpan aktivitas per ID akun. Aplikasi mengirim aktivitas ke backend dan mencoba lagi ketika koneksi tersedia. Perangkat baru memuat total yang tersimpan di server.
- Tidak ada batas 8.000 langkah. Target tetap 6.000, sedangkan progres visual maksimal 100%.
- Total manual dan sensor memakai angka terbesar, tidak dijumlahkan. Total manual dapat dikoreksi turun, tetapi tidak menghapus langkah dari sensor.
- Preferensi aktif/nonaktif disimpan per akun. Pergantian hari membuat catatan baru dan mengganti langganan sensor; pergantian akun menghentikan listener akun sebelumnya. Menonaktifkan pelacakan menghentikan pembacaan aplikasi, tanpa mencabut izin sistem atau menghapus data.

## Menjalankan di HP

Gunakan build native Better Life yang menyertakan modul Health Connect. Setelah memasang build pengembangan, `npm run android` dapat membuka proyek di aplikasi tersebut.

Dengan Android SDK dan HP/emulator yang terhubung, jalankan dari folder `mobile`:

```sh
npx expo run:android
```

Build iOS memerlukan macOS/Xcode atau layanan build iOS. Setelah terpasang, buka Beranda > Langkah > Aktifkan pelacakan langkah, berikan izin aktivitas fisik dan, pada Android yang mendukungnya, izin baca langkah Health Connect.

Sebelum distribusi publik, verifikasi halaman penjelasan izin/kebijakan privasi dari dialog Health Connect dan deklarasi akses data kesehatan sesuai kebutuhan distribusi aplikasi.

### Uji pada HP fisik

1. Aktifkan pelacakan, tolak izin, lalu periksa bahwa total manual tetap dapat disimpan. Izinkan kembali melalui pengaturan HP dan buka aplikasi.
2. Dengan HP diam, ketuk **Perbarui langkah** tiga kali. Pastikan angka tetap sama jika riwayat perangkat juga tetap.
3. Bawa HP dan berjalan 30 langkah dengan aplikasi aktif. Tunggu pembaruan sensor, lalu bandingkan angka di Beranda dan layar Langkah. Gunakan akun dengan total manual nol agar hasil sensor terlihat.
4. Matikan layar dan berjalan lagi. Setelah membuka aplikasi, bandingkan total dengan sumber riwayat perangkat. Di Android, tunggu penyedia selesai menulis ke Health Connect dan ketuk **Perbarui langkah**.
5. Ketuk **Hentikan pelacakan**, tutup dan buka aplikasi. Pastikan pembacaan otomatis tetap berhenti sampai diaktifkan kembali.

## Uji perangkat 19 Desember 2026

Layar Langkah, hook pelacakan, penyimpanan lokal dan sensor dijalankan dengan akun uji terpisah melalui Metro pada build pengembangan yang sudah terpasang di Xiaomi 14T, Android 16. Uji ini tidak mencakup APK rilis, layanan sinkronisasi akun produksi atau iOS.

- Izin aktivitas fisik dan baca langkah Health Connect berhasil diberikan melalui dialog sistem. Android mengonfirmasi sensor terdaftar.
- Saat berjalan, sensor mengirim data secara berkelompok dengan selang sekitar 10 detik. Kenaikan di layar sesuai selisih bacaan sensor. Jumlah langkah fisik tidak dihitung secara independen.
- Saat riwayat lebih tinggi, hasil di layar mengikuti total harian Health Connect. Setelah perbaikan, tiga pembaruan berturut-turut saat diam mempertahankan angka yang sama tanpa mendaftarkan ulang sensor.
- **Hentikan pelacakan** melepaskan sensor. Setelah aplikasi dijalankan ulang, angka terakhir tetap ada dan pelacakan tetap nonaktif.
- Uji terpisah masih diperlukan untuk berjalan dengan layar mati, mencabut izin di pengaturan dan memulihkan data dari penyedia eksternal.

## Hasil validasi historis sebelum audit 12 Desember 2026

- PASS: `npm run typecheck`.
- PASS: 41 tes mobile, termasuk sumber sensor tiruan, izin ditolak/permanen, Expo Go Android, riwayat iOS/Android, pelepasan listener, isolasi akun/tanggal, penulisan bersamaan, dan kegagalan storage.
- PASS: `npm run build` untuk web dan ekspor bundle Android. Ekspor bundle bukan kompilasi APK native.
- PASS: introspeksi konfigurasi Expo menghasilkan izin `ACTIVITY_RECOGNITION`, `health.READ_STEPS`, dan deskripsi izin gerak iOS.
- PASS: Playwright pada build web, validasi input kosong/negatif, Enter untuk menyimpan, total 12.345, persistensi setelah reload, penanganan kegagalan storage, pergantian tanggal, isolasi akun, kartu Beranda dan tombol kembali, tanpa runtime error.
- React Doctor seluruh proyek: 51/100, dengan temuan lama pada layar lain. Temuan kompleksitas pada layar langkah sudah diperbaiki; tidak ada temuan untuk file fitur langkah baru pada pemeriksaan terakhir.
- ESLint proyek belum mengonfigurasi pemeriksaan file TypeScript; hasil file diabaikan tidak dihitung sebagai bukti lint lolos.

## Delivery Gate antislop, lingkup layar langkah

Design Read: mengikuti `DESIGN.md`, Urbanist, canvas hijau pucat, aksen hijau untuk tindakan dan progres. ENERGY 1 / RHYTHM 2 / MOTION 1. Angka langkah menjadi fokus; jarak memisahkan ringkasan, sensor, dan input manual. Tidak membuat aset visual baru.

- PASS, Hard Gate perangkat lunak: tidak ada klaim statistik fiktif, aset baru, link mati, atau kontrol web tanpa perilaku. Loading/error/empty state tersedia. Build dijalankan, kontrol web diuji lewat Playwright, input dioperasikan lewat keyboard, dan overflow diuji pada 320/390/1280 px. Pengujian perangkat native dibatasi secara eksplisit di atas.
- PASS, Purpose Gate: kartu digunakan untuk ringkasan angka, progres untuk target harian, dan warna hijau untuk status/tindakan sesuai desain produk. Tidak menambahkan gradient, glow, ilustrasi, badge dekoratif, atau animasi baru.
- PASS, Liveliness: dials ditetapkan, angka harian menjadi titik fokus, ruang antarkelompok bersifat struktural, serta warna dan bentuk kontrol memakai identitas Better Life yang ada.
- PASS, Craftsmanship: tampilan diperiksa lewat screenshot mobile; layout diuji pada tiga lebar; teks muted/canvas 5,73:1 dan primary/canvas 4,69:1 lewat contrast-check.py. Tindakan menyimpan menampilkan keberhasilan hanya setelah storage berhasil. Sensor dan manual tidak menghitung langkah yang sama dua kali.

## Referensi API

- [Expo Pedometer](https://docs.expo.dev/versions/latest/sdk/pedometer/)
- [Expo Sensors](https://docs.expo.dev/versions/latest/sdk/sensors/)
- [React Native Health Connect](https://matinzd.github.io/react-native-health-connect/docs/get-started/)
