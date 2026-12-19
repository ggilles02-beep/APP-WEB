import { createHash } from "node:crypto";
import type { schema } from "@/db";
import type { Plan } from "@/lib/addition-parts";

type Ticket = typeof schema.tableTickets.$inferSelect;

/** Empreinte du contenu de la table : un plan de parts n'est valable que tant que la commande n'a pas changé. */
export function baseTicket(t: Pick<Ticket, "lines" | "discountCents">) {
  return createHash("sha1").update(JSON.stringify([t.lines.map((l) => [l.productId, l.quantity, l.discountCents, l.supp ?? 0, l.opts ?? "", l.note ?? ""]), t.discountCents])).digest("hex").slice(0, 16);
}

export function lirePlan(t: Pick<Ticket, "extra"> | undefined | null): Plan | null {
  try { const p = t?.extra?.plan ? (JSON.parse(t.extra.plan) as Plan) : null; return p && p.v === 1 && Array.isArray(p.parts) ? p : null; } catch { return null; }
}
