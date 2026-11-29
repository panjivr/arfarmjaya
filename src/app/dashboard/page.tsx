"use client";

import Link from "next/link";
import Image from "next/image";
import { ArrowRight, FileText, Store, ReceiptText, Mail, Sprout, BarChart3, Users, Settings2 } from "lucide-react";
import { AppShell } from "@/components/shell/app-shell";
import { useUiStore } from "@/lib/store";
import { currency } from "@/lib/utils";

const sections = [
  { title: "Penjualan", description: "Pekerjaan utama toko dan dokumen transaksi.", items: [
    { href: "/invoices", label: "Invoice & kuitansi", text: "Buat invoice, catat pembayaran dan cetak kuitansi.", icon: FileText },
    { href: "/stores", label: "Toko & katalog", text: "Atur identitas toko, pelanggan dan daftar harga.", icon: Store },
    { href: "/letters", label: "Surat", text: "Siapkan surat resmi dan penagihan.", icon: Mail },
    { href: "/pos", label: "POS Retail", text: "Catat transaksi penjualan retail.", icon: ReceiptText },
  ] },
  { title: "Laporan", description: "Susun dan tinjau laporan kegiatan.", items: [
    { href: "/weekly-report", label: "Laporan mingguan", text: "Buat laporan kegiatan dan dokumentasi.", icon: Sprout },
    { href: "/reports", label: "Laporan stok", text: "Lihat ringkasan dan data stok tersimpan.", icon: BarChart3 },
  ] },
  { title: "Administrasi", description: "Kelola akses dan pengaturan aplikasi.", items: [
    { href: "/users", label: "Pengguna & akses", text: "Kelola akun dan peran pengguna.", icon: Users },
    { href: "/settings", label: "Pengaturan", text: "Kelola profil dan cadangan data.", icon: Settings2 },
  ] },
];

export default function SalesDashboard() {
  const user = useUiStore((s) => s.user);
  const invoices = useUiStore((s) => s.invoices);
  const stores = useUiStore((s) => s.stores);
  const hydrated = useUiStore((s) => s.hasHydrated);
  const outstanding = invoices.reduce((sum, invoice) => sum + Math.max(0, invoice.total - (invoice.payments ?? []).reduce((paid, payment) => paid + payment.amount, 0)), 0);
  return <AppShell><div className="mx-auto max-w-7xl space-y-7">
    <header className="overflow-hidden rounded-2xl border border-border bg-card p-5 sm:p-8"><div className="flex flex-wrap items-end justify-between gap-5"><div><p className="text-xs font-bold uppercase tracking-widest text-primary">Ruang kerja · AR Farm Jaya</p><h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">Selamat datang{user?.name ? `, ${user.name}` : ""}</h1><p className="mt-2 max-w-xl text-sm leading-6 text-muted">Mulai pekerjaan dari invoice dan toko, lalu lanjutkan ke laporan atau administrasi.</p></div><Link href="/invoices" className="inline-flex h-11 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-bold text-white hover:opacity-90"><FileText className="h-4 w-4" /> Buka invoice <ArrowRight className="h-4 w-4" /></Link></div></header>
    <div className="grid gap-3 sm:grid-cols-3">{[["Invoice tersimpan", hydrated ? String(invoices.length) : "—", "Seluruh toko"], ["Sisa tagihan tercatat", hydrated ? currency.format(outstanding) : "—", "Berdasarkan pembayaran yang dicatat"], ["Toko", hydrated ? String(stores.length) : "—", "Identitas dan katalog"]].map(([label, value, hint]) => <div key={label} className="min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-5"><p className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</p><p className="mt-2 break-words text-xl font-bold sm:text-2xl">{value}</p><p className="mt-1 text-xs text-muted">{hint}</p></div>)}</div>
    <p className="-mt-4 text-xs text-muted">Sisa tagihan adalah jumlah berdasarkan catatan aplikasi, bukan verifikasi pembayaran bank.</p>
    <section className="rounded-3xl border border-border bg-card p-5 sm:p-7">
      <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-widest text-primary">Toko Anda</p><h2 className="mt-2 text-xl font-bold tracking-tight sm:text-2xl">Mulai dari toko pilihan</h2><p className="mt-1 text-sm text-muted">Pilih toko untuk langsung membuat atau melihat invoice-nya.</p></div><Link href="/stores" className="inline-flex items-center gap-2 rounded-xl border border-border px-4 py-2.5 text-sm font-semibold hover:border-primary/50">Kelola toko <ArrowRight className="h-4 w-4" /></Link></div>
      {!hydrated ? <p className="mt-6 text-sm text-muted">Memuat toko…</p> : stores.length === 0 ? <div className="mt-6 rounded-2xl border border-dashed border-border p-8 text-center"><Store className="mx-auto h-8 w-8 text-muted" /><p className="mt-3 font-semibold">Belum ada toko</p><p className="mt-1 text-sm text-muted">Tambahkan toko untuk mulai membuat invoice.</p><Link href="/stores" className="mt-4 inline-block font-semibold text-primary">Tambah toko →</Link></div> : <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{stores.map((shop) => <Link key={shop.id} href={`/invoices?store=${encodeURIComponent(shop.id)}`} className="group flex min-w-0 items-center gap-4 rounded-2xl border border-border bg-background p-4 transition hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"><div className="relative grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-xl border border-border bg-white p-2">{shop.logo ? <Image src={shop.logo} alt={`Logo ${shop.name}`} width={56} height={56} unoptimized className="h-full w-full object-contain" /> : <Store className="h-7 w-7 text-primary" />}</div><div className="min-w-0 flex-1"><h3 className="break-words text-sm font-bold">{shop.name}</h3><p className="mt-1 text-xs text-muted">{invoices.filter((invoice) => invoice.storeId === shop.id).length} invoice</p><p className="mt-2 text-xs font-semibold text-primary">Buka invoice →</p></div></Link>)}</div>}
    </section>
    {sections.map((section) => <section key={section.title}><div className="mb-3"><h2 className="text-lg font-bold">{section.title}</h2><p className="mt-1 text-sm text-muted">{section.description}</p></div><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{section.items.map(({ href, label, text, icon: Icon }) => <Link key={href} href={href} className="group flex min-h-32 flex-col rounded-2xl border border-border bg-card p-4 transition hover:border-primary/50 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"><div className="flex items-center justify-between"><span className="grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary"><Icon className="h-5 w-5" /></span><ArrowRight className="h-4 w-4 text-muted group-hover:text-primary" /></div><h3 className="mt-3 font-bold">{label}</h3><p className="mt-1 text-xs leading-5 text-muted">{text}</p></Link>)}</div></section>)}
  </div></AppShell>;
}
