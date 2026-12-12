# Deploy Better Life ke Render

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
