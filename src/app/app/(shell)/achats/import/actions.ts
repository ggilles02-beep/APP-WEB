"use server";

import { enregistrerRapport } from "@/lib/rapports";

import { revalidatePath } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import { articlesSuivis, seriesActives } from "@/lib/series";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { lireTableur } from "@/lib/tableur";
import { devinerCorrespondance, verifierLignes, type Correspondance, type LigneVerifiee } from "@/lib/import-receptions";
import { enregistrerReception } from "@/lib/reception";

/** Étape 1 : lecture du fichier (CSV ou Excel) et correspondance proposée des colonnes. */
export async function lireFichierReceptions(fd: FormData): Promise<{ erreur: string } | { entetes: string[]; lignes: string[][]; correspondance: Correspondance; nom: string }> {
  await requireManager();
  const f = fd.get("fichier");
  if (!(f instanceof File) || !f.size) return { erreur: "Choisis un fichier CSV ou Excel." };
  try {
    const t = await lireTableur(f);
    if (t.length < 2) return { erreur: "Le fichier doit avoir une ligne d'en-tête et au moins une ligne." };
    if (t.length > 5001) return { erreur: "5 000 lignes au plus par import." };
    const entetes = t[0].map((h, i) => h || `Colonne ${i + 1}`);
    return { entetes, lignes: t.slice(1), correspondance: devinerCorrespondance(entetes), nom: f.name };
  } catch (e) {
    return { erreur: e instanceof Error ? e.message : "Fichier illisible" };
  }
}

/** Étape 2 : contrôle des lignes (article inconnu, quantité invalide…). */
export async function verifierImportReceptions(lignes: string[][], c: Correspondance, defauts: { fournisseur: string; bon: string }): Promise<LigneVerifiee[]> {
  const { tenant } = await requireManager();
  return verifierLignes(tenant.id, lignes.slice(0, 5000), c, defauts);
}

/** Étape 3 : une réception par fournisseur et n° de bon, avec les lignes valides. */
export async function creerReceptionsImport(lignes: string[][], c: Correspondance, defauts: { fournisseur: string; bon: string }, majPrixAchat: boolean, nom: string, cible: "reception" | "annonce" = "reception"): Promise<{ erreur: string } | { receptions: string[]; lignes: number; ignorees: number; aSaisir?: { id: string; ref: string }[]; rapport?: string }> {
  const { user, tenant } = await requireManager();
  const v = await verifierLignes(tenant.id, lignes.slice(0, 5000), c, defauts);
  const ok = v.filter((l) => !l.erreur && l.productId);
  if (!ok.length) return { erreur: "Aucune ligne valide à importer." };
  const groupes = new Map<string, LigneVerifiee[]>();
  for (const l of ok) { const k = `${l.fournisseur}\u0000${l.bon}`; groupes.set(k, [...(groupes.get(k) ?? []), l]); }
  const nums: string[] = [];
  const aSaisir: { id: string; ref: string }[] = [];
  for (const [k, ls] of groupes) {
    const [supplier, bon] = k.split("\u0000");
    // Lignes identiques (même article) regroupées.
    const parArticle = new Map<string, { productId: string; name: string; qty: number; unitCostCents: number | null }>();
    for (const l of ls) {
      const x = parArticle.get(l.productId!);
      if (x) { x.qty = Math.round((x.qty + l.qte) * 1000) / 1000; if (l.prixCents != null) x.unitCostCents = l.prixCents; }
      else parArticle.set(l.productId!, { productId: l.productId!, name: l.article ?? l.code, qty: l.qte, unitCostCents: l.prixCents });
    }
    if (cible === "annonce") {
      // Annonce de livraison : marchandise attendue, aucun mouvement de stock.
      const [r] = await db.select({ n: sql<number>`coalesce(max(${schema.annonces.number}), 0)::int` }).from(schema.annonces).where(eq(schema.annonces.tenantId, tenant.id));
      const n = (r?.n ?? 0) + 1;
      await db.insert(schema.annonces).values({ tenantId: tenant.id, number: n, supplier: supplier.slice(0, 80), reference: bon.slice(0, 60) || null, createdBy: user.name, lines: [...parArticle.values()].map((l) => ({ ...l, recu: 0 })) });
      nums.push("AL" + String(n).padStart(5, "0"));
      continue;
    }
    const n = await enregistrerReception({ tenantId: tenant.id, user, supplier: supplier.slice(0, 80), deliveryNote: bon.slice(0, 60) || null, lines: [...parArticle.values()], majPrixAchat });
    nums.push("R" + String(n).padStart(5, "0"));
    if (seriesActives(tenant.settings) && (await articlesSuivis(db, tenant.id, [...parArticle.keys()])).size) {
      const rec = await db.query.receptions.findFirst({ where: and(eq(schema.receptions.tenantId, tenant.id), eq(schema.receptions.number, n)), columns: { id: true } });
      if (rec) aSaisir.push({ id: rec.id, ref: "R" + String(n).padStart(5, "0") });
    }
  }
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "import", message: `Import ${cible === "annonce" ? "d'annonces de livraison" : "de réceptions"} « ${nom.slice(0, 80)} » : ${nums.join(", ")} (${ok.length} ligne(s), ${v.length - ok.length} ignorée(s))` });
  revalidatePath("/app/stock", "layout");
  revalidatePath("/app/achats", "layout");
  const rapport = await enregistrerRapport(tenant.id, {
    titre: `Rapport d'import : ${cible === "annonce" ? "annonces de livraison" : "réceptions"}`, par: user.name,
    infos: [["Fichier", nom.slice(0, 120)], ["Type d'import", cible === "annonce" ? "Annonces de livraison" : "Réceptions"], ["Pièces créées", nums.join(", ")]],
    compteurs: [["Lignes lues", v.length], ["Importées", ok.length], ["Ignorées", v.length - ok.length], ["Pièces créées", nums.length]],
    sections: [
      { titre: "Lignes rejetées", colonnes: ["Ligne", "Code", "Dimension", "Qté", "Motif"], num: [0, 3], lignes: v.filter((l) => l.erreur || !l.productId).map((l) => [l.n, l.code, l.dimension, l.qte, l.erreur ?? "Article introuvable"]) },
      { titre: "Lignes importées", colonnes: ["Ligne", "Code", "Article", "Fournisseur", "Bon", "Qté", "PA HT"], num: [0, 5, 6], lignes: ok.map((l) => [l.n, l.code, l.article ?? "", l.fournisseur, l.bon, l.qte, l.prixCents == null ? "" : (l.prixCents / 100).toLocaleString("fr-FR", { minimumFractionDigits: 2 })]) },
    ],
  });
  return { receptions: nums, lignes: ok.length, ignorees: v.length - ok.length, aSaisir, rapport };
}
