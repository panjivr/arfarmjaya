import { test } from "node:test";
import assert from "node:assert/strict";
import { quickReceiptPayment } from "../src/lib/quick-receipt";
import type { Invoice } from "../src/lib/types";
const invoice: Invoice = { id: "1", number: "INV1", storeId: "s", storeName: "Toko", buyer: "Pembeli", date: "2026-11-01", lines: [], subtotal: 100000, shipping: 0, total: 100000, createdAt: "2026-11-01" };
test("quick receipt records only remaining balance with explicit missing evidence", () => {
  const first = { id:"a", date:"2026-11-02", amount: 25000, method:"Tunai", reference:"123", evidenceLocation:"Arsip", recordedAt:"2026-11-02", recordedBy:"A" };
  const value = quickReceiptPayment({ ...invoice, payments: [first] }, "2026-11-30T14:35");
  assert.equal(value.method, "Transfer"); assert.equal(value.amount, 75000); assert.equal(value.date, "2026-11-30"); assert.equal(value.reference, "Tidak dicatat"); assert.equal(value.evidenceLocation, "Belum dicatat");
  assert.throws(() => quickReceiptPayment({ ...invoice, payments: [{ ...first, amount: 100000 }] }, "2026-11-30T14:35"));
  assert.throws(() => quickReceiptPayment(invoice, "2026-02-30T14:35"));
});
