# Audit alur, fitur, dan UI Better Life

Audit menggunakan branch `perf/phase-3` dengan `a58fc51` sebagai versi awal. Pengujian browser memakai ekspor Expo Web, database PGlite sementara, dan akun sintetis. Perubahan yang dijelaskan di bawah berada di workspace.

## Cakupan layar

| Area | Rute dan keadaan yang diperiksa | Alur dan logika yang ditelusuri |
| --- | --- | --- |
| Peluncuran dan masuk | Pembuka, Get Started, Masuk, Daftar, hasil callback Google tanpa sesi, halaman tidak ditemukan | Pengalihan saat masuk, validasi formulir, kembali dari kesalahan. Pendaftaran akun sintetis dan masuk dengan sandi diuji. |
| Personalisasi | Form onboarding dan ringkasan rencana | Peralihan langkah, data profil, target, dan masuk ke Beranda. Urutan ini dijalankan pada akun baru. |
| Beranda dan catat makan | Beranda, tab Makan, estimasi foto, analitik | Tujuan aksi utama, daftar dan filter, pencatatan per porsi, status kosong, cakupan data mingguan, dan batas akses Premium. Verifikasi layar dilengkapi tes jurnal, analitik, dan data lokal. |
| Resep dan rencana makan | Tab Resep, detail resep valid dan tidak ditemukan, rencana makan | Resep pribadi, resep katalog, instruksi, estimasi bahan, timer, dan akses Premium. Simpan lalu bagikan resep pribadi diuji sampai tampil di feed. |
| Komunitas | Postingan, Resep, Saya, Moderasi, Artikel & Tips Sehat | Jenis publikasi, filter server, tindakan buka detail, unggah foto, peran moderator, gambar kosong, serta navigasi antarbagian. Rating, komentar, serta moderasi diperiksa melalui tes backend. |
| Profil dan pengaturan | Profil, Pengaturan, Pola makan dan alergi, Pengingat, Langkah dan perangkat, Bantuan | Data akun, BMI, bahasa, status izin perangkat, dan tautan pengaturan. Browser diuji dalam Bahasa Indonesia dan Inggris. |
| Data dan langganan | Akun dan data, Premium, kembali dari checkout batal, `/hapus-akun` dan `/delete-account` | Tampilan status akun, jalur penghapusan, akses web, dan aksi ketika checkout tidak dilanjutkan. Penghapusan akun diuji hanya dengan fixture lokal. |

Inventaris mencakup 27 modul layar Expo. Pemeriksaan statis menemukan 22 tujuan navigasi literal yang semuanya punya rute. Pemeriksaan tersebut tidak menghitung kemungkinan setiap parameter deep link atau tujuan dinamis.

## Perbaikan

| Temuan | Perbaikan | Bukti |
| --- | --- | --- |
| Tab **Postingan** memuat makanan dan resep dari feed gabungan. Setelah terbit, formulir selalu berpindah ke **Saya**. | Filter server membedakan jenis sebelum paginasi. Formulir membuka **Resep** atau **Postingan** sesuai jenis terbit. **Saya** tetap berisi unggahan milik akun. Endpoint feed gabungan tetap tersedia untuk klien lama. | `backend/src/routes/foodPosts.ts`, `mobile/app/(app)/food-posts.tsx` |
| Resep pribadi tersimpan pada perangkat dan belum punya jalur langsung untuk diterbitkan. | Tombol **Bagikan resep** membuka draf publik dengan nama, bahan, langkah, porsi, dan gizi dari resep tersimpan. Pengguna meninjau draf dan menekan **Terbitkan resep**. Foto unggahan yang sudah berupa data gambar dapat dipakai kembali. Jika foto tersimpan sebagai tautan atau berkas perangkat, pengguna dapat memilih foto di formulir. | `mobile/app/(app)/recipe-detail.tsx`, `mobile/components/FoodPostComposer.tsx` |
| Daftar resep kosong tidak punya ilustrasi. Saat refetch dari daftar kosong, pesan kosong dapat terlihat seperti hasil akhir. | Maskot Tunas berkostum koki muncul saat daftar resep memang kosong. Selama pengambilan data, daftar tersebut menunjukkan indikator loading. | `mobile/components/FoodPostFeed.tsx` |
| Form resep memasukkan bahan dan langkah contoh. Setelah menyimpan, beberapa isian lama dapat terbawa ke resep berikutnya. Bahan yang belum cocok juga dapat diberi nilai dari tebakan kata kunci. | Draf baru mulai kosong dan dibersihkan setelah penyimpanan berhasil. Kalori dihitung dari bahan katalog yang dipilih atau nama yang dikenali. Kolom bahan yang belum ditambahkan dan takaran di luar rentang mendapat pesan validasi. Resep pribadi boleh belum memiliki instruksi. Form publikasi tetap meminta bahan dan langkah. | `mobile/components/ui/CreateRecipeModal.tsx`, `mobile/data/ingredientsDatabase.ts` |
| Perhitungan membulatkan tiap bahan sebelum dijumlahkan dan memaksakan batas bawah biaya dan kalori. | Total dihitung dari takaran sebelum pembulatan. Nilai biaya dan kalori bisa nol jika hasil perhitungan memang nol. Takaran per porsi tetap memuat pecahan gram. | `mobile/data/ingredientsDatabase.ts`, `mobile/lib/__tests__/recipeIngredients.test.ts` |
| Satu bahan dapat memberikan tag pola makan kepada seluruh resep. Tag bebas gluten atau susu dapat mengalahkan konflik yang sudah tercatat pada daftar alergen. | Tag resep pribadi hanya diwarisi jika tercantum pada setiap bahan aktif. Alergen yang sudah tercatat tetap diprioritaskan saat menyaring resep. Filter berbasis katalog tidak menggantikan pemeriksaan daftar bahan atau label produk. | `shared/index.js`, `mobile/data/ingredientsDatabase.ts` |
| Fallback foto dapat menampilkan hidangan lain dengan nama resep asli. | Kartu dan detail resep memakai ilustrasi Tunas ketika foto tidak ada atau gagal dimuat. Foto yang berhasil dimuat dan gambar kategori tetap digunakan pada tempatnya. | `mobile/components/ui/RecipeCard.tsx`, `mobile/app/(app)/recipe-detail.tsx` |
| Halaman Langkah di browser menawarkan tombol pengaturan izin perangkat, padahal browser hanya menampilkan langkah yang disinkronkan dari HP. | Browser menampilkan status **Dari HP** dan informasi sumber data. Aksi izin sistem tetap tersedia di aplikasi native. | `mobile/app/(app)/steps.tsx` |
| Browser tidak menerima sebagian status ekspansi dan pilihan dari properti aksesibilitas React Native. | Komponen tombol bersama meneruskan status yang sesuai untuk kelompok radio, tab, filter, dan panel buka-tutup. | `mobile/components/ui/PressableScale.tsx`, `mobile/components/ui/MealFeedback.tsx` |
| Sebagian judul artikel tidak cocok dengan isi dan ada angka yang terlalu spesifik untuk sumbernya. | Jumlah tips sesuai dengan isi. Artikel air membedakan ukuran satu gelas dan variasi kebutuhan. Judul meal prep melepas batas harga tanpa rincian harga. Saran berjalan disesuaikan dengan pedoman aktivitas. | `mobile/lib/i18n/slices/community.ts` |

Rujukan yang dipakai untuk memeriksa salinan artikel adalah [Isi Piringku Kemenkes](https://ayosehat.kemkes.go.id/isi-piringku-pedoman-makan-kekinian-orang-indonesia), [panduan air minum Kemenkes](https://kms.kemkes.go.id/pengetahuan/detail/67d2662c3854e53bdd34029c), [ukuran gelas Kemenkes](https://kms.kemkes.go.id/contents/1747620323136-TipsMinumAirPutih8GelasSehari.pdf#page=3), dan [pedoman aktivitas fisik WHO](https://www.who.int/europe/news-room/fact-sheets/item/physical-activity).

Pemisahan antara tag pola makan dan daftar bahan sejalan dengan [panduan FDA untuk membaca label alergen](https://www.fda.gov/consumers/consumer-updates/have-food-allergies-read-label).

## Verifikasi

- Chromium memeriksa 57 kombinasi rute, bahasa, dan ukuran layar pada 320 × 568, 412 × 915, serta 1024 × 768. Pemeriksaan mencakup render, status HTTP, konten meluber secara horizontal, tombol tanpa nama, kesalahan JavaScript, dan gambar lokal yang gagal dimuat. Filter kategori di Makan dan Resep berada dalam karusel yang memang bergulir horizontal.
- Dari aset yang dilacak, 68 gambar raster berhasil didekode, 23 SVG berhasil diparse, dan 5 font berhasil dimuat. Seluruh 71 tujuan impor aset lokal yang terdeteksi ada di proyek.
- Skenario berbagi resep diuji di layar 320 × 568. Buat resep tanpa contoh otomatis, cek pesan bila bahan tidak dikenali, masukkan bahan katalog, simpan, buka draf publik, batalkan lalu buka ulang, unggah foto, terbitkan, dan buka isi resep. **Postingan** tidak menampilkan kartu resep tersebut dan **Saya** tetap menampilkannya.
- Tes backend juga memeriksa filter **Postingan**, **Resep**, dan respons lama, foto yang sudah diproses, komentar, rating, verifikasi, dan moderasi.
- Uji interaksi browser mencakup onboarding, hitung BMI, navigasi pengaturan Langkah, mulai/jeda/lanjut timer, serta membuka dan menutup bagian Bantuan dan Artikel. Foto yang gagal dimuat pada detail resep menampilkan maskot pengganti.
- Suite mobile lulus 162 tes dan suite backend lulus 113 tes. TypeScript backend dan mobile, lint mobile, serta ekspor bundel Android berhasil. Ekspor bundel belum menghasilkan APK yang dipasang ke perangkat.

## Batas verifikasi

- Pemeriksaan browser menilai tata letak dan alur yang tercantum. Variasi setiap input, semua kombinasi izin perangkat, orientasi, pembaca layar native, dan perilaku setiap tombol pada semua keadaan memiliki cakupan yang berbeda.
- Gambar luar diblokir dalam pengujian browser lokal untuk memeriksa fallback. Ketersediaan semua foto eksternal dan semua foto unggahan pada staging belum diukur.
- Sensor Android, Health Connect, izin kamera native, pengiriman notifikasi saat aplikasi ditutup, Google Sign-In dengan akun nyata, respons AI langsung, dan transaksi Stripe live memerlukan perangkat atau layanan terkait.
- Audit tidak mengubah resep yang sudah tersimpan di perangkat pengguna atau mengklasifikasikan otomatis unggahan lama. Jika unggahan lama berjenis menu dan tidak berisi bahan serta langkah, pemilik dapat menerbitkan resep lengkap dari detail resep pribadi.
