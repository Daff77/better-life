# Perayaan streak Better Life

**Tujuan.** Dalam sekali lihat, pengguna tahu berapa hari yang tercatat dan hari mana yang baru saja aktif. Tunas merayakan kenaikan itu, lalu mengarahkan perhatian ke kalender. Pengguna tetap bisa langsung kembali ke jurnal.

## Riset dan keputusan

| Referensi | Temuan | Keputusan untuk Better Life |
| --- | --- | --- |
| [TikTok Help Center, Streaks](https://support.tiktok.com/de/using-tiktok/messaging-and-notifications/streaks) dan [rekaman undangan Streak Pet](https://60fps.design/shots/tiktok-streak-pet-animation) | Lencana mewakili progres, sedangkan karakter memberi hubungan emosional. Dalam undangan menetaskan Streak Pet, ada antisipasi, kemunculan, dan reaksi kecil yang berulang. | Nyala mengembang sebelum Tunas muncul. Tunas melakukan dua lompatan lalu diam. Pengulangan bisa mengganggu pengguna yang baru selesai mencatat makanan. |
| [Proses desain animasi Duolingo](https://blog.duolingo.com/streak-milestone-design-animation/) | Tim menguji apakah simbol api mudah dimengerti lintas budaya dan mengembangkan momen khusus untuk pencapaian besar. | Api berinti dua daun mengacu pada Tunas. Angka, satuan hari, dan kalender tetap menyampaikan makna meski animasi dimatikan. |
| [Eksperimen produk Duolingo](https://blog.duolingo.com/improving-the-streak/) | Menjaga kebiasaan harian dan memenuhi target tertentu merupakan dua hal yang berbeda. | Konfirmasi mengikuti aturan streak yang sudah ada. Pop-up tidak mengklaim seluruh target kesehatan terpenuhi. |
| [Duolingo, 185 hari](https://60fps.design/shots/duolingo-185-day-streak-animation) | Api menyala, hitungan bergulir, lalu kalender mengonfirmasi hari ini. | Angka baru berhenti tepat saat daun menyebar. Bunyi pendek dan getaran mengikuti ketukan yang sama. |
| [Duolingo, 100 hari](https://60fps.design/shots/duolingo-100-day-streak-animation) | Pergantian dua ke tiga digit dan kemunculan karakter mendapat waktu tersendiri. | Lebar teks mengikuti ruang untuk angka akhir. Tampilan layar penuh memberi ruang pada lompatan dan aksesori Tunas. |
| [Duolingo, 150 hari](https://60fps.design/shots/duolingo-150-day-streak-animation) | Gerakan api menghubungkan pencapaian dengan centang terakhir. | Bara kecil terlepas saat lompatan kedua dan mengikuti parabola ke posisi aktual hari ini. Bara hanya muncul jika hari ini aktif. |

Rekaman 60fps mewakili contoh interaksi tertentu. Contoh TikTok menunjukkan undangan Streak Pet. Durasi berikut dirancang untuk Better Life dan tidak diukur dari aplikasi lain. Dampaknya terhadap retensi belum diuji.

## Urutan animasi

Waktu dalam milidetik sejak tata letak pop-up siap. Beberapa gerak sengaja bertumpang tindih.

| Peristiwa | Harian, dialog | Pencapaian, layar penuh |
| --- | ---: | ---: |
| Latar meredup | 0–180 | 0–260 |
| Api menyala | 60–420 | 110–800 |
| Angka bergulir jika benar-benar naik | 240–540 | 480–930 |
| Daun menyebar | 540–980 | 930–1.750 |
| Tunas muncul, melompat dan mendarat | 560–1.240 | 970–2.370 |
| Bara menuju hari ini | 873–1.200 | 1.614–2.490 |
| Tujuh hari terakhir terisi | 960–1.350 | 1.920–2.740 |
| Pesan dan tombol muncul | 1.240–1.500 | 2.850–3.200 |

## Audit gerak

| Sebelumnya | Perubahan | Alasan |
| --- | --- | --- |
| Beberapa animasi dan penundaan berjalan sendiri-sendiri. | Satu jam Reanimated mengendalikan tahap, tanggal, angka, dan maskot. | Ketukan tetap selaras ketika kecepatan render berubah. |
| Ukuran teks lama dapat membatasi angka baru. | Angka akhir menentukan tata letak, angka lama berada pada lapisan terpisah. | Transisi 9 ke 10 dan 99 ke 100 tetap terbaca. |
| Maskot dan kalender muncul sebagai dua elemen terpisah. | Bayangan mengikuti tinggi lompatan. Bara mendarat di tanggal terakhir tepat ketika centang mulai muncul. | Gerakan memperjelas hubungan aktivitas dengan tanggal pencatatan. |
| Kalender memiliki banyak bingkai. | Satu baris tujuh hari dengan ikon centang, perisai, atau jam dan label aksesibilitas. | Status harian terbaca tanpa bergantung pada warna. |

## Batas perilaku

- Perhitungan streak, konfirmasi server, penanganan akun, dan pencapaian tetap menggunakan logika aplikasi. Hari yang terlindungi tetap memakai ikon perisai.
- Lewati menghentikan urutan dan menampilkan ringkasan. Tutup mengakhiri dialog. Mode Tenang menampilkan maskot statis, mode Mati menampilkan api statis. Reduce Motion melewati koreografi.
- Aset Tunas memakai 34 frame hasil render Rive lokal dan suara pendek yang sudah ada. Tidak ada dependensi runtime tambahan.
- APK pratinjau memakai contoh hari terpisah dari data akun. Pada layar pratinjau, tombol Lanjut mengembalikan pengguna ke pilihan hari.

## Hasil pemeriksaan

Chromium menampilkan dialog 9 ke 10 hari dalam bahasa Inggris pada 320 × 568 gelap dan perayaan 99 ke 100 hari dalam bahasa Indonesia pada 390 × 844 terang. Skenario terpisah mencakup Lewati, Reduce Motion, Tenang, Mati, dan Lanjut. Uji otomatis memeriksa waktu pendaratan, pergantian tahun, status hari, dan syarat pemutaran efek.

Pada HP Android fisik, APK Streak Preview berhasil memperlihatkan nyala api pada 99 hari, perubahan ke 100 hari, Tunas bermahkota, dan bara yang bergerak menuju kalender dalam tema gelap. Latensi bunyi, rasa getaran, pembacaan TalkBack, serta kelancaran saat aplikasi kembali dari latar belakang belum diuji.
