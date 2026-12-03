#!/usr/bin/env node
// Local stdio MCP bridge for AR Farm Jaya.
// Auth (in order of preference):
//  1. ARFARM_AI_TOKEN — bearer token for the AI API path (/api/ai/*). No login.
//  2. ARFARM_USERNAME + ARFARM_PASSWORD — web login (Admin Utama), session
//     cookie kept in memory; on HTTP 401 it logs in once more and retries.
// Credentials are read only by this process; never logged.
import readline from "node:readline";
import { writeFile } from "node:fs/promises";

const endpoint = process.env.ARFARM_URL || "https://www.arfarmjaya.biz.id";
const base = new URL(endpoint);
if (!(base.protocol === "https:" || (base.protocol === "http:" && ["localhost", "127.0.0.1", "::1", "[::1]"].includes(base.hostname))) || base.username || base.password || base.pathname !== "/" || base.search || base.hash) throw new Error("ARFARM_URL must be an HTTPS origin, or localhost for testing");
const aiToken = process.env.ARFARM_AI_TOKEN || "";
let cookie;
async function login() {
  const username = process.env.ARFARM_USERNAME, password = process.env.ARFARM_PASSWORD;
  if (!username || !password) throw new Error("Set ARFARM_AI_TOKEN, or ARFARM_USERNAME and ARFARM_PASSWORD, in the local MCP client configuration. Use an administrator account.");
  const response = await fetch(new URL("/api/auth/login", base), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username, password }), redirect: "error" });
  if (!response.ok) throw new Error("Login failed; check the configured account and website.");
  const match = (response.headers.get("set-cookie") || "").match(/(?:^|,\s*)arfj_session=([^;,]+)/);
  if (!match) throw new Error("Login did not return a session.");
  cookie = `arfj_session=${match[1]}`;
}

async function api(path, { method = "GET", body, raw = false } = {}, retry = true) {
  const headers = {};
  if (aiToken) headers.authorization = `Bearer ${aiToken}`;
  else {
    if (!cookie) await login();
    headers.cookie = cookie;
  }
  if (body !== undefined) headers["content-type"] = "application/json";
  const response = await fetch(new URL(path, base), { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: "error" });
  if (response.status === 401 && retry && !aiToken) {
    // Sesi web kedaluwarsa: masuk sekali lagi lalu ulangi permintaan ini saja.
    cookie = undefined;
    await login();
    return api(path, { method, body, raw }, false);
  }
  if (!response.ok) {
    let message = `HTTP ${response.status}`;
    try { const data = await response.json(); if (data?.message) message = data.message; else if (data?.error) message = data.error; } catch { /* abaikan */ }
    throw new Error(`Request failed: ${message}`);
  }
  if (raw) return Buffer.from(await response.arrayBuffer());
  return response.json();
}

async function lookup(kind, args) {
  const url = new URL("/api/ai/lookup", base);
  url.searchParams.set("kind", kind);
  if (args.query) url.searchParams.set("q", String(args.query).slice(0, 100));
  if (args.storeId) url.searchParams.set("storeId", String(args.storeId).slice(0, 100));
  return api(`${url.pathname}${url.search}`);
}

async function pdfTool(path, args, filename) {
  const bytes = await api(path, { raw: true });
  if (args.savePath) {
    await writeFile(String(args.savePath), bytes);
    return { savedTo: String(args.savePath), filename, mimeType: "application/pdf", bytes: bytes.length };
  }
  return { filename, mimeType: "application/pdf", bytes: bytes.length, base64: bytes.toString("base64") };
}

const text = { type: "string" };
const num = { type: "number" };
const lineItems = { type: "array", minItems: 1, maxItems: 50, items: { type: "object", properties: { name: text, description: text, unit: text, quantity: num, price: num }, required: ["name", "unit", "quantity", "price"], additionalProperties: false } };
const invoiceProps = { storeId: text, buyer: text, date: { type: "string", description: "YYYY-MM-DD" }, number: text, buyerPhone: text, buyerAddress: text, dueDate: text, lines: lineItems, shipping: num, discount: num, note: text };
const draftProps = { storeId: text, buyer: text, date: { type: "string", description: "YYYY-MM-DD" }, buyerPhone: text, buyerAddress: text, dueDate: text, lines: lineItems, shipping: num, discount: num, note: text };
const tools = [
  { name: "list_stores", description: "List matching AR Farm Jaya stores. Returns at most 20 results.", inputSchema: { type: "object", properties: { query: text }, additionalProperties: false } },
  { name: "search_catalog", description: "Find catalog products and prices in one store. Do not invent prices.", inputSchema: { type: "object", properties: { storeId: text, query: text }, required: ["storeId"], additionalProperties: false } },
  { name: "search_buyers", description: "Find buyer names saved for a store.", inputSchema: { type: "object", properties: { storeId: text, query: text }, required: ["storeId"], additionalProperties: false } },
  { name: "search_invoices", description: "Find saved invoices by number or buyer; returns totals and paid amounts.", inputSchema: { type: "object", properties: { storeId: text, query: text }, additionalProperties: false } },
  { name: "prepare_invoice", description: "Prepare an invoice draft link for a person to review and save in the website. This does not save, invoice, or record payment. Ask for missing price, quantity, date, buyer or store; never invent them.", inputSchema: { type: "object", properties: draftProps, required: ["storeId", "buyer", "date", "lines"], additionalProperties: false } },
  { name: "get_invoice", description: "Full invoice detail including payments, balance and receipt numbers (KW-...).", inputSchema: { type: "object", properties: { invoiceId: text }, required: ["invoiceId"], additionalProperties: false } },
  { name: "create_invoice", description: "Create and SAVE an invoice through the AI API (same validation and numbering as the web). Returns the saved invoice.", inputSchema: { type: "object", properties: invoiceProps, required: ["storeId", "buyer", "date", "lines"], additionalProperties: false } },
  { name: "update_invoice", description: "Replace an invoice through the AI API. Refused by the server when the invoice already has recorded payments.", inputSchema: { type: "object", properties: { invoiceId: text, ...invoiceProps }, required: ["invoiceId", "storeId", "buyer", "date", "lines"], additionalProperties: false } },
  { name: "delete_invoice", description: "Delete an invoice through the AI API. Refused when the invoice has recorded payments.", inputSchema: { type: "object", properties: { invoiceId: text }, required: ["invoiceId"], additionalProperties: false } },
  { name: "record_payment", description: "Record a payment on an invoice. Returns the official receipt number (KW-<invoice number>-<payment order>), amount paid to date and remaining balance.", inputSchema: { type: "object", properties: { invoiceId: text, date: { type: "string", description: "YYYY-MM-DD" }, paidAt: text, amount: num, method: text, reference: text, evidenceLocation: text }, required: ["invoiceId", "date", "amount", "method", "reference", "evidenceLocation"], additionalProperties: false } },
  { name: "export_invoice_pdf", description: "Export the invoice as a PDF (same layout as the web print). Returns base64 bytes, or saves to savePath when given.", inputSchema: { type: "object", properties: { invoiceId: text, savePath: text }, required: ["invoiceId"], additionalProperties: false } },
  { name: "export_receipt_pdf", description: "Export a payment receipt (kuitansi) as PDF. paymentIndex is 0-based (first payment = 0); its number is KW-<invoice number>-<index+1>.", inputSchema: { type: "object", properties: { invoiceId: text, paymentIndex: num, savePath: text }, required: ["invoiceId", "paymentIndex"], additionalProperties: false } },
  { name: "list_letters", description: "Search collection letters (surat penagihan) by number or recipient.", inputSchema: { type: "object", properties: { storeId: text, query: text }, additionalProperties: false } },
  { name: "create_letter", description: "Create and SAVE a collection letter through the AI API (same builder as the web). Provide recipient, place, date, subject (may be empty for the default), opening, closing and lines[{name,quantity,unit,note,amount}].", inputSchema: { type: "object", properties: { storeId: text, recipient: text, recipientPhone: text, recipientAddress: text, place: text, date: text, dueDate: text, number: text, subject: text, reference: text, opening: text, closing: text, bankInfo: text, lines: { type: "array", minItems: 1, items: { type: "object", properties: { name: text, quantity: num, unit: text, note: text, amount: num }, required: ["name", "amount"], additionalProperties: false } } }, required: ["storeId", "recipient", "date", "opening", "closing", "lines"], additionalProperties: false } },
  { name: "export_letter_pdf", description: "Export a collection letter as a PDF (same layout as the web print).", inputSchema: { type: "object", properties: { letterId: text, savePath: text }, required: ["letterId"], additionalProperties: false } },
  { name: "create_store", description: "Create a store through the AI API. Requires at least name; address, phone, email, invoicePrefix and other web store fields are accepted.", inputSchema: { type: "object", properties: { name: text, address: text, phone: text, email: text, invoicePrefix: text, bankInfo: text }, required: ["name"], additionalProperties: false } },
  { name: "list_weekly_reports", description: "List weekly reports (laporan mingguan) compactly.", inputSchema: { type: "object", properties: { limit: num, offset: num }, additionalProperties: false } },
  { name: "get_weekly_report", description: "Full weekly report detail including activities.", inputSchema: { type: "object", properties: { reportId: text }, required: ["reportId"], additionalProperties: false } },
  { name: "pos_sale", description: "Record a POS retail sale through the AI API; stock decreases exactly like the web cashier. Lines use product SKU.", inputSchema: { type: "object", properties: { lines: { type: "array", minItems: 1, items: { type: "object", properties: { sku: text, name: text, unit: text, quantity: num, price: num }, required: ["sku", "quantity", "price"], additionalProperties: false } }, discount: num, payment: text, paid: num }, required: ["lines", "paid"], additionalProperties: false } },
  { name: "analytics", description: "Compact analytics: dashboard metrics, stock values, invoice aggregates (billed/collected/outstanding), POS and letters.", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
];
function draft(args) {
  const allowed = ["storeId", "buyer", "date", "buyerPhone", "buyerAddress", "dueDate", "lines", "shipping", "discount", "note"];
  if (!args || Object.keys(args).some(k => !allowed.includes(k)) || typeof args.storeId !== "string" || !args.storeId.trim() || typeof args.buyer !== "string" || !args.buyer.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(args.date || "") || !Array.isArray(args.lines) || !args.lines.length || args.lines.length > 50) throw new Error("Complete storeId, buyer, date and at least one line.");
  if (args.lines.some(x => !x || typeof x.name !== "string" || !x.name.trim() || typeof x.unit !== "string" || !x.unit.trim() || typeof x.quantity !== "number" || !Number.isFinite(x.quantity) || x.quantity <= 0 || typeof x.price !== "number" || !Number.isFinite(x.price) || x.price < 0)) throw new Error("Each item requires name, unit, positive quantity and nonnegative price.");
  const shipping = args.shipping ?? 0, discount = args.discount ?? 0;
  const subtotal = args.lines.reduce((n, x) => n + Math.round(x.quantity * x.price), 0);
  const total = subtotal + shipping - discount;
  if (![subtotal, shipping, discount, total].every(Number.isSafeInteger) || shipping < 0 || discount < 0 || total < 0) throw new Error("Invalid amount, shipping or discount.");
  const encoded = Buffer.from(JSON.stringify({ ...args, shipping, discount }), "utf8").toString("base64url");
  if (encoded.length > 16000) throw new Error("Draft too large.");
  const link = new URL("/invoices", base); link.hash = `ai-invoice=${encoded}`;
  return { status: "draft_not_saved", subtotal, shipping, discount, total, reviewUrl: link.toString(), instruction: "Open the link, review every field and click Save on the website. No invoice or payment has been saved." };
}
async function call(name, args) {
  args = args || {};
  if (name === "prepare_invoice") return draft(args);
  const lookupKinds = { list_stores: "stores", search_catalog: "catalog", search_buyers: "buyers", search_invoices: "invoices" };
  if (lookupKinds[name]) return lookup(lookupKinds[name], args);
  switch (name) {
    case "get_invoice": return (await api(`/api/ai/invoices/${encodeURIComponent(args.invoiceId)}`)).invoice;
    case "create_invoice": return (await api("/api/ai/invoices", { method: "POST", body: args })).invoice;
    case "update_invoice": { const { invoiceId, ...body } = args; return (await api(`/api/ai/invoices/${encodeURIComponent(invoiceId)}`, { method: "PUT", body })).invoice; }
    case "delete_invoice": return api(`/api/ai/invoices/${encodeURIComponent(args.invoiceId)}`, { method: "DELETE" });
    case "record_payment": { const { invoiceId, ...body } = args; return api(`/api/ai/invoices/${encodeURIComponent(invoiceId)}/payments`, { method: "POST", body }); }
    case "export_invoice_pdf": return pdfTool(`/api/ai/invoices/${encodeURIComponent(args.invoiceId)}/pdf`, args, `invoice-${args.invoiceId}.pdf`);
    case "export_receipt_pdf": return pdfTool(`/api/ai/invoices/${encodeURIComponent(args.invoiceId)}/payments/${Number(args.paymentIndex) || 0}/pdf`, args, `kuitansi-${args.invoiceId}-${(Number(args.paymentIndex) || 0) + 1}.pdf`);
    case "list_letters": { const url = new URL("/api/ai/letters", base); if (args.query) url.searchParams.set("q", String(args.query).slice(0, 100)); if (args.storeId) url.searchParams.set("storeId", String(args.storeId)); return api(`${url.pathname}${url.search}`); }
    case "create_letter": return (await api("/api/ai/letters", { method: "POST", body: args })).letter;
    case "export_letter_pdf": return pdfTool(`/api/ai/letters/${encodeURIComponent(args.letterId)}/pdf`, args, `surat-${args.letterId}.pdf`);
    case "create_store": return (await api("/api/ai/stores", { method: "POST", body: { address: "", phone: "", invoicePrefix: "INV", ...args } })).store;
    case "list_weekly_reports": { const url = new URL("/api/ai/weekly-reports", base); if (args.limit) url.searchParams.set("limit", String(args.limit)); if (args.offset) url.searchParams.set("offset", String(args.offset)); return api(`${url.pathname}${url.search}`); }
    case "get_weekly_report": return (await api(`/api/ai/weekly-reports/${encodeURIComponent(args.reportId)}`)).report;
    case "pos_sale": return (await api("/api/ai/pos", { method: "POST", body: { discount: 0, payment: "Tunai", ...args } })).sale;
    case "analytics": return api("/api/ai/analytics");
    default: throw new Error("Unknown tool.");
  }
}
const input = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
input.on("line", async (line) => {
  let message;
  try { message = JSON.parse(line); } catch { return; }
  if (message.id === undefined) return;
  const reply = (result) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: message.id, result }) + "\n");
  if (message.method === "initialize") return reply({ protocolVersion: "2025-03-26", capabilities: { tools: {} }, serverInfo: { name: "arfarmjaya", version: "2.0.0" } });
  if (message.method === "ping") return reply({});
  if (message.method === "tools/list") return reply({ tools });
  if (message.method === "tools/call") {
    try { const result = await call(message.params?.name, message.params?.arguments); return reply({ content: [{ type: "text", text: JSON.stringify(result) }] }); }
    catch (error) { return reply({ isError: true, content: [{ type: "text", text: error instanceof Error ? error.message : "Request failed." }] }); }
  }
  process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: message.id, error: { code: -32601, message: "Method not found" } }) + "\n");
});
