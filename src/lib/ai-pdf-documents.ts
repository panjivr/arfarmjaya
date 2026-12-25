// ── Pembangun PDF dokumen bisnis untuk jalur AI ─────────────────────────────
// Menghasilkan PDF A4 yang mengikuti dokumen cetak web (InvoiceDocument &
// LetterDocument): urutan bagian, label, warna desain toko, keterlihatan
// kolom (InvoiceDesign.visible), terbilang, dan blok tanda tangan yang sama.
// Mesin web mencetak lewat peramban; di server tidak ada mesin peramban/PDF
// di dependensi aplikasi, jadi PDF ditulis langsung oleh lib/ai-pdf.ts
// (font inti Helvetica). Logo toko (PNG/JPG) digambar di kop,
// dan QR verifikasi DIGAMBAR sebagai vektor dari matriks yang sama dengan
// web (pustaka qrcode-generator + payload lib/invoice-sign & lib/letter-sign),
// dan kode & hash TTE tetap dicetak sebagai teks persis seperti di web,
// sehingga dokumen tetap dapat dicocokkan dan dipindai.
import qrcode from "qrcode-generator";
import { resolveInvoiceDesign } from "@/lib/invoice-design";
import { invoiceInWords, invoiceLineTotal } from "@/lib/invoices";
import { invoiceQrPayload } from "@/lib/invoice-sign";
import { formatLongDate, resolveLetterChrome, terbilang } from "@/lib/letters";
import { letterQrPayload } from "@/lib/letter-sign";
import type { Invoice, InvoicePayment, InvoiceSeller, OfficialLetter, Store } from "@/lib/types";
import { currency, formatDate, formatDateTime, numberFmt } from "@/lib/utils";
import { decodeDataUrlImage, hexColor, PdfDocument, textWidth, wrapText } from "@/lib/ai-pdf";

/** Sisi QR (pt) termasuk zona tenang — setara QR 80px pada dokumen web saat dicetak A4. */
const QR_SIZE = 64;

/**
 * Matriks QR dari payload — pustaka & cara panggil yang sama persis dengan
 * komponen web (qrcode(0, "M"), addData, make), jadi hasil pindai identik.
 * Null bila payload gagal dibuat (sama seperti web yang menyembunyikan QR).
 */
function qrMatrix(payload: string): { count: number; isDark: (row: number, col: number) => boolean } | null {
  try {
    const qr = qrcode(0, "M");
    qr.addData(payload);
    qr.make();
    return { count: qr.getModuleCount(), isDark: (row, col) => qr.isDark(row, col) };
  } catch {
    return null;
  }
}

const MARGIN = 40;
const BLACK = hexColor("#0f172a");
const MUTED = hexColor("#64748b");

/** Nama penanda tangan rata tengah, dibungkus agar tidak keluar halaman; mengembalikan tinggi tambahan. */
function signerLines(doc: PdfDocument, value: string, x: number, y: number, opts: { size: number; color: ReturnType<typeof hexColor> }): number {
  const lines = wrapText(value, 180, opts.size, true);
  lines.forEach((l, i) => doc.text(l, x, y + i * 13, { ...opts, bold: true, align: "center" }));
  return Math.max(0, lines.length - 1) * 13;
}

export type ReceiptPdfDetails = {
  number: string; date: string; paidAt?: string; method: string; reference: string;
  amount: number; paidToDate: number; balance: number;
};

/** Detail kuitansi untuk pembayaran ke-index — sama seperti yang dirakit halaman invoice web. */
export function receiptDetailsFor(invoice: Invoice, index: number): ReceiptPdfDetails | null {
  const payments = invoice.payments ?? [];
  const payment: InvoicePayment | undefined = payments[index];
  if (!payment) return null;
  const paidToDate = payments.slice(0, index + 1).reduce((sum, p) => sum + p.amount, 0);
  return {
    number: `KW-${invoice.number}-${index + 1}`,
    date: payment.date, paidAt: payment.paidAt, method: payment.method, reference: payment.reference,
    amount: payment.amount, paidToDate, balance: invoice.total - paidToDate,
  };
}

export function buildInvoicePdf(invoice: Invoice, store: InvoiceSeller | undefined, receipt?: ReceiptPdfDetails): Buffer {
  const design = resolveInvoiceDesign(store);
  const c = design.colors;
  const v = design.visible;
  const brand = hexColor(c.brand), heading = hexColor(c.heading), headingText = hexColor(c.headingText);
  const text = hexColor(c.text), detail = hexColor(c.detail), muted = hexColor(c.muted), border = hexColor(c.border);
  const tableHeader = hexColor(c.tableHeader), tableHeaderText = hexColor(c.tableHeaderText);
  const altRow = hexColor(c.alternateRow), totalBg = hexColor(c.total), totalText = hexColor(c.totalText);
  const doc = new PdfDocument();
  const W = doc.pageWidth - MARGIN * 2;
  let y = 42;

  // Kop toko (logo gambar di kiri bila ada)
  const invoiceLogo = decodeDataUrlImage(store?.logo);
  const kopX = invoiceLogo ? MARGIN + 64 : MARGIN;
  if (invoiceLogo) doc.image(invoiceLogo, MARGIN, y - 14, 56, 44);
  doc.text((store?.name || "Nama toko").toUpperCase(), kopX, y, { size: 16, bold: true, color: brand });
  y += 20;
  if (v.tagline && store?.tagline) { doc.text(store.tagline, kopX, y, { size: 10, bold: true, color: hexColor(c.tagline) }); y += 14; }
  if (v.storeAddress && store?.address) { y = doc.paragraph(store.address, kopX, y, W - (kopX - MARGIN), { size: 9, color: muted }); }
  const contact = [v.storePhone && store?.phone && `Telp/WA: ${store.phone}`, v.storeEmail && store?.email].filter(Boolean).join(" · ");
  if (contact) { doc.text(contact, kopX, y, { size: 9, color: muted }); y += 13; }
  doc.line(MARGIN, y + 2, MARGIN + W, brand, 1.6);
  y += 10;

  // Pita judul
  doc.rect(MARGIN, y, W, 22, { fill: heading });
  doc.text(receipt ? "KUITANSI PEMBAYARAN" : "INVOICE", MARGIN + W / 2, y + 5, { size: 12, bold: true, color: headingText, align: "center" });
  y += 34;

  // Metadata dua kolom
  const metaY = y;
  doc.text("No. invoice", MARGIN, y, { size: 9, color: muted });
  doc.text(invoice.number || "-", MARGIN + 78, y, { size: 9, bold: true, color: detail });
  doc.text("Tanggal", MARGIN + W / 2, y, { size: 9, color: muted });
  doc.text(formatDate(invoice.date), MARGIN + W, y, { size: 9, color: detail, align: "right" });
  y += 14;
  doc.text(receipt ? "Diterima dari" : "Kepada", MARGIN, y, { size: 9, color: muted });
  doc.text(invoice.buyer || "-", MARGIN + 78, y, { size: 9, bold: true, color: detail });
  if (v.dueDate && invoice.dueDate) {
    doc.text("Jatuh tempo", MARGIN + W / 2, y, { size: 9, color: muted });
    doc.text(formatDate(invoice.dueDate), MARGIN + W, y, { size: 9, color: detail, align: "right" });
  }
  y += 14;
  if (v.buyerAddress && invoice.buyerAddress) {
    doc.text("Alamat", MARGIN, y, { size: 9, color: muted });
    y = doc.paragraph(invoice.buyerAddress, MARGIN + 78, y, W / 2 - 78, { size: 9, color: detail });
  }
  if (v.buyerPhone && invoice.buyerPhone && invoice.buyerPhone !== "-") {
    doc.text("No. telp/WA", MARGIN + W / 2, metaY + 28, { size: 9, color: muted });
    doc.text(invoice.buyerPhone, MARGIN + W, metaY + 28, { size: 9, color: detail, align: "right" });
  }
  y = Math.max(y, metaY + 42) + 6;

  // Tabel barang
  const cols = {
    no: v.rowNumber ? 24 : 0,
    desc: v.description ? 104 : 0,
    qty: 36,
    unit: v.unit ? 42 : 0,
    price: v.price ? 82 : 0,
    amount: 88,
  };
  const nameW = W - cols.no - cols.desc - cols.qty - cols.unit - cols.price - cols.amount;
  const headerRow = () => {
    doc.rect(MARGIN, y, W, 18, { fill: tableHeader });
    let x = MARGIN;
    if (cols.no) { doc.text("No", x + cols.no / 2, y + 4, { size: 9, bold: true, color: tableHeaderText, align: "center" }); x += cols.no; }
    doc.text("Nama barang", x + 4, y + 4, { size: 9, bold: true, color: tableHeaderText });
    x += nameW;
    if (cols.desc) { doc.text("Keterangan", x + 4, y + 4, { size: 9, bold: true, color: tableHeaderText }); x += cols.desc; }
    doc.text("Qty", x + cols.qty - 3, y + 4, { size: 9, bold: true, color: tableHeaderText, align: "right" }); x += cols.qty;
    if (cols.unit) { doc.text("Satuan", x + cols.unit / 2, y + 4, { size: 9, bold: true, color: tableHeaderText, align: "center" }); x += cols.unit; }
    if (cols.price) { doc.text("Harga satuan (Rp)", x + cols.price - 3, y + 4, { size: 9, bold: true, color: tableHeaderText, align: "right" }); x += cols.price; }
    doc.text("Jumlah (Rp)", x + cols.amount - 3, y + 4, { size: 9, bold: true, color: tableHeaderText, align: "right" });
    y += 18;
  };
  headerRow();
  invoice.lines.forEach((line, i) => {
    const nameLines = wrapText(line.name, nameW - 8, 9);
    const descLines = cols.desc ? wrapText(line.description || "-", cols.desc - 8, 8.5) : [];
    const rowH = Math.max(nameLines.length, descLines.length, 1) * 12 + 5;
    if (y + rowH > doc.pageHeight - 50) { doc.addPage(); y = 42; headerRow(); }
    if (i % 2) doc.rect(MARGIN, y, W, rowH, { fill: altRow });
    doc.rect(MARGIN, y, W, rowH, { stroke: border, lineWidth: 0.5 });
    let x = MARGIN;
    if (cols.no) { doc.text(String(i + 1), x + cols.no / 2, y + 3, { size: 9, color: detail, align: "center" }); x += cols.no; }
    nameLines.forEach((l, li) => doc.text(l, x + 4, y + 3 + li * 12, { size: 9, bold: li === 0, color: detail }));
    x += nameW;
    if (cols.desc) { descLines.forEach((l, li) => doc.text(l, x + 4, y + 3 + li * 12, { size: 8.5, color: detail })); x += cols.desc; }
    doc.text(numberFmt.format(line.quantity), x + cols.qty - 3, y + 3, { size: 9, color: detail, align: "right" }); x += cols.qty;
    if (cols.unit) { doc.text(line.unit, x + cols.unit / 2, y + 3, { size: 9, color: detail, align: "center" }); x += cols.unit; }
    if (cols.price) { doc.text(numberFmt.format(line.price), x + cols.price - 3, y + 3, { size: 9, color: detail, align: "right" }); x += cols.price; }
    doc.text(numberFmt.format(invoiceLineTotal(line)), x + cols.amount - 3, y + 3, { size: 9, bold: true, color: detail, align: "right" });
    y += rowH;
  });

  // Kotak total (kanan)
  const boxW = 268, boxX = MARGIN + W - boxW;
  const totalRow = (label: string, value: string, band = false) => {
    if (band) {
      doc.rect(boxX, y, boxW, 19, { fill: totalBg });
      doc.text(label, boxX + 6, y + 4, { size: 10, bold: true, color: totalText });
      doc.text(value, boxX + boxW - 6, y + 4, { size: 10, bold: true, color: totalText, align: "right" });
      y += 19;
    } else {
      doc.rect(boxX, y, boxW, 15, { stroke: border, lineWidth: 0.5 });
      doc.text(label, boxX + 6, y + 3, { size: 9, color: text });
      doc.text(value, boxX + boxW - 6, y + 3, { size: 9, bold: true, color: detail, align: "right" });
      y += 15;
    }
  };
  if (v.subtotal) totalRow("Subtotal", currency.format(invoice.subtotal));
  if (v.shipping || invoice.shipping > 0) totalRow("Ongkos kirim", currency.format(invoice.shipping));
  if (v.discount || (invoice.discount ?? 0) > 0) totalRow("Diskon", invoice.discount ? `- ${currency.format(invoice.discount)}` : currency.format(0));
  totalRow("TOTAL TAGIHAN", currency.format(invoice.total), true);
  y += 6;

  // Rincian pembayaran (khusus kuitansi)
  if (receipt) {
    doc.rect(MARGIN, y, W, 18, { fill: tableHeader });
    doc.text("RINCIAN PEMBAYARAN", MARGIN + 6, y + 4, { size: 9.5, bold: true, color: tableHeaderText });
    doc.text(receipt.balance === 0 ? "LUNAS" : "PEMBAYARAN SEBAGIAN", MARGIN + W - 6, y + 4, { size: 9.5, bold: true, color: tableHeaderText, align: "right" });
    y += 18;
    doc.rect(MARGIN, y, W, 62, { stroke: border, lineWidth: 0.5 });
    const rY = y + 5;
    doc.text("No. kuitansi", MARGIN + 6, rY, { size: 9, color: muted });
    doc.text(receipt.number, MARGIN + 6, rY + 11, { size: 9.5, bold: true, color: detail });
    doc.text("Tanggal dan waktu pembayaran", MARGIN + W / 2, rY, { size: 9, color: muted });
    doc.text(receipt.paidAt ? formatDateTime(receipt.paidAt) : formatDate(receipt.date), MARGIN + W / 2, rY + 11, { size: 9.5, bold: true, color: detail });
    doc.text("Metode pembayaran", MARGIN + 6, rY + 30, { size: 9, color: muted });
    doc.text(receipt.method, MARGIN + 6, rY + 41, { size: 9.5, bold: true, color: detail });
    if (receipt.reference) {
      doc.text("Referensi", MARGIN + W / 2, rY + 30, { size: 9, color: muted });
      doc.text(receipt.reference, MARGIN + W / 2, rY + 41, { size: 9.5, bold: true, color: detail });
    }
    y += 68;
    const sumRow = (label: string, value: number) => {
      doc.text(label, MARGIN + 6, y, { size: 9.5, color: text });
      doc.text(currency.format(value), MARGIN + W - 6, y, { size: 9.5, bold: true, color: detail, align: "right" });
      y += 14;
    };
    sumRow("Jumlah pembayaran ini", receipt.amount);
    sumRow("Total diterima sampai pembayaran ini", receipt.paidToDate);
    sumRow("Sisa tagihan setelah pembayaran ini", receipt.balance);
    doc.text("Kuitansi ini diterbitkan berdasarkan catatan penerima. Simpan juga bukti transaksi asli.", MARGIN, y + 2, { size: 7.5, color: muted });
    y += 16;
  }

  if (v.terbilang) {
    const label = receipt ? "Terbilang nilai invoice: " : "Terbilang: ";
    doc.text(label, MARGIN, y, { size: 9.5, bold: true, color: text });
    y = doc.paragraph(invoiceInWords(invoice.total), MARGIN + textWidth(label, 9.5, true) + 2, y, W - textWidth(label, 9.5, true) - 2, { size: 9.5, color: muted });
    y += 4;
  }

  // Penutup: info pembayaran + catatan (kiri), tanda tangan (kanan)
  const closeY = y + 8;
  let leftY = closeY;
  if (!receipt && v.payment && (store?.paymentMethod || store?.bankInfo)) {
    doc.text("Informasi pembayaran", MARGIN, leftY, { size: 9.5, bold: true, color: brand });
    leftY += 13;
    if (store.paymentMethod) { doc.text(`Metode: ${store.paymentMethod}`, MARGIN, leftY, { size: 9.5, color: text }); leftY += 13; }
    if (store.bankInfo) leftY = doc.paragraph(store.bankInfo, MARGIN, leftY, W * 0.55, { size: 9.5, color: detail });
  }
  if (v.note && invoice.note) {
    doc.text("Catatan", MARGIN, leftY + 2, { size: 9.5, bold: true, color: text });
    leftY = doc.paragraph(invoice.note, MARGIN, leftY + 15, W * 0.55, { size: 9.5, color: muted });
  }
  const sig = receipt ? undefined : invoice.signature;
  let sigBottom = closeY + 82;
  if (!receipt && (v.signature || sig)) {
    const sx = MARGIN + W - 170;
    doc.text("Hormat kami,", sx + 85, closeY, { size: 9.5, color: muted, align: "center" });
    if (sig) {
      doc.text("Ditandatangani secara elektronik", sx + 85, closeY + 14, { size: 8.5, color: brand, align: "center" });
      // QR verifikasi di tengah kolom tanda tangan, persis seperti web:
      // di bawah label elektronik, di atas nama penanda tangan.
      const matrix = qrMatrix(invoiceQrPayload({ ...invoice, storeName: store?.name ?? "" }, sig));
      if (matrix) {
        doc.qr(sx + 85 - QR_SIZE / 2, closeY + 26, QR_SIZE, matrix.count, matrix.isDark);
        const extra = signerLines(doc, sig.signedBy || store?.signatureName || store?.name || "", sx + 85, closeY + 96, { size: 9.5, color: text });
        doc.text(formatDateTime(sig.signedAt), sx + 85, closeY + 109 + extra, { size: 8.5, color: muted, align: "center" });
        sigBottom = closeY + 124 + extra;
      } else {
        const extra = signerLines(doc, sig.signedBy || store?.signatureName || store?.name || "", sx + 85, closeY + 52, { size: 9.5, color: text });
        doc.text(formatDateTime(sig.signedAt), sx + 85, closeY + 65 + extra, { size: 8.5, color: muted, align: "center" });
        sigBottom += extra;
      }
    } else {
      doc.line(sx + 10, closeY + 62, sx + 160, border, 0.7);
      sigBottom += signerLines(doc, store?.signatureName || store?.name || "", sx + 85, closeY + 66, { size: 9.5, color: text });
    }
  }
  y = Math.max(leftY, sigBottom);
  if (v.footer && store?.footerText) {
    y = doc.paragraph(store.footerText, MARGIN, y + 4, W, { size: 9.5, color: hexColor(c.footer) });
  }
  if (sig) {
    doc.line(MARGIN, y + 4, MARGIN + W, border, 0.5);
    doc.text(`Kode dokumen: ${sig.code} · ${sig.algo}`, MARGIN, y + 9, { size: 7.5, color: muted });
    y = doc.paragraph(`Hash: ${sig.hash}`, MARGIN, y + 20, W, { size: 7.5, color: muted });
    doc.text("QR memuat ringkasan dan kode dokumen untuk pencocokan. Hash bukan tanda tangan tersertifikasi.", MARGIN, y, { size: 7.5, color: muted });
  }
  return doc.render();
}

export function buildLetterPdf(letter: OfficialLetter, store: Store | undefined): Buffer {
  const accent = hexColor(store?.accent ?? "#007a4b");
  const chrome = resolveLetterChrome(letter);
  const doc = new PdfDocument();
  const W = doc.pageWidth - MARGIN * 2;
  doc.rect(0, 0, doc.pageWidth, 6, { fill: accent });
  let y = 34;

  // Kop surat (logo gambar di kiri bila ada)
  const letterLogo = decodeDataUrlImage(store?.logo);
  const kopX = letterLogo ? MARGIN + 64 : MARGIN;
  if (letterLogo) doc.image(letterLogo, MARGIN, y - 16, 56, 46);
  // Kop dua kolom dengan posisi masing-masing, agar judul, nomor, dan tanggal di
  // kanan tidak bertumpuk saat toko tanpa alamat/kontak.
  const top = y;
  const rightW = 200;
  const leftW = W - (kopX - MARGIN) - rightW - 12;
  wrapText((store?.name ?? letter.storeName).toUpperCase(), leftW, 14, true).forEach((l) => {
    doc.text(l, kopX, y, { size: 14, bold: true, color: accent });
    y += 18;
  });
  if (store?.address) y = doc.paragraph(store.address, kopX, y, leftW, { size: 9, color: MUTED });
  const contact = [store?.phone && `HP/WA: ${store.phone}`, store?.email].filter(Boolean).join("  ·  ");
  if (contact) wrapText(contact, leftW, 9).forEach((l) => { doc.text(l, kopX, y, { size: 9, color: MUTED }); y += 12; });

  let rightY = top;
  wrapText(chrome.heading.toUpperCase(), rightW, 13, true).forEach((l) => {
    doc.text(l, MARGIN + W, rightY, { size: 13, bold: true, color: accent, align: "right" });
    rightY += 16;
  });
  doc.text(letter.number, MARGIN + W, rightY + 2, { size: 10.5, bold: true, color: BLACK, align: "right" });
  doc.text(`${letter.place}, ${formatLongDate(letter.date)}`, MARGIN + W, rightY + 17, { size: 9, color: MUTED, align: "right" });

  // Isi surat mulai di bawah yang paling rendah: kolom kiri, kolom kanan, atau logo.
  y = Math.max(y, rightY + 29, letterLogo ? top + 30 : top) + 10;

  // Perihal
  const meta = (label: string, value: string) => {
    doc.text(label, MARGIN, y, { size: 10, bold: true, color: BLACK });
    doc.text(`: ${value}`, MARGIN + 52, y, { size: 10, color: BLACK });
    y += 14;
  };
  meta("Perihal", letter.subject);
  if (letter.reference) meta("Ref.", letter.reference);
  if (letter.dueDate) meta("Tempo", formatLongDate(letter.dueDate));
  y += 6;

  doc.text("Kepada Yth.", MARGIN, y, { size: 9, bold: true, color: MUTED });
  y += 13;
  doc.text(letter.recipient || "-", MARGIN, y, { size: 11, bold: true, color: BLACK });
  y += 14;
  if (letter.recipientAddress) y = doc.paragraph(letter.recipientAddress, MARGIN, y, W * 0.7, { size: 10, color: MUTED });
  if (letter.recipientPhone && letter.recipientPhone !== "-") { doc.text(`Telp: ${letter.recipientPhone}`, MARGIN, y, { size: 10, color: MUTED }); y += 13; }
  y += 4;
  y = doc.paragraph(letter.opening, MARGIN, y, W, { size: 10.5, color: BLACK });
  y += 6;

  // Tabel rincian
  const cols = { no: 28, qty: 66, note: 138, amount: 96 };
  const nameW = W - cols.no - cols.qty - cols.note - cols.amount;
  const headerRow = () => {
    doc.rect(MARGIN, y, W, 18, { fill: accent });
    let x = MARGIN;
    doc.text("No", x + cols.no / 2, y + 4, { size: 9, bold: true, color: hexColor("#ffffff"), align: "center" }); x += cols.no;
    doc.text(chrome.columns.item, x + 4, y + 4, { size: 9, bold: true, color: hexColor("#ffffff") }); x += nameW;
    doc.text(chrome.columns.quantity, x + cols.qty - 3, y + 4, { size: 9, bold: true, color: hexColor("#ffffff"), align: "right" }); x += cols.qty;
    doc.text(chrome.columns.note, x + 4, y + 4, { size: 9, bold: true, color: hexColor("#ffffff") }); x += cols.note;
    doc.text(chrome.columns.amount, x + cols.amount - 3, y + 4, { size: 9, bold: true, color: hexColor("#ffffff"), align: "right" });
    y += 18;
  };
  headerRow();
  letter.lines.forEach((line, i) => {
    const nameLines = wrapText(line.name, nameW - 8, 9.5);
    const noteLines = wrapText(line.note || "-", cols.note - 8, 9.5);
    const rowH = Math.max(nameLines.length, noteLines.length, 1) * 12.5 + 5;
    if (y + rowH > doc.pageHeight - 50) { doc.addPage(); y = 42; headerRow(); }
    if (i % 2) doc.rect(MARGIN, y, W, rowH, { fill: hexColor("#f8fafc") });
    doc.rect(MARGIN, y, W, rowH, { stroke: hexColor("#e2e8f0"), lineWidth: 0.5 });
    let x = MARGIN;
    doc.text(String(i + 1), x + cols.no / 2, y + 3, { size: 9.5, color: MUTED, align: "center" }); x += cols.no;
    nameLines.forEach((l, li) => doc.text(l, x + 4, y + 3 + li * 12.5, { size: 9.5, bold: li === 0, color: BLACK })); x += nameW;
    doc.text(line.quantity > 0 ? `${numberFmt.format(line.quantity)} ${line.unit}` : "-", x + cols.qty - 3, y + 3, { size: 9.5, color: BLACK, align: "right" }); x += cols.qty;
    noteLines.forEach((l, li) => doc.text(l, x + 4, y + 3 + li * 12.5, { size: 9.5, color: MUTED })); x += cols.note;
    doc.text(numberFmt.format(line.amount), x + cols.amount - 3, y + 3, { size: 9.5, bold: true, color: BLACK, align: "right" });
    y += rowH;
  });
  doc.rect(MARGIN, y, W, 2.5, { fill: accent });
  y += 10;

  // Terbilang + total
  const totalW = 250, totalX = MARGIN + W - totalW;
  doc.rect(totalX, y, totalW, 20, { fill: accent });
  doc.text(chrome.totalLabel, totalX + 7, y + 5, { size: 10.5, bold: true, color: hexColor("#ffffff") });
  doc.text(currency.format(letter.total), totalX + totalW - 7, y + 5, { size: 10.5, bold: true, color: hexColor("#ffffff"), align: "right" });
  doc.text("Terbilang", MARGIN, y, { size: 9, bold: true, color: BLACK });
  doc.paragraph(terbilang(letter.total), MARGIN, y + 12, W - totalW - 16, { size: 9.5, color: MUTED });
  y += 34;
  y = doc.paragraph(letter.closing, MARGIN, y, W, { size: 10.5, color: BLACK });
  y += 14;

  // Pembayaran + tanda tangan
  doc.text(chrome.paymentTitle, MARGIN, y, { size: 10, bold: true, color: BLACK });
  doc.text(letter.bankInfo ? `Transfer: ${letter.bankInfo}` : "Rekening belum diisi pada pengaturan toko.", MARGIN, y + 14, { size: 9.5, color: MUTED });
  const signer = store?.signatureName?.trim() || store?.name || letter.storeName;
  const sig = letter.signature;
  const sx = MARGIN + W - 190;
  doc.text(`${letter.place}, ${formatLongDate(letter.date)}`, sx + 95, y, { size: 10, color: MUTED, align: "center" });
  doc.text(chrome.signOff, sx + 95, y + 13, { size: 10, color: MUTED, align: "center" });
  if (sig) {
    doc.text("Ditandatangani secara elektronik", sx + 95, y + 28, { size: 9, color: hexColor("#15803d"), align: "center" });
    // QR verifikasi di tengah kolom tanda tangan, persis seperti web:
    // payload dirakit dari objek yang sama dengan LetterDocument.
    const matrix = qrMatrix(letterQrPayload({
      number: letter.number,
      storeName: store?.name ?? letter.storeName,
      recipient: letter.recipient,
      place: letter.place,
      date: letter.date,
      dueDate: letter.dueDate,
      subject: letter.subject,
      reference: letter.reference,
      opening: letter.opening,
      closing: letter.closing,
      lines: letter.lines,
      total: letter.total,
      purpose: chrome.id,
      heading: chrome.heading,
      code: chrome.code,
      columns: chrome.columns,
      totalLabel: chrome.totalLabel,
      paymentTitle: chrome.paymentTitle,
      signOff: chrome.signOff,
    }, sig));
    if (matrix) {
      doc.qr(sx + 95 - QR_SIZE / 2, y + 40, QR_SIZE, matrix.count, matrix.isDark);
      const extra = signerLines(doc, sig.signedBy || signer, sx + 95, y + 108, { size: 10.5, color: BLACK });
      doc.text(formatDateTime(sig.signedAt), sx + 95, y + 121 + extra, { size: 9, color: MUTED, align: "center" });
      y += 138 + extra;
    } else {
      const extra = signerLines(doc, sig.signedBy || signer, sx + 95, y + 66, { size: 10.5, color: BLACK });
      doc.text(formatDateTime(sig.signedAt), sx + 95, y + 79 + extra, { size: 9, color: MUTED, align: "center" });
      y += 96 + extra;
    }
    doc.line(MARGIN, y, MARGIN + W, hexColor("#f1f5f9"), 0.7);
    doc.text(`Verifikasi TTE · Kode: ${sig.code} · Algoritma: ${sig.algo}`, MARGIN, y + 5, { size: 7.5, color: MUTED });
    y = doc.paragraph(`Hash: ${sig.hash}`, MARGIN, y + 16, W, { size: 7.5, color: MUTED });
    doc.text("Keaslian dan keutuhan dapat diperiksa dengan memindai QR. Perubahan isi surat mengubah hash.", MARGIN, y, { size: 7.5, color: MUTED });
  } else {
    doc.line(sx + 15, y + 66, sx + 175, hexColor("#94a3b8"), 0.7);
    signerLines(doc, signer, sx + 95, y + 70, { size: 10, color: BLACK });
  }
  return doc.render();
}
