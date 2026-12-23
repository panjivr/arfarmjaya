# Audit AR Farm Jaya dan kesiapan Muse

Tanggal audit kode: 30 November 2026. Basis: commit e656ecca6f3c0f5d280398dad45c3f353143a85f. Ini pemeriksaan kode dan tes yang tersedia, bukan audit keamanan menyeluruh, pengujian penetrasi, atau verifikasi visual seluruh fitur produksi. Tidak ada akses/ubah data produksi dalam audit ini.

## Peta fungsi dan alur

| Kelompok | Alur yang terlihat pada kode | Kondisi / batas |
|---|---|---|
| Beranda | Ringkasan penjualan, kartu toko menuju invoice | Shortcut bukan laporan keuangan bank; ringkasan memakai data tercatat. |
| Toko | Identitas/logo, katalog harga, pelanggan dan desain | Invoice mengambil snapshot penjual. |
| Invoice | Data toko/pembeli/barang → validasi → simpan → cetak/PDF | Pembulatan per baris, nomor dicek saat pembuatan; PDF lewat dialog cetak browser. |
| Pembayaran dan kuitansi | Catat cicilan atau pelunasan cepat → kuitansi | Cepat mengasumsikan transfer dan sisa tagihan setelah konfirmasi. Bukti asli tidak diunggah ke invoice; inputnya lokasi arsip. Invoice dengan pembayaran dikunci pada aksi biasa di klien. |
| Surat | Isi manual atau salin rincian invoice → simpan/cetak | Penyalinan tidak mengubah invoice asli. |
| POS | Pilih barang → bayar → stok berkurang | Masih bergantung stok, sementara menu gudang disembunyikan. Metode bayar bukan konfirmasi bank. |
| Laporan mingguan | Profil, kegiatan, foto/bukti → simpan/cetak atau CSV | Data dan lampiran masuk workspace; perhatikan ukuran dan backup. |
| Laporan/analitik | Ringkasan stok dan kegiatan | Bukan rekonsiliasi rekening bank. |
| Pengguna | Admin membuat/mengubah status dan peran akun | Session cookie perlu pengujian pencabutan dan pembatasan server. |
| Audit log | Aksi aplikasi dicatat dalam workspace | Dibuat di klien; belum append-only server atau bukti audit independen. |
| Cadangan | Backup server/unduhan dan maksimal 20 snapshot | Tidak membuktikan backup luar lokasi atau restore berkala. |
| Gudang dan data master | Halaman disembunyikan via navigasi/routing; data dipertahankan | Bersembunyi di UI tidak mencabut kemampuan API. |
| AI | MCP stdio lokal: cari toko/katalog/pembeli/invoice, siapkan draft | Belum ada remote MCP/OAuth atau sambungan Muse yang teruji. Draft tidak otomatis disimpan. |

## Temuan prioritas

1. **Tinggi — pembacaan lintas peran:** `src/app/api/state/route.ts` GET memeriksa sesi namun mengembalikan snapshot workspace lengkap; kontrol role pada `workspace-write.ts` membatasi perubahan, bukan isi respons GET. Filter menu bukan batas kerahasiaan data. Perlu desain API/baca per peran; jangan memotong respons sembarangan karena sinkronisasi memakai snapshot lengkap dan berpotensi menimpa data.
2. **Tinggi — sesi tidak langsung tercabut:** `src/lib/session-server.ts` memverifikasi cookie yang ditandatangani; session 30 hari dalam `src/lib/session.ts` membawa role. Pemeriksaan akun aktif di `api/ai/lookup` tidak otomatis berlaku di semua endpoint. Tinjau mekanisme versi sesi/revokasi dan pengujian saat akun dinonaktifkan, ganti role, atau ganti password.
3. **Tinggi — log bukan jejak independen:** `src/lib/store.ts` membuat audit log di klien; `workspace-write.ts` mengizinkan perubahan koleksi auditLog pada role tertentu. Jangan mengklaim log antiubah atau menjamin lolos BPK. Perlu event server append-only beserta identitas, waktu server, dan kontrol akses.
4. **Tinggi — akses Muse belum siap:** tidak ada endpoint MCP remote dan OAuth untuk Muse. Jangan mengekspos password admin, API workspace mentah, atau adaptor stdio lokal ke internet. Bangun autentikasi standar dan scope minimal sebelum menghubungkan data usaha.
5. **Sedang — pembayaran:** default transfer adalah input sistem, bukan bukti transfer. Kuitansi lama yang belum diketahui metodenya dapat dicetak sebagai transfer setelah konfirmasi tanpa mengubah rekaman asli. Perlu alur koreksi berjejak dan penyimpanan bukti privat jika dibutuhkan.
6. **Sedang — penyimpanan:** satu snapshot JSON dibaca/disimpan sebagai satu unit. Revisi + transaksi mencegah sebagian tabrakan, tetapi ukuran, bandwidth, dan konflik meningkat seiring data/foto. Backup 20 snapshot bukan rencana pemulihan bencana. Uji restore dan cadangan terpisah.
7. **Sedang — dependensi menu:** stok gudang disembunyikan sedangkan POS dan laporan stok tetap menggunakan data yang sama. Operasional restock melalui UI tidak tersedia saat modul disembunyikan.
8. **Sedang — cetak dan aksesibilitas:** tes markup tidak membuktikan layout PDF, mobile, pembaca layar, atau cetak seluruh template. Verifikasi manual pada browser/perangkat nyata masih diperlukan.
9. **Sedang — autentikasi:** pada handler login yang diperiksa tidak terlihat rate limiting; perlu memeriksa proteksi pada tingkat hosting dan menambahkan pembatasan berlapis jika belum ada.
10. **Rendah — tanda tangan:** hash/QR dalam invoice adalah pencocokan integritas, bukan sertifikat PSrE otomatis. Jangan sebut sebagai tanda tangan tersertifikasi.

## Rancangan koneksi Muse

- Gunakan MCP remote dengan transport HTTP dan OAuth sesuai spesifikasi yang didukung Muse; validasi issuer, audience, expiry, scope, dan akun aktif. Sediakan revoke dan pemisahan akses per toko/fungsi.
- Mulai read-only: daftar toko yang diizinkan, pencarian katalog/pelanggan/invoice dengan batas hasil; hindari mengirim workspace penuh.
- Draft invoice menggunakan data server tervalidasi dan output ringkas. Penyimpanan, konfirmasi pembayaran, penghapusan, pencetakan, dan pengiriman adalah tahap terpisah; setiap aksi harus punya aturan otorisasi, idempotensi, audit server dan konfirmasi sesuai dampaknya.
- Jangan mengasumsikan gratis selamanya: gunakan sumber daya yang ada, pantau batas free tier dan biaya provider; pengujian dan penggunaan AI mengikuti paket pihak masing-masing.
- Kompatibilitas dan alur login Muse harus diuji dengan akun nyata pengguna sebelum dinyatakan tersambung. Konektor yang dikendalikan admin dan penggunaan password admin dalam lingkungan AI perlu diganti dengan kredensial terpisah yang dapat dicabut.

## Validasi audit ini

75 tes lokal `node --import tsx --test tests/*.test.ts` lulus. Belum dilakukan uji login produksi, pemeriksaan seluruh role di runtime, pengujian keamanan aktif, cek invoice PDF di browser, pengukuran biaya, atau pengujian koneksi Muse. Audit ini tidak menjamin sistem bebas temuan.
