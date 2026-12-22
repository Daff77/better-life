# Deploy Better Life ke Render

## Staging

### Railway Free

Buat project staging baru pada akun Railway yang sudah terverifikasi. Tambahkan PostgreSQL privat dan layanan Node dari branch `better-life-staging`. Biarkan root directory pada `/` agar layanan bisa membangun backend, web, dan paket shared. [Paket Free Railway](https://docs.railway.com/pricing/free-plan) · [PostgreSQL Railway](https://docs.railway.com/databases/postgresql)

Atur build command ke `npm ci --prefix backend --include=dev && npm run build:backend && npm ci --prefix mobile --include=dev && npm run build:mobile`, start command ke `npm start --prefix backend`, dan health check ke `/health`. Pilih domain publik HTTPS untuk layanan Node. [Perintah build dan start di Railway](https://docs.railway.com/builds/build-and-start-commands)

| Variabel layanan Node | Nilai |
| --- | --- |
| `RAILPACK_NODE_VERSION` | `22.24.0` |
| `NODE_ENV` | `production` |
| `SERVE_EXPO_WEB` | `true` |
| `TRUST_PROXY_HOPS` | `1` |
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}`, dengan nama layanan yang sesuai |
| `JWT_SECRET` | Secret acak yang dibuat khusus untuk staging |
| `CORS_ORIGIN` dan `EXPO_PUBLIC_API_URL` | URL HTTPS publik layanan Node |
| `GOOGLE_CLIENT_IDS` | `,` sampai audiens Google khusus staging tersedia |

### Render Free

Hubungkan repo ini ke Blueprint Render terpisah dengan branch `better-life-staging` dan **Blueprint Path** `render.staging.yaml`. Sebelum menerapkan Blueprint, periksa bahwa daftar perubahan hanya berisi layanan `betterapa-staging` dan PostgreSQL `betterapa-staging-db` yang dikhususkan untuk staging. Blueprint mematikan deploy otomatis dan membuat JWT secret khusus layanan tersebut.

Render Free menyediakan satu PostgreSQL Free per workspace dengan masa aktif 30 hari dan tanpa backup terkelola. Untuk menguji pemulihan terkelola, gunakan database staging pada layanan yang menyediakan backup dan restore. [Blueprint Render](https://render.com/docs/infrastructure-as-code) · [Batas Render Free](https://render.com/docs/free)

### Verifikasi staging

Pakai URL HTTPS yang ditampilkan platform hosting. Web Expo dan `/api` menggunakan origin yang sama. Setelah deploy, catat SHA dari dashboard, buka `/login` dan `/checkout-return` secara langsung, lalu periksa bahwa `/health` mengembalikan HTTP 200 dengan `database.kind` bernilai `pg`.

Gunakan dua akun sintetis. Untuk mengaktifkan pendaftaran dan Google login, atur Resend dengan pengirim serta alamat tujuan uji dan gunakan OAuth client khusus staging. Isi `EXPO_PUBLIC_GOOGLE_CLIENT_ID` dan `GOOGLE_CLIENT_IDS` di layanan staging, daftarkan origin dan redirect URI staging di Google, lalu rebuild web. Masukkan kunci OpenAI dan Stripe lewat dashboard saat integrasi terkait siap diuji. Gunakan Stripe test mode dan checkout return URL pada origin staging.

Uji persistensi sesi setelah refresh dan logout di dua konteks browser terpisah, lalu uji isolasi jurnal dan unggah cadangan. Catat hasil integrasi provider, rollback antar-build dan pemulihan database secara terpisah.

## Produksi

Blueprint `render.yaml` menyiapkan backend Node di Render Free, region Singapore. Buat database PostgreSQL terpisah melalui Neon Free karena Render Postgres Free kedaluwarsa setelah 30 hari. Setelah 15 menit tanpa trafik, backend Render tidur dan permintaan berikutnya bisa menunggu sekitar satu menit.

1. Hubungkan akun Render dan GitHub. Pilih New > Blueprint dan repo Daff77/better-life.
2. Pilih branch berisi render.yaml. Build berjalan dari root agar paket shared tersedia.
3. Buat proyek Neon Free. Salin URL koneksi langsung (non-pooled) dari Neon ke `DATABASE_URL` di Render, termasuk parameter SSL. Isi `AI_API_KEY` secara privat di Render. `JWT_SECRET` dibuat otomatis.
4. Pastikan paket layanan Render adalah Free, lalu aktifkan. Migrasi SQL berjalan otomatis sebelum server menerima request. Production tidak membuat akun demo.
5. Pastikan URL HTTPS layanan pada /health memberi status ok dan database pg.

## Aplikasi

Set `EXPO_PUBLIC_API_URL` ke URL HTTPS backend sebelum build. Untuk web, tempatkan frontend dan API pada situs HTTPS yang sama, misalnya `app.example.com` dan `api.example.com`. Jika memakai reverse proxy yang meneruskan `/api` pada origin frontend, gunakan URL HTTPS frontend untuk build web. Cookie sesi produksi bersifat `SameSite=Lax`. Menambahkan origin frontend ke `CORS_ORIGIN` saja tidak dapat mengaktifkan sesi bila web dan API berada di situs berbeda.

Jika frontend dan API memakai origin yang berbeda, isi `CORS_ORIGIN` di Render dengan origin HTTPS frontend yang tepat, termasuk port jika bukan port standar. Setelah deploy, login dari origin tersebut lalu muat ulang halaman untuk memastikan sesi masih aktif. Aplikasi native tidak memerlukan origin CORS.

Expo Go tetap memerlukan Metro untuk memuat aplikasi. Agar aplikasi juga tidak bergantung laptop, gunakan build Android/iOS mandiri atau hosting web.

## Data

Database cloud baru dimulai kosong. Akun lokal perlu dimigrasikan atau didaftarkan kembali. Riwayat chat lokal diunggah oleh aplikasi setelah login dengan akun yang sesuai. Simpan database lokal sampai migrasi akun dan data berhasil diverifikasi. API key dan .env tidak boleh masuk GitHub.

## Verifikasi

Daftar akun, kirim chat, lalu login di perangkat kedua dengan akun sama dan periksa history. Ulangi setelah restart layanan. Request tanpa token ke /api/assistant/history harus mendapat 401.

## Kesiapan layanan

`GET /live` memeriksa proses API. Render memeriksa `GET /health`, yang menguji koneksi database dengan batas waktu. Produksi memerlukan `DATABASE_URL` PostgreSQL eksplisit. Terapkan satu kali pada lingkungan staging dengan database terpisah dan periksa pemulihan status setelah PostgreSQL dinyalakan kembali.

`PUT /api/activity` menerapkan nilai snapshot yang dikirim dan mempertahankan field yang tidak dikirim. Snapshot bersaing per field menurut urutan penulisan database. Endpoint langkah dan air menerapkan delta terhadap nilai terbaru dalam satu transaksi.

## Pembayaran

Untuk mengaktifkan Stripe, set `STRIPE_CHECKOUT_RETURN_URL` ke URL HTTPS halaman `/checkout-return` pada origin web yang ada di `CORS_ORIGIN`. Proses checkout menggunakan URL ini untuk sukses dan batal. Publikasikan halaman dengan fallback rute Expo Router. Pengguna dapat melanjutkan di web atau membuka aplikasi native yang terpasang. Status Premium tetap ditentukan oleh verifikasi server.

## Pemrosesan Asisten AI dan cadangan

Chat mengirim pesan dan konteks percakapan ke OpenAI. Permintaan foto mengirim foto dan keterangan opsional. Better Life menyimpan riwayat chat di akun dan menyediakan penghapusan riwayat. Sebelum mengaktifkan fitur, konfirmasi pengaturan retensi OpenAI, penghapusan pada salinan cadangan, dan pemberitahuan yang sesuai untuk pengguna.

Klien mengunggah pemulihan cadangan v1 dalam bagian yang masuk dalam batas permintaan API. Bagian yang diterima langsung tersimpan. Klien melanjutkan bagian berikutnya setelah koneksi pulih. Gunakan file cadangan asal untuk mencoba kembali setelah penolakan permanen.

## Postingan makanan dan resep chef

Jalankan backend baru sebelum merilis aplikasi. Migrasi `0008_food_posts.sql` berjalan saat inisialisasi database. Paket `sharp` memerlukan dependensi opsional sesuai platform server. API menyimpan foto JPEG terkompresi berukuran maksimal 960 × 960 piksel di PostgreSQL dan menyajikannya terpisah dari daftar postingan. Foto dan nama pembuat terlihat oleh semua anggota yang masuk. Jurnal menyimpan nilai gizi saat dicatat sehingga penghapusan postingan tidak mengubah total sebelumnya.

Untuk menetapkan chef, periksa akun staf yang bersangkutan dan salin nilai `users.id` ke variabel lingkungan backend `BETTER_LIFE_CHEF_IDS`. Pisahkan beberapa ID dengan koma, lalu mulai ulang backend. Biarkan kosong jika belum ada chef. Hanya akun yang terdaftar yang bisa mengaktifkan pilihan **Jadikan template Chef Better Life** pada formulir resep. Mengeluarkan ID dari daftar menghapus label resmi dan menyembunyikan resep dari filter Chef. Resep tetap terlihat sebagai unggahan komunitas.

## Pelaporan dan moderasi komunitas

Migrasi `0009_post_moderation.sql` berjalan saat inisialisasi backend. Isi `BETTER_LIFE_MODERATOR_IDS` di server dengan ID akun dari `users.id` yang telah ditunjuk sebagai moderator. Pisahkan ID dengan koma dan mulai ulang backend. Status chef tidak memberikan akses moderasi. Jika variabel kosong, laporan tetap tersimpan dan menunggu penunjukan moderator.

- Anggota memilih **Laporkan** di postingan anggota lain. Satu akun hanya dapat melaporkan setiap postingan sekali. Jumlah laporan tidak otomatis menyembunyikan konten.
- Buka **Komunitas → Tinjau laporan**. Antrean menampilkan jumlah per alasan tanpa identitas pelapor. Moderator tidak bisa meninjau unggahan sendiri. Jika ada laporan baru ketika keputusan dikirim, muat ulang antrean dan tinjau lagi.
- **Tolak laporan** menutup laporan yang tertunda. **Sembunyikan** membatasi akses ke postingan dan foto untuk pemilik dan moderator. Pemilik dapat melihat status pada tab **Saya**. **Disembunyikan → Pulihkan** mengembalikan postingan ke komunitas. Tindakan ini tidak mengubah jurnal yang sudah dicatat.
- Database menyimpan ID pelapor, keputusan, akun moderator dan waktu tindakan. Menghapus postingan juga menghapus laporan terkait.
