# Audit tata letak Better Life

20 Desember 2026 · [perf/phase-3, d91c91f](https://github.com/Daff77/better-life/commit/d91c91f233059fbfa8e662cd3ba9eeba52997043)

**Dua alur belum bisa diselesaikan pada layar pendek dalam uji web.** Perbaiki panel Catat makan dan Ubah target terlebih dahulu. Pada ponsel, legenda Analitik Premium juga kehilangan sebagian maknanya. Pertahankan ilustrasi kategori yang sudah dikembalikan dan susunan navigasi utama.

## Cara membaca hasil

- Ditinjau 21 berkas halaman di `mobile/app` dan komponen bersama untuk navigasi, header, panel, serta formulir. Rute masuk awal mengalihkan pengguna sesuai status akun. Lima berkas `_layout` tidak dihitung sebagai halaman.
- Pengukuran otomatis mencakup 48 kondisi halaman atau panel pada setiap ukuran 320×568, 360×800, 412×915, 768×1024 dan 1280×800. Ada 240 rekaman dimensi dan pemeriksaan visual terarah. Uji tambahan meliputi 360×640, nama panjang, simulasi sentuhan, gulir sampai akhir daftar dan kegagalan gambar jaringan.
- Pengujian memakai ekspor Expo Web di Chromium dengan backend lokal sementara dan akun sintetis. Respons status Premium disimulasikan untuk memeriksa tampilan. Permintaan keluar diblokir. Area gambar kosong menunjukkan perilaku saat gambar gagal dimuat. Kondisi jaringan normal perlu diperiksa terpisah.
- Ukuran di bawah dalam piksel CSS. HP tidak terhubung ke ADB. Temuan perlu direproduksi di APK, terutama bilah sistem, keyboard, skala font dan izin sensor. Tidak ada pembayaran, login Google nyata atau pengiriman foto ke layanan AI. Audit ini tidak menyatakan semua aksi telah diuji.

## Temuan menurut dampak

### 1. Tombol Simpan di luar panel

| Alur dan cara mengulang | Hasil pengukuran | Bukti |
| --- | --- | --- |
| Catat makan → tekan + di menu pertama → gulir ke bawah | Pada 320×568 pusat tombol ada di y=698. Pada 360×640 batas atas tombol ada di y=664 meski sudah disapu ke atas. Pada 360×800 tombol terlihat. | [320×568](layout-d91c91f/320x568-log-scroll.png) · [360×640 setelah sapuan](layout-d91c91f/360x640-log-touch.png) · [360×800](layout-d91c91f/360-log-meal.png) |
| Profil → Ubah target → gulir sampai bawah | Pada 320×568 pusat tombol ada di y=653. Pada 360×640 dan 360×800 tombol bisa dijangkau. | [320×568](layout-d91c91f/320x568-edit-scroll.png) |

Di [MealLogModal](../../mobile/components/ui/MealLogModal.tsx#L458) dan [Profil](../../mobile/app/%28app%29/%28tabs%29/profile.tsx#L616), panel luar memotong konten melebihi tinggi maksimum. Di 320×568 area gulir Catat makan setinggi 583 px untuk isi 583 px. Area gulir Profil setinggi 533 px untuk isi 533 px. Keduanya tidak punya sisa jarak gulir meski formulir lebih tinggi dari panel. [ModalSheet](../../mobile/components/ui/ModalSheet.tsx#L281) juga merender pegangan di atas konten.

**Percobaan lokal.** Setelah membatasi tinggi area isi sesuai ruang yang tersisa dan mengizinkan pembungkusnya menyusut, kedua formulir dapat digulir hingga Simpan terlihat. Pusat label masing-masing berpindah ke y=526 dan y=517. [Simulasi Catat makan](layout-d91c91f/320-bound-meals.png) · [Simulasi Ubah target](layout-d91c91f/320-bound-profile.png). Percobaan hanya dilakukan pada tampilan sementara di browser. Kode APK tetap sama.

**Usulan implementasi.** Hitung ruang untuk pegangan, header, keyboard dan area aman. Beri batas tinggi ke seluruh rantai pembungkus hingga bagian isi. Pertahankan satu area gulir vertikal. Letakkan Simpan di kaki panel selama ruang mencukupi. Pada tinggi sangat pendek, izinkan seluruh formulir beserta aksi terakhir digulir. Jangan mengandalkan angka tinggi dari simulasi. [React Native menjelaskan batas tinggi ScrollView](https://reactnative.dev/docs/scrollview) dan [penyesuaian terhadap keyboard](https://reactnative.dev/docs/keyboardavoidingview). [Material Components](https://github.com/material-components/material-components-android/blob/master/docs/components/BottomSheet.md#modal-bottom-sheet) menjadi acuan perilaku panel modal.

### 2. Legenda Analitik Premium terpotong

[Legenda](../../mobile/app/%28app%29/analytics.tsx#L954) membentuk satu baris selebar 455 px yang dimulai di x=33. Pada 320 px teks untuk warna oranye dan abu-abu hilang. Pada 412 px kategori terakhir tetap hilang. Grafik boleh digeser, tetapi pengguna harus bisa membaca semua arti warna tanpa menggeser grafik. [Bukti 320 px](layout-d91c91f/320-legend-natural.png) · [Bukti 412 px](layout-d91c91f/412-legend-natural.png).

Batasi lebar kelompok legenda sesuai kartu dan biarkan empat label membentuk dua baris atau lebih. Singkat rentang hari menjadi “14–20 Des 2026”. Gunakan “Belum tercatat” secara konsisten menggantikan “No Data Logged”. [Panduan reflow W3C](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html) menjadi acuan pemeriksaan versi web pada 320 px.

### 3. Label penting terpotong dan isi kartu terlalu padat

- Judul [Rencana makan](layout-d91c91f/320-planner-pro.png) menyisakan “Rencana m...” saat tombol Preferensi tampil. [Header bersama](../../mobile/components/ui/Header.tsx#L57) membatasi judul dan subjudul masing-masing satu baris. Beri ruang dua baris atau pindahkan aksi sekunder ke baris berikutnya. Terapkan juga pada Premium dan detail resep.
- Di [Edit jurnal](layout-d91c91f/320-edit-journal.png) dan [Cadangan](layout-d91c91f/320-backup.png), tampilkan “Simpan” dan “Pulihkan” secara utuh. Pertahankan nama lengkap untuk pembaca layar. Hindari mengecilkan huruf.
- Di [daftar menu 320 px](layout-d91c91f/320-mealrow.png) lebar nama hanya 82 px karena gambar dan dua tombol sejajar. Pada 360 px tersedia 122 px. Tempatkan harga dan aksi di baris berikutnya saat judul mulai sulit dikenali. Pertahankan tombol favorit terpisah dari pencatatan.
- Saat URL gambar ada tetapi gagal dimuat, kartu menampilkan bidang kosong. [MealCard](../../mobile/components/ui/MealCard.tsx#L63), [RecipeCard](../../mobile/components/ui/RecipeCard.tsx#L65) dan [detail resep](../../mobile/app/%28app%29/recipe-detail.tsx#L121) dapat memakai gambar kategori lokal melalui [Image.onError](https://reactnative.dev/docs/image#onerror). Kembalikan percobaan URL saat item berganti.

## Hasil per kelompok halaman

| Halaman atau kondisi | Penilaian dan tindak lanjut |
| --- | --- |
| Rute awal dan pembukaan | Pengalihan akun masuk dan pengguna baru diperiksa. Opening khusus Android perlu diuji saat aplikasi dibuka dari keadaan tertutup. |
| Mulai, masuk, daftar 1–3 | Aksi utama tetap terlihat. Pada 320×568 tombol Google di bawah “ATAU” baru terlihat penuh setelah digulir. Kurangi jarak vertikal pada layar pendek. [Awal](layout-d91c91f/320-login.png) · [Setelah digulir](layout-d91c91f/320-login-end.png) |
| Personalisasi 1–7 dan hasil | Tujuan, metrik tubuh, profil biologis, tanggal lahir, memasak, diet, alergi dan hasil dapat dilalui. Footer tetap terlihat. Uji lagi input tanggal dengan font besar dan keyboard terbuka. |
| Beranda dan jurnal | [Lima kategori](layout-d91c91f/360-home-journal.png) tetap jelas. Kartu terakhir dapat digulir melewati navigasi bawah. Pendekkan label Simpan Perubahan. |
| Catat makan, daftar kosong, ketik sendiri | Prioritas pertama. Tombol hilang di layar pendek. Saat mengetik sendiri pada 360×800, tepi bawah tombol sudah terpotong. Pertahankan pilihan waktu dan porsi yang bisa diperiksa sebelum mencatat. |
| Resep, pencarian kosong, tambah resep | [Aksi saat kosong](layout-d91c91f/320-recipes-empty-end.png) dapat dicapai. [Simpan resep](layout-d91c91f/320x568-newrecipe-scroll.png) berada tepat di tepi bawah. Tambah ruang aman. Sejajarkan kaki kartu pada kisi lebar jika judul berbeda panjang. |
| Detail resep dan resep hilang | Halaman resep hilang memiliki jalan kembali. Di [timer](layout-d91c91f/320-timer.png) angka dan tombol mulai terlihat, tetapi judul menjadi “Timer M...”. Pakai “Timer” saat sempit. |
| Profil, ubah target, panduan, tentang, cadangan | Prioritas pertama untuk Ubah target. [Nama dan email panjang](layout-d91c91f/320-longprofile.png) membuat alamat terpecah di tengah kata. Pindahkan email ke baris selebar kartu. Panduan dan Tentang dapat ditutup. |
| Langkah | Angka, target dan status web terlihat. Posisi tombol izin dan Health Connect pada Android perlu diuji saat izin ditolak dan ketika pelacakan aktif. |
| Analitik gratis dan Premium | Format tanggal pada ringkasan gratis terpecah di 320 px. Perbaiki legenda Premium sesuai temuan 2. |
| Asisten, riwayat dan foto | Kolom pesan serta aksi galeri dan kamera tersedia sesuai status pengguna. Uji ulang setelah keyboard muncul. Singkat petunjuk porsi dan pertahankan tinjauan sebelum menyimpan. |
| Artikel dan tips | Kartu artikel dan kondisi pencarian kosong dapat dibaca. Gunakan “Cari artikel” agar petunjuk tidak terpotong. |
| Rencana makan dan preferensi | Judul terpotong. Tombol susun jadwal terlihat pada dialog preferensi. Jadwal berisi dan penggantian menu belum divalidasi dengan data Premium nyata. |
| Pengingat dan pemilih jam | [Dua nama pengingat](layout-d91c91f/320-reminders-end.png) terpotong pada 320 px. Izinkan dua baris. Waktu, sakelar dan aksi pemilih jam tetap terlihat. |
| Premium dan kembalinya checkout | Judul Premium perlu ruang di samping Pulihkan. Kondisi checkout dibatalkan menampilkan kedua pilihan kembali. Pembayaran sukses belum diuji. |
| Kegagalan Google dan halaman tidak ditemukan | Pesan dan aksi pemulihan terlihat. Alur keberhasilan autentikasi Google belum diuji. |

## Rekomendasi berdasarkan referensi

- **Pertahankan akses kamera di beranda.** Di hasil foto, tampilkan porsi, makanan yang dikenali dan total sebelum pencatatan. [Cronometer](https://support.cronometer.com/hc/en-us/articles/39013533811092-Mobile-Photo-Logging) menyediakan tinjauan dan koreksi porsi. [MyFitnessPal](https://support.myfitnesspal.com/hc/en-us/articles/360045761612-How-to-use-the-Meal-Scanner) juga menyediakan pencarian jika makanan terlewat. Lihat [catatan riset tiga produk](REFERENSI_ALUR_MAKAN.md).
- **Pertahankan navigasi adaptif.** Empat tab di bawah pada ponsel beralih ke navigasi atas dan pintasan samping mulai 768 px. Uji tinggi ruang yang tersisa saat keyboard aktif. [Android mendokumentasikan navigasi adaptif](https://developer.android.com/develop/ui/compose/layouts/adaptive/build-adaptive-navigation) dan [pengelompokan tinggi serta lebar jendela](https://developer.android.com/develop/ui/compose/layouts/adaptive/use-window-size-classes).
- **Periksa area sentuh asli.** [Android menyarankan minimal 48×48 dp](https://developer.android.com/guide/topics/ui/accessibility/apps). Sebagian kontrol beranda memakai 44×44. Sakelar pengingat terlihat 48×28 di web dan [punya tambahan area tekan](../../mobile/components/ui/Surface.tsx#L846). [React Native membatasi perluasan area tekan pada batas induk](https://reactnative.dev/docs/pressable). Ukur pada perangkat sebelum menyimpulkan ukurannya.
- **Jaga aksi di atas bilah sistem.** Ikuti [panduan Android tentang insets](https://developer.android.com/develop/ui/compose/system/insets) untuk layar penuh dan keyboard.

## Kriteria uji ulang

1. Pada 320×568 dan 360×640, pengguna bisa mengubah porsi, memilih waktu, mengetik sendiri dan menyimpan. Pengguna juga bisa mengubah target dan menyimpan tanpa menggulir halaman latar.
2. Keempat label legenda terbaca pada 320, 360 dan 412 px. Label aksi utama tampil utuh pada skala teks normal dan diperbesar.
3. Di Android, coba navigasi gestur dan tiga tombol, font besar, keyboard terbuka dan tertutup, koneksi terputus serta izin langkah ditolak. Pastikan semua aksi terakhir bisa disentuh.
4. Ulangi alur dengan data jurnal berisi, paket aktif, jadwal tujuh hari terisi, hasil foto panjang dan judul resep panjang.
