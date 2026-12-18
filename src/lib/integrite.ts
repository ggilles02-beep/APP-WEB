import { createHash } from "node:crypto";
import { corpsEmpreinte } from "./empreinte";
import { corpsEvenement } from "./journal";
import { and, asc, eq, inArray, isNotNull } from "drizzle-orm";
import { db, schema } from "@/db";

// Contrôle d'intégrité de la chaîne des tickets, par caisse (NF525, étape 1 : LECTURE SEULE, ne modifie rien).
// Recalcule l'empreinte de chaque ticket avec la même formule que l'enregistrement (lib/sales.ts, sales-hors-ligne.ts)
// et vérifie le chaînage (empreinte précédente = empreinte du ticket d'avant) et la continuité des numéros.
export type Rupture = { ticket: string; numero: number; motif: string };
export type CaisseControlee = { caisse: string; tickets: number; premier: number; dernier: number; ruptures: Rupture[]; ok: boolean };

export async function controlerChaines(tenantId: string): Promise<{ caisses: CaisseControlee[]; ancienne: number }> {
  const ventes = await db.select().from(schema.sales).where(and(eq(schema.sales.tenantId, tenantId), isNotNull(schema.sales.caisseNumber))).orderBy(asc(schema.sales.caisse), asc(schema.sales.caisseNumber));
  const ancienne = (await db.select({ id: schema.sales.id }).from(schema.sales).where(and(eq(schema.sales.tenantId, tenantId), eq(schema.sales.caisse, "")))).length;
  const ids = ventes.map((v) => v.id);
  const lignes = new Map<string, (typeof schema.saleLines.$inferSelect)[]>();
  for (let i = 0; i < ids.length; i += 500) {
    for (const l of await db.select().from(schema.saleLines).where(inArray(schema.saleLines.saleId, ids.slice(i, i + 500)))) {
      const a = lignes.get(l.saleId) ?? []; a.push(l); lignes.set(l.saleId, a);
    }
  }
  const reglements = new Map<string, [string, number][]>();
  const v2 = ventes.filter((v) => v.hashVersion >= 2).map((v) => v.id);
  for (let i = 0; i < v2.length; i += 500) {
    for (const p of await db.select().from(schema.payments).where(inArray(schema.payments.saleId, v2.slice(i, i + 500)))) {
      const a = reglements.get(p.saleId) ?? []; a.push([p.method, p.amountCents]); reglements.set(p.saleId, a);
    }
  }
  const numeroDe = new Map(ventes.map((v) => [v.id, v.number]));
  const annules = ventes.filter((v) => v.cancelsSaleId && !numeroDe.has(v.cancelsSaleId)).map((v) => v.cancelsSaleId!);
  if (annules.length) for (const o of await db.select({ id: schema.sales.id, number: schema.sales.number }).from(schema.sales).where(inArray(schema.sales.id, annules))) numeroDe.set(o.id, o.number);

  const parCaisse = new Map<string, typeof ventes>();
  for (const v of ventes) { const a = parCaisse.get(v.caisse) ?? []; a.push(v); parCaisse.set(v.caisse, a); }
  const caisses: CaisseControlee[] = [];
  for (const [caisse, vs] of parCaisse) {
    const ruptures: Rupture[] = [];
    let precedent: (typeof vs)[number] | null = null;
    for (const v of vs) {
      const ref = `${caisse}-${String(v.caisseNumber).padStart(6, "0")}`;
      const ls = (lignes.get(v.id) ?? []).map((l) => [l.productId, l.quantity, l.totalCents]);
      const base = { prev: v.prevHash ?? "", tenantId, caisse, number: v.caisseNumber!, total: v.totalCents, vat: v.vatCents, at: v.createdAt.toISOString(), ...(v.cancelsSaleId ? { cancels: numeroDe.get(v.cancelsSaleId) } : {}), lines: ls as [string | null, number, number][] };
      const corps = corpsEmpreinte(base, v.hashVersion >= 2 ? { customer: v.customerId, arrondi: Number(v.extra.arrondi) || 0, payments: reglements.get(v.id) ?? [] } : undefined);
      const calcule = createHash("sha256").update(corps).digest("hex");
      if (calcule !== v.hash) ruptures.push({ ticket: ref, numero: v.caisseNumber!, motif: v.hashVersion >= 2 ? "L'empreinte enregistrée ne correspond pas au contenu du ticket (total, TVA, date, lignes, règlements, client ou arrondi modifiés ?)" : "L'empreinte enregistrée ne correspond pas au contenu du ticket (total, TVA, date ou lignes modifiés ?)" });
      if (precedent) {
        if (v.caisseNumber! !== precedent.caisseNumber! + 1) ruptures.push({ ticket: ref, numero: v.caisseNumber!, motif: `Numéro manquant : ${precedent.caisseNumber! + 1} à ${v.caisseNumber! - 1}` });
        if ((v.prevHash ?? "") !== precedent.hash) ruptures.push({ ticket: ref, numero: v.caisseNumber!, motif: "Le ticket n'est pas lié à l'empreinte du ticket précédent" });
      }
      precedent = v;
    }
    caisses.push({ caisse, tickets: vs.length, premier: vs[0].caisseNumber!, dernier: vs[vs.length - 1].caisseNumber!, ruptures, ok: ruptures.length === 0 });
  }
  return { caisses, ancienne };
}

// Journal des évènements : recalcul de la chaîne (lib/journal.ts). Les évènements d'avant la chaîne (seq vide) sont comptés à part.
export async function controlerJournal(tenantId: string): Promise<{ chaines: number; anciens: number; nonChaines: number; ruptures: Rupture[] }> {
  const rows = await db.select().from(schema.events).where(eq(schema.events.tenantId, tenantId)).orderBy(asc(schema.events.createdAt));
  const chaines = rows.filter((e) => e.seq !== null).sort((a, b) => a.seq! - b.seq!);
  const premier = chaines[0]?.createdAt.getTime() ?? Infinity;
  const anciens = rows.filter((e) => e.seq === null && e.createdAt.getTime() < premier).length;
  const nonChaines = rows.filter((e) => e.seq === null && e.createdAt.getTime() >= premier).length;
  const ruptures: Rupture[] = [];
  let prec: (typeof rows)[number] | null = null;
  for (const e of chaines) {
    const ref = `Évènement ${e.seq}`;
    const calcule = createHash("sha256").update(corpsEvenement({ prev: e.prevHash ?? "", tenantId, seq: e.seq!, type: e.type, userId: e.userId, userName: e.userName, message: e.message, at: e.createdAt.toISOString() })).digest("hex");
    if (calcule !== e.hash) ruptures.push({ ticket: ref, numero: e.seq!, motif: "Évènement modifié : l'empreinte ne correspond plus à son contenu" });
    if (prec) {
      if (e.seq! !== prec.seq! + 1) ruptures.push({ ticket: ref, numero: e.seq!, motif: `Évènement(s) manquant(s) : ${prec.seq! + 1} à ${e.seq! - 1}` });
      if ((e.prevHash ?? "") !== prec.hash) ruptures.push({ ticket: ref, numero: e.seq!, motif: "Évènement non lié à l'empreinte du précédent" });
    }
    prec = e;
  }
  return { chaines: chaines.length, anciens, nonChaines, ruptures };
}
