// ── Operasi domain jalur AI ─────────────────────────────────────────────────
// Fungsi murni atas objek WorkspaceData. Setiap operasi MENIRU PERSIS logika
// store web (src/lib/store.ts): validasi yang sama (invoiceInputError dkk.),
// penolakan yang sama (invoice ber-pembayaran tidak bisa diubah/dihapus),
// penomoran yang sama, dan entri auditLog yang sama bentuknya. Bedanya hanya
// aktor audit: operasi AI dicatat dengan aktor dari ai-auth (mis. "AI (API)").
// Route handler yang memakai file ini tinggal memuat workspace, menjalankan
// operasi, lalu menyimpan lewat savePrismaWorkspace (jalur tulis resmi yang
// sama dengan PUT /api/state — kunci revisi, cadangan, dan otorisasi koleksi
// tetap berlaku).
import { randomUUID } from "node:crypto";
import type { Product } from "./data";
import { snapshotInvoiceSeller } from "./invoice-design";
import { invoiceInputError, invoiceTotals, suggestInvoiceNumber } from "./invoices";
import { cleanLetterLines, letterTotal, resolveLetterChrome, suggestLetterNumber } from "./letters";
import { categoryStats, dashboardMetrics, inventoryValue, retailValue } from "./selectors";
import type {
  AppSettings, AuditEntry, Invoice, InvoiceInput, InvoicePayment, LetterInput, OfficialLetter,
  PaymentMethod, PosSale, StockMovement, Store, StoreBuyer, StoreItem, WeeklyActivity, WeeklyReport,
} from "./types";
import type { WorkspaceData } from "./workspace-data";

export const now = () => new Date().toISOString();
export const uid = () => randomUUID();
const stamp = () => {
  const d = new Date();
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
};
const seq = (n: number) => String(n + 1).padStart(4, "0");

export type OpResult<T = undefined> = { ok: boolean; message?: string; value?: T };

const list = <T,>(data: WorkspaceData, key: string): T[] => (Array.isArray(data[key]) ? (data[key] as T[]) : []);
const setList = (data: WorkspaceData, key: string, value: unknown[]) => { data[key] = value; };

export function aiAudit(data: WorkspaceData, actor: string, action: string, entity: string, detail: string) {
  const entry: AuditEntry = { id: uid(), actor, action, entity, detail, createdAt: now() };
  setList(data, "auditLog", [entry, ...list<AuditEntry>(data, "auditLog")]);
  return entry;
}

/** Nomor kuitansi resmi untuk pembayaran ke-(index+1) pada invoice. */
export function receiptNumber(invoice: Pick<Invoice, "number">, index: number): string {
  return `KW-${invoice.number}-${index + 1}`;
}

export function invoicePaid(invoice: Invoice): number {
  return (invoice.payments ?? []).reduce((sum, p) => sum + p.amount, 0);
}

// ── Invoice ─────────────────────────────────────────────────────────────────

export function createInvoiceOp(data: WorkspaceData, input: InvoiceInput, actor: string): OpResult<Invoice> {
  const stores = list<Store>(data, "stores");
  const store = stores.find((x) => x.id === input.storeId);
  if (!store) return { ok: false, message: "Toko tidak ditemukan." };
  const error = invoiceInputError(input);
  if (error) return { ok: false, message: error };
  const invoices = list<Invoice>(data, "invoices");
  const number = input.number?.trim() || suggestInvoiceNumber(store.invoicePrefix, invoices);
  if (invoices.some((inv) => inv.number === number)) return { ok: false, message: "Nomor invoice sudah digunakan." };
  const invoice: Invoice = {
    ...input, ...invoiceTotals(input.lines, input.shipping, input.discount ?? 0),
    id: uid(), number, storeName: input.seller?.name ?? store.name, buyer: input.buyer.trim(),
    lines: input.lines.map((line) => ({ ...line, name: line.name.trim(), unit: line.unit.trim() })),
    note: input.note ?? store.note, seller: snapshotInvoiceSeller(input.seller ?? store), createdAt: now(),
  };
  setList(data, "invoices", [invoice, ...invoices]);
  aiAudit(data, actor, "Buat", "Invoice", `${number} · ${invoice.buyer}`);
  return { ok: true, value: invoice };
}

export function updateInvoiceOp(data: WorkspaceData, id: string, input: InvoiceInput, actor: string): OpResult<Invoice> {
  const invoices = list<Invoice>(data, "invoices");
  const existing = invoices.find((x) => x.id === id);
  if (!existing) return { ok: false, message: "Invoice tidak ditemukan." };
  if (existing.payments?.length) return { ok: false, message: "Invoice dengan pembayaran tercatat tidak dapat diubah. Dokumentasikan koreksi secara terpisah." };
  const store = list<Store>(data, "stores").find((x) => x.id === input.storeId);
  if (!store) return { ok: false, message: "Toko tidak ditemukan." };
  const error = invoiceInputError(input);
  if (error) return { ok: false, message: error };
  const number = input.number?.trim() || existing.number;
  if (invoices.some((inv) => inv.id !== id && inv.number === number)) return { ok: false, message: "Nomor invoice sudah digunakan." };
  const invoice: Invoice = {
    ...existing, ...input, ...invoiceTotals(input.lines, input.shipping, input.discount ?? 0), number,
    storeName: input.seller?.name ?? store.name, buyer: input.buyer.trim(),
    lines: input.lines.map((line) => ({ ...line, name: line.name.trim(), unit: line.unit.trim() })),
    seller: snapshotInvoiceSeller(input.seller ?? (existing.storeId === input.storeId ? existing.seller ?? store : store)),
    signature: input.signature,
  };
  setList(data, "invoices", invoices.map((x) => (x.id === id ? invoice : x)));
  aiAudit(data, actor, "Ubah", "Invoice", `${number} · ${invoice.buyer}`);
  return { ok: true, value: invoice };
}

export function deleteInvoiceOp(data: WorkspaceData, id: string, actor: string): OpResult {
  const invoices = list<Invoice>(data, "invoices");
  const inv = invoices.find((x) => x.id === id);
  if (!inv) return { ok: false, message: "Invoice tidak ditemukan." };
  if (inv.payments?.length) return { ok: false, message: "Invoice dengan pembayaran tercatat tidak dapat dihapus." };
  setList(data, "invoices", invoices.filter((x) => x.id !== id));
  aiAudit(data, actor, "Hapus", "Invoice", inv.number);
  return { ok: true };
}

export type NewPayment = Omit<InvoicePayment, "id" | "recordedAt" | "recordedBy">;

export function addInvoicePaymentOp(data: WorkspaceData, id: string, payment: NewPayment, actor: string): OpResult<{ payment: InvoicePayment; receiptNumber: string; paid: number; balance: number }> {
  const invoices = list<Invoice>(data, "invoices");
  const inv = invoices.find((x) => x.id === id);
  if (!inv) return { ok: false, message: "Invoice tidak ditemukan." };
  const paid = invoicePaid(inv);
  if (!Number.isSafeInteger(payment.amount) || payment.amount <= 0 || payment.amount > inv.total - paid || !/^\d{4}-\d{2}-\d{2}$/.test(payment.date) || !payment.reference.trim() || !payment.evidenceLocation.trim() || !payment.method.trim()) {
    return { ok: false, message: "Periksa tanggal, nominal, metode, referensi dan lokasi bukti. Nominal tidak boleh melebihi sisa tagihan." };
  }
  const record: InvoicePayment = { ...payment, id: uid(), recordedAt: now(), recordedBy: actor };
  const payments = [...(inv.payments ?? []), record];
  setList(data, "invoices", invoices.map((x) => (x.id === id ? { ...x, payments } : x)));
  aiAudit(data, actor, "Tambah pembayaran", "Invoice", `${inv.number} · ${payment.amount} · ${payment.reference}`);
  return { ok: true, value: { payment: record, receiptNumber: receiptNumber(inv, payments.length - 1), paid: paid + payment.amount, balance: inv.total - paid - payment.amount } };
}

// ── Toko, katalog, pembeli ──────────────────────────────────────────────────

export type NewStore = Omit<Store, "id" | "createdAt">;

export function createStoreOp(data: WorkspaceData, input: NewStore, actor: string): OpResult<Store> {
  if (!input.name?.trim()) return { ok: false, message: "Nama toko wajib diisi." };
  const store: Store = { ...input, id: uid(), createdAt: now() };
  setList(data, "stores", [...list<Store>(data, "stores"), store]);
  aiAudit(data, actor, "Tambah", "Toko", store.name);
  return { ok: true, value: store };
}

export function updateStoreOp(data: WorkspaceData, id: string, patch: Partial<Store>, actor: string): OpResult<Store> {
  const stores = list<Store>(data, "stores");
  const existing = stores.find((x) => x.id === id);
  if (!existing) return { ok: false, message: "Toko tidak ditemukan." };
  const safe: Partial<Store> = { ...patch };
  delete safe.id;
  delete safe.createdAt;
  const updated = { ...existing, ...safe };
  setList(data, "stores", stores.map((x) => (x.id === id ? updated : x)));
  aiAudit(data, actor, "Ubah", "Toko", updated.name);
  return { ok: true, value: updated };
}

export function deleteStoreOp(data: WorkspaceData, id: string, actor: string): OpResult {
  const stores = list<Store>(data, "stores");
  const existing = stores.find((x) => x.id === id);
  if (!existing) return { ok: false, message: "Toko tidak ditemukan." };
  setList(data, "stores", stores.filter((x) => x.id !== id));
  aiAudit(data, actor, "Hapus", "Toko", existing.name);
  return { ok: true };
}

function patchStore(data: WorkspaceData, store: Store) {
  setList(data, "stores", list<Store>(data, "stores").map((x) => (x.id === store.id ? store : x)));
}

export function addCatalogItemOp(data: WorkspaceData, storeId: string, item: Omit<StoreItem, "id">, actor: string): OpResult<StoreItem> {
  const store = list<Store>(data, "stores").find((x) => x.id === storeId);
  if (!store) return { ok: false, message: "Toko tidak ditemukan." };
  if (!item.name?.trim() || !item.unit?.trim() || !Number.isFinite(item.price) || item.price < 0) return { ok: false, message: "Periksa nama, satuan, dan harga barang di katalog." };
  const record: StoreItem = { id: uid(), name: item.name.trim(), unit: item.unit.trim(), price: item.price };
  patchStore(data, { ...store, catalog: [...(store.catalog ?? []), record] });
  aiAudit(data, actor, "Ubah", "Toko", store.name);
  return { ok: true, value: record };
}

export function updateCatalogItemOp(data: WorkspaceData, storeId: string, itemId: string, patch: Partial<Omit<StoreItem, "id">>, actor: string): OpResult<StoreItem> {
  const store = list<Store>(data, "stores").find((x) => x.id === storeId);
  if (!store) return { ok: false, message: "Toko tidak ditemukan." };
  const existing = (store.catalog ?? []).find((x) => x.id === itemId);
  if (!existing) return { ok: false, message: "Barang katalog tidak ditemukan." };
  const updated = { ...existing, ...patch };
  if (!updated.name?.trim() || !updated.unit?.trim() || !Number.isFinite(updated.price) || updated.price < 0) return { ok: false, message: "Periksa nama, satuan, dan harga barang di katalog." };
  patchStore(data, { ...store, catalog: (store.catalog ?? []).map((x) => (x.id === itemId ? updated : x)) });
  aiAudit(data, actor, "Ubah", "Toko", store.name);
  return { ok: true, value: updated };
}

export function deleteCatalogItemOp(data: WorkspaceData, storeId: string, itemId: string, actor: string): OpResult {
  const store = list<Store>(data, "stores").find((x) => x.id === storeId);
  if (!store) return { ok: false, message: "Toko tidak ditemukan." };
  if (!(store.catalog ?? []).some((x) => x.id === itemId)) return { ok: false, message: "Barang katalog tidak ditemukan." };
  patchStore(data, { ...store, catalog: (store.catalog ?? []).filter((x) => x.id !== itemId) });
  aiAudit(data, actor, "Ubah", "Toko", store.name);
  return { ok: true };
}

export function addBuyerOp(data: WorkspaceData, storeId: string, buyer: Omit<StoreBuyer, "id">, actor: string): OpResult<StoreBuyer> {
  const store = list<Store>(data, "stores").find((x) => x.id === storeId);
  if (!store) return { ok: false, message: "Toko tidak ditemukan." };
  if (!buyer.name?.trim()) return { ok: false, message: "Nama pembeli wajib diisi." };
  const record: StoreBuyer = { id: uid(), name: buyer.name.trim(), phone: buyer.phone?.trim() || undefined, address: buyer.address?.trim() || undefined };
  patchStore(data, { ...store, buyers: [...(store.buyers ?? []), record] });
  aiAudit(data, actor, "Ubah", "Toko", store.name);
  return { ok: true, value: record };
}

export function updateBuyerOp(data: WorkspaceData, storeId: string, buyerId: string, patch: Partial<Omit<StoreBuyer, "id">>, actor: string): OpResult<StoreBuyer> {
  const store = list<Store>(data, "stores").find((x) => x.id === storeId);
  if (!store) return { ok: false, message: "Toko tidak ditemukan." };
  const existing = (store.buyers ?? []).find((x) => x.id === buyerId);
  if (!existing) return { ok: false, message: "Pembeli tidak ditemukan." };
  const updated = { ...existing, ...patch };
  if (!updated.name?.trim()) return { ok: false, message: "Nama pembeli wajib diisi." };
  patchStore(data, { ...store, buyers: (store.buyers ?? []).map((x) => (x.id === buyerId ? updated : x)) });
  aiAudit(data, actor, "Ubah", "Toko", store.name);
  return { ok: true, value: updated };
}

export function deleteBuyerOp(data: WorkspaceData, storeId: string, buyerId: string, actor: string): OpResult {
  const store = list<Store>(data, "stores").find((x) => x.id === storeId);
  if (!store) return { ok: false, message: "Toko tidak ditemukan." };
  if (!(store.buyers ?? []).some((x) => x.id === buyerId)) return { ok: false, message: "Pembeli tidak ditemukan." };
  patchStore(data, { ...store, buyers: (store.buyers ?? []).filter((x) => x.id !== buyerId) });
  aiAudit(data, actor, "Ubah", "Toko", store.name);
  return { ok: true };
}

// ── Surat penagihan ─────────────────────────────────────────────────────────
// Meniru buildLetterRecord di store.ts baris demi baris (fungsi itu lokal di
// berkas klien sehingga tidak bisa diimpor ke server).

function buildLetterRecord(
  data: WorkspaceData,
  input: LetterInput,
  existing?: OfficialLetter,
): OpResult<OfficialLetter> {
  const store = list<Store>(data, "stores").find((x) => x.id === input.storeId);
  if (!store) return { ok: false, message: "Toko tidak ditemukan." };
  if (!input.recipient.trim()) return { ok: false, message: "Nama penerima wajib diisi." };
  if (!input.opening.trim() || !input.closing.trim()) return { ok: false, message: "Teks surat belum diisi." };
  const lines = cleanLetterLines(input.lines);
  if (lines.length === 0) return { ok: false, message: "Tambahkan minimal satu baris rincian." };
  const chrome = resolveLetterChrome(input);
  const letter: OfficialLetter = {
    id: existing?.id ?? uid(),
    kind: "penagihan",
    number: input.number?.trim() || existing?.number || suggestLetterNumber(input.date, list<OfficialLetter>(data, "letters").length, chrome.code),
    storeId: store.id,
    storeName: store.name,
    recipient: input.recipient.trim(),
    recipientPhone: input.recipientPhone?.trim() || undefined,
    recipientAddress: input.recipientAddress?.trim() || undefined,
    place: input.place.trim() || "Ponorogo",
    date: input.date,
    dueDate: input.dueDate || undefined,
    subject: input.subject.trim() || chrome.subject,
    reference: input.reference?.trim() || undefined,
    opening: input.opening.trim(),
    closing: input.closing.trim(),
    lines,
    total: letterTotal(lines),
    bankInfo: input.bankInfo?.trim() || undefined,
    purpose: chrome.id,
    heading: chrome.heading,
    code: chrome.code,
    columns: chrome.columns,
    totalLabel: chrome.totalLabel,
    paymentTitle: chrome.paymentTitle,
    signOff: chrome.signOff,
    signature: input.signature,
    createdAt: existing?.createdAt ?? now(),
    updatedAt: now(),
  };
  return { ok: true, value: letter };
}

export function createLetterOp(data: WorkspaceData, input: LetterInput, actor: string): OpResult<OfficialLetter> {
  const built = buildLetterRecord(data, input);
  if (!built.ok || !built.value) return built;
  setList(data, "letters", [built.value, ...list<OfficialLetter>(data, "letters")]);
  aiAudit(data, actor, "Buat", "Surat", `${built.value.number} · ${built.value.recipient}`);
  return built;
}

export function updateLetterOp(data: WorkspaceData, id: string, input: LetterInput, actor: string): OpResult<OfficialLetter> {
  const letters = list<OfficialLetter>(data, "letters");
  const existing = letters.find((x) => x.id === id);
  if (!existing) return { ok: false, message: "Surat tidak ditemukan." };
  const built = buildLetterRecord(data, input, existing);
  if (!built.ok || !built.value) return built;
  setList(data, "letters", letters.map((x) => (x.id === id ? built.value! : x)));
  aiAudit(data, actor, "Ubah", "Surat", `${built.value.number} · ${built.value.recipient}`);
  return built;
}

export function deleteLetterOp(data: WorkspaceData, id: string, actor: string): OpResult {
  const letters = list<OfficialLetter>(data, "letters");
  const letter = letters.find((x) => x.id === id);
  if (!letter) return { ok: false, message: "Surat tidak ditemukan." };
  setList(data, "letters", letters.filter((x) => x.id !== id));
  aiAudit(data, actor, "Hapus", "Surat", letter.number);
  return { ok: true };
}

// ── Laporan mingguan ────────────────────────────────────────────────────────

export type WeeklyReportInput = {
  id?: string;
  number?: string;
  profileId: string;
  executor: string;
  group: string;
  location: string;
  week: string;
  periodStart?: string;
  periodEnd?: string;
  signPlace: string;
  signDate: string;
  eSignAt?: string;
  activities: WeeklyActivity[];
};

export function saveWeeklyReportOp(data: WorkspaceData, input: WeeklyReportInput, actor: string): OpResult<WeeklyReport> {
  const profile = list<{ id: string; name: string }>(data, "reportProfiles").find((p) => p.id === input.profileId);
  if (!profile) return { ok: false, message: "Profil laporan tidak ditemukan." };
  if (!input.executor.trim()) return { ok: false, message: "Nama pelaksana / penyuluh wajib diisi." };
  const activities = input.activities.filter((a) => a.activity.trim() || a.purpose.trim() || a.output.trim() || a.amount > 0);
  if (activities.length === 0) return { ok: false, message: "Tambahkan minimal satu kegiatan." };
  const total = activities.reduce((t, a) => t + (Number(a.amount) || 0), 0);
  const reports = list<WeeklyReport>(data, "weeklyReports");
  const existing = input.id ? reports.find((r) => r.id === input.id) : undefined;
  const report: WeeklyReport = {
    id: existing?.id ?? uid(),
    number: input.number?.trim() || existing?.number || `LPM-${stamp()}-${seq(reports.length)}`,
    profileId: profile.id,
    profileName: profile.name,
    executor: input.executor.trim(),
    group: input.group.trim(),
    location: input.location.trim(),
    week: input.week.trim(),
    periodStart: input.periodStart || undefined,
    periodEnd: input.periodEnd || undefined,
    signPlace: input.signPlace.trim(),
    signDate: input.signDate,
    eSignAt: input.eSignAt || existing?.eSignAt,
    activities: activities.map((a) => ({ ...a, id: a.id || uid() })),
    total,
    actor: existing?.actor ?? actor,
    createdAt: existing?.createdAt ?? now(),
    updatedAt: now(),
  };
  setList(data, "weeklyReports", existing ? reports.map((r) => (r.id === report.id ? report : r)) : [report, ...reports]);
  aiAudit(data, actor, existing ? "Ubah" : "Buat", "Laporan Mingguan", `${report.number} · ${report.executor}`);
  return { ok: true, value: report };
}

export function deleteWeeklyReportOp(data: WorkspaceData, id: string, actor: string): OpResult {
  const reports = list<WeeklyReport>(data, "weeklyReports");
  const report = reports.find((r) => r.id === id);
  if (!report) return { ok: false, message: "Laporan tidak ditemukan." };
  setList(data, "weeklyReports", reports.filter((r) => r.id !== id));
  aiAudit(data, actor, "Hapus", "Laporan Mingguan", report.number);
  return { ok: true };
}

// ── POS (kasir) ─────────────────────────────────────────────────────────────
// Meniru createSale + recordMovement("sale") di store.ts: cek stok semua
// baris dulu, catat penjualan, lalu kurangi stok per baris + movement + audit.

function statusFor(product: Product, threshold: number): Product["status"] {
  if (product.currentStock <= 0) return "Habis";
  if (product.currentStock <= Math.max(product.minStock, threshold)) return "Stok Rendah";
  const days = (new Date(product.expirationDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24);
  if (product.expirationDate && days <= 30 && days >= 0) return "Hampir Kedaluwarsa";
  return "Tersedia";
}

export type PosSaleInput = { lines: { sku: string; name: string; unit: string; quantity: number; price: number }[]; discount: number; payment: PaymentMethod; paid: number };

export function createPosSaleOp(data: WorkspaceData, input: PosSaleInput, actor: string): OpResult<PosSale> {
  if (!input.lines.length) return { ok: false, message: "Tambahkan minimal satu barang." };
  let products = list<Product>(data, "products");
  for (const line of input.lines) {
    const product = products.find((p) => p.sku === line.sku);
    if (!product || line.quantity > product.currentStock) return { ok: false, message: `Stok ${line.name} tidak cukup.` };
  }
  const subtotal = input.lines.reduce((t, l) => t + l.price * l.quantity, 0);
  const total = Math.max(subtotal - input.discount, 0);
  const sales = list<PosSale>(data, "posSales");
  const number = `POS-${stamp()}-${seq(sales.length)}`;
  const sale: PosSale = {
    id: uid(), number, lines: input.lines, subtotal, discount: input.discount, total,
    payment: input.payment, paid: input.paid, change: Math.max(input.paid - total, 0), actor, createdAt: now(),
  };
  setList(data, "posSales", [sale, ...sales]);
  const settings = (data.settings ?? {}) as unknown as AppSettings;
  const threshold = settings.lowStockThreshold ?? 0;
  let movements = list<StockMovement>(data, "movements");
  for (const line of input.lines) {
    const product = products.find((p) => p.sku === line.sku)!;
    const merged: Product = {
      ...product,
      currentStock: product.currentStock - line.quantity,
      stockOut: (product.stockOut ?? 0) + line.quantity,
      lastUpdate: now(),
    };
    merged.status = statusFor(merged, threshold);
    products = products.map((p) => (p.sku === line.sku ? merged : p));
    movements = [{ id: uid(), type: "sale" as const, sku: line.sku, productName: product.name, quantity: line.quantity, unit: product.unit, note: `POS ${number}`, reference: number, actor, createdAt: now() }, ...movements];
    aiAudit(data, actor, "Penjualan", "Stok", `${product.name} -${line.quantity} ${product.unit}`);
  }
  setList(data, "products", products);
  setList(data, "movements", movements);
  return { ok: true, value: sale };
}

// ── Bacaan ringkas (untuk endpoint GET) ─────────────────────────────────────

export type Page<T> = { items: T[]; total: number; limit: number; offset: number };
export function paginate<T>(items: T[], limitRaw?: number | null, offsetRaw?: number | null): Page<T> {
  const limit = Math.min(Math.max(Math.floor(limitRaw ?? 20) || 20, 1), 100);
  const offset = Math.max(Math.floor(offsetRaw ?? 0) || 0, 0);
  return { items: items.slice(offset, offset + limit), total: items.length, limit, offset };
}

const matches = (q: string, ...fields: (string | undefined)[]) => !q || fields.some((f) => String(f ?? "").toLocaleLowerCase("id").includes(q));

export function searchInvoices(data: WorkspaceData, opts: { q?: string; storeId?: string; limit?: number | null; offset?: number | null }) {
  const q = (opts.q ?? "").trim().toLocaleLowerCase("id");
  const filtered = list<Invoice>(data, "invoices").filter((x) => (!opts.storeId || x.storeId === opts.storeId) && matches(q, x.number, x.buyer));
  return paginate(filtered.map((x) => {
    const paid = invoicePaid(x);
    return { id: x.id, number: x.number, storeId: x.storeId, storeName: x.storeName, buyer: x.buyer, date: x.date, dueDate: x.dueDate, total: x.total, paid, balance: x.total - paid, payments: (x.payments ?? []).length };
  }), opts.limit, opts.offset);
}

export function invoiceDetail(data: WorkspaceData, id: string): (Invoice & { paid: number; balance: number; receipts: { index: number; number: string; paymentId: string }[] }) | null {
  const inv = list<Invoice>(data, "invoices").find((x) => x.id === id);
  if (!inv) return null;
  const paid = invoicePaid(inv);
  return {
    ...inv, paid, balance: inv.total - paid,
    receipts: (inv.payments ?? []).map((p, index) => ({ index, number: receiptNumber(inv, index), paymentId: p.id })),
  };
}

export function listStoresCompact(data: WorkspaceData, q = "") {
  const query = q.trim().toLocaleLowerCase("id");
  return list<Store>(data, "stores").filter((s) => matches(query, s.name)).map((s) => ({
    id: s.id, name: s.name, address: s.address, phone: s.phone, email: s.email, invoicePrefix: s.invoicePrefix,
    catalog: (s.catalog ?? []).length, buyers: (s.buyers ?? []).length,
  }));
}

export function storeDetail(data: WorkspaceData, id: string): Omit<Store, "logo"> | null {
  const store = list<Store>(data, "stores").find((x) => x.id === id);
  if (!store) return null;
  const rest = { ...store } as Omit<Store, "logo"> & Partial<Store>;
  delete rest.logo;
  return rest;
}

// ── Proyeksi lookup ringkas (dipakai /api/ai/lookup) ────────────────────────
// PENTING: proyeksi ini SENGAJA hidup di file yang sama dan membaca objek
// WorkspaceData yang sama dengan listStoresCompact/storeDetail di atas.
// Route lookup dulu membaca blob mentah sendiri (cast tanpa parseWorkspace,
// cache terpisah) sehingga daftar tokonya bisa berbeda dari detail toko;
// sekarang semua jalur baca AI berbagi satu sumber yang sama persis dengan
// yang dilayani /api/state ke web. Pasangan id↔nama selalu diambil dari
// objek toko yang sama — tidak pernah dizip dari dua daftar terpisah.
const LOOKUP_CAP = 20;
const lookupQuery = (q: string) => q.trim().toLocaleLowerCase("id").slice(0, 100);

export function lookupStores(data: WorkspaceData, q = "") {
  const query = lookupQuery(q);
  return list<Store>(data, "stores")
    .filter((s) => matches(query, s.name))
    .slice(0, LOOKUP_CAP)
    .map(({ id, name }) => ({ id, name }));
}

export function lookupCatalog(data: WorkspaceData, storeId: string, q = "") {
  const store = list<Store>(data, "stores").find((s) => s.id === storeId);
  if (!store) return null;
  const query = lookupQuery(q);
  return (store.catalog ?? [])
    .filter((x) => matches(query, x.name))
    .slice(0, LOOKUP_CAP)
    .map(({ id, name, unit, price }) => ({ id, name, unit, price }));
}

export function lookupBuyers(data: WorkspaceData, storeId: string, q = "") {
  const store = list<Store>(data, "stores").find((s) => s.id === storeId);
  if (!store) return null;
  const query = lookupQuery(q);
  return (store.buyers ?? [])
    .filter((x) => matches(query, x.name))
    .slice(0, LOOKUP_CAP)
    .map(({ id, name }) => ({ id, name }));
}

export function lookupInvoices(data: WorkspaceData, storeId = "", q = "") {
  const query = lookupQuery(q);
  return list<Invoice>(data, "invoices")
    .filter((x) => (!storeId || x.storeId === storeId) && (matches(query, x.number) || matches(query, x.buyer)))
    .slice(0, LOOKUP_CAP)
    .map((x) => ({ id: x.id, number: x.number, storeId: x.storeId, buyer: x.buyer, date: x.date, total: x.total, paid: invoicePaid(x) }));
}

export function searchLetters(data: WorkspaceData, opts: { q?: string; storeId?: string; limit?: number | null; offset?: number | null }) {
  const q = (opts.q ?? "").trim().toLocaleLowerCase("id");
  const filtered = list<OfficialLetter>(data, "letters").filter((x) => (!opts.storeId || x.storeId === opts.storeId) && matches(q, x.number, x.recipient));
  return paginate(filtered.map((x) => ({ id: x.id, number: x.number, storeId: x.storeId, storeName: x.storeName, recipient: x.recipient, date: x.date, dueDate: x.dueDate, subject: x.subject, total: x.total })), opts.limit, opts.offset);
}

export function listWeeklyReports(data: WorkspaceData, opts: { limit?: number | null; offset?: number | null }) {
  return paginate(list<WeeklyReport>(data, "weeklyReports").map((r) => ({
    id: r.id, number: r.number, profileId: r.profileId, profileName: r.profileName, executor: r.executor,
    group: r.group, location: r.location, week: r.week, periodStart: r.periodStart, periodEnd: r.periodEnd, total: r.total, activities: r.activities.length,
  })), opts.limit, opts.offset);
}

export function weeklyReportDetail(data: WorkspaceData, id: string): WeeklyReport | null {
  return list<WeeklyReport>(data, "weeklyReports").find((r) => r.id === id) ?? null;
}

export function listPosSales(data: WorkspaceData, opts: { limit?: number | null; offset?: number | null }) {
  return paginate(list<PosSale>(data, "posSales").map((s) => ({ id: s.id, number: s.number, total: s.total, payment: s.payment, items: s.lines.length, createdAt: s.createdAt })), opts.limit, opts.offset);
}

/** Analitik ringkas: metrik dasbor (fungsi selectors aplikasi) + agregat invoice. */
export function analyticsSummary(data: WorkspaceData) {
  const products = list<Product>(data, "products");
  const settings = (data.settings ?? {}) as unknown as AppSettings;
  const invoices = list<Invoice>(data, "invoices");
  const billed = invoices.reduce((n, x) => n + x.total, 0);
  const collected = invoices.reduce((n, x) => n + invoicePaid(x), 0);
  return {
    dashboard: dashboardMetrics(products, settings),
    stock: { inventoryValue: inventoryValue(products), retailValue: retailValue(products), categories: categoryStats(products) },
    invoices: {
      count: invoices.length, billed, collected, outstanding: billed - collected,
      unpaidCount: invoices.filter((x) => invoicePaid(x) < x.total).length,
      perStore: list<Store>(data, "stores").map((s) => {
        const mine = invoices.filter((x) => x.storeId === s.id);
        const b = mine.reduce((n, x) => n + x.total, 0);
        const c = mine.reduce((n, x) => n + invoicePaid(x), 0);
        return { storeId: s.id, storeName: s.name, count: mine.length, billed: b, collected: c, outstanding: b - c };
      }),
    },
    pos: { count: list<PosSale>(data, "posSales").length, revenue: list<PosSale>(data, "posSales").reduce((n, s) => n + s.total, 0) },
    letters: { count: list<OfficialLetter>(data, "letters").length, total: list<OfficialLetter>(data, "letters").reduce((n, l) => n + l.total, 0) },
  };
}
