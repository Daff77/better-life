# Audit alur memasak dan logika Better Life

Audit 21 Desember 2026 ini memakai commit `3518eb9` sebagai kondisi awal. Cakupannya adalah alur Resep dan memasak, perpindahan data ke jurnal dan analitik, serta kontrak fitur terkait. Temuan yang memerlukan perangkat atau pengujian layanan nyata ditandai terpisah.

## Alur memasak

| Temuan awal | Dampak |
| --- | --- |
| Langkah resep tanpa durasi mendapat timer tiga menit. | Instruksi seperti menyajikan makanan terlihat memiliki durasi yang tidak ditentukan oleh resep. |
| Beberapa langkah sudah menyebut durasi yang pasti, tetapi metadata timer kosong. | Delapan durasi di katalog server dan tujuh durasi di katalog offline kini mengikuti instruksi yang ada. Durasi yang ditulis sebagai rentang atau per sisi tidak ditebak. Durasi timer resep gratis sama di kedua katalog. |
| Timer resep dan timer langkah berbagi satu deadline. | Memulai langkah baru menggantikan timer sebelumnya. Waktu yang tersisa juga hilang saat layar detail dilepas. |
| Timer sudah memakai deadline untuk menghitung ulang saat aplikasi aktif kembali. | Waktu dapat kembali akurat setelah aplikasi masuk latar belakang selama layar tetap terpasang. Deadline di layar saja tidak bisa memberi notifikasi ketika proses berhenti. |
| Nama dan takaran resep katalog tersimpan sebagai teks. | Satuan seperti buah, sendok, irisan, dan “secukupnya” perlu berat atau konversi yang diketahui sebelum kalori per bahan dapat dihitung. |
| Pembuat resep lama menyisipkan kalori dan protein ke nama bahan, lalu membulatkan gram per porsi. | Perhitungan ulang perlu membaca resep lama tanpa menjadikan teks kalori sebagai bagian identitas bahan. Resep lama tidak menyimpan berat batch dan jumlah porsi awal dalam bentuk terstruktur. |
| Pencarian bahan bebas pada pembuat resep punya fallback berdasarkan kata kunci. Untuk input `Zyxq`, fungsi mengembalikan 120 kkal per 100 g. | Data perkiraan generik bisa terbaca seperti nilai gizi bahan yang benar-benar dikenali. Total resep sebaiknya menyatakan cakupan dan menandai data yang belum tersedia. |

[Layar detail resep](../../mobile/app/(app)/recipe-detail.tsx) · [Pembuat resep pribadi](../../mobile/components/ui/CreateRecipeModal.tsx) · [Katalog dan kalkulasi bahan](../../mobile/data/ingredientsDatabase.ts)

## Kesenjangan lintas fitur

| Area | Temuan dan tindak lanjut |
| --- | --- |
| Postingan resep | Komunitas menyimpan bahan dan langkah sebagai teks bebas. Postingan bisa dicatat ke jurnal menggunakan gizi per porsi dari penulis. Timer per langkah dan kalkulasi per bahan memerlukan input terstruktur jika kelak ditambahkan ke postingan. |
| Katalog resep online dan offline | ID, gizi, dan daftar bahan untuk 19 resep bawaan cocok pada dua sumber yang diperiksa. Teks instruksi berbeda pada 15 resep, termasuk tiga resep Premium yang sengaja tidak membundel instruksi offline. Satu sumber editorial untuk materi yang boleh tersedia offline akan mengurangi peluang durasi dan instruksi menyimpang. |
| Rencana makan dan belanja | Jalur lokal menyimpan takaran kemunculan pertama untuk tiap nama bahan. Backend menyimpan semua kemunculan dalam teks, misalnya “100 g + 100 g”. Daftar belanja mengikuti aturan berbeda dan seharusnya menjumlahkan satuan yang kompatibel sambil memisahkan satuan yang belum bisa dikonversi. |
| Jurnal dan analitik | Jurnal menyimpan entri lokal sebelum sinkronisasi. Analitik memilih hasil server jika respons berhasil dan menghitung dari jurnal lokal saat fallback. Ada jeda ketika entri sudah terlihat di jurnal sementara ringkasan server masih menunggu sinkronisasi. Status ini perlu dicakup dalam uji pencatatan hasil substitusi. |
| Pengingat dan langkah | Pengingat web hanya berjalan saat tab terbuka. Pelacakan langkah memakai sumber sensor, pemeriksaan izin, dan penanganan perubahan status aplikasi. Pengujian otomatis dapat menguji aturan dan pemulihan state. Pengiriman notifikasi saat layar mati dan hitungan langkah tetap memerlukan pengujian perangkat. |
| Akun dan cadangan | Pergantian akun mengosongkan cache dan store sebelum hidrasi akun berikutnya. Cadangan resep pribadi memakai skema validasi sendiri. Jika resep pribadi nanti menyimpan bahan, takaran, atau timer baru secara permanen, skema cadangan dan pemulihan perlu menjaga data yang sama. |
| Estimasi foto dan langganan | Foto masuk ke layar tinjauan sebelum dicatat. Pemeriksaan hak Premium diterapkan di backend dan antarmuka. Akurasi estimasi foto dan transaksi provider merupakan pemeriksaan terpisah dari perhitungan berdasarkan berat bahan. |

[Model postingan](../../shared/index.d.ts) · [Katalog backend](../../backend/src/data/seedData.ts) · [Katalog offline](../../mobile/data/mockRecipes.ts) · [Rencana makan lokal](../../mobile/lib/api/mealPlannerApi.ts) · [Mesin rencana makan](../../backend/src/services/mealPlannerEngine.ts) · [Analitik](../../mobile/lib/api/analyticsApi.ts) · [Pengingat](../../mobile/lib/notificationScheduler.ts) · [Pelacakan langkah](../../mobile/hooks/useStepTracking.ts) · [Siklus akun](../../mobile/lib/accountLifecycle.ts) · [Cadangan](../../mobile/lib/accountBackup.ts) · [Tinjauan foto](../../mobile/app/(app)/assistant.tsx)

## Acuan perilaku timer

Timer Apple memberi label durasi, menyediakan jeda dan lanjut, dan meneruskan hitung mundur saat pengguna berpindah aplikasi. Untuk Better Life, angka hitung mundur dan lingkaran progres dapat menjelaskan status dengan warna dan tipografi aplikasi. Perubahan animasi mengikuti preferensi pengurangan gerakan. [Panduan Timer iPhone](https://support.apple.com/guide/iphone/set-timers-iph8241d6b2a/27/ios/27) · [Panduan Motion Apple](https://developer.apple.com/design/human-interface-guidelines/motion)

## Perilaku setelah perubahan

- Timer resep dan tiap langkah memakai deadline terpisah. Timer dapat dijeda, dilanjutkan, dan diulang. Status dipulihkan saat kembali ke resep atau membuka ulang aplikasi. Notifikasi sistem saat aplikasi ditutup belum tersedia.
- Penggantian bahan dan takaran menghitung energi dan makro per bahan, total menu, dan nilai per porsi. Resep yang dibuka tanpa perubahan mempertahankan data gizi yang tersimpan. Hasil dengan bahan yang belum terhitung ditandai sebagai subtotal saat ditampilkan dan dicatat. Resep pribadi dapat diperbarui ketika nilai semua bahan tersedia.
- Tujuh foto bahan disimpan di aplikasi dengan total berkas sekitar 117 KB. Atribusi, halaman sumber, dan jenis lisensi tersimpan per foto. Bahan lain memakai ikon kategori. [Daftar kredit foto](../../mobile/lib/ingredientPhotos.ts) · [Lisensi Pexels](https://www.pexels.com/license/) · [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)

## Verifikasi

147 tes mobile dan 109 tes backend lulus. Pemeriksaan TypeScript, lint mobile, dan ekspor Android serta web lulus. Uji Chromium dengan lebar 320 px dan preferensi pengurangan gerakan memeriksa durasi dari instruksi resep, dua timer yang berjalan bersamaan, jeda, lanjut, pemulihan setelah muat ulang, reset, selesai pada deadline, foto bahan, penggantian bahan, pengubahan gram dan porsi, serta pencatatan subtotal ke jurnal. Pengujian layar terkunci, animasi native, dan izin notifikasi masih memerlukan HP.
