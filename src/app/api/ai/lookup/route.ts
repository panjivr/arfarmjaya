import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { currentSession } from "@/lib/session-server";
import type { Invoice, Store } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
let cache: { updatedAt: string; stores: Store[]; invoices: Invoice[] } | null = null;

// This endpoint never returns the workspace itself, logos, credentials, or audit logs.
export async function GET(request: Request) {
  const session = await currentSession();
  if (!session || session.role !== "ADMIN_UTAMA") return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!prisma) return NextResponse.json({ error: "database_unavailable" }, { status: 503 });
  const account = await prisma.appUser.findUnique({ where: { id: session.uid }, select: { active: true, role: true } });
  if (!account?.active || account.role !== "ADMIN_UTAMA") return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const url = new URL(request.url);
  const kind = url.searchParams.get("kind");
  const q = (url.searchParams.get("q") ?? "").trim().toLocaleLowerCase("id").slice(0, 100);
  const storeId = (url.searchParams.get("storeId") ?? "").slice(0, 100);
  if (!["stores", "catalog", "buyers", "invoices"].includes(kind ?? "")) return NextResponse.json({ error: "invalid_kind" }, { status: 400 });
  try {
    const meta = await prisma.workspace.findUnique({ where: { id: "main" }, select: { updatedAt: true } });
    if (!meta) { cache = null; return NextResponse.json({ error: "workspace_unavailable" }, { status: 503 }); }
    if (!cache || cache.updatedAt !== meta.updatedAt.toISOString()) {
      const row = await prisma.workspace.findUnique({ where: { id: "main" }, select: { data: true, updatedAt: true } });
      if (!row?.data || typeof row.data !== "object" || Array.isArray(row.data)) return NextResponse.json({ error: "workspace_unavailable" }, { status: 503 });
      const workspace = row.data as { stores?: unknown; invoices?: unknown };
      cache = { updatedAt: row.updatedAt.toISOString(), stores: (Array.isArray(workspace.stores) ? workspace.stores : []) as Store[], invoices: (Array.isArray(workspace.invoices) ? workspace.invoices : []) as Invoice[] };
    }
    const { stores, invoices } = cache;
    const matches = (s: string) => !q || String(s ?? "").toLocaleLowerCase("id").includes(q);
    let items: unknown[];
    if (kind === "stores") items = stores.filter(s => matches(s.name)).slice(0, 20).map(({ id, name }) => ({ id, name }));
    else if (kind === "catalog" || kind === "buyers") {
      const store = stores.find(s => s.id === storeId);
      if (!store) return NextResponse.json({ error: "store_not_found" }, { status: 404 });
      items = kind === "catalog" ? (store.catalog ?? []).filter(x => matches(x.name)).slice(0, 20).map(({ id, name, unit, price }) => ({ id, name, unit, price })) : (store.buyers ?? []).filter(x => matches(x.name)).slice(0, 20).map(({ id, name }) => ({ id, name }));
    } else items = invoices.filter(x => (!storeId || x.storeId === storeId) && (matches(x.number) || matches(x.buyer))).slice(0, 20).map(x => ({ id: x.id, number: x.number, storeId: x.storeId, buyer: x.buyer, date: x.date, total: x.total, paid: (x.payments ?? []).reduce((n, p) => n + p.amount, 0) }));
    return NextResponse.json({ items }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("AI lookup failed", error);
    return NextResponse.json({ error: "read_failed" }, { status: 503 });
  }
}
