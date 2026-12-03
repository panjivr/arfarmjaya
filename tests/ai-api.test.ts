import { test } from "node:test";
import assert from "node:assert/strict";
import { inflateSync } from "node:zlib";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { aiTokenConfigured, verifyAiToken } from "../src/lib/ai-token";
import {
  addBuyerOp, addCatalogItemOp, addInvoicePaymentOp, analyticsSummary, createInvoiceOp,
  createLetterOp, createPosSaleOp, createStoreOp, deleteInvoiceOp, invoiceDetail,
  listStoresCompact, lookupBuyers, lookupCatalog, lookupInvoices, lookupStores,
  saveWeeklyReportOp, searchInvoices, storeDetail, updateInvoiceOp,
} from "../src/lib/ai-operations";
import { parseWorkspace } from "../src/lib/workspace-data";
import { buildInvoicePdf, buildLetterPdf, receiptDetailsFor } from "../src/lib/ai-pdf-documents";
import { invoiceQrPayload } from "../src/lib/invoice-sign";
import { letterQrPayload } from "../src/lib/letter-sign";
import { resolveLetterChrome } from "../src/lib/letters";
import qrcode from "qrcode-generator";
import type { WorkspaceData } from "../src/lib/workspace-data";

const ACTOR = "AI (API)";

function workspace(): WorkspaceData {
  return {
    settings: { companyName: "AR Farm Jaya", address: "", phone: "", taxNumber: "", lowStockThreshold: 5, expiryWarningDays: 30, currency: "IDR" },
    stores: [{
      id: "toko-1", name: "AR Farm Jaya", address: "Ponorogo", phone: "0800", invoicePrefix: "INVAL",
      catalog: [], buyers: [], createdAt: "2026-01-01T00:00:00.000Z",
    }],
    invoices: [], letters: [], weeklyReports: [], posSales: [], movements: [], auditLog: [],
    reportProfiles: [{ id: "prof-1", name: "Profil A" }],
    products: [{
      sku: "SKU-1", barcode: "B1", name: "Beras", category: "Bahan Baku", brand: "AR", unit: "Kg",
      purchasePrice: 12000, retailPrice: 14000, minStock: 5, maxStock: 100, currentStock: 10,
      rack: "A1", warehouse: "Gudang", supplier: "Supp", batch: "B", expirationDate: "2027-01-01", status: "Tersedia",
    }],
  };
}

const invoiceInput = {
  storeId: "toko-1", buyer: "SPPG Ngasinan", date: "2026-12-03",
  lines: [{ name: "Beras", unit: "Kg", quantity: 5, price: 14000 }],
  shipping: 0,
};

// ── Token auth ──────────────────────────────────────────────────────────────

test("AI token: fail closed when env unset or too short", () => {
  const req = () => new Request("https://example.com", { headers: { authorization: "Bearer apa-saja-yang-panjang" } });
  delete process.env.ARFARM_AI_TOKEN;
  assert.equal(aiTokenConfigured(), false);
  assert.equal(verifyAiToken(req()), false);
  process.env.ARFARM_AI_TOKEN = "pendek";
  assert.equal(aiTokenConfigured(), false);
  assert.equal(verifyAiToken(req()), false);
  delete process.env.ARFARM_AI_TOKEN;
});

test("AI token: accepts exact bearer, rejects wrong/missing", () => {
  process.env.ARFARM_AI_TOKEN = "token-rahasia-123456";
  try {
    assert.equal(aiTokenConfigured(), true);
    assert.equal(verifyAiToken(new Request("https://example.com", { headers: { authorization: "Bearer token-rahasia-123456" } })), true);
    assert.equal(verifyAiToken(new Request("https://example.com", { headers: { authorization: "Bearer token-rahasia-123457" } })), false);
    assert.equal(verifyAiToken(new Request("https://example.com", { headers: { authorization: "Bearer token" } })), false);
    assert.equal(verifyAiToken(new Request("https://example.com")), false);
  } finally {
    delete process.env.ARFARM_AI_TOKEN;
  }
});

// ── Invoice operations ──────────────────────────────────────────────────────

test("AI invoice: create mirrors web numbering, totals and audit actor", () => {
  const data = workspace();
  const result = createInvoiceOp(data, invoiceInput, ACTOR);
  assert.equal(result.ok, true);
  assert.equal(result.value?.number, "INVAL0001");
  assert.equal(result.value?.total, 70000);
  assert.equal(result.value?.storeName, "AR Farm Jaya");
  const log = (data.auditLog as { actor: string; action: string; entity: string }[])[0];
  assert.equal(log.actor, ACTOR);
  assert.equal(log.action, "Buat");
  assert.equal(log.entity, "Invoice");
  const found = searchInvoices(data, { q: "ngasinan" });
  assert.equal(found.total, 1);
  assert.equal(found.items[0].balance, 70000);
});

test("AI invoice: duplicate number and invalid input are refused like the web", () => {
  const data = workspace();
  assert.equal(createInvoiceOp(data, invoiceInput, ACTOR).ok, true);
  const dup = createInvoiceOp(data, { ...invoiceInput, number: "INVAL0001" }, ACTOR);
  assert.equal(dup.ok, false);
  assert.match(dup.message ?? "", /sudah digunakan/);
  const bad = createInvoiceOp(data, { ...invoiceInput, lines: [] }, ACTOR);
  assert.equal(bad.ok, false);
  const noStore = createInvoiceOp(data, { ...invoiceInput, storeId: "tidak-ada" }, ACTOR);
  assert.equal(noStore.ok, false);
});

test("AI payment: receipt numbering KW-<invoice>-<n>, balance, overpay refused", () => {
  const data = workspace();
  const inv = createInvoiceOp(data, invoiceInput, ACTOR).value!;
  const pay = addInvoicePaymentOp(data, inv.id, { date: "2026-12-03", amount: 20000, method: "Transfer", reference: "TRX-1", evidenceLocation: "Drive/Bukti" }, ACTOR);
  assert.equal(pay.ok, true);
  assert.equal(pay.value?.receiptNumber, "KW-INVAL0001-1");
  assert.equal(pay.value?.paid, 20000);
  assert.equal(pay.value?.balance, 50000);
  const over = addInvoicePaymentOp(data, inv.id, { date: "2026-12-03", amount: 50001, method: "Transfer", reference: "TRX-2", evidenceLocation: "Drive/Bukti" }, ACTOR);
  assert.equal(over.ok, false);
  const detail = invoiceDetail(data, inv.id);
  assert.equal(detail?.receipts[0].number, "KW-INVAL0001-1");
});

test("AI invoice: edit/delete refused once a payment exists (web rule)", () => {
  const data = workspace();
  const inv = createInvoiceOp(data, invoiceInput, ACTOR).value!;
  addInvoicePaymentOp(data, inv.id, { date: "2026-12-03", amount: 1000, method: "Tunai", reference: "KAS-1", evidenceLocation: "Laci kasir" }, ACTOR);
  const upd = updateInvoiceOp(data, inv.id, { ...invoiceInput, buyer: "Lain" }, ACTOR);
  assert.equal(upd.ok, false);
  assert.match(upd.message ?? "", /pembayaran tercatat/);
  const del = deleteInvoiceOp(data, inv.id, ACTOR);
  assert.equal(del.ok, false);

  const fresh = createInvoiceOp(data, { ...invoiceInput, buyer: "Tanpa Bayar" }, ACTOR).value!;
  assert.equal(updateInvoiceOp(data, fresh.id, { ...invoiceInput, buyer: "Berubah" }, ACTOR).ok, true);
  assert.equal(deleteInvoiceOp(data, fresh.id, ACTOR).ok, true);
});

// ── Store / catalog / buyers ────────────────────────────────────────────────

test("AI store, catalog and buyer operations validate like the web", () => {
  const data = workspace();
  const store = createStoreOp(data, { name: "Toko Baru", address: "Madiun", phone: "081", invoicePrefix: "INVB" }, ACTOR).value!;
  assert.ok(store.id);
  const item = addCatalogItemOp(data, store.id, { name: "Telur", unit: "Kg", price: 28000 }, ACTOR);
  assert.equal(item.ok, true);
  const badItem = addCatalogItemOp(data, store.id, { name: "X", unit: "Kg", price: -5 }, ACTOR);
  assert.equal(badItem.ok, false);
  const buyer = addBuyerOp(data, store.id, { name: "SPPG Joresan" }, ACTOR);
  assert.equal(buyer.ok, true);
  assert.equal(addBuyerOp(data, store.id, { name: "  " }, ACTOR).ok, false);
});

// ── Letters & weekly reports ────────────────────────────────────────────────

test("AI letter: number format and total follow the web builder", () => {
  const data = workspace();
  const letter = createLetterOp(data, {
    storeId: "toko-1", recipient: "SPPG Ngasinan", place: "Ponorogo", date: "2026-12-03", subject: "",
    opening: "Dengan hormat, berikut tagihan kami.", closing: "Mohon segera dilunasi. Terima kasih.",
    lines: [{ name: "Beras", quantity: 5, unit: "Kg", note: "", amount: 70000 }],
  }, ACTOR);
  assert.equal(letter.ok, true);
  assert.match(letter.value?.number ?? "", /^001\/SPH\//);
  assert.equal(letter.value?.total, 70000);
});

test("AI weekly report: profile required, total summed, number suggested", () => {
  const data = workspace();
  const bad = saveWeeklyReportOp(data, { profileId: "tidak-ada", executor: "Budi", group: "", location: "", week: "", signPlace: "", signDate: "2026-12-03", activities: [] }, ACTOR);
  assert.equal(bad.ok, false);
  const ok = saveWeeklyReportOp(data, {
    profileId: "prof-1", executor: "Budi", group: "Kelompok A", location: "Desa X", week: "Minggu 1", signPlace: "Ponorogo", signDate: "2026-12-03",
    activities: [{ id: "a1", date: "2026-12-01", activity: "Tanam", purpose: "", hst: "0 HST", amount: 150000, output: "" }],
  }, ACTOR);
  assert.equal(ok.ok, true);
  assert.equal(ok.value?.total, 150000);
  assert.match(ok.value?.number ?? "", /^LPM-/);
});

// ── POS ─────────────────────────────────────────────────────────────────────

test("AI POS: refuses insufficient stock; success decrements stock with movement", () => {
  const data = workspace();
  const tooMuch = createPosSaleOp(data, { lines: [{ sku: "SKU-1", name: "Beras", unit: "Kg", quantity: 11, price: 14000 }], discount: 0, payment: "Tunai", paid: 200000 }, ACTOR);
  assert.equal(tooMuch.ok, false);
  const sale = createPosSaleOp(data, { lines: [{ sku: "SKU-1", name: "Beras", unit: "Kg", quantity: 2, price: 14000 }], discount: 3000, payment: "Tunai", paid: 50000 }, ACTOR);
  assert.equal(sale.ok, true);
  assert.equal(sale.value?.total, 25000);
  assert.equal(sale.value?.change, 25000);
  const products = data.products as { sku: string; currentStock: number }[];
  assert.equal(products[0].currentStock, 8);
  const movements = data.movements as { type: string; sku: string }[];
  assert.equal(movements[0].type, "sale");
});

// ── Analytics ───────────────────────────────────────────────────────────────

test("AI analytics: aggregates invoices and stock values", () => {
  const data = workspace();
  const inv = createInvoiceOp(data, invoiceInput, ACTOR).value!;
  addInvoicePaymentOp(data, inv.id, { date: "2026-12-03", amount: 70000, method: "Transfer", reference: "LUNAS", evidenceLocation: "Bank" }, ACTOR);
  const summary = analyticsSummary(data);
  assert.equal(summary.invoices.count, 1);
  assert.equal(summary.invoices.billed, 70000);
  assert.equal(summary.invoices.collected, 70000);
  assert.equal(summary.invoices.outstanding, 0);
  assert.equal(summary.stock.inventoryValue, 120000);
});

// ── PDF export ──────────────────────────────────────────────────────────────

function pdfText(pdf: Buffer): string {
  const raw = pdf.toString("latin1");
  const chunks: string[] = [];
  const re = /stream\n([\s\S]*?)\nendstream/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    try { chunks.push(inflateSync(Buffer.from(m[1], "latin1")).toString("latin1")); } catch { /* abaikan */ }
  }
  return chunks.join("\n");
}

test("AI PDF: invoice, receipt and letter are real PDFs with web-matching content", () => {
  const data = workspace();
  const inv = createInvoiceOp(data, invoiceInput, ACTOR).value!;
  addInvoicePaymentOp(data, inv.id, { date: "2026-12-03", amount: 70000, method: "Transfer", reference: "TRX-9", evidenceLocation: "Drive/Bukti" }, ACTOR);
  const stored = invoiceDetail(data, inv.id)!;
  const store = (data.stores as { id: string }[])[0] as never;

  const invoicePdf = buildInvoicePdf(stored, stored.seller);
  assert.equal(invoicePdf.subarray(0, 5).toString("latin1"), "%PDF-");
  const invoiceText = pdfText(invoicePdf);
  assert.match(invoiceText, /INVOICE/);
  assert.match(invoiceText, /INVAL0001/);
  assert.match(invoiceText, /SPPG Ngasinan/);

  const receipt = receiptDetailsFor(stored, 0)!;
  assert.equal(receipt.number, "KW-INVAL0001-1");
  const receiptPdf = buildInvoicePdf(stored, stored.seller, receipt);
  assert.equal(receiptPdf.subarray(0, 5).toString("latin1"), "%PDF-");
  const receiptText = pdfText(receiptPdf);
  assert.match(receiptText, /KUITANSI PEMBAYARAN/);
  assert.match(receiptText, /KW-INVAL0001-1/);
  assert.match(receiptText, /LUNAS/);

  const letter = createLetterOp(data, {
    storeId: "toko-1", recipient: "SPPG Ngasinan", place: "Ponorogo", date: "2026-12-03", subject: "",
    opening: "Dengan hormat.", closing: "Terima kasih.",
    lines: [{ name: "Beras", quantity: 5, unit: "Kg", note: "", amount: 70000 }],
  }, ACTOR).value!;
  const letterPdf = buildLetterPdf(letter, store);
  assert.equal(letterPdf.subarray(0, 5).toString("latin1"), "%PDF-");
  assert.match(pdfText(letterPdf), /SPPG Ngasinan/);
});

// ── QR verifikasi pada PDF ──────────────────────────────────────────────────

/**
 * Ambil matriks QR dari stream PDF: persegi kecil sama sisi (modul QR) adalah
 * satu-satunya bentuk seperti itu di dokumen ini. Koordinat PDF y terbalik —
 * baris 0 matriks punya y terbesar. Mengembalikan null bila tidak ada QR.
 */
function extractQrMatrix(pdf: Buffer): boolean[][] | null {
  const re = /([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) re/g;
  const cells: { x: number; y: number; s: number }[] = [];
  let m: RegExpExecArray | null;
  const text = pdfText(pdf);
  while ((m = re.exec(text))) {
    const [x, y, w, h] = m.slice(1).map(Number);
    if (Math.abs(w - h) < 0.01 && w > 0.5 && w < 3) cells.push({ x, y, s: w });
  }
  if (!cells.length) return null;
  const cell = cells[0].s;
  const minX = Math.min(...cells.map((c) => c.x));
  const maxX = Math.max(...cells.map((c) => c.x));
  const maxY = Math.max(...cells.map((c) => c.y));
  const count = Math.round((maxX - minX) / cell) + 1;
  const matrix = Array.from({ length: count }, () => Array<boolean>(count).fill(false));
  for (const c of cells) {
    const col = Math.round((c.x - minX) / cell);
    const row = Math.round((maxY - c.y) / cell);
    matrix[row][col] = true;
  }
  return matrix;
}

function expectedQrMatrix(payload: string): boolean[][] {
  const qr = qrcode(0, "M");
  qr.addData(payload);
  qr.make();
  const count = qr.getModuleCount();
  return Array.from({ length: count }, (_, r) => Array.from({ length: count }, (_, c) => qr.isDark(r, c)));
}

const fakeSignature = {
  signedBy: "Admin AR Farm Jaya",
  signedAt: "2026-12-03T01:17:00.000Z",
  hash: "f671fb8489e4".padEnd(64, "0"),
  code: "GA-F671-FB84-89E4",
  algo: "SHA-256",
};

test("AI PDF QR: signed invoice carries the exact web QR matrix; unsigned has none", () => {
  const data = workspace();
  const inv = createInvoiceOp(data, invoiceInput, ACTOR).value!;
  const stored = invoiceDetail(data, inv.id)!;

  const signedPdf = buildInvoicePdf({ ...stored, signature: fakeSignature }, stored.seller);
  const payload = invoiceQrPayload({ ...stored, storeName: stored.seller?.name ?? "" }, fakeSignature);
  assert.match(payload, / e-TTD\nNo:INVAL0001\nRp70\.000\nKode:GA-F671-FB84-89E4$/);
  assert.deepEqual(extractQrMatrix(signedPdf), expectedQrMatrix(payload));
  // Kode & hash teks tetap tercetak di samping QR.
  assert.match(pdfText(signedPdf), /GA-F671-FB84-89E4/);

  const unsignedPdf = buildInvoicePdf(stored, stored.seller);
  assert.equal(extractQrMatrix(unsignedPdf), null);
});

test("AI PDF QR: receipt of a signed invoice has no QR (mirrors web); signed letter has the web QR", () => {
  const data = workspace();
  const inv = createInvoiceOp(data, invoiceInput, ACTOR).value!;
  addInvoicePaymentOp(data, inv.id, { date: "2026-12-03", amount: 70000, method: "Transfer", reference: "TRX-9", evidenceLocation: "Drive/Bukti" }, ACTOR);
  const stored = invoiceDetail(data, inv.id)!;
  const signed = { ...stored, signature: fakeSignature };
  const store = (data.stores as { id: string }[])[0] as never;

  const receipt = receiptDetailsFor(signed, 0)!;
  const receiptPdf = buildInvoicePdf(signed, signed.seller, receipt);
  assert.equal(extractQrMatrix(receiptPdf), null);

  const letter = createLetterOp(data, {
    storeId: "toko-1", recipient: "SPPG Ngasinan", place: "Ponorogo", date: "2026-12-03", subject: "",
    opening: "Dengan hormat.", closing: "Terima kasih.",
    lines: [{ name: "Beras", quantity: 5, unit: "Kg", note: "", amount: 70000 }],
  }, ACTOR).value!;
  const signedLetter = { ...letter, signature: fakeSignature };
  const letterPdf = buildLetterPdf(signedLetter, store);
  const chrome = resolveLetterChrome(signedLetter);
  const payload = letterQrPayload({
    number: signedLetter.number, storeName: "AR Farm Jaya", recipient: signedLetter.recipient,
    place: signedLetter.place, date: signedLetter.date, dueDate: signedLetter.dueDate,
    subject: signedLetter.subject, reference: signedLetter.reference, opening: signedLetter.opening,
    closing: signedLetter.closing, lines: signedLetter.lines, total: signedLetter.total,
    purpose: chrome.id, heading: chrome.heading, code: chrome.code, columns: chrome.columns,
    totalLabel: chrome.totalLabel, paymentTitle: chrome.paymentTitle, signOff: chrome.signOff,
  }, fakeSignature);
  assert.deepEqual(extractQrMatrix(letterPdf), expectedQrMatrix(payload));

  const unsignedLetterPdf = buildLetterPdf(letter, store);
  assert.equal(extractQrMatrix(unsignedLetterPdf), null);
});

// ── Jembatan MCP ────────────────────────────────────────────────────────────

function runBridge(env: Record<string, string>, messages: object[]): Promise<{ id: number; result?: { content?: { text: string }[] }; error?: unknown }[]> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["scripts/mcp/arfarmjaya.mjs"], { env: { ...process.env, ...env }, stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    child.stdout.on("data", (chunk) => { stdout += chunk.toString(); });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code !== 0) return reject(new Error(`bridge exit ${code}: ${stdout}`));
      resolve(stdout.trim().split("\n").filter(Boolean).map((line) => JSON.parse(line)));
    });
    child.stdin.end(messages.map((m) => JSON.stringify(m)).join("\n") + "\n");
  });
}

test("MCP bridge: token mode sends Bearer, exposes write+PDF tools, PDF returns base64", async () => {
  const seen: { url?: string; auth?: string; method?: string }[] = [];
  const server = createServer((req, res) => {
    seen.push({ url: req.url, auth: req.headers.authorization, method: req.method });
    if (req.url === "/api/ai/invoices" && req.method === "POST") {
      res.writeHead(201, { "content-type": "application/json" });
      res.end(JSON.stringify({ invoice: { id: "inv-1", number: "INVAL0001" } }));
    } else if (req.url === "/api/ai/invoices/inv-1/pdf") {
      res.writeHead(200, { "content-type": "application/pdf" });
      res.end(Buffer.from("%PDF-1.4 stub"));
    } else {
      res.writeHead(404, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "not_found" }));
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as { port: number }).port;
  try {
    const replies = await runBridge(
      { ARFARM_URL: `http://127.0.0.1:${port}`, ARFARM_AI_TOKEN: "token-rahasia-123456" },
      [
        { jsonrpc: "2.0", id: 1, method: "tools/list" },
        { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "create_invoice", arguments: { storeId: "toko-1", buyer: "SPPG", date: "2026-12-03", lines: [{ name: "Beras", unit: "Kg", quantity: 1, price: 14000 }] } } },
        { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "export_invoice_pdf", arguments: { invoiceId: "inv-1" } } },
      ],
    );
    const tools = (replies.find((r) => r.id === 1)?.result as unknown as { tools: { name: string }[] }).tools.map((t) => t.name);
    for (const name of ["create_invoice", "record_payment", "export_invoice_pdf", "export_receipt_pdf", "create_letter", "export_letter_pdf", "pos_sale", "analytics"]) {
      assert.ok(tools.includes(name), `tool ${name} missing`);
    }
    const created = JSON.parse(replies.find((r) => r.id === 2)?.result?.content?.[0]?.text ?? "{}");
    assert.equal(created.number, "INVAL0001");
    const pdf = JSON.parse(replies.find((r) => r.id === 3)?.result?.content?.[0]?.text ?? "{}");
    assert.equal(Buffer.from(pdf.base64, "base64").subarray(0, 5).toString(), "%PDF-");
    assert.ok(seen.every((s) => s.auth === "Bearer token-rahasia-123456"));
  } finally {
    server.close();
  }
});

test("MCP bridge: password mode re-logins once on 401 and retries", async () => {
  let logins = 0, lookups = 0;
  const server = createServer((req, res) => {
    if (req.url === "/api/auth/login") {
      logins++;
      res.writeHead(200, { "content-type": "application/json", "set-cookie": "arfj_session=abc123; Path=/; HttpOnly" });
      res.end(JSON.stringify({ ok: true }));
    } else if (req.url?.startsWith("/api/ai/lookup")) {
      lookups++;
      if (lookups === 1) { res.writeHead(401, { "content-type": "application/json" }); res.end(JSON.stringify({ error: "unauthorized" })); }
      else { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ items: [{ id: "toko-1", name: "AR Farm Jaya" }] })); }
    } else {
      res.writeHead(404); res.end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as { port: number }).port;
  try {
    const replies = await runBridge(
      { ARFARM_URL: `http://127.0.0.1:${port}`, ARFARM_USERNAME: "admin", ARFARM_PASSWORD: "rahasia", ARFARM_AI_TOKEN: "" },
      [{ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "list_stores", arguments: {} } }],
    );
    const result = JSON.parse(replies.find((r) => r.id === 1)?.result?.content?.[0]?.text ?? "{}");
    assert.equal(result.items[0].name, "AR Farm Jaya");
    assert.equal(logins, 2);
    assert.equal(lookups, 2);
  } finally {
    server.close();
  }
});

// ── Konsistensi identitas toko (regresi: daftar vs detail bergeser) ────────
// Produksi (3 Des 2026): list_stores memasangkan id toko dengan nama toko
// BERIKUTNYA mulai toko ketiga (UD. GEMILANG ABADI hilang dari detail),
// sementara detail + invoice + web sepakat pada pasangan lain. Fixture ini
// meniru urutan produksi dan memuat lewat parseWorkspace — pemuat kanonis
// yang sama dengan /api/state — lalu mewajibkan SEMUA proyeksi baca AI
// (lookup, daftar ringkas, detail) sepakat pada pasangan id↔nama yang sama.

function multiStoreData(): WorkspaceData {
  return parseWorkspace({
    settings: { companyName: "AR Farm Jaya", address: "", phone: "", taxNumber: "", currency: "IDR", lowStockThreshold: 5, expiryWarningDays: 30 },
    products: [], movements: [],
    stores: [
      { id: "id-ar", name: "AR FARM JAYA", catalog: [], buyers: [{ id: "b-ar", name: "Pembeli AR" }] },
      { id: "id-prakarsa", name: "CV. PRAKARSA", catalog: [], buyers: [] },
      { id: "id-gemilang", name: "UD. GEMILANG ABADI", catalog: [{ id: "c-gm", name: "Gas LPG 50kg", unit: "Tabung", price: 1215000 }], buyers: [{ id: "b-gm", name: "SPPG NGASINAN" }] },
      { id: "id-bumbu", name: "BUMBU PAWON", catalog: [], buyers: [{ id: "b-bp", name: "SPPG JORESAN MLARAK" }] },
      { id: "id-vator", name: "VATORROHMAN BUAH", catalog: [], buyers: [] },
    ],
    invoices: [
      { id: "inv-gm", number: "INV/GM/001", storeId: "id-gemilang", buyer: "SPPG NGASINAN", date: "2026-11-20", total: 500000, payments: [{ id: "p1", amount: 200000 }] },
      { id: "inv-bp", number: "INV0377", storeId: "id-bumbu", buyer: "SPPG JORESAN MLARAK", date: "2026-12-02", total: 8622500, payments: [] },
    ],
  });
}

test("AI lookup: pasangan id↔nama toko sama persis dengan detail dan daftar ringkas", () => {
  const data = multiStoreData();
  const listed = lookupStores(data);
  assert.equal(listed.length, 5);
  // Pasangan eksplisit di posisi rawan geser (toko ke-3 dan ke-4).
  assert.deepEqual(listed[2], { id: "id-gemilang", name: "UD. GEMILANG ABADI" });
  assert.deepEqual(listed[3], { id: "id-bumbu", name: "BUMBU PAWON" });
  // Setiap id pada daftar harus membuka detail dengan nama yang sama,
  // dan daftar ringkas /api/ai/stores harus memberi pasangan yang sama.
  const compact = listStoresCompact(data).map(({ id, name }) => ({ id, name }));
  assert.deepEqual(compact, listed);
  for (const pair of listed) {
    assert.equal(storeDetail(data, pair.id)?.name, pair.name, `detail ${pair.id} harus bernama ${pair.name}`);
  }
  // Pencarian nama juga mengembalikan id pemilik nama itu sendiri.
  assert.deepEqual(lookupStores(data, "gemilang"), [{ id: "id-gemilang", name: "UD. GEMILANG ABADI" }]);
  assert.deepEqual(lookupStores(data, "bumbu"), [{ id: "id-bumbu", name: "BUMBU PAWON" }]);
});

test("AI lookup: katalog, pembeli, dan invoice mengikuti bucket storeId yang benar", () => {
  const data = multiStoreData();
  assert.deepEqual(lookupBuyers(data, "id-gemilang"), [{ id: "b-gm", name: "SPPG NGASINAN" }]);
  assert.deepEqual(lookupBuyers(data, "id-bumbu"), [{ id: "b-bp", name: "SPPG JORESAN MLARAK" }]);
  assert.deepEqual(lookupCatalog(data, "id-gemilang"), [{ id: "c-gm", name: "Gas LPG 50kg", unit: "Tabung", price: 1215000 }]);
  assert.deepEqual(lookupCatalog(data, "id-bumbu"), []);
  assert.equal(lookupCatalog(data, "id-tidak-ada"), null);
  assert.equal(lookupBuyers(data, "id-tidak-ada"), null);
  const gm = lookupInvoices(data, "id-gemilang");
  assert.equal(gm.length, 1);
  assert.equal(gm[0].number, "INV/GM/001");
  assert.equal(gm[0].paid, 200000);
  const bp = lookupInvoices(data, "id-bumbu");
  assert.equal(bp.length, 1);
  assert.equal(bp[0].number, "INV0377");
});
