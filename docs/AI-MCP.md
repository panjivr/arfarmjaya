# AR Farm Jaya — MCP lokal untuk AI

MCP ini memakai Node.js 20+ di laptop dan website AR Farm Jaya yang sudah ada. Tidak ada layanan AI atau server baru yang perlu dibeli. Konsumsi AI dan pemakaian Vercel/database tetap mengikuti paket masing-masing; gratis selamanya tidak dijamin.

MCP menyediakan pencarian toko, katalog, pembeli dan invoice serta menyiapkan tautan draft invoice. Tautan dibuka di website; manusia harus memeriksa dan menyimpan invoice. Tidak ada pencatatan pembayaran otomatis, penulisan langsung, atau PDF otomatis dari MCP. Kuitansi tetap dibuat dari menu invoice di website setelah pembayaran dicatat.

## Keamanan

MCP lokal login dengan akun **Admin Utama** yang sudah ada. Akun tersebut memiliki akses penuh pada aplikasi, bukan akun berizin terbatas. Gunakan hanya pada perangkat dan aplikasi AI yang dipercaya. Jangan menempelkan password ke chat, repositori, atau tangkapan layar. Variabel lingkungan dapat dibaca proses lokal yang sesuai; lindungi perangkat dan konfigurasi AI. Untuk mencabut akses ganti password/nonaktifkan akun dan pahami sesi aplikasi yang sudah terbit mungkin tetap berlaku hingga kedaluwarsa. Endpoint pencarian memeriksa akun masih aktif dan Admin Utama setiap permintaan.

Tautan draft memuat rincian invoice di bagian fragment URL (setelah `#`), bukan di query server. Bagikan hanya kepada orang yang berhak; riwayat, aplikasi dan perangkat penerima masih dapat melihat tautan. Hapus tautan setelah digunakan. Jangan pernah memasukkan kata sandi, informasi bank sensitif, atau bukti pembayaran ke dalam draft.

## Mengaktifkan

1. Pasang Node.js 20+ di laptop. Ambil repositori ini menggunakan Git: `git clone https://github.com/panjivr/arfarmjaya.git`.
2. Jalankan klien AI yang mendukung MCP **stdio** dengan variabel `ARFARM_USERNAME` dan `ARFARM_PASSWORD` di lingkungan proses lokal. Set `ARFARM_URL` hanya jika perlu; default `https://www.arfarmjaya.biz.id`. Jangan simpan password pada file konfigurasi bersama.
3. Tambahkan MCP server dengan perintah `node` dan argumen path absolut ke `scripts/mcp/arfarmjaya.mjs` pada salinan repositori. Cara menyetel variabel secara aman berbeda menurut klien dan sistem operasi.
4. Minta AI mencari toko, barang, atau invoice, lalu menyiapkan draft. Buka tautan draft, cek form, simpan dan cetak di website.

Contoh konfigurasi tanpa rahasia (masukkan path lokal yang benar):

```json
{ "mcpServers": { "arfarmjaya": { "command": "node", "args": ["/path/ke/arfarmjaya/scripts/mcp/arfarmjaya.mjs"] } } }
```

Proses AI harus mewarisi variabel lingkungan dari tempat ia dijalankan. Beberapa klien hanya menerima variabel melalui konfigurasi sendiri; gunakan penyimpanan rahasia yang tersedia di klien tersebut. Jangan membagikan file yang berisi password.

Ini transport lokal stdio untuk klien yang mendukungnya, bukan server MCP remote OAuth. ChatGPT web/mobile tidak otomatis dapat tersambung ke proses laptop; kompatibilitasnya membutuhkan integrasi remote/OAuth terpisah. Tidak ada jaminan jumlah token tertentu; hasil pencarian dibatasi agar konteks AI ringkas. Data workspace masih dibaca dari database saat data berubah atau instans server baru dibuat; pencarian berikutnya pada instans yang sama memakai cache. Beban database tetap perlu dipantau.
