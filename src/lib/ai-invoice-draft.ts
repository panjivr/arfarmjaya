import { z } from "zod";
import { invoiceInputError } from "./invoices";

const text = (max: number) => z.string().trim().max(max);
export const aiInvoiceDraftSchema = z.object({
  storeId: text(100).min(1), buyer: text(200).min(1), date: text(10),
  buyerPhone: text(50).optional(), buyerAddress: text(300).optional(), dueDate: text(10).optional(),
  lines: z.array(z.object({ name: text(200).min(1), unit: text(30).min(1), quantity: z.number().positive().finite(), price: z.number().nonnegative().finite(), description: text(500).optional() }).strict()).min(1).max(50),
  shipping: z.number().int().nonnegative().default(0), discount: z.number().int().nonnegative().default(0), note: text(1000).optional(),
}).strict().superRefine((value, ctx) => {
  const error = invoiceInputError(value);
  if (error) ctx.addIssue({ code: "custom", message: error });
});
export type AiInvoiceDraft = z.infer<typeof aiInvoiceDraftSchema>;
export function decodeAiInvoiceDraft(encoded: string): AiInvoiceDraft {
  if (encoded.length > 16000 || !/^[A-Za-z0-9_-]+$/.test(encoded)) throw new Error("Tautan draft tidak valid.");
  const raw = atob(encoded.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = Uint8Array.from(raw, (char) => char.charCodeAt(0));
  return aiInvoiceDraftSchema.parse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
}
