# AR Farm Jaya — Jalur AI (API + MCP)

Aplikasi punya dua jalur yang memakai data dan aturan yang sama:

- **Jalur manusia:** website seperti biasa (login, form, tombol Simpan).
- **Jalur AI:** API khusus di `/api/ai/*` plus jembatan MCP lokal
  (`scripts/mcp/arfarmjaya.mjs`). Jalur AI bisa melakukan hal yang sama
  dengan web untuk toko, katalog, pembeli, invoice, pembayaran, surat
  penagihan, laporan mingguan, POS, dan ekspor PDF — tanpa membuka halaman
  web, jadi jauh lebih hemat konteks/token bagi AI.

Tidak ada layanan baru yang perlu dibeli. Konsumsi AI dan pemakaian
Vercel/database tetap mengikuti paket masing-masing; gratis selamanya tidak
dijamin.

## Otentikasi jalur AI

Semua route `/api/ai/*` menerima salah satu dari dua cara masuk:

1. **Token API (disarankan untuk AI):** header
   `Authorization: Bearer <token>`. Token dibaca server dari variabel
   lingkungan `ARFARM_AI_TOKEN` (atur di Vercel → Settings → Environment
   Variables, minimal 16 karakter, gunakan nilai acak yang kuat).
   **Bila env ini kosong, token auth mati total (fail closed).**
   Token setara kuasa Admin Utama pada jalur AI — perlakukan seperti
   kata sandi utama: jangan tulis di chat, repositori, atau tangkapan layar.
   Cabut/putar akses = ganti nilai env lalu deploy ulang.
2. **Cookie sesi web** akun Admin Utama yang masih aktif (cara lama,
   dipakai endpoint lookup dan jembatan MCP mode kata sandi).

Setiap penulisan jalur AI masuk ke log audit aplikasi dengan aktor
**"AI (API)"**, sehingga selalu bisa dibedakan dari pekerjaan manusia.

## Kemampuan API (`/api/ai/*`)

Baca (JSON ringkas, dibatasi halaman):

- `GET /api/ai/lookup?kind=stores|catalog|buyers|invoices` (endpoint lama)
- `GET /api/ai/stores`, `GET /api/ai/stores/:id`
- `GET /api/ai/stores/:id/catalog`, `GET /api/ai/stores/:id/buyers`
- `GET /api/ai/invoices?q=&storeId=&limit=&offset=`, `GET /api/ai/invoices/:id`
  (detail memuat pembayaran, sisa tagihan, dan nomor kuitansi KW-…)
- `GET /api/ai/letters`, `GET /api/ai/letters/:id`
- `GET /api/ai/weekly-reports`, `GET /api/ai/weekly-reports/:id`
- `GET /api/ai/pos`, `GET /api/ai/analytics` (metrik dasbor, nilai stok,
  agregat invoice/POS/surat)

Tulis (validasi, penomoran, dan penolakan sama persis dengan web; semua
tulisan lewat jalur simpan resmi yang sama dengan web — kunci revisi,
cadangan otomatis, dan log audit tetap berlaku):

- `POST /api/ai/invoices`, `PUT|DELETE /api/ai/invoices/:id`
  (invoice yang sudah punya pembayaran tercatat TIDAK bisa diubah/dihapus)
- `POST /api/ai/invoices/:id/payments` — catat pembayaran; respons memuat
  nomor kuitansi resmi `KW-<nomor invoice>-<urutan>`
- `POST /api/ai/letters`, `PUT|DELETE /api/ai/letters/:id`
- `POST /api/ai/stores`, `PUT|DELETE /api/ai/stores/:id`
- `POST /api/ai/stores/:id/catalog`, `PUT|DELETE /api/ai/stores/:id/catalog/:itemId`
- `POST /api/ai/stores/:id/buyers`, `PUT|DELETE /api/ai/stores/:id/buyers/:buyerId`
- `POST /api/ai/weekly-reports`, `DELETE /api/ai/weekly-reports/:id`
- `POST /api/ai/pos` — penjualan kasir; stok berkurang lewat movement
  "sale" persis seperti halaman POS web

Ekspor PDF (bytes `application/pdf`, tata letak mengikuti dokumen cetak web
— kop, tabel, total, terbilang, blok tanda tangan, kode & hash TTE sebagai
teks; logo gambar dan QR tidak digambar ulang di PDF server):

- `GET /api/ai/invoices/:id/pdf`
- `GET /api/ai/invoices/:id/payments/:index/pdf` — kuitansi pembayaran
  ke-(index+1), nomor `KW-<nomor invoice>-<index+1>`
- `GET /api/ai/letters/:id/pdf`

Modul gudang yang sedang ditangguhkan tidak dibuatkan endpoint AI.

## Jembatan MCP (stdio)

MCP memakai Node.js 20+ dan website AR Farm Jaya yang sudah ada. Alat yang
disediakan: pencarian (list_stores, search_catalog, search_buyers,
search_invoices), get_invoice, create_invoice, update_invoice,
delete_invoice, record_payment, export_invoice_pdf, export_receipt_pdf,
list_letters, create_letter, export_letter_pdf, create_store,
list_weekly_reports, get_weekly_report, pos_sale, analytics, dan
prepare_invoice (tautan draft lama — hanya menyiapkan, tidak menyimpan).

Alat PDF mengembalikan isi PDF sebagai base64, atau menyimpan ke berkas
bila argumen `savePath` diisi.

### Mengaktifkan

1. Pasang Node.js 20+. Ambil repositori ini: `git clone https://github.com/panjivr/arfarmjaya.git`.
2. Pilih satu cara masuk untuk proses MCP (jangan simpan rahasia pada file
   konfigurasi bersama):
   - Token: set `ARFARM_AI_TOKEN` sama dengan nilai di server, atau
   - Kata sandi: set `ARFARM_USERNAME` dan `ARFARM_PASSWORD` akun Admin
     Utama. Pada mode ini, bila sesi kedaluwarsa (HTTP 401) jembatan masuk
     ulang sekali dan mengulangi permintaan secara otomatis.
   Set `ARFARM_URL` hanya jika perlu; default `https://www.arfarmjaya.biz.id`.
3. Tambahkan MCP server dengan perintah `node` dan argumen path absolut ke
   `scripts/mcp/arfarmjaya.mjs` pada salinan repositori.

Contoh konfigurasi tanpa rahasia (masukkan path lokal yang benar):

```json
{ "mcpServers": { "arfarmjaya": { "command": "node", "args": ["/path/ke/arfarmjaya/scripts/mcp/arfarmjaya.mjs"] } } }
```

Ini transport lokal stdio untuk klien yang mendukungnya, bukan server MCP
remote OAuth. Hasil pencarian dibatasi agar konteks AI ringkas. Untuk
mencabut akses: ganti kata sandi/nonaktifkan akun (mode kata sandi) atau
ganti `ARFARM_AI_TOKEN` di server (mode token); pahami sesi aplikasi yang
sudah terbit mungkin tetap berlaku hingga kedaluwarsa.

## Keamanan

- Endpoint pencarian memeriksa akun masih aktif dan Admin Utama pada setiap
  permintaan (mode sesi); mode token membandingkan token dengan waktu
  konstan.
- Tautan draft `prepare_invoice` memuat rincian invoice di bagian fragment
  URL (setelah `#`), bukan di query server. Bagikan hanya kepada orang yang
  berhak; hapus tautan setelah digunakan. Jangan pernah memasukkan kata
  sandi, informasi bank sensitif, atau bukti pembayaran ke dalam draft.
- Endpoint AI tidak pernah mengembalikan logo, kredensial, atau isi
  workspace mentah; hasil dibatasi dan diringkas.
