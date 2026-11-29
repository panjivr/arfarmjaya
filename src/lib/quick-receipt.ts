import type { Invoice, InvoicePayment } from "./types";

export function quickReceiptPayment(invoice: Invoice, localTime: string): Omit<InvoicePayment, "id" | "recordedAt" | "recordedBy"> {
  const amount = invoice.total - (invoice.payments ?? []).reduce((sum, item) => sum + item.amount, 0);
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error("Invoice sudah lunas. Cetak kembali kuitansi yang tersedia.");
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(localTime) || Number.isNaN(Date.parse(localTime))) throw new Error("Isi tanggal dan waktu pembayaran.");
  const date = new Date(localTime);
  const validLocal = `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}T${String(date.getHours()).padStart(2,"0")}:${String(date.getMinutes()).padStart(2,"0")}`;
  if (validLocal !== localTime) throw new Error("Tanggal dan waktu pembayaran tidak valid.");
  return { date: localTime.slice(0, 10), paidAt: date.toISOString(), amount, method: "Tidak dicatat", reference: "Tidak dicatat", evidenceLocation: "Belum dicatat" };
}
