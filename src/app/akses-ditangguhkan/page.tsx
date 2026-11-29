import { AppShell } from "@/components/shell/app-shell";

export default function PausedAccessPage() {
  return <AppShell><div className="rounded-xl border border-border bg-card p-6"><h1 className="text-xl font-bold">Fitur gudang sedang tidak tersedia</h1><p className="mt-2 text-sm text-muted">Menu gudang dinonaktifkan sementara. Hubungi admin jika memerlukan akses lain.</p></div></AppShell>;
}
