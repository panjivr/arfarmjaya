import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { decodeAiInvoiceDraft } from "../src/lib/ai-invoice-draft";

const draft = { storeId: "toko-1", buyer: "SPPG Ngraket", date: "2026-11-30", lines: [{ name: "Beras", unit: "Kg", quantity: 5, price: 14000 }] };
const encode = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");

test("AI drafts are validated, preserve Unicode and cannot inject extra fields", () => {
  assert.equal(decodeAiInvoiceDraft(encode({ ...draft, buyer: "Mbak Sri 🌾" })).buyer, "Mbak Sri 🌾");
  assert.throws(() => decodeAiInvoiceDraft(encode({ ...draft, total: 1 })));
  assert.throws(() => decodeAiInvoiceDraft(encode({ ...draft, lines: [{ ...draft.lines[0], quantity: -1 }] })));
  assert.throws(() => decodeAiInvoiceDraft(encode({ ...draft, date: "2026-02-31" })));
  assert.throws(() => decodeAiInvoiceDraft("X".repeat(16001)));
});

test("stdio MCP produces a review-only link without saving", async () => {
  const child = spawn(process.execPath, ["scripts/mcp/arfarmjaya.mjs"], { stdio: ["pipe", "pipe", "pipe"] });
  let stdout = "";
  child.stdout.on("data", (chunk) => { stdout += chunk.toString(); });
  child.stdin.end([JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }), JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "prepare_invoice", arguments: draft } })].join("\n") + "\n");
  const code = await new Promise((resolve) => child.on("exit", resolve));
  assert.equal(code, 0);
  const messages = stdout.trim().split("\n").map(x => JSON.parse(x));
  const result = JSON.parse(messages.find(x => x.id === 2).result.content[0].text);
  assert.equal(result.status, "draft_not_saved");
  assert.equal(result.total, 70000);
  const url = new URL(result.reviewUrl);
  assert.equal(url.hostname, "www.arfarmjaya.biz.id");
  assert.equal(decodeAiInvoiceDraft(url.hash.slice("#ai-invoice=".length)).buyer, draft.buyer);
});
