import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { vatPart } from "./money";

export async function getSaleDetail(tenantId: string, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const sale = await db.query.sales.findFirst({
    where: and(eq(schema.sales.id, id), eq(schema.sales.tenantId, tenantId)),
  });
  if (!sale) return null;
  const [lines, pays, user, customer] = await Promise.all([
    db.query.saleLines.findMany({ where: eq(schema.saleLines.saleId, id) }),
    db.query.payments.findMany({ where: eq(schema.payments.saleId, id) }),
    sale.userId ? db.query.users.findFirst({ where: eq(schema.users.id, sale.userId) }) : undefined,
    sale.customerId ? db.query.customers.findFirst({ where: eq(schema.customers.id, sale.customerId) }) : undefined,
  ]);
  const vat: Record<number, { ht: number; tva: number; ttc: number }> = {};
  for (const l of lines) {
    vat[l.vatRate] ??= { ht: 0, tva: 0, ttc: 0 };
    const t = vatPart(l.totalCents, l.vatRate);
    vat[l.vatRate].ttc += l.totalCents;
    vat[l.vatRate].tva += t;
    vat[l.vatRate].ht += l.totalCents - t;
  }
  return { sale, lines, payments: pays, user, customer, vat };
}
