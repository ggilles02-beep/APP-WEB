"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { prixCalcule } from "@/lib/articles";
import { calculRevient, type FraisRevient, type Methode } from "@/lib/revient";
import { lignesRevient, optionsRevient } from "./donnees";
import { taxesNature } from "@/lib/taxes-pieces";

const num = (v: unknown) => { const x = Number(String(v ?? "").replace(",", ".").replace(/\s/g, "")); return Number.isFinite(x) ? x : 0; };

/** Valide le calcul : trace sur la réception, prix de revient sur la fiche des articles (GYL 9 déc. : « ce prix apparaîtra sur la fiche article »). */
export async function validerRevient(f: FormData) {
  const { user, tenant } = await requireManager();
  const id = String(f.get("reception") ?? "");
  const rec = await db.query.receptions.findFirst({ where: and(eq(schema.receptions.id, id), eq(schema.receptions.tenantId, tenant.id)) });
  if (!rec) redirect("/app/achats/traitements?type=revient");
  const labels = f.getAll("frais_label").map(String), montants = f.getAll("frais_montant"), methodes = f.getAll("frais_methode").map(String);
  const frais: FraisRevient[] = labels.map((l, i) => ({ label: l.trim().slice(0, 40) || "Frais", cents: Math.round(num(montants[i]) * 100), methode: (["valeur", "quantite", "poids", "manuel"].includes(methodes[i]) ? methodes[i] : "valeur") as Methode }))
    .filter((x) => x.cents > 0);
  const lignes = (await lignesRevient(tenant.id, rec)).map((l) => ({ ...l, manuelCents: Math.round(num(f.get(`manuel_${l.cle}`)) * 100) }));
  const o = optionsRevient(tenant.settings.company, rec);
  const r = calculRevient(lignes, frais, o);
  const date = new Date().toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" });
  const ref = `R${String(rec.number).padStart(5, "0")}`;
  await db.update(schema.receptions).set({ revient: { date, par: user.name, frais, remisePct: o.remisePct, lignes: r.lignes.map(({ productId, qty, paNetCents, fraisCents, ecoCents, revientUnitCents }) => ({ productId, qty, paNetCents, fraisCents, ecoCents, revientUnitCents })) } }).where(eq(schema.receptions.id, rec.id));
  const majBase = f.get("majBase") === "on";
  const ids = [...new Set(r.lignes.map((l) => l.productId))];
  const prods = ids.length ? await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenant.id), inArray(schema.products.id, ids)) }) : [];
  const detail = frais.map((x) => x.label).join(", ") || "sans frais";
  for (const p of prods) {
    // Plusieurs lignes du même article : revient moyen pondéré par les quantités.
    const ls = r.lignes.filter((l) => l.productId === p.id);
    const q = ls.reduce((a, l) => a + l.qty, 0);
    const unit = q ? Math.round(ls.reduce((a, l) => a + l.revientTotalCents, 0) / q) : ls[0].revientUnitCents;
    const profile = { ...p.profile, dernierRevientCents: unit, revientDate: date, revientRef: ref, revientDetail: detail, ...(majBase ? { revientCents: unit } : {}) };
    const set: Partial<typeof schema.products.$inferInsert> = { profile };
    const coef = typeof p.profile.coef === "number" ? p.profile.coef : 0;
    if (majBase && p.profile.recalcAuto === true && p.profile.coefBase === "revient" && coef > 0) set.priceCents = prixCalcule(unit, coef, p.vatRate, String(p.profile.arrondi ?? ""));
    await db.update(schema.products).set(set).where(eq(schema.products.id, p.id));
  }
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "stock", message: `Prix de revient calculé sur la réception ${ref} (${detail}, ${prods.length} article(s))` });
  revalidatePath("/app/achats", "layout");
  revalidatePath("/app/articles", "layout");
  redirect(`/app/achats/traitements?type=revient&ok=${ref}`);
}

/** Calcul sur une sélection d'articles (GYL 10 déc.) : quantités et PA saisis à l'écran, résultat porté sur la fiche des articles. */
export async function validerRevientSelection(f: FormData) {
  const { user, tenant } = await requireManager();
  const ids = String(f.get("ids") ?? "").split(",").filter((x) => /^[0-9a-f-]{36}$/.test(x)).slice(0, 500);
  if (!ids.length) redirect("/app/achats/traitements?type=revient&vue=selection");
  const labels = f.getAll("frais_label").map(String), montants = f.getAll("frais_montant"), methodes = f.getAll("frais_methode").map(String);
  const frais: FraisRevient[] = labels.map((l, i) => ({ label: l.trim().slice(0, 40) || "Frais", cents: Math.round(num(montants[i]) * 100), methode: (["valeur", "quantite", "poids", "manuel"].includes(methodes[i]) ? methodes[i] : "valeur") as Methode }))
    .filter((x) => x.cents > 0);
  const prods = await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenant.id), inArray(schema.products.id, ids)) });
  const lignes = prods.map((p) => {
    const poids = num(p.profile?.poids);
    return { cle: p.id, productId: p.id, name: p.name, sku: p.sku, qty: Math.max(0, num(f.get(`qty_${p.id}`))), paCents: Math.max(0, Math.round(num(f.get(`pa_${p.id}`)) * 100)),
      ecoCents: typeof p.profile?.ecoCents === "number" ? (p.profile.ecoCents as number) : 0, poids: poids > 0 ? poids : 0, manuelCents: Math.round(num(f.get(`manuel_${p.id}`)) * 100) };
  });
  const r = calculRevient(lignes, frais, { remisePct: 0, eco: taxesNature(tenant.settings.company, "reception").eco.revient });
  const date = new Date().toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" });
  const majBase = f.get("majBase") === "on";
  const detail = frais.map((x) => x.label).join(", ") || "sans frais";
  for (const p of prods) {
    const l = r.lignes.find((x) => x.productId === p.id);
    if (!l) continue;
    const unit = l.revientUnitCents;
    const profile = { ...p.profile, dernierRevientCents: unit, revientDate: date, revientRef: "Sélection", revientDetail: detail, ...(majBase ? { revientCents: unit } : {}) };
    const set: Partial<typeof schema.products.$inferInsert> = { profile };
    const coef = typeof p.profile.coef === "number" ? p.profile.coef : 0;
    if (majBase && p.profile.recalcAuto === true && p.profile.coefBase === "revient" && coef > 0) set.priceCents = prixCalcule(unit, coef, p.vatRate, String(p.profile.arrondi ?? ""));
    await db.update(schema.products).set(set).where(eq(schema.products.id, p.id));
  }
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "stock", message: `Prix de revient calculé sur une sélection de ${prods.length} article(s) (${detail})` });
  revalidatePath("/app/achats", "layout");
  revalidatePath("/app/articles", "layout");
  redirect(`/app/achats/traitements?type=revient&vue=selection&ok=${prods.length}`);
}
