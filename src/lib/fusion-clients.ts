// Fusion de deux clients (GYL 11 déc.) : le client supprimé passe toutes ses pièces au client gardé (tickets, pièces de vente,
// rendez-vous, tables, numéros de série, tickets en attente), ses points de fidélité s'ajoutent, les champs vides du client
// gardé sont complétés, puis sa fiche est supprimée. Le client n'entre pas dans l'empreinte des tickets : la chaîne reste valide.
import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { logEvent } from "@/lib/events";
import { lireConditions, lireGenerales, lireGroupes } from "@/lib/conditions";
import type { TenantSettings } from "@/lib/metiers";

export async function compterPieces(tenantId: string, id: string) {
  const n = async (t: typeof schema.sales | typeof schema.salesDocs | typeof schema.appointments | typeof schema.tableTickets | typeof schema.numerosSerie) =>
    ((await db.select({ n: sql<number>`count(*)::int` }).from(t).where(and(eq(t.tenantId, tenantId), eq(t.customerId, id))))[0]?.n ?? 0);
  const [tickets, pieces, rdv, tables, series] = await Promise.all([n(schema.sales), n(schema.salesDocs), n(schema.appointments), n(schema.tableTickets), n(schema.numerosSerie)]);
  return { tickets, pieces, rdv, tables, series };
}

export async function fusionnerClients(tenant: { id: string; settings: TenantSettings }, user: { id: string; name: string }, garderId: string, supprimerId: string) {
  if (!garderId || !supprimerId || garderId === supprimerId) throw new Error("Choisis deux clients différents.");
  const T = schema.customers;
  const [g, x] = await Promise.all([
    db.query.customers.findFirst({ where: and(eq(T.id, garderId), eq(T.tenantId, tenant.id), eq(T.type, "client")) }),
    db.query.customers.findFirst({ where: and(eq(T.id, supprimerId), eq(T.tenantId, tenant.id), eq(T.type, "client")) }),
  ]);
  if (!g || !x) throw new Error("Client introuvable.");
  const avant = await compterPieces(tenant.id, x.id);
  await db.transaction(async (tx) => {
    for (const t of [schema.sales, schema.salesDocs, schema.appointments, schema.tableTickets, schema.numerosSerie] as const)
      await tx.update(t).set({ customerId: g.id }).where(and(eq(t.tenantId, tenant.id), eq(t.customerId, x.id)));
    // Pièces de vente non facturées : le nom suit ; factures et avoirs gardent le nom imprimé.
    await tx.update(schema.salesDocs).set({ customerName: g.name })
      .where(and(eq(schema.salesDocs.tenantId, tenant.id), eq(schema.salesDocs.customerId, g.id), eq(schema.salesDocs.customerName, x.name), sql`${schema.salesDocs.type} not in ('facture','acompte','avoir','avoir_stock')`));
    // Tickets en attente et autres préférences qui citent le client.
    await tx.execute(sql`update preferences set valeur = replace(valeur::text, ${x.id}, ${g.id})::jsonb where tenant_id = ${tenant.id} and valeur::text like ${"%" + x.id + "%"}`);
    // Fiche gardée : points cumulés, champs vides complétés.
    const profile = { ...x.profile, ...Object.fromEntries(Object.entries(g.profile).filter(([, v]) => v)) };
    const attributes = { ...x.attributes, ...Object.fromEntries(Object.entries(g.attributes).filter(([, v]) => v !== "" && v != null)) };
    const notes = [g.notes, x.notes].filter(Boolean).join("\n") || null;
    await tx.update(T).set({
      loyaltyPoints: g.loyaltyPoints + x.loyaltyPoints, email: g.email || x.email, phone: g.phone || x.phone, loyaltyCard: g.loyaltyCard || x.loyaltyCard,
      marketingConsent: g.marketingConsent || x.marketingConsent, marketingConsentAt: g.marketingConsentAt ?? x.marketingConsentAt,
      profile, attributes, notes, status: g.status === "client" || x.status === "client" ? "client" : g.status, updatedAt: new Date(), updatedBy: user.name,
    }).where(eq(T.id, g.id));
    // Réglages qui citent le client : conditions commerciales, groupes, conditions générales.
    const s = structuredClone(tenant.settings);
    s.company ??= {};
    const conds = lireConditions(s), groupes = lireGroupes(s), gen = lireGenerales(s);
    let modif = false;
    if (conds.some((c) => c.tiers.id === x.id)) { s.company.conditions = conds.map((c) => (c.tiers.id === x.id ? { ...c, tiers: { ...c.tiers, id: g.id } } : c)); modif = true; }
    if (groupes.some((gr) => gr.membres.includes(x.id))) { s.company.groupesClients = groupes.map((gr) => ({ ...gr, membres: [...new Set(gr.membres.map((m) => (m === x.id ? g.id : m)))] })); modif = true; }
    if (gen[x.id]) { s.company.conditionsTiers = { ...gen, [g.id]: { ...gen[x.id], ...gen[g.id] } }; delete s.company.conditionsTiers[x.id]; modif = true; }
    if (modif) await tx.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
    await tx.delete(T).where(eq(T.id, x.id));
  });
  const detail = `${avant.tickets} ticket(s), ${avant.pieces} pièce(s), ${avant.rdv} rendez-vous, ${x.loyaltyPoints} point(s)`;
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "clients", message: `Fusion de clients : « ${x.name} »${x.code ? ` (${x.code})` : ""} fusionné dans « ${g.name} »${g.code ? ` (${g.code})` : ""} — ${detail} transférés` });
  return { garde: g, supprime: x, detail };
}
