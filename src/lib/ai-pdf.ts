import { deflateSync } from "node:zlib";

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

/** Perkiraan lebar teks Helvetica (rata-rata lebar karakter per ukuran). */
export function textWidth(value: string, size: number, bold = false): number {
  return pdfText(value).length * size * (bold ? 0.54 : 0.5);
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

export class PdfDocument {
  private pages: PageOps[] = [];
  private ops: string[] = [];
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
    allPages.forEach((ops, i) => {
      const pageId = 5 + i * 2, contentId = pageId + 1;
      objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${this.pageWidth} ${this.pageHeight}] /Resources << /Font << /F1 ${fontRegular} 0 R /F2 ${fontBold} 0 R >> >> /Contents ${contentId} 0 R >>`;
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
