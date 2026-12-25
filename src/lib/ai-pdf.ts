import { inflateSync, deflateSync } from "node:zlib";

// ── Penulis PDF minimal (tanpa dependensi) ──────────────────────────────────
// PDF 1.4 dengan font inti Helvetica/Helvetica-Bold dan stream terkompresi
// zlib. Cukup untuk dokumen bisnis teks+tabel aplikasi ini. Koordinat API
// memakai asal kiri-atas (seperti layar), dikonversi ke PDF (kiri-bawah).
// Teks dibatasi ke WinAnsi: karakter di luar Latin-1 diganti padanan aman.

export type PdfColor = { r: number; g: number; b: number };

export function hexColor(hex: string | undefined, fallback = "#000000"): PdfColor {
  const m = /^#?([0-9a-f]{6})$/i.exec((hex ?? "").trim());
  const value = m ? m[1] : fallback.slice(1);
  return { r: parseInt(value.slice(0, 2), 16) / 255, g: parseInt(value.slice(2, 4), 16) / 255, b: parseInt(value.slice(4, 6), 16) / 255 };
}

const WINANSI_REPLACE: Record<string, string> = {
  "−": "-", "‘": "'", "’": "'", "“": '"', "”": '"', "•": "-", "…": "...", " ": " ",
};

export function pdfText(value: string): string {
  return value
    .split("")
    .map((ch) => {
      if (WINANSI_REPLACE[ch]) return WINANSI_REPLACE[ch];
      const code = ch.codePointAt(0) ?? 63;
      if (code === 10) return " ";
      if (code < 32 || code > 255) return "?";
      return ch;
    })
    .join("");
}

function escapePdf(value: string): string {
  return pdfText(value).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

// Lebar karakter ASCII 32–126 font inti (satuan per 1000, dari metrik AFM Adobe).
const HELVETICA = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556,
  556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556,
  556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];
const HELVETICA_BOLD = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556,
  556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611,
  611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
];

/** Lebar teks Helvetica; karakter di luar ASCII dianggap selebar angka. */
export function textWidth(value: string, size: number, bold = false): number {
  const widths = bold ? HELVETICA_BOLD : HELVETICA;
  let units = 0;
  for (const char of pdfText(value)) units += widths[char.charCodeAt(0) - 32] ?? 556;
  return (units * size) / 1000;
}

/** Bungkus teks menjadi baris-baris yang muat pada lebar tertentu. */
export function wrapText(value: string, maxWidth: number, size: number, bold = false): string[] {
  const lines: string[] = [];
  for (const paragraph of value.split("\n")) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (!words.length) { lines.push(""); continue; }
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (textWidth(candidate, size, bold) <= maxWidth || !current) current = candidate;
      else { lines.push(current); current = word; }
    }
    if (current) lines.push(current);
  }
  return lines;
}

type PageOps = string[];

export type PdfImage = { data: Buffer; width: number; height: number; filter: "DCTDecode" | "FlateDecode"; colorSpace: "DeviceRGB" | "DeviceGray"; bitsPerComponent: number; smask?: PdfImage };

/** Urai data URL gambar (JPEG/PNG) menjadi XObject PDF. Null bila tidak didukung. */
export function decodeDataUrlImage(dataUrl: string | undefined): PdfImage | null {
  if (!dataUrl) return null;
  const m = /^data:image\/(jpeg|jpg|png);base64,(.+)$/i.exec(dataUrl.trim());
  if (!m) return null;
  const buf = Buffer.from(m[2], "base64");
  if (m[1].toLowerCase().startsWith("jp")) {
    // JPEG: baca dimensi dari segmen SOF
    let i = 2;
    while (i < buf.length - 9) {
      if (buf[i] !== 0xff) { i++; continue; }
      const marker = buf[i + 1];
      const len = buf.readUInt16BE(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { data: buf, height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7), filter: "DCTDecode", colorSpace: "DeviceRGB", bitsPerComponent: buf[i + 4] };
      }
      i += 2 + len;
    }
    return null;
  }
  // PNG: kumpulkan IDAT, baca IHDR; hanya 8-bit RGB/RGBA/gray tanpa interlace
  if (buf.length < 33 || buf.readUInt32BE(0) !== 0x89504e47) return null;
  let width = 0, height = 0, bitDepth = 0, colorType = 0, interlace = 0;
  const idat: Buffer[] = [];
  let off = 8;
  while (off < buf.length - 8) {
    const len = buf.readUInt32BE(off); const type = buf.toString("ascii", off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === "IHDR") { width = data.readUInt32BE(0); height = data.readUInt32BE(4); bitDepth = data[8]; colorType = data[9]; interlace = data[12]; }
    if (type === "IDAT") idat.push(Buffer.from(data));
    off += 12 + len;
  }
  if (!width || bitDepth !== 8 || interlace !== 0 || ![0, 2, 6].includes(colorType)) return null;
  let raw: Buffer;
  try { raw = inflateSync(Buffer.concat(idat)); } catch { return null; }
  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : 1;
  const stride = width * channels;
  const rows: Buffer[] = []; const alphaRows: Buffer[] = [];
  let prev = Buffer.alloc(stride);
  for (let r = 0; r < height; r++) {
    const filter = raw[r * (stride + 1)];
    const row = Buffer.from(raw.subarray(r * (stride + 1) + 1, (r + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? row[i - channels] : 0;
      const b = prev[i];
      const c = i >= channels ? prev[i - channels] : 0;
      let v = row[i];
      if (filter === 1) v = (v + a) & 255;
      else if (filter === 2) v = (v + b) & 255;
      else if (filter === 3) v = (v + Math.floor((a + b) / 2)) & 255;
      else if (filter === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v = (v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
      }
      row[i] = v;
    }
    prev = row;
    if (channels === 4) {
      const rgb = Buffer.alloc(width * 3); const alpha = Buffer.alloc(width);
      for (let x = 0; x < width; x++) { rgb.set(row.subarray(x * 4, x * 4 + 3), x * 3); alpha[x] = row[x * 4 + 3]; }
      rows.push(rgb); alphaRows.push(alpha);
    } else rows.push(row);
  }
  const img: PdfImage = { data: deflateSync(Buffer.concat(rows)), width, height, filter: "FlateDecode", colorSpace: channels === 1 ? "DeviceGray" : "DeviceRGB", bitsPerComponent: 8 };
  if (alphaRows.length) img.smask = { data: deflateSync(Buffer.concat(alphaRows)), width, height, filter: "FlateDecode", colorSpace: "DeviceGray", bitsPerComponent: 8 };
  return img;
}

export class PdfDocument {
  private pages: PageOps[] = [];
  private ops: string[] = [];
  private images: PdfImage[] = [];

  /** Gambar logo/gambar di kotak (x,yTop,w,h), proporsi dipertahankan. */
  image(img: PdfImage, x: number, yTop: number, w: number, h: number) {
    const idx = this.images.push(img) - 1;
    const scale = Math.min(w / img.width, h / img.height);
    const dw = img.width * scale, dh = img.height * scale;
    const dx = x + (w - dw) / 2, dy = this.pageHeight - yTop - dh;
    this.ops.push(`q\n${dw.toFixed(1)} 0 0 ${dh.toFixed(1)} ${dx.toFixed(1)} ${dy.toFixed(1)} cm\n/Im${idx} Do\nQ`);
    return this;
  }
  readonly pageWidth = 595.28; // A4 pt
  readonly pageHeight = 841.89;

  addPage() {
    if (this.ops.length || this.pages.length) this.pages.push(this.ops);
    this.ops = [];
    return this;
  }

  private colorCmd(color: PdfColor, stroke = false): string {
    return `${color.r.toFixed(3)} ${color.g.toFixed(3)} ${color.b.toFixed(3)} ${stroke ? "RG" : "rg"}`;
  }

  /** Kotak terisi (dan opsional bergaris tepi). y diukur dari atas. */
  rect(x: number, yTop: number, w: number, h: number, opts: { fill?: PdfColor; stroke?: PdfColor; lineWidth?: number } = {}) {
    const y = this.pageHeight - yTop - h;
    const parts: string[] = [];
    if (opts.fill) parts.push(this.colorCmd(opts.fill));
    if (opts.stroke) parts.push(this.colorCmd(opts.stroke, true), `${opts.lineWidth ?? 0.7} w`);
    parts.push(`${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re ${opts.fill && opts.stroke ? "B" : opts.fill ? "f" : "S"}`);
    this.ops.push(parts.join("\n"));
    return this;
  }

  /**
   * Gambar matriks QR sebagai satu path terisi: setiap modul gelap adalah
   * persegi vektor (tajam pada resolusi cetak berapa pun, seperti web yang
   * memakai imageRendering pixelated). `size` adalah sisi total termasuk
   * zona tenang (quiet zone) di keempat sisi. yTop diukur dari atas.
   */
  qr(x: number, yTop: number, size: number, moduleCount: number, isDark: (row: number, col: number) => boolean, quietModules = 4) {
    const cell = size / (moduleCount + quietModules * 2);
    const parts: string[] = [this.colorCmd({ r: 0, g: 0, b: 0 })];
    for (let row = 0; row < moduleCount; row++) {
      for (let col = 0; col < moduleCount; col++) {
        if (!isDark(row, col)) continue;
        const rx = x + (col + quietModules) * cell;
        const ry = this.pageHeight - (yTop + (row + quietModules) * cell) - cell;
        parts.push(`${rx.toFixed(2)} ${ry.toFixed(2)} ${cell.toFixed(2)} ${cell.toFixed(2)} re`);
      }
    }
    parts.push("f");
    this.ops.push(parts.join("\n"));
    return this;
  }

  line(x1: number, yTop: number, x2: number, color: PdfColor, lineWidth = 0.7) {
    const y = this.pageHeight - yTop;
    this.ops.push(`${this.colorCmd(color, true)}\n${lineWidth} w\n${x1.toFixed(1)} ${y.toFixed(1)} m ${x2.toFixed(1)} ${y.toFixed(1)} l S`);
    return this;
  }

  /** Satu baris teks. align: left|center|right terhadap x (right = tepi kanan). */
  text(value: string, x: number, yTop: number, opts: { size?: number; bold?: boolean; color?: PdfColor; align?: "left" | "center" | "right" } = {}) {
    const size = opts.size ?? 10;
    const bold = opts.bold ?? false;
    const width = textWidth(value, size, bold);
    let startX = x;
    if (opts.align === "center") startX = x - width / 2;
    if (opts.align === "right") startX = x - width;
    const y = this.pageHeight - yTop - size;
    const color = opts.color ?? { r: 0, g: 0, b: 0 };
    this.ops.push(`BT\n${this.colorCmd(color)}\n/${bold ? "F2" : "F1"} ${size} Tf\n${startX.toFixed(1)} ${y.toFixed(1)} Td\n(${escapePdf(value)}) Tj\nET`);
    return this;
  }

  /** Paragraf terbungkus; mengembalikan y (dari atas) setelah blok teks. */
  paragraph(value: string, x: number, yTop: number, maxWidth: number, opts: { size?: number; bold?: boolean; color?: PdfColor; lineHeight?: number } = {}): number {
    const size = opts.size ?? 10;
    const lh = opts.lineHeight ?? size * 1.45;
    let y = yTop;
    for (const line of wrapText(value, maxWidth, size, opts.bold)) {
      this.text(line, x, y, { size, bold: opts.bold, color: opts.color });
      y += lh;
    }
    return y;
  }

  render(): Buffer {
    const allPages = [...this.pages, this.ops];
    const objects: string[] = [];
    const fontRegular = 3, fontBold = 4;
    objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
    const pageIds = allPages.map((_, i) => 5 + i * 2);
    objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${allPages.length} >>`;
    objects[fontRegular] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
    objects[fontBold] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>";
    const imageIds = this.images.map((_, i) => 5 + allPages.length * 2 + i * 2);
    this.images.forEach((img, i) => {
      const id = imageIds[i];
      const smask = img.smask ? ` /SMask ${id + 1} 0 R` : "";
      objects[id] = `<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace /${img.colorSpace} /BitsPerComponent ${img.bitsPerComponent} /Filter /${img.filter}${smask} /Length ${img.data.length} >>\nstream\n${img.data.toString("binary")}\nendstream`;
      if (img.smask) objects[id + 1] = `<< /Type /XObject /Subtype /Image /Width ${img.smask.width} /Height ${img.smask.height} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode /Length ${img.smask.data.length} >>\nstream\n${img.smask.data.toString("binary")}\nendstream`;
    });
    const xobjects = this.images.length ? ` /XObject << ${this.images.map((_, i) => `/Im${i} ${imageIds[i]} 0 R`).join(" ")} >>` : "";
    allPages.forEach((ops, i) => {
      const pageId = 5 + i * 2, contentId = pageId + 1;
      objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${this.pageWidth} ${this.pageHeight}] /Resources << /Font << /F1 ${fontRegular} 0 R /F2 ${fontBold} 0 R >>${xobjects} >> /Contents ${contentId} 0 R >>`;
      const stream = deflateSync(Buffer.from(ops.join("\n"), "latin1"));
      objects[contentId] = `<< /Length ${stream.length} /Filter /FlateDecode >>\nstream\n${stream.toString("binary")}\nendstream`;
    });
    let out = "%PDF-1.4\n";
    const offsets: number[] = [];
    const total = objects.length - 1;
    for (let id = 1; id <= total; id++) {
      offsets[id] = Buffer.byteLength(out, "latin1");
      out += `${id} 0 obj\n${objects[id]}\nendobj\n`;
    }
    const xrefAt = Buffer.byteLength(out, "latin1");
    out += `xref\n0 ${total + 1}\n0000000000 65535 f \n`;
    for (let id = 1; id <= total; id++) out += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
    out += `trailer\n<< /Size ${total + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF`;
    return Buffer.from(out, "latin1");
  }
}
