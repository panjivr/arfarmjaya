import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const currency = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
});

export const compactNumber = new Intl.NumberFormat("id-ID", {
  notation: "compact",
  maximumFractionDigits: 1,
});

export const numberFmt = new Intl.NumberFormat("id-ID");

export function formatDate(value?: string) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" });
}

export function formatDateTime(value?: string) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleString("id-ID", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function daysUntil(value?: string) {
  if (!value) return Infinity;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return Infinity;
  return Math.ceil((date.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
}

export function exportCsv(filename: string, rows: Record<string, unknown>[]) {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const escape = (value: unknown) => {
    const text = value == null ? "" : String(value);
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const csv = [headers.join(","), ...rows.map((row) => headers.map((h) => escape(row[h])).join(","))].join("\n");
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename.endsWith(".csv") ? filename : `${filename}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

export function formatLongDate(value?: string) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
}

/**
 * Nama berkas untuk dialog "Simpan sebagai PDF". Browser memakai document.title,
 * dan karakter yang tidak boleh ada di nama berkas Windows diganti.
 */
export function documentFileName(parts: Array<string | undefined | null>, fallback: string): string {
  const base = parts.map((part) => (part ?? "").trim()).filter(Boolean).join(" - ");
  const clean = (base || fallback)
    .replace(/[\\/]+/g, "-")
    .replace(/[:*?"<>|\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[.\s-]+|[.\s-]+$/g, "")
    .slice(0, 120)
    .trim();
  return clean || fallback;
}

/** Cetak dengan nama PDF yang mengikuti dokumen, lalu kembalikan judul halaman. */
export function printNamed(fileName: string) {
  if (typeof document === "undefined") {
    window.print();
    return;
  }
  const previous = document.title;
  document.title = fileName;
  let restored = false;
  const restore = () => {
    if (restored) return;
    restored = true;
    document.title = previous;
    window.removeEventListener("afterprint", restore);
  };
  window.addEventListener("afterprint", restore);
  window.print();
  window.setTimeout(restore, 8000);
}

/**
 * Buka dialog cetak browser dengan ukuran kertas yang sudah diatur. Dialog yang
 * sama dipakai untuk "Simpan sebagai PDF", sehingga hasil PDF mengikuti margin
 * dan orientasi di bawah ini (bukan hasil tangkapan layar).
 */
export function printDocument(options?: { landscape?: boolean; paperSize?: "A4"; margin?: string; bodyClass?: string; pageNumbers?: boolean }) {
  if (typeof document === "undefined") return;
  const style = document.createElement("style");
  style.media = "print";
  // Orientasi saja (tanpa ukuran A4 yang dipaksakan) supaya hasil cetak mengikuti
  // ukuran kertas apa pun yang dipilih pengguna di dialog cetak, dengan margin
  // yang rapi di semua sisi. Nomor halaman "Halaman X / Y" disematkan via kotak
  // margin @page (didukung Chromium/Safari terbaru) di setiap halaman cetak.
  const pageBox = options?.pageNumbers
    ? ` @bottom-right { content: "Halaman " counter(page) " / " counter(pages); font-size: 8pt; color: #6b7280; }`
    : "";
  style.textContent = `@page { size: ${[options?.paperSize, options?.landscape ? "landscape" : null].filter(Boolean).join(" ") || "auto"}; margin: ${options?.margin ?? "12mm"};${pageBox} }`;
  document.head.appendChild(style);
  if (options?.bodyClass) document.body.classList.add(options.bodyClass);

  let done = false;
  const cleanup = () => {
    if (done) return;
    done = true;
    style.remove();
    if (options?.bodyClass) document.body.classList.remove(options.bodyClass);
    window.removeEventListener("afterprint", cleanup);
  };
  window.addEventListener("afterprint", cleanup);
  window.print();
  // Cadangan untuk browser yang tidak mengirim event afterprint.
  window.setTimeout(cleanup, 4000);
}

/** Ukuran area cetak A4 landscape dengan margin 10mm, dalam piksel CSS (96dpi). */
export const A4_LANDSCAPE_PRINT = { width: 1047, height: 718 };

/**
 * Hitung faktor `zoom` supaya dokumen muat satu halaman. Elemen diukur sementara
 * pada lebar area cetak sebenarnya, lalu dikembalikan ke gaya semula. Bila
 * dokumen terlalu panjang (skala di bawah `min`), biarkan mengalir multi-halaman.
 */
export function fitPrintZoom(
  element: HTMLElement,
  options: { width: number; height: number; min?: number },
) {
  const previous = element.getAttribute("style") ?? "";
  element.style.cssText = `${previous};position:fixed;left:-20000px;top:0;display:block;visibility:hidden;width:${options.width}px;zoom:1;`;
  const height = element.scrollHeight;
  element.setAttribute("style", previous);
  if (height <= options.height) return 1;
  const zoom = options.height / height;
  return zoom >= (options.min ?? 0.75) ? Number(zoom.toFixed(3)) : 1;
}

const IMAGE_MAX_SIDE = 640;
// Target ukuran data URL per foto (~45 KB biner). Foto disimpan di dalam data
// yang tersinkron, jadi harus kecil agar total kiriman tidak melebihi batas
// server (Vercel ~4.5 MB) — penyebab "Gagal menyimpan (HTTP 413)".
const IMAGE_TARGET_LEN = 60_000;

/**
 * Kecilkan foto sebelum disimpan agar data laporan tetap muat & tersimpan.
 * Menurunkan resolusi lalu kualitas JPEG secara bertahap sampai di bawah target.
 */
export function compressImage(file: File, opts?: { maxSide?: number; targetLen?: number }): Promise<string> {
  const maxSide = opts?.maxSide ?? IMAGE_MAX_SIDE;
  const targetLen = opts?.targetLen ?? IMAGE_TARGET_LEN;
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Gagal membaca berkas gambar."));
    reader.onload = () => {
      const source = String(reader.result);
      const image = new window.Image();
      image.onerror = () => reject(new Error("Berkas bukan gambar yang valid."));
      image.onload = () => {
        const baseScale = Math.min(1, maxSide / Math.max(image.width, image.height));
        const encode = (extra: number, quality: number): string | null => {
          const w = Math.max(1, Math.round(image.width * baseScale * extra));
          const h = Math.max(1, Math.round(image.height * baseScale * extra));
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          if (!ctx) return null;
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(image, 0, 0, w, h);
          return canvas.toDataURL("image/jpeg", quality);
        };
        // Sudah kecil → pakai apa adanya.
        if (baseScale === 1 && source.length < targetLen) return resolve(source);
        let out = encode(1, 0.62);
        if (!out) return resolve(source);
        // Turunkan kualitas lalu resolusi sampai muat target.
        for (const q of [0.55, 0.48, 0.42]) {
          if (out.length <= targetLen) break;
          out = encode(1, q) ?? out;
        }
        for (const extra of [0.8, 0.65, 0.5]) {
          if (out.length <= targetLen) break;
          out = encode(extra, 0.5) ?? out;
        }
        resolve(out);
      };
      image.src = source;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Kompres ulang sebuah gambar yang SUDAH tersimpan sebagai data URL (mis. foto
 * lama yang terlanjur besar). Mengembalikan data URL lebih kecil, atau nilai asli
 * bila bukan data URL gambar / sudah cukup kecil / gagal diproses. Dipakai untuk
 * "Optimalkan Gambar" agar total data turun di bawah batas kiriman server.
 */
export function compressDataUrl(dataUrl: string, opts?: { maxSide?: number; targetLen?: number }): Promise<string> {
  const maxSide = opts?.maxSide ?? IMAGE_MAX_SIDE;
  const targetLen = opts?.targetLen ?? IMAGE_TARGET_LEN;
  return new Promise((resolve) => {
    if (typeof dataUrl !== "string" || !dataUrl.startsWith("data:image/")) return resolve(dataUrl);
    if (dataUrl.length <= targetLen) return resolve(dataUrl);
    if (typeof window === "undefined") return resolve(dataUrl);
    const image = new window.Image();
    image.onerror = () => resolve(dataUrl);
    image.onload = () => {
      const baseScale = Math.min(1, maxSide / Math.max(image.width, image.height));
      const encode = (extra: number, quality: number): string | null => {
        const w = Math.max(1, Math.round(image.width * baseScale * extra));
        const h = Math.max(1, Math.round(image.height * baseScale * extra));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) return null;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(image, 0, 0, w, h);
        return canvas.toDataURL("image/jpeg", quality);
      };
      let out = encode(1, 0.6) ?? dataUrl;
      for (const q of [0.5, 0.42]) {
        if (out.length <= targetLen) break;
        out = encode(1, q) ?? out;
      }
      for (const extra of [0.8, 0.6, 0.45]) {
        if (out.length <= targetLen) break;
        out = encode(extra, 0.45) ?? out;
      }
      resolve(out.length < dataUrl.length ? out : dataUrl);
    };
    image.src = dataUrl;
  });
}
