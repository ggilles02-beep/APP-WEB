import { FUSEAU } from "@/lib/fuseau";
import { FUSEAU_SQL } from "@/lib/fuseau-sql";
import { libellePaiement } from "@/lib/modes-paiement";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { PAYMENT_LABELS } from "@/lib/metiers";
import { todayParis } from "@/lib/encaissements";
import { vatPart } from "@/lib/money";
import { comptesFor } from "@/lib/societe";

// Fichiers de Paramètres société : passation comptable, exports CSV, modèles d'import.
const esc = (v: string) => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const num = (c: number) => (c / 100).toFixed(2).replace(".", ",");
const csv = (rows: (string | number)[][]) => "﻿" + rows.map((r) => r.map((c) => esc(String(c))).join(";")).join("\r\n");
const frDate = (iso: string) => iso.split("-").reverse().join("/");
const valid = (d: string | null, def: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : def);

function file(body: string, name: string, type = "text/csv") {
  return new Response(body, { headers: { "Content-Type": `${type}; charset=utf-8`, "Content-Disposition": `attachment; filename="${name}"` } });
}

export async function GET(req: Request) {
  const { user, tenant } = await requireManager();
  const sp = new URL(req.url).searchParams;
  const type = sp.get("type") ?? "";
  const today = todayParis();
  const du = valid(sp.get("du"), today.slice(0, 8) + "01");
  const auRaw = valid(sp.get("au"), today);
  const au = auRaw < du ? du : auRaw;
  const log = (message: string) => logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "export", message });
  const S = schema.sales;
  const inPeriod = [
    eq(S.tenantId, tenant.id),
    sql`${S.createdAt} >= (${du}::date)::timestamp AT TIME ZONE ${FUSEAU_SQL}`,
    sql`${S.createdAt} < ((${au}::date + 1))::timestamp AT TIME ZONE ${FUSEAU_SQL}`,
  ];
  const dayOf = sql<string>`to_char(${S.createdAt} AT TIME ZONE ${FUSEAU_SQL}, 'YYYY-MM-DD')`;

  if (type === "modele-articles")
    return file(csv([["nom", "reference", "prix_ttc", "tva", "categorie", "stock", "prix_achat"], ["T-shirt coton", "TS001", "19,90", "20", "Vêtements", "12", "7,50"]]), "modele_articles.csv");
  if (type === "modele-clients")
    return file(csv([["nom", "email", "telephone", "notes"], ["Dupont Marie", "marie@example.com", "06 12 34 56 78", ""]]), "modele_clients.csv");

  if (type === "articles") {
    const rows = await db
      .select({ p: schema.products, cat: schema.categories.name })
      .from(schema.products)
      .leftJoin(schema.categories, eq(schema.categories.id, schema.products.categoryId))
      .where(eq(schema.products.tenantId, tenant.id))
      .orderBy(asc(schema.products.name));
    await log(`Export des articles (${rows.length})`);
    return file(
      csv([
        ["nom", "reference", "prix_ttc", "tva", "categorie", "stock", "prix_achat", "actif"],
        ...rows.map(({ p, cat }) => [p.name, p.sku ?? "", num(p.priceCents), p.vatRate / 100, cat ?? "", p.stock ?? "", p.costCents === null ? "" : num(p.costCents), p.active ? "oui" : "non"]),
      ]),
      `articles_${today}.csv`,
    );
  }
  if (type === "clients") {
    const rows = await db.query.customers.findMany({ where: and(eq(schema.customers.tenantId, tenant.id), eq(schema.customers.type, "client"), isNull(schema.customers.anonymizedAt)), orderBy: asc(schema.customers.name) });
    await log(`Export des clients (${rows.length})`);
    return file(
      csv([
        ["nom", "email", "telephone", "type", "carte_fidelite", "points", "consentement_commercial", "cree_le", "notes"],
        ...rows.map((c) => [c.name, c.email ?? "", c.phone ?? "", c.status, c.loyaltyCard ?? "", c.loyaltyPoints, c.marketingConsent ? "oui" : "non", c.createdAt.toLocaleDateString("fr-FR"), c.notes ?? ""]),
      ]),
      `clients_${today}.csv`,
    );
  }
  if (type === "categories") {
    const rows = await db.query.categories.findMany({ where: eq(schema.categories.tenantId, tenant.id), orderBy: asc(schema.categories.position) });
    await log(`Export des catégories (${rows.length})`);
    return file(csv([["nom", "ordre", "couleur", "active"], ...rows.map((c) => [c.name, c.position + 1, c.color, c.active ? "oui" : "non"])]), `categories_${today}.csv`);
  }
  if (type === "tickets") {
    const rows = await db
      .select({ s: S, seller: schema.users.name, customer: schema.customers.name })
      .from(S)
      .leftJoin(schema.users, eq(schema.users.id, S.userId))
      .leftJoin(schema.customers, eq(schema.customers.id, S.customerId))
      .where(and(...inPeriod))
      .orderBy(asc(S.number));
    await log(`Export des tickets du ${frDate(du)} au ${frDate(au)} (${rows.length})`);
    return file(
      csv([
        ["ticket", "date", "heure", "total_ttc", "tva", "total_ht", "remise", "vendeur", "client", "annule_ticket", "cloture"],
        ...rows.map(({ s, seller, customer }) => [
          s.number, s.createdAt.toLocaleDateString("fr-FR", { timeZone: FUSEAU }), s.createdAt.toLocaleTimeString("fr-FR", { timeZone: FUSEAU, hour: "2-digit", minute: "2-digit" }),
          num(s.totalCents), num(s.vatCents), num(s.totalCents - s.vatCents), num(s.discountCents), seller ?? "", customer ?? "", s.cancelsSaleId ? "oui" : "", s.closureId ? "oui" : "non",
        ]),
      ]),
      `tickets_${du}_${au}.csv`,
    );
  }
  if (type === "lignes") {
    const rows = await db
      .select({ number: S.number, at: S.createdAt, l: schema.saleLines, sku: schema.products.sku })
      .from(schema.saleLines)
      .innerJoin(S, eq(S.id, schema.saleLines.saleId))
      .leftJoin(schema.products, eq(schema.products.id, schema.saleLines.productId))
      .where(and(...inPeriod))
      .orderBy(asc(S.number));
    await log(`Export des lignes de tickets du ${frDate(du)} au ${frDate(au)} (${rows.length})`);
    return file(
      csv([
        ["ticket", "date", "reference", "article", "quantite", "prix_unitaire_ttc", "remise", "total_ttc", "taux_tva"],
        ...rows.map((r) => [r.number, r.at.toLocaleDateString("fr-FR", { timeZone: FUSEAU }), r.sku ?? "", r.l.label, String(r.l.quantity).replace(".", ","), num(r.l.unitPriceCents), num(r.l.discountCents), num(r.l.totalCents), r.l.vatRate / 100]),
      ]),
      `lignes_${du}_${au}.csv`,
    );
  }

  if (type === "passation") {
    const c = comptesFor(tenant.settings);
    const sales = await db.select({ id: S.id, day: dayOf }).from(S).where(and(...inPeriod));
    const dayById = new Map(sales.map((s) => [s.id, s.day]));
    const ids = sales.map((s) => s.id);
    type Day = { pay: Record<string, number>; vat: Record<string, { ht: number; tva: number }> };
    const days: Record<string, Day> = {};
    const day = (d: string) => (days[d] ??= { pay: {}, vat: {} });
    if (ids.length) {
      const pays = await db.select({ saleId: schema.payments.saleId, method: schema.payments.method, amount: schema.payments.amountCents }).from(schema.payments).where(inArray(schema.payments.saleId, ids));
      for (const p of pays) { const d = day(dayById.get(p.saleId)!); d.pay[p.method] = (d.pay[p.method] ?? 0) + p.amount; }
      const lines = await db.select({ saleId: schema.saleLines.saleId, rate: schema.saleLines.vatRate, total: schema.saleLines.totalCents }).from(schema.saleLines).where(inArray(schema.saleLines.saleId, ids));
      for (const l of lines) {
        const d = day(dayById.get(l.saleId)!);
        const v = (d.vat[l.rate] ??= { ht: 0, tva: 0 });
        const tva = vatPart(l.total, l.rate);
        v.tva += tva;
        v.ht += l.total - tva;
      }
    }
    // Une écriture par jour : règlements au débit, ventes HT et TVA collectée au crédit.
    type Row = { date: string; compte: string; piece: string; libelle: string; debit: number; credit: number };
    const out: Row[] = [];
    const push = (date: string, compte: string, piece: string, libelle: string, amount: number, debitSide: boolean) => {
      if (!amount) return;
      const debit = debitSide ? amount : -amount;
      out.push({ date, compte, piece, libelle, debit: Math.max(0, debit), credit: Math.max(0, -debit) });
    };
    for (const d of Object.keys(days).sort()) {
      const piece = `${c.journal}${d.replace(/-/g, "")}`;
      const lib = `Ventes du ${frDate(d)}`;
      for (const [m, a] of Object.entries(days[d].pay)) push(d, c.reglements[m] || "511000", piece, `${lib} - ${libellePaiement(tenant.settings, m)}`, a, true);
      for (const [r, v] of Object.entries(days[d].vat)) {
        push(d, c.ventes[r] || "707000", piece, `${lib} - HT ${(Number(r) / 100).toLocaleString("fr-FR")} %`, v.ht, false);
        push(d, c.tva[r] || "445710", piece, `${lib} - TVA ${(Number(r) / 100).toLocaleString("fr-FR")} %`, v.tva, false);
      }
    }
    await log(`Passation comptable du ${frDate(du)} au ${frDate(au)} (${out.length} lignes)`);
    if (sp.get("format") === "txt") {
      const pad = (v: string, n: number) => v.slice(0, n).padEnd(n);
      const amt = (v: number) => (v / 100).toFixed(2).padStart(13);
      const body = out.map((r) => [frDate(r.date).replace(/\//g, ""), pad(c.journal, 3), pad(r.compte, 10), pad(r.piece, 12), pad(r.libelle, 35), amt(r.debit), amt(r.credit)].join("")).join("\r\n");
      return file(body, `ecritures_${du}_${au}.txt`, "text/plain");
    }
    return file(
      csv([["Date", "Journal", "Compte", "Pièce", "Libellé", "Débit", "Crédit"], ...out.map((r) => [frDate(r.date), c.journal, r.compte, r.piece, r.libelle, num(r.debit), num(r.credit)])]),
      `ecritures_${du}_${au}.csv`,
    );
  }
  return new Response("Type de fichier inconnu", { status: 404 });
}
