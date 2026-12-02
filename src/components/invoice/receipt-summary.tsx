import React from "react";
import type { InvoiceColors, ReceiptStampStyle } from "@/lib/types";
import { currency, formatDate, formatDateTime } from "@/lib/utils";

export type ReceiptDetails = { number: string; date: string; paidAt?: string; method: string; reference: string; amount: number; paidToDate: number; balance: number; stampStyle?: ReceiptStampStyle };

export const RECEIPT_STYLES: { id: ReceiptStampStyle; name: string }[] = [
  { id: "outline", name: "Klasik" },
  { id: "rounded", name: "Modern" },
  { id: "oval", name: "Oval" },
  { id: "solid", name: "Tegas" },
  { id: "double", name: "Garis ganda" },
];

export function PaidStamp({ stampStyle, color = "#047857", background = "#fff" }: { stampStyle?: ReceiptStampStyle; color?: string; background?: string }) {
  const style = RECEIPT_STYLES.some((item) => item.id === stampStyle) ? stampStyle : "outline";
  return <span className="inline-block px-3 py-1 text-[11px] font-extrabold uppercase tracking-widest" style={{
    color: style === "solid" ? background : color,
    background: style === "solid" ? color : "transparent",
    border: `${style === "double" ? "3px double" : "2px solid"} ${color}`,
    borderRadius: style === "oval" ? "50%" : style === "rounded" ? "9999px" : "3px",
    lineHeight: 1.2,
    printColorAdjust: "exact",
  }}>LUNAS</span>;
}

/** Data pembayaran yang benar-benar tercatat; tidak memakai tanda tangan invoice. */
export function ReceiptSummary({ receipt, colors }: { receipt: ReceiptDetails; colors: InvoiceColors }) {
  return <section className="mt-5 border" style={{ borderColor: colors.border, breakInside: "avoid" }}>
    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2" style={{ background: colors.tableHeader, color: colors.tableHeaderText }}>
      <h3 className="text-[11px] font-bold uppercase tracking-wide">Rincian pembayaran</h3>
      {receipt.balance === 0 ? <PaidStamp stampStyle={receipt.stampStyle} color={colors.tableHeaderText} background={colors.tableHeader} /> : <span className="rounded border px-3 py-1 text-[11px] font-extrabold uppercase tracking-widest" style={{ borderColor: colors.tableHeaderText, color: colors.tableHeaderText }}>PEMBAYARAN SEBAGIAN</span>}
    </div>
    <div className="grid grid-cols-2 gap-x-6 gap-y-2 p-3 text-[11px]" style={{ color: colors.detail }}>
      <p>No. kuitansi<br /><strong className="break-all">{receipt.number}</strong></p>
      <p>Tanggal dan waktu pembayaran<br /><strong>{receipt.paidAt ? formatDateTime(receipt.paidAt) : formatDate(receipt.date)}</strong></p>
      <p>Metode pembayaran<br /><strong>{receipt.method}</strong></p>
    </div>
    <div className="border-t px-3 py-2 text-[11px]" style={{ borderColor: colors.border }}>
      <div className="flex justify-between gap-4 py-1"><span>Jumlah pembayaran ini</span><strong>{currency.format(receipt.amount)}</strong></div>
      <div className="flex justify-between gap-4 py-1"><span>Total diterima sampai pembayaran ini</span><strong>{currency.format(receipt.paidToDate)}</strong></div>
      <div className="flex justify-between gap-4 py-1"><span>Sisa tagihan setelah pembayaran ini</span><strong>{currency.format(receipt.balance)}</strong></div>
    </div>
    <p className="px-3 pb-3 text-[9px]" style={{ color: colors.muted }}>Kuitansi ini diterbitkan berdasarkan catatan penerima. Simpan juga bukti transaksi asli.</p>
  </section>;
}
