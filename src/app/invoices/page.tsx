"use client";

import Link from "next/link";
import { createPortal } from "react-dom";
import { useCallback, useEffect, useMemo, useState } from "react";
import { FileText, Pencil, Plus, Printer, Save, ShieldCheck, Trash2, X } from "lucide-react";
import { AppShell } from "@/components/shell/app-shell";
import { useMobileActions } from "@/components/shell/mobile-actions";
import { PageHeader, StatCard, EmptyState } from "@/components/ui/page-header";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { toast } from "@/components/ui/toast";
import { ScaledPreview } from "@/components/ui/scaled-preview";
import { InvoiceDocument, type InvoiceData } from "@/components/invoice/invoice-document";
import { useUiStore } from "@/lib/store";
import { currency, documentFileName, formatDate, printNamed } from "@/lib/utils";
import { applyInvoiceTemplate, getInvoiceTemplate, INVOICE_TEMPLATES } from "@/lib/invoice-templates";
import { resolveInvoiceDesign, snapshotInvoiceSeller } from "@/lib/invoice-design";
import { invoiceInputError, invoiceLineTotal, invoiceTotals, suggestInvoiceNumber } from "@/lib/invoices";
import { buildInvoiceSignature } from "@/lib/invoice-sign";
import { quickReceiptPayment } from "@/lib/quick-receipt";
import { decodeAiInvoiceDraft } from "@/lib/ai-invoice-draft";
import type { Invoice, InvoiceLine, InvoicePayment, InvoiceSignature, InvoiceSeller } from "@/lib/types";

const HISTORY_VIEWS = [["extra", "Ekstra besar"], ["large", "Besar"], ["medium", "Sedang"], ["small", "Kecil"], ["list", "Daftar"], ["details", "Detail"], ["tiles", "Ubin"], ["content", "Konten"]] as const;
type HistoryView = typeof HISTORY_VIEWS[number][0];
const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

/** Waktu lokal untuk <input type="datetime-local"> (YYYY-MM-DDTHH:mm). */
function nowLocalInput(): string {
  const d = new Date();
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60_000).toISOString().slice(0, 16);
}
/** ISO → nilai datetime-local (lokal). */
function isoToLocalInput(iso?: string): string {
  if (!iso || Number.isNaN(Date.parse(iso))) return nowLocalInput();
  const d = new Date(iso);
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60_000).toISOString().slice(0, 16);
}
/** datetime-local (lokal) → ISO. */
function localInputToIso(local: string): string {
  const t = Date.parse(local);
  return Number.isNaN(t) ? new Date().toISOString() : new Date(local).toISOString();
}

export default function InvoicesPage() {
  const stores = useUiStore((s) => s.stores);
  const invoices = useUiStore((s) => s.invoices);
  const createInvoice = useUiStore((s) => s.createInvoice);
  const updateInvoice = useUiStore((s) => s.updateInvoice);
  const deleteInvoice = useUiStore((s) => s.deleteInvoice);
  const updateStore = useUiStore((s) => s.updateStore);
  const addInvoicePayment = useUiStore((s) => s.addInvoicePayment);
  const [paymentInvoice, setPaymentInvoice] = useState<string | null>(null);
  const [historyView, setHistoryView] = useState<HistoryView>("medium");
  useEffect(() => {
    try {
      const saved = localStorage.getItem("arfarm-invoice-history-view");
      if (HISTORY_VIEWS.some(([value]) => value === saved)) setHistoryView(saved as HistoryView);
    } catch { /* Browser storage may be unavailable. */ }
  }, []);
  function changeHistoryView(view: HistoryView) {
    setHistoryView(view);
    try { localStorage.setItem("arfarm-invoice-history-view", view); } catch { /* The view still works for this session. */ }
  }
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);
  const [quickReceiptId, setQuickReceiptId] = useState<string | null>(null);
  const [quickPaidAt, setQuickPaidAt] = useState(nowLocalInput());
  const [payment, setPayment] = useState({ date: today(), amount: "", method: "Transfer", reference: "", evidenceLocation: "" });

  const [storeId, setStoreId] = useState(stores[0]?.id ?? "");
  const [buyer, setBuyer] = useState("");
  const [buyerPhone, setBuyerPhone] = useState("");
  const [buyerAddress, setBuyerAddress] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [discount, setDiscount] = useState(0);
  const [noteOverride, setNoteOverride] = useState<string | null>(null);
  const [savedSeller, setSavedSeller] = useState<InvoiceSeller | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [date, setDate] = useState(today());
  const [numberOverride, setNumberOverride] = useState("");
  const [lines, setLines] = useState<InvoiceLine[]>([]);
  const [shipping, setShipping] = useState(0);
  const [draft, setDraft] = useState({ name: "", unit: "Kg", quantity: "", price: "", description: "" });
  const [catalogQuery, setCatalogQuery] = useState("");
  // Mode edit invoice tersimpan + tanda tangan elektronik.
  const [editingId, setEditingId] = useState<string | null>(null);
  const [eSign, setESign] = useState(false);
  const [signAt, setSignAt] = useState(nowLocalInput()); // waktu TTD yang dapat dipilih
  const [previewSig, setPreviewSig] = useState<InvoiceSignature | undefined>(undefined);

  // After store hydration/sync the store ids can change; keep the selected
  // store valid so createInvoice always resolves it.
  useEffect(() => {
    if (stores.length && !stores.some((s) => s.id === storeId)) {
      setStoreId(stores[0].id);
    }
  }, [stores, storeId]);

  // A dashboard shortcut selects a shop once without changing invoice data.
  useEffect(() => {
    const url = new URL(window.location.href);
    const requestedStore = url.searchParams.get("store");
    if (!requestedStore || !stores.some((item) => item.id === requestedStore)) return;
    setStoreId(requestedStore);
    url.searchParams.delete("store");
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  }, [stores]);

  // Draft AI only fills the form. It never saves or marks a payment as received.
  // The draft link can arrive three ways: a fresh page load, a same-page
  // navigation where only the #hash changes (no remount, stores unchanged),
  // or before sign-in (the login screen preserves the hash). Handle all of
  // them: run on mount and whenever stores change, and also listen for
  // hashchange so a link opened while this page is already mounted applies
  // immediately instead of needing a manual reload.
  const applyAiDraft = useCallback(() => {
    const match = window.location.hash.match(/^#ai-invoice=([A-Za-z0-9_-]+)$/);
    if (!match) return;
    const currentStores = useUiStore.getState().stores;
    if (!currentStores.length) return; // data belum siap; hash dipertahankan dan dicoba lagi saat stores berubah
    try {
      const draft = decodeAiInvoiceDraft(match[1]);
      if (!currentStores.some((item) => item.id === draft.storeId)) return; // toko belum termuat; jangan jatuhkan draft
      setStoreId(draft.storeId);
      setBuyer(draft.buyer);
      setBuyerPhone(draft.buyerPhone ?? "");
      setBuyerAddress(draft.buyerAddress ?? "");
      setDate(draft.date);
      setDueDate(draft.dueDate ?? "");
      setLines(draft.lines);
      setShipping(draft.shipping);
      setDiscount(draft.discount);
      setNoteOverride(draft.note ?? null);
      setSavedSeller(undefined);
      setEditingId(null);
      setNumberOverride("");
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
      toast.info("Draft dari AI sudah diisi. Periksa seluruh data sebelum menyimpan.");
    } catch {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
      toast.error("Draft AI tidak valid. Minta AI membuat ulang tautannya.");
    }
  }, []);

  useEffect(() => {
    applyAiDraft();
  }, [stores, applyAiDraft]);

  useEffect(() => {
    window.addEventListener("hashchange", applyAiDraft);
    return () => window.removeEventListener("hashchange", applyAiDraft);
  }, [applyAiDraft]);

  const [printTarget, setPrintTarget] = useState<{ store?: InvoiceSeller; data: InvoiceData } | null>(null);
  const [receiptTarget, setReceiptTarget] = useState<{ invoice: Invoice; payment: InvoicePayment; index: number } | null>(null);

  const store = stores.find((s) => s.id === storeId);
  const seller = savedSeller ?? store;
  const note = noteOverride ?? seller?.note ?? "";
  const design = resolveInvoiceDesign(seller);
  const storeInvoices = useMemo(() => invoices.filter((inv) => inv.storeId === storeId), [invoices, storeId]);
  const { subtotal, total } = invoiceTotals(lines, shipping, discount);
  const suggestedNumber = store ? suggestInvoiceNumber(store.invoicePrefix, invoices) : "";
  const invoiceNumber = numberOverride.trim() || suggestedNumber;
  const signerName = seller?.eSignerName?.trim() || seller?.signatureName?.trim() || seller?.name?.trim() || "Penjual";

  // Default tanda tangan mengikuti pengaturan toko — hanya saat ganti toko &
  // tidak sedang mengedit invoice tersimpan.
  useEffect(() => {
    if (!editingId) setESign(Boolean(store?.eSignEnabled));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeId]);

  const signable = useMemo(() => ({ number: invoiceNumber, storeName: seller?.name ?? "", buyer, buyerPhone: buyerPhone || undefined, buyerAddress: buyerAddress || undefined, date, dueDate: dueDate || undefined, lines, subtotal, shipping, discount, total, note, seller: seller ? snapshotInvoiceSeller(seller) : undefined }), [invoiceNumber, seller, buyer, buyerPhone, buyerAddress, date, dueDate, lines, subtotal, shipping, discount, total, note]);

  // Hitung tanda tangan pratinjau (SHA-256) saat e-sign aktif & ada barang.
  useEffect(() => {
    let alive = true;
    if (!eSign || lines.length === 0) {
      setPreviewSig(undefined);
      return;
    }
    buildInvoiceSignature(
      signable,
      signerName,
      localInputToIso(signAt),
    ).then((s) => {
      if (alive) setPreviewSig(s);
    }).catch(() => { if (alive) setPreviewSig(undefined); });
    return () => {
      alive = false;
    };
  }, [eSign, lines.length, signable, signerName, signAt]);

  const previewData: InvoiceData = { ...signable, signature: eSign ? previewSig : undefined };

  function addLine() {
    const quantity = Number(draft.quantity);
    const price = Number(draft.price);
    if (!draft.name.trim() || !Number.isFinite(quantity) || !(quantity > 0)) return toast.error("Isi nama barang dan jumlah.");
    if (!Number.isFinite(price) || price < 0) return toast.error("Harga barang harus nol atau lebih.");
    setLines((prev) => [...prev, { name: draft.name.trim(), unit: draft.unit.trim() || "Pcs", quantity, price: price || 0, ...(draft.description.trim() ? { description: draft.description.trim() } : {}) }]);
    setDraft({ name: "", unit: draft.unit, quantity: "", price: "", description: "" });
  }

  // Tambah barang dari katalog toko: jika sudah ada baris sama, tambah jumlahnya.
  function addFromCatalog(item: { name: string; unit: string; price: number }) {
    setLines((prev) => {
      const i = prev.findIndex((l) => l.name === item.name && l.unit === item.unit && l.price === item.price && !l.description?.trim());
      if (i >= 0) {
        const next = [...prev];
        next[i] = { ...next[i], quantity: next[i].quantity + 1 };
        return next;
      }
      return [...prev, { name: item.name, unit: item.unit, quantity: 1, price: item.price }];
    });
  }
  function updateLineQty(i: number, qty: number) {
    setLines((prev) => prev.map((l, idx) => (idx === i ? { ...l, quantity: Number.isFinite(qty) && qty > 0 ? qty : 0 } : l)));
  }

  const catalogMatches = useMemo(() => {
    const items = store?.catalog ?? [];
    const q = catalogQuery.trim().toLowerCase();
    return q ? items.filter((it) => it.name.toLowerCase().includes(q) || it.unit.toLowerCase().includes(q)) : items;
  }, [store?.catalog, catalogQuery]);

  // Isi data pembeli dari pelanggan tersimpan toko.
  function applyBuyer(b: { name: string; phone?: string; address?: string }) {
    setBuyer(b.name);
    setBuyerPhone(b.phone ?? "");
    setBuyerAddress(b.address ?? "");
  }
  // Simpan pembeli saat ini ke daftar pelanggan toko (bila belum ada).
  function saveBuyerToStore() {
    if (!store) return;
    const name = buyer.trim();
    if (!name) return toast.error("Isi nama pembeli dulu.");
    const exists = (store.buyers ?? []).some((b) => b.name.trim().toLowerCase() === name.toLowerCase());
    if (exists) return toast.info("Pembeli ini sudah ada di daftar toko.");
    const entry = { id: (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2)), name, phone: buyerPhone.trim() || undefined, address: buyerAddress.trim() || undefined };
    updateStore(store.id, { buyers: [...(store.buyers ?? []), entry] });
    toast.success(`Pembeli "${name}" disimpan ke ${store.name}.`);
  }

  function resetForm() {
    setEditingId(null);
    setLines([]);
    setBuyer("");
    setBuyerPhone("");
    setNumberOverride("");
    setShipping(0);
    setDiscount(0);
    setBuyerAddress("");
    setDueDate("");
    setNoteOverride(null);
    setSavedSeller(undefined);
    setDate(today());
    setESign(Boolean(store?.eSignEnabled));
    setSignAt(nowLocalInput());
    setPreviewSig(undefined);
    setCatalogQuery("");
  }

  async function save() {
    if (saving) return;
    const input = { ...signable, storeId, number: invoiceNumber };
    const error = invoiceInputError(input);
    if (error) return toast.error(error);
    if (invoices.some((inv) => inv.id !== editingId && inv.number === invoiceNumber)) return toast.error("Nomor invoice sudah digunakan.");
    setSaving(true);
    try {
      const signature = eSign ? await buildInvoiceSignature(signable, signerName, localInputToIso(signAt)) : undefined;
      const payload = { ...input, signature };
      const result = editingId ? updateInvoice(editingId, payload) : createInvoice(payload);
      if (!result.ok) return toast.error(result.message ?? "Gagal menyimpan.");
      toast.success(editingId ? `Invoice ${result.invoice?.number} diperbarui.` : `Invoice ${result.invoice?.number} tersimpan.`);
      resetForm();
    } catch {
      toast.error("Gagal menyiapkan invoice. Periksa isian dan coba lagi.");
    } finally {
      setSaving(false);
    }
  }

  function startEdit(inv: Invoice) {
    setEditingId(inv.id);
    setStoreId(inv.storeId);
    setBuyer(inv.buyer);
    setBuyerPhone(inv.buyerPhone ?? "");
    setBuyerAddress(inv.buyerAddress ?? "");
    setDueDate(inv.dueDate ?? "");
    setDiscount(inv.discount ?? 0);
    setNoteOverride(inv.note ?? "");
    setSavedSeller(inv.seller);
    setDate(inv.date);
    setNumberOverride(inv.number);
    setLines(inv.lines.map((l) => ({ ...l })));
    setShipping(inv.shipping || 0);
    setESign(Boolean(inv.signature));
    setSignAt(isoToLocalInput(inv.signature?.signedAt));
    setPreviewSig(undefined);
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
    toast.info(`Mengedit invoice ${inv.number}.`);
  }

  async function printDraft() {
    const error = invoiceInputError({ ...signable, storeId });
    if (error) return toast.error(error);
    try {
      // Hitung dari isi terbaru saat cetak, bukan hasil pratinjau asinkron
      // yang mungkin masih menghitung setelah pengguna mengubah isian.
      const signature = eSign ? await buildInvoiceSignature(signable, signerName, localInputToIso(signAt)) : undefined;
      printData({ ...previewData, signature }, seller);
    } catch {
      toast.error("Gagal menyiapkan tanda tangan untuk cetak. Coba lagi.");
    }
  }

  function printData(data: InvoiceData, s?: InvoiceSeller) {
    const error = invoiceInputError({ ...data, storeId: storeId || "print" });
    if (error) return toast.error(error);
    setReceiptTarget(null);
    setPrintTarget({ store: s, data });
    const fileName = documentFileName([s?.name, data.number, data.buyer], "Invoice");
    setTimeout(async () => {
      try {
        await document.fonts.ready;
        await Promise.all(Array.from(document.querySelectorAll<HTMLImageElement>("#print-area img")).map((img) => img.decode()));
        const style = document.createElement("style");
        style.media = "print";
        style.textContent = "@page { size: A4 portrait; margin: 12mm; }";
        document.head.appendChild(style);
        document.body.classList.add("printing-invoice");
        const cleanup = () => { document.body.classList.remove("printing-invoice"); style.remove(); };
        window.addEventListener("afterprint", cleanup, { once: true });
        printNamed(fileName);
        window.setTimeout(cleanup, 60_000);
      } catch {
        toast.error("Gambar invoice belum berhasil dimuat. Periksa logo dan coba cetak lagi.");
      }
    }, 100);
  }

  function printReceipt(invoice: Invoice, payment: InvoicePayment, index: number) {
    setPrintTarget(null);
    setReceiptTarget({ invoice, payment, index });
    setTimeout(async () => {
      await document.fonts.ready;
      await Promise.all(Array.from(document.querySelectorAll<HTMLImageElement>("#print-area img")).map((img) => img.decode().catch(() => undefined)));
      const style = document.createElement("style");
      style.media = "print";
      style.textContent = "@page { size: A4 portrait; margin: 15mm; }";
      document.head.appendChild(style);
      document.body.classList.add("printing-invoice");
      const cleanup = () => { document.body.classList.remove("printing-invoice"); style.remove(); };
      window.addEventListener("afterprint", cleanup, { once: true });
      printNamed(documentFileName([invoice.number, String(index + 1)], "Kuitansi"));
      window.setTimeout(cleanup, 60_000);
    }, 100);
  }

  function createQuickReceipt(id: string) {
    const current = useUiStore.getState().invoices.find((invoice) => invoice.id === id);
    if (!current) return toast.error("Invoice tidak ditemukan.");
    let payment;
    try { payment = quickReceiptPayment(current, quickPaidAt); }
    catch (error) { return toast.error(error instanceof Error ? error.message : "Periksa tanggal dan waktu pembayaran."); }
    if (!confirm(`Catat ${currency.format(payment.amount)} sebagai sudah diterima untuk invoice ${current.number}?`)) return;
    const result = addInvoicePayment(id, payment);
    if (!result.ok) return toast.error(result.message ?? "Pembayaran tidak dapat dicatat.");
    const updated = useUiStore.getState().invoices.find((invoice) => invoice.id === id);
    const index = (updated?.payments?.length ?? 0) - 1;
    if (!updated || index < 0 || !updated.payments) return toast.error("Kuitansi tidak dapat disiapkan.");
    setQuickReceiptId(null);
    toast.success("Pembayaran dicatat. Simpan bukti transaksi asli.");
    printReceipt(updated, updated.payments[index], index);
  }

  // Tombol aksi khusus halaman untuk bilah bawah di HP.
  useMobileActions([
    ...(editingId ? [{ key: "cancel", label: "Batal", icon: X, variant: "secondary" as const, onClick: resetForm }] : []),
    { key: "print", label: "Cetak", icon: Printer, variant: "secondary" as const, onClick: () => printDraft(), disabled: lines.length === 0 || saving },
    { key: "save", label: editingId ? "Perbarui" : "Simpan", icon: Save, variant: "primary" as const, onClick: save, disabled: lines.length === 0 || saving },
  ]);

  if (stores.length === 0) {
    return (
      <AppShell>
        <PageHeader eyebrow="Penjualan" title="Invoice" description="Buat dan cetak invoice untuk toko Anda." />
        <EmptyState icon={FileText} title="Belum ada toko" description="Tambahkan toko dulu di menu Toko sebelum membuat invoice." />
      </AppShell>
    );
  }

  return (
    <AppShell>
      <PageHeader
        eyebrow="Penjualan"
        title="Invoice"
        description="Pilih toko, lengkapi rincian penagihan, lalu simpan dan cetak. Desain mengikuti pengaturan toko."
        action={<Link href="/stores" className="inline-flex items-center rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-semibold">Atur toko & desain</Link>}
      />

      <section className="no-print mb-4 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3">
        <StatCard label="Invoice Toko Ini" value={storeInvoices.length} icon={FileText} />
        <StatCard label="Nilai Invoice" value={currency.format(storeInvoices.reduce((t, i) => t + i.total, 0))} icon={FileText} tone="primary" />
        <StatCard label="Toko Aktif" value={stores.length} icon={FileText} tone="amber" />
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)] xl:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
        {/* Editor */}
        <div className="no-print min-w-0 space-y-4">
          {editingId && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-sm">
              <span className="flex items-center gap-2 font-semibold text-primary">
                <Pencil className="h-4 w-4" /> Mengedit invoice {numberOverride || "tersimpan"}
              </span>
              <button type="button" onClick={resetForm} className="inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-danger">
                <X className="h-3.5 w-3.5" /> Batal
              </button>
            </div>
          )}
          <Card>
            <CardHeader><h2 className="font-semibold">Data Invoice</h2></CardHeader>
            <CardContent className="space-y-3">
              <Field label="Toko">
                <Select aria-label="Toko" value={storeId} disabled={saving} onChange={(e) => { setStoreId(e.target.value); setSavedSeller(undefined); setNoteOverride(null); setCatalogQuery(""); }}>
                  {stores.map((s) => (<option key={s.id} value={s.id}>{s.name}</option>))}
                </Select>
              </Field>
              <Field label="Template invoice" hint="Default mengikuti toko. Pilihan di sini hanya mengubah invoice ini.">
                <Select aria-label="Template invoice" disabled={saving} value={design.templateId ?? design.layout} onChange={(e) => {
                  if (!seller) return;
                  const selected = e.target.value;
                  const invoiceDesign = selected === "classic" || selected === "modern" ? { ...design, templateId: undefined, layout: selected as "classic" | "modern" } : applyInvoiceTemplate(design, selected);
                  setSavedSeller(snapshotInvoiceSeller({ ...seller, invoiceDesign }));
                }}>
                  <option value="classic">Klasik · desain lama</option><option value="modern">Modern · desain lama</option>
                  <optgroup label="32 template profesional">{INVOICE_TEMPLATES.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.category}</option>)}</optgroup>
                </Select>
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="No Invoice"><Input value={numberOverride} onChange={(e) => setNumberOverride(e.target.value)} placeholder={suggestedNumber} /></Field>
                <Field label="Tanggal"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
              </div>
              {store?.buyers && store.buyers.length > 0 && (
                <Field label="Pilih Pembeli Tersimpan" hint="Nama, telepon, dan alamat akan terisi otomatis.">
                  <Select
                    aria-label="Pilih pembeli tersimpan"
                    value=""
                    onChange={(e) => { const b = store.buyers?.find((x) => x.id === e.target.value); if (b) applyBuyer(b); e.target.value = ""; }}
                  >
                    <option value="">— pilih pembeli —</option>
                    {store.buyers.map((b) => (<option key={b.id} value={b.id}>{b.name}</option>))}
                  </Select>
                </Field>
              )}
              <Field label="Pembeli"><Input value={buyer} onChange={(e) => setBuyer(e.target.value)} placeholder="SPPG NGRAKET BALONG" /></Field>
              <Field label="Alamat Pembeli"><Textarea aria-label="Alamat Pembeli" value={buyerAddress} onChange={(e) => setBuyerAddress(e.target.value)} placeholder="Alamat lengkap tujuan penagihan" /></Field>
              <Field label="Jatuh Tempo" hint="Opsional. Kosongkan jika tidak ada batas pembayaran."><Input type="date" min={date} value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></Field>
              <Field label="Telepon Pembeli"><Input value={buyerPhone} onChange={(e) => setBuyerPhone(e.target.value)} placeholder="081216101267" /></Field>
              {buyer.trim() && store && (
                <Button type="button" variant="ghost" className="h-8 w-full justify-center text-xs" onClick={saveBuyerToStore}>
                  <Plus className="h-3.5 w-3.5" /> Simpan pembeli ini ke {store.name}
                </Button>
              )}

              {savedSeller && <div className="rounded-lg border border-border bg-background p-3 text-xs text-muted">{editingId ? "Invoice ini memakai salinan identitas dan desain tersimpan." : "Pilihan desain ini hanya berlaku untuk invoice ini."}<button type="button" className="mt-2 block font-semibold text-primary" onClick={() => setSavedSeller(undefined)}>Gunakan desain toko terbaru</button></div>}
              {(!design.visible.buyerAddress || !design.visible.buyerPhone || !design.visible.dueDate) && <p className="text-xs text-muted">Sebagian detail disembunyikan pada cetakan sesuai pengaturan toko. Isian tetap disimpan.</p>}

              {/* Tanda tangan elektronik — opsional, dikontrol admin */}
              <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-border bg-background px-3 py-2.5 text-sm">
                <input
                  type="checkbox"
                  checked={eSign}
                  onChange={(e) => setESign(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--primary)]"
                />
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 font-semibold">
                    <ShieldCheck className="h-4 w-4 text-primary" /> Tanda Tangan Elektronik
                  </span>
                  <span className="mt-0.5 block text-xs text-muted">
                    Menambahkan QR verifikasi + hash SHA-256 pada invoice.
                    {eSign && <> Penandatangan: <span className="font-medium text-foreground">{signerName}</span>.</>}
                  </span>
                </span>
              </label>

              {eSign && (
                <Field label="Tanggal & Waktu Tanda Tangan" hint="Bisa diatur — kapan invoice ini dianggap ditandatangani.">
                  <div className="flex items-center gap-2">
                    <Input type="datetime-local" value={signAt} onChange={(e) => setSignAt(e.target.value || nowLocalInput())} />
                    <Button type="button" variant="secondary" className="h-11 shrink-0 whitespace-nowrap px-3" onClick={() => setSignAt(nowLocalInput())}>
                      Sekarang
                    </Button>
                  </div>
                </Field>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex items-center justify-between gap-2">
              <h2 className="font-semibold">Barang dari Katalog {store ? `· ${store.name}` : ""}</h2>
            </CardHeader>
            <CardContent className="space-y-3">
              {store?.catalog && store.catalog.length > 0 ? (
                <>
                  <Input value={catalogQuery} onChange={(e) => setCatalogQuery(e.target.value)} placeholder="Cari barang di katalog…" />
                  <div className="max-h-72 space-y-1.5 overflow-y-auto">
                    {catalogMatches.length === 0 ? (
                      <p className="px-1 py-3 text-center text-sm text-muted">Tidak ada barang cocok.</p>
                    ) : (
                      catalogMatches.map((it) => (
                        <button
                          key={it.id}
                          type="button"
                          onClick={() => addFromCatalog(it)}
                          className="flex w-full items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-left text-sm transition hover:border-primary/60 hover:bg-primary/5"
                        >
                          <span className="min-w-0 flex-1 truncate">
                            <span className="font-medium">{it.name}</span>
                            <span className="text-muted"> · {it.unit}</span>
                          </span>
                          <span className="shrink-0 font-semibold">{currency.format(it.price)}</span>
                          <Plus className="h-4 w-4 shrink-0 text-primary" />
                        </button>
                      ))
                    )}
                  </div>
                  <p className="text-xs text-muted">Klik barang untuk menambahkan. Klik lagi untuk menambah jumlah, atau atur jumlah di daftar bawah.</p>
                </>
              ) : (
                <div className="rounded-lg border border-dashed border-border bg-background px-3 py-4 text-center text-sm text-muted">
                  Toko ini belum punya katalog barang.
                  <br />
                  Buka menu <span className="font-semibold text-foreground">Toko → Edit → Katalog Barang</span> untuk menyimpan daftar harga, agar bisa dipilih cepat di sini.
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><h2 className="font-semibold">Tambah Barang Manual</h2></CardHeader>
            <CardContent className="space-y-3">
              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-sm">
                <input type="checkbox" className="h-4 w-4 accent-[var(--primary)]" checked={Boolean(design.visible.description)} onChange={(e) => {
                  if (!seller) return;
                  setSavedSeller(snapshotInvoiceSeller({ ...seller, invoiceDesign: { ...design, visible: { ...design.visible, description: e.target.checked } } }));
                }} />Tampilkan kolom keterangan
              </label>
              {!design.visible.description && <p className="text-xs text-muted">Keterangan yang sudah diisi tetap tersimpan saat kolom disembunyikan.</p>}
              <Field label="Nama Barang"><Input value={draft.name} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} placeholder="Pakcoy" /></Field>
              <div className="grid grid-cols-3 gap-2">
                <Field label="Satuan"><Input value={draft.unit} onChange={(e) => setDraft((d) => ({ ...d, unit: e.target.value }))} /></Field>
                <Field label="Jumlah"><Input type="number" min={0} step="any" value={draft.quantity} onChange={(e) => setDraft((d) => ({ ...d, quantity: e.target.value }))} /></Field>
                <Field label="Harga"><Input type="number" min={0} value={draft.price} onChange={(e) => setDraft((d) => ({ ...d, price: e.target.value }))} /></Field>
              </div>
              {design.visible.description && <Field label="Keterangan barang"><Textarea aria-label="Keterangan barang" value={draft.description} onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))} placeholder="Contoh: ukuran besar, kemasan khusus" /></Field>}
              <Button type="button" variant="secondary" className="w-full" onClick={addLine}><Plus className="h-4 w-4" /> Tambah ke Invoice</Button>

              {lines.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">Barang di Invoice ({lines.length})</p>
                  {lines.map((l, i) => (
                    <div key={i} className="rounded-lg border border-border bg-background px-3 py-2 text-sm">
                      <div className="flex items-center gap-2">
                      <span className="min-w-0 flex-1 truncate">
                        {l.name}
                        <span className="text-muted"> · {currency.format(l.price)}/{l.unit}</span>
                      </span>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={l.quantity}
                        onChange={(e) => updateLineQty(i, Number(e.target.value))}
                        className="h-8 w-16 rounded-md border border-border bg-card px-2 text-right text-sm outline-none focus:border-primary"
                        aria-label={`Jumlah ${l.name}`}
                      />
                      <span className="w-24 shrink-0 text-right font-medium">{currency.format(invoiceLineTotal(l))}</span>
                      <button type="button" onClick={() => setLines((prev) => prev.filter((_, idx) => idx !== i))} className="text-danger" aria-label="Hapus barang"><Trash2 className="h-4 w-4" /></button>
                      </div>
                      {design.visible.description && <Textarea aria-label={`Keterangan ${l.name}`} className="mt-2 min-h-16" value={l.description ?? ""} onChange={(e) => setLines((prev) => prev.map((line, idx) => idx === i ? { ...line, description: e.target.value } : line))} placeholder="Keterangan barang ini (opsional)" />}
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <Field label="Ongkos Kirim (Rp)"><Input type="number" min={0} step={1} value={shipping || ""} onChange={(e) => setShipping(Number(e.target.value) || 0)} placeholder="0" /></Field>
                <Field label="Diskon (Rp)"><Input type="number" min={0} step={1} max={subtotal + shipping} value={discount || ""} onChange={(e) => setDiscount(Number(e.target.value) || 0)} placeholder="0" /></Field>
              </div>
              <Field label="Catatan Invoice" hint="Isi khusus untuk invoice ini; tidak mengubah catatan default toko."><Textarea aria-label="Catatan Invoice" value={note} onChange={(e) => setNoteOverride(e.target.value)} placeholder="Catatan untuk pembeli" /></Field>
              <div className="flex items-center justify-between rounded-lg border border-border bg-background px-3 py-2 text-sm">
                <span className="text-muted">Total</span>
                <span className="text-lg font-bold">{currency.format(total)}</span>
              </div>
              <div className="flex gap-2">
                <Button className="flex-1" onClick={save} disabled={lines.length === 0 || saving}><Save className="h-4 w-4" /> {saving ? "Menyimpan…" : editingId ? "Perbarui" : "Simpan"}</Button>
                <Button variant="secondary" onClick={() => printDraft()} disabled={lines.length === 0 || saving}><Printer className="h-4 w-4" /> Cetak</Button>
                {editingId && <Button variant="ghost" onClick={resetForm}><X className="h-4 w-4" /> Batal</Button>}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Live preview */}
        <div className="no-print min-w-0">
          <Card className="bg-slate-100 p-3 sm:p-4 lg:sticky lg:top-20 dark:bg-slate-900">
            <div className="mb-3 flex items-center justify-between gap-2"><p className="text-xs font-semibold uppercase tracking-wide text-muted">Pratinjau invoice</p><span className="rounded-full border border-border bg-card px-2 py-1 text-[10px] text-muted">{getInvoiceTemplate(design.templateId)?.name ?? (design.layout === "modern" ? "Modern" : "Klasik")}</span></div>
            <ScaledPreview baseWidth={800}>
              <div className="shadow-lg"><InvoiceDocument store={seller} invoice={previewData} /></div>
            </ScaledPreview>
            <p className="mt-3 text-xs text-muted">Tips cetak: gunakan A4 dan nonaktifkan header/footer browser agar PDF hanya berisi invoice.</p>
          </Card>
        </div>
      </div>

      {/* Saved invoices */}
      <div className="no-print mt-6">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div><h2 className="mb-1 text-lg font-bold">Riwayat Invoice · {store?.name}</h2><p className="text-sm text-muted">Menampilkan invoice toko yang sedang dipilih. Ganti toko di atas untuk melihat riwayat toko lain.</p></div>
          <div role="group" aria-label="Tampilan riwayat invoice" className="flex flex-wrap gap-1 rounded-xl border border-border bg-card p-1">
            {HISTORY_VIEWS.map(([view, label]) => <button key={view} type="button" aria-pressed={historyView === view} onClick={() => changeHistoryView(view)} className={`rounded-lg px-3 py-2 text-sm font-semibold transition ${historyView === view ? "bg-primary text-white" : "text-muted hover:bg-card-muted"}`}>{label}</button>)}
          </div>
        </div>
        {storeInvoices.length === 0 ? (
          <EmptyState icon={FileText} title={`Belum ada invoice untuk ${store?.name ?? "toko ini"}`} description="Invoice toko yang dipilih akan muncul di sini." />
        ) : (
          <div className={historyView === "extra" ? "grid gap-3" : historyView === "large" ? "grid gap-3 lg:grid-cols-2" : historyView === "medium" ? "grid gap-3 md:grid-cols-2 xl:grid-cols-3" : historyView === "small" ? "grid gap-2 sm:grid-cols-2 lg:grid-cols-4" : historyView === "tiles" ? "grid gap-2 md:grid-cols-2 xl:grid-cols-3" : historyView === "list" ? "grid gap-2 md:grid-cols-2" : "grid gap-2"}>
            {storeInvoices.map((inv) => {
              const s = stores.find((x) => x.id === inv.storeId);
              const paid = (inv.payments ?? []).reduce((sum, item) => sum + item.amount, 0);
              const status = !inv.payments?.length ? "Belum dibayar" : paid >= inv.total ? "Lunas tercatat" : "Sebagian";
              const card = (
                <Card>
                  <CardContent>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono text-sm font-bold">{inv.number}</p>
                        <p className="truncate text-sm text-muted">{inv.buyer}</p>
                        <p className="text-xs text-muted">{inv.storeName} · {formatDate(inv.date)}</p>
                      </div>
                      <span className="shrink-0 font-bold">{currency.format(inv.total)}</span>
                    </div>
                    {inv.signature && (
                      <p className="mt-2 inline-flex items-center gap-1 rounded bg-primary/10 px-1.5 py-0.5 text-[11px] font-semibold text-primary">
                        <ShieldCheck className="h-3 w-3" /> TTE {inv.signature.code}
                      </p>
                    )}
                    <div className="mt-3 rounded-xl border border-border p-3 text-sm">
                      <p className="font-semibold">Pembayaran tercatat: {currency.format((inv.payments ?? []).reduce((sum, item) => sum + item.amount, 0))} / {currency.format(inv.total)}</p>
                      <p className="text-xs text-muted">{!(inv.payments?.length) ? "Belum ada pembayaran dicatat" : (inv.payments ?? []).reduce((sum, item) => sum + item.amount, 0) >= inv.total ? "Lunas menurut catatan — periksa bukti" : "Pembayaran sebagian"}</p>
                      {(inv.payments ?? []).map((item, index) => <div key={item.id} className="mt-2 border-t border-border pt-2 text-xs"><p>{item.date} · {currency.format(item.amount)} · {item.method}</p><p>Referensi: {item.reference}</p><p className="break-all">Lokasi bukti: {item.evidenceLocation}</p><p className="text-muted">Dicatat {item.recordedBy} · {item.recordedAt}</p><Button variant="secondary" className="mt-2 h-8" onClick={() => { if (item.method === "Tidak dicatat") { if (!confirm("Metode pembayaran sebelumnya belum dicatat. Cetak kuitansi ini sebagai pembayaran transfer?")) return; printReceipt(inv, { ...item, method: "Transfer" }, index); } else printReceipt(inv, item, index); }}><Printer className="h-4 w-4" /> Cetak kuitansi / PDF</Button></div>)}
                      {quickReceiptId === inv.id ? <div className="mt-3 grid gap-2 rounded-xl border border-border p-3">
                        <p className="text-sm font-semibold">Buat kuitansi pelunasan</p>
                        <p className="text-xs text-muted">Jumlah otomatis: {currency.format(inv.total - (inv.payments ?? []).reduce((sum, item) => sum + item.amount, 0))}. Gunakan setelah uang benar-benar diterima.</p>
                        <Field label="Tanggal dan jam pembayaran"><Input type="datetime-local" value={quickPaidAt} onChange={(e) => setQuickPaidAt(e.target.value)} /></Field>
                        <div className="flex flex-wrap gap-2"><Button onClick={() => createQuickReceipt(inv.id)}>Buat dan cetak kuitansi</Button><Button variant="secondary" onClick={() => setQuickReceiptId(null)}>Batal</Button></div>
                        <p className="text-xs text-muted">Metode pembayaran: Transfer. Simpan bukti transaksi asli terpisah.</p>
                      </div> : (inv.total - (inv.payments ?? []).reduce((sum, item) => sum + item.amount, 0)) > 0 && <Button className="mt-2 h-8" onClick={() => { setQuickPaidAt(nowLocalInput()); setPaymentInvoice(null); setQuickReceiptId(inv.id); }}>Buat kuitansi cepat</Button>}
                      {paymentInvoice === inv.id ? <div className="mt-3 grid gap-2">
                        <Field label="Tanggal pembayaran"><Input type="date" value={payment.date} onChange={(e) => setPayment({ ...payment, date: e.target.value })} /></Field>
                        <Field label="Nominal diterima (Rp)"><Input type="number" min="1" step="1" value={payment.amount} onChange={(e) => setPayment({ ...payment, amount: e.target.value })} /></Field>
                        <Field label="Metode"><Select value={payment.method} onChange={(e) => setPayment({ ...payment, method: e.target.value })}><option>Transfer</option><option>Tunai</option><option>QRIS</option><option>Lainnya</option></Select></Field>
                        <Field label="Nomor transaksi atau kuitansi"><Input value={payment.reference} onChange={(e) => setPayment({ ...payment, reference: e.target.value })} /></Field>
                        <Field label="Lokasi bukti asli" hint="Tulis lokasi arsip atau tautan penyimpanan yang aksesnya dibatasi. File tidak diunggah ke aplikasi ini."><Input value={payment.evidenceLocation} onChange={(e) => setPayment({ ...payment, evidenceLocation: e.target.value })} /></Field>
                        <div className="flex gap-2"><Button onClick={() => { const result = addInvoicePayment(inv.id, { ...payment, amount: Number(payment.amount) }); if (!result.ok) return toast.error(result.message ?? "Gagal mencatat pembayaran."); toast.success("Pembayaran dicatat. Simpan bukti asli dengan aman."); setPaymentInvoice(null); setPayment({ date: today(), amount: "", method: "Transfer", reference: "", evidenceLocation: "" }); }}>Simpan catatan</Button><Button variant="secondary" onClick={() => setPaymentInvoice(null)}>Batal</Button></div>
                      </div> : <Button variant="secondary" className="mt-2 h-8" onClick={() => { setQuickReceiptId(null); setPaymentInvoice(inv.id); }}>Catat pembayaran</Button>}
                    </div>
                    <div className="mt-3 flex justify-end gap-1">
                      <Button variant="secondary" className="h-8" disabled={Boolean(inv.payments?.length)} onClick={() => startEdit(inv)}><Pencil className="h-4 w-4" /> Edit</Button>
                      <Button variant="secondary" className="h-8" onClick={() => printData(inv, inv.seller ? { ...inv.seller, logo: s?.logo } : s)}><Printer className="h-4 w-4" /> Cetak</Button>
                      <Button variant="ghost" className="h-8 w-8 px-0 text-danger" disabled={Boolean(inv.payments?.length)} aria-label="Hapus" onClick={() => { if (confirm(`Hapus invoice ${inv.number}?`)) { deleteInvoice(inv.id); toast.success("Invoice dihapus."); if (editingId === inv.id) resetForm(); } }}><Trash2 className="h-4 w-4" /></Button>
                    </div>
                  </CardContent>
                </Card>
              );
              const compact = !["extra", "large", "medium"].includes(historyView);
              const latestPayment = inv.payments?.at(-1);
              return compact ? <div key={inv.id} className="rounded-xl border border-border bg-card">
                <div className={historyView === "details" ? "flex flex-wrap items-center gap-2 p-3" : "p-3"}>
                  <button type="button" aria-expanded={expandedHistoryId === inv.id} onClick={() => setExpandedHistoryId(expandedHistoryId === inv.id ? null : inv.id)} className="min-w-0 flex-1 rounded-lg text-left hover:bg-card-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
                    {historyView === "details" ? <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs lg:grid-cols-4 xl:grid-cols-7">
                      <span className="break-all font-mono font-bold">{inv.number}</span><span className="break-words font-semibold">{inv.buyer}</span>
                      <span>Tanggal: {formatDate(inv.date)}</span><span>Total: {currency.format(inv.total)}</span>
                      <span>Terbayar: {currency.format(paid)}</span><span>Sisa: {currency.format(inv.total - paid)}</span><span className="font-semibold text-primary">{status}</span>
                    </div> : <div className={historyView === "content" ? "flex flex-wrap items-center justify-between gap-3" : "space-y-1"}>
                      <div><span className="font-mono text-xs font-bold">{inv.number}</span><p className="break-words text-sm font-semibold">{inv.buyer}</p></div>
                      {historyView !== "small" && <span className="text-xs text-muted">{formatDate(inv.date)} · {status}</span>}
                      {historyView !== "list" && <span className="block text-sm font-semibold">{currency.format(inv.total)}</span>}
                      {historyView === "content" && <span className="text-xs text-muted">Terbayar {currency.format(paid)} · Sisa {currency.format(inv.total - paid)} · {inv.lines.length} barang</span>}
                    </div>}
                    <span className="text-[11px] text-muted">{expandedHistoryId === inv.id ? "Tutup rincian" : "Buka rincian"}</span>
                  </button>
                  {historyView === "details" && <div className="flex flex-wrap gap-1">
                    <Button variant="secondary" className="h-8 px-2 text-xs" onClick={() => printData(inv, inv.seller ? { ...inv.seller, logo: s?.logo } : s)}><Printer className="h-3 w-3" /> Invoice</Button>
                    {latestPayment ? <Button variant="secondary" className="h-8 px-2 text-xs" onClick={() => { if (latestPayment.method === "Tidak dicatat") { if (!confirm("Metode pembayaran sebelumnya belum dicatat. Cetak kuitansi ini sebagai pembayaran transfer?")) return; printReceipt(inv, { ...latestPayment, method: "Transfer" }, (inv.payments?.length ?? 1) - 1); } else printReceipt(inv, latestPayment, (inv.payments?.length ?? 1) - 1); }}><Printer className="h-3 w-3" /> Kuitansi terakhir</Button> : <Button variant="secondary" className="h-8 px-2 text-xs" onClick={() => { setExpandedHistoryId(inv.id); setQuickPaidAt(nowLocalInput()); setPaymentInvoice(null); setQuickReceiptId(inv.id); }}>Buat kuitansi</Button>}
                  </div>}
                </div>
                {expandedHistoryId === inv.id && <div className="border-t border-border p-2">{card}</div>}
              </div> : <div key={inv.id}>{card}</div>;
            })}
          </div>
        )}
      </div>

      {receiptTarget && typeof document !== "undefined" && createPortal(
        <div id="print-area">
          <InvoiceDocument store={receiptTarget.invoice.seller ? { ...receiptTarget.invoice.seller, logo: stores.find((item) => item.id === receiptTarget.invoice.storeId)?.logo } : stores.find((item) => item.id === receiptTarget.invoice.storeId)} invoice={{
            ...receiptTarget.invoice,
            signature: undefined,
            receipt: {
              stampStyle: stores.find((item) => item.id === receiptTarget.invoice.storeId)?.receiptStampStyle,
              number: `KW-${receiptTarget.invoice.number}-${receiptTarget.index + 1}`,
              date: receiptTarget.payment.date,
              paidAt: receiptTarget.payment.paidAt,
              method: receiptTarget.payment.method,
              reference: receiptTarget.payment.reference,
              amount: receiptTarget.payment.amount,
              paidToDate: (receiptTarget.invoice.payments ?? []).slice(0, receiptTarget.index + 1).reduce((sum, item) => sum + item.amount, 0),
              balance: receiptTarget.invoice.total - (receiptTarget.invoice.payments ?? []).slice(0, receiptTarget.index + 1).reduce((sum, item) => sum + item.amount, 0),
            },
          }} />
        </div>, document.body
      )}
      {/* Print area */}
      {printTarget && typeof document !== "undefined" && createPortal(
        <div id="print-area">
          <InvoiceDocument store={printTarget.store} invoice={printTarget.data} />
        </div>, document.body
      )}
    </AppShell>
  );
}
