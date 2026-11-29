#!/usr/bin/env node
// Local stdio MCP bridge. Credentials are read only by this process; never logged.
import readline from "node:readline";

const endpoint = process.env.ARFARM_URL || "https://www.arfarmjaya.biz.id";
const base = new URL(endpoint);
if (!(base.protocol === "https:" || (base.protocol === "http:" && ["localhost", "127.0.0.1", "::1", "[::1]"].includes(base.hostname))) || base.username || base.password || base.pathname !== "/" || base.search || base.hash) throw new Error("ARFARM_URL must be an HTTPS origin, or localhost for testing");
let cookie;
async function login() {
  const username = process.env.ARFARM_USERNAME, password = process.env.ARFARM_PASSWORD;
  if (!username || !password) throw new Error("Set ARFARM_USERNAME and ARFARM_PASSWORD in the local MCP client configuration. Use an administrator account.");
  const response = await fetch(new URL("/api/auth/login", base), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username, password }), redirect: "error" });
  if (!response.ok) throw new Error("Login failed; check the configured account and website.");
  const match = (response.headers.get("set-cookie") || "").match(/(?:^|,\s*)arfj_session=([^;,]+)/);
  if (!match) throw new Error("Login did not return a session.");
  cookie = `arfj_session=${match[1]}`;
}
async function lookup(kind, args) {
  if (!cookie) await login();
  const url = new URL("/api/ai/lookup", base);
  url.searchParams.set("kind", kind);
  if (args.query) url.searchParams.set("q", String(args.query).slice(0, 100));
  if (args.storeId) url.searchParams.set("storeId", String(args.storeId).slice(0, 100));
  const response = await fetch(url, { headers: { cookie }, redirect: "error" });
  if (!response.ok) throw new Error(`Lookup failed (HTTP ${response.status}).`);
  return response.json();
}
const text = { type: "string" };
const tools = [
  { name: "list_stores", description: "List matching AR Farm Jaya stores. Returns at most 20 results.", inputSchema: { type: "object", properties: { query: text }, additionalProperties: false } },
  { name: "search_catalog", description: "Find catalog products and prices in one store. Do not invent prices.", inputSchema: { type: "object", properties: { storeId: text, query: text }, required: ["storeId"], additionalProperties: false } },
  { name: "search_buyers", description: "Find buyer names saved for a store.", inputSchema: { type: "object", properties: { storeId: text, query: text }, required: ["storeId"], additionalProperties: false } },
  { name: "search_invoices", description: "Find saved invoices by number or buyer; returns totals and paid amounts.", inputSchema: { type: "object", properties: { storeId: text, query: text }, additionalProperties: false } },
  { name: "prepare_invoice", description: "Prepare an invoice draft link for a person to review and save in the website. This does not save, invoice, or record payment. Ask for missing price, quantity, date, buyer or store; never invent them.", inputSchema: { type: "object", properties: { storeId: text, buyer: text, date: { type: "string", description: "YYYY-MM-DD" }, buyerPhone: text, buyerAddress: text, dueDate: text, lines: { type: "array", minItems: 1, maxItems: 50, items: { type: "object", properties: { name: text, unit: text, quantity: { type: "number" }, price: { type: "number" }, description: text }, required: ["name", "unit", "quantity", "price"], additionalProperties: false } }, shipping: { type: "number" }, discount: { type: "number" }, note: text }, required: ["storeId", "buyer", "date", "lines"], additionalProperties: false } },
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
  if (name === "prepare_invoice") return draft(args);
  const types = { list_stores: "stores", search_catalog: "catalog", search_buyers: "buyers", search_invoices: "invoices" };
  if (!types[name]) throw new Error("Unknown tool.");
  return lookup(types[name], args || {});
}
const input = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
input.on("line", async (line) => {
  let message;
  try { message = JSON.parse(line); } catch { return; }
  if (message.id === undefined) return;
  const reply = (result) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: message.id, result }) + "\n");
  if (message.method === "initialize") return reply({ protocolVersion: "2025-03-26", capabilities: { tools: {} }, serverInfo: { name: "arfarmjaya", version: "1.0.0" } });
  if (message.method === "ping") return reply({});
  if (message.method === "tools/list") return reply({ tools });
  if (message.method === "tools/call") {
    try { const result = await call(message.params?.name, message.params?.arguments); return reply({ content: [{ type: "text", text: JSON.stringify(result) }] }); }
    catch (error) { return reply({ isError: true, content: [{ type: "text", text: error instanceof Error ? error.message : "Request failed." }] }); }
  }
  process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: message.id, error: { code: -32601, message: "Method not found" } }) + "\n");
});
