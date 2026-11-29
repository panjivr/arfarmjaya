"use client";

import Link from "next/link";
import Image from "next/image";
import { useUiStore } from "@/lib/store";
import { roleHome } from "@/lib/rbac";

export default function LandingPage() {
  const user = useUiStore((s) => s.user);
  const target = user ? roleHome(user.role) : "/login";
  return <main className="min-h-screen bg-background px-5 py-12 text-foreground">
    <div className="mx-auto max-w-4xl">
      <div className="flex items-center gap-3"><Image src="/logo.png" width={48} height={48} alt="Logo AR Farm Jaya" /><strong>AR FARM JAYA</strong></div>
      <section className="py-20"><p className="text-sm font-semibold text-primary">PENGELOLAAN USAHA</p><h1 className="mt-3 max-w-2xl text-4xl font-bold tracking-tight sm:text-5xl">Invoice rapi, pekerjaan lebih mudah.</h1><p className="mt-5 max-w-2xl text-muted">Kelola toko, invoice, kuitansi, surat, penjualan dan laporan dalam satu tempat.</p><Link href={target} className="mt-7 inline-flex rounded-xl bg-primary px-5 py-3 font-semibold text-white">{user ? "Buka aplikasi" : "Masuk ke sistem"}</Link></section>
      <div className="grid gap-3 sm:grid-cols-3">{[["Penjualan", "Catat penjualan dan kelola toko."], ["Invoice dan kuitansi", "Siapkan tagihan dan catat pembayaran."], ["Laporan dan surat", "Susun laporan dan dokumen usaha."]].map(([title, detail]) => <div key={title} className="rounded-xl border border-border bg-card p-5"><h2 className="font-bold">{title}</h2><p className="mt-2 text-sm text-muted">{detail}</p></div>)}</div>
    </div>
  </main>;
}
