"use server";

import { and, asc, eq, ilike, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { depotsInfo, stockParDepot } from "@/lib/transferts";
import { etabTravail } from "@/lib/transferts-demande";
import { dimInfos } from "@/lib/dimfiltre";
import { dimensionsFor } from "@/lib/societe";
import { lirePreference } from "@/app/app/preferences-actions";

export type FlashLigne = { id: string; code: string; nom: string; dims: string[]; mis: boolean; qty: (number | null)[]; total: number };
export type FlashGroupe = { titre: string; code: string; dimNoms: string[]; cols: string[]; lignes: FlashLigne[] };
export type FlashRes = { ok: true; groupes: FlashGroupe[]; exact: boolean } | { ok: false; error: string };

/** Flash stock à la caisse : stock d'un article scanné ou cherché par son code. Aucun prix n'est lu ni renvoyé. */
export async function flashStock(saisie: string): Promise<FlashRes> {
  const { tenant, d } = await requireUser();
  if (!d.gerant && !d.action("flashStock")) return { ok: false, error: "Droit « Flash stock » non accordé à ce profil." };
  const q = (saisie ?? "").trim().slice(0, 60);
  if (!q) return { ok: false, error: "Scanne ou saisis un code." };
  const p = schema.products;
  const base = [eq(p.tenantId, tenant.id), eq(p.active, true)];
  const cols = { id: true, name: true, sku: true, variant: true, parentId: true } as const;
  const motif = `%${q.replace(/[%_\\]/g, "")}%`;
  // 1. code exact : code article ou code-barres (principal ou autres codes)
  let prods = await db.query.products.findMany({
    where: and(...base, or(sql`lower(${p.sku}) = lower(${q})`, sql`${p.profile}->>'codeBarre' = ${q}`, sql`${p.attributes}->>'code_barre' = ${q}`, sql`${q} = any(string_to_array(coalesce(${p.profile}->>'autresCodes', ''), ' '))`)),
    columns: cols, orderBy: asc(p.name), limit: 12,
  });
  const exact = prods.length > 0;
  // 2. sinon, recherche par début de code ou désignation
  if (!exact) prods = await db.query.products.findMany({ where: and(...base, or(ilike(p.sku, motif), ilike(p.name, motif))), columns: cols, orderBy: asc(p.name), limit: 12 });
  if (!prods.length) return { ok: false, error: "Aucun article pour ce code." };

  // Article dimensionné : la grille montre toutes ses déclinaisons (une ligne par taille / couleur), celle scannée en évidence.
  const cible = new Map(prods.map((x) => [x.id, x]));
  const parents = new Set<string>();
  if (exact) {
    for (const x of prods) {
      if (x.parentId) parents.add(x.parentId);
      else if (await db.query.products.findFirst({ where: and(...base, eq(p.parentId, x.id)), columns: { id: true } })) parents.add(x.id);
    }
  }
  const enfants = parents.size ? await db.query.products.findMany({ where: and(...base, sql`${p.parentId} in (${sql.join([...parents].map((i) => sql`${i}::uuid`), sql`, `)})`), columns: cols, orderBy: asc(p.name), limit: 300 }) : [];
  const titres = new Map<string, { name: string; sku: string | null }>();
  if (parents.size) for (const x of await db.query.products.findMany({ where: and(eq(p.tenantId, tenant.id), sql`${p.id} in (${sql.join([...parents].map((i) => sql`${i}::uuid`), sql`, `)})`), columns: { id: true, name: true, sku: true } })) titres.set(x.id, { name: x.name, sku: x.sku });
  const seules = prods.filter((x) => !x.parentId && !parents.has(x.id) || !exact);
  const tous = [...enfants, ...seules.filter((x) => !enfants.some((e) => e.id === x.id))];

  const depots = depotsInfo(tenant.settings).filter((x) => !x.ferme);
  const mienEtab = etabTravail(tenant.settings, (await lirePreference("etablissement")) as string | null);
  const mien = depots.find((x) => x.etablissement === mienEtab && x.principal) ?? depots.find((x) => x.etablissement === mienEtab);
  const central = depots.find((x) => x.central) ?? depots.find((x) => x.principal);
  const fixes = [mien, central && central.code !== mien?.code ? central : null].filter(Boolean) as typeof depots;
  // Autres magasins : droit « stock des autres établissements » et établissement dont le stock est visible.
  const autres = d.gerant || d.action("stockAutres") ? depots.filter((x) => x.visible && !fixes.some((c) => c.code === x.code)) : [];
  const unique = (x: (typeof depots)[number]) => (depots.filter((y) => y.etabName === x.etabName).length > 1 ? `${x.etabName} · ${x.name}` : x.etabName);
  const libelle = (x: (typeof depots)[number]) => (x.code === mien?.code ? "Mon magasin" : x.code === central?.code ? "Magasin central" : unique(x));
  const stocks = await stockParDepot(tenant.id, tenant.settings, tous.map((x) => x.id));
  const dimInfo = tous.some((x) => x.variant?.values?.length) ? await dimInfos(tenant.id) : new Map<string, { dimVals: Record<number, string> }>();
  const noms = dimensionsFor(tenant.settings, tenant.metier).noms;

  const construire = (titre: string, code: string, liste: typeof tous): FlashGroupe => {
    const idx = [1, 2, 3, 4, 5, 6].filter((i) => liste.some((x) => dimInfo.get(x.id)?.dimVals[i]));
    // Colonnes des autres magasins : seulement celles où l'on trouve du stock, pour rester lisible.
    const utiles = autres.filter((c) => liste.some((x) => (stocks.get(x.id)?.get(c.code) ?? 0) !== 0));
    const colonnes = [...fixes, ...utiles];
    return {
      titre, code, dimNoms: idx.map((i) => noms[i - 1] ?? `Dimension ${i}`), cols: colonnes.map(libelle),
      lignes: liste.map((x) => {
        const s = stocks.get(x.id);
        const qty = colonnes.map((c) => (s ? (s.get(c.code) ?? 0) : null));
        return { id: x.id, code: x.sku ?? "", nom: x.name, dims: idx.map((i) => dimInfo.get(x.id)?.dimVals[i] ?? ""), mis: cible.has(x.id), qty, total: qty.reduce<number>((a, v) => a + (v ?? 0), 0) };
      }),
    };
  };
  const groupes: FlashGroupe[] = [];
  for (const pid of parents) {
    const t = titres.get(pid);
    groupes.push(construire(t?.name ?? "", t?.sku ?? "", enfants.filter((e) => e.parentId === pid)));
  }
  const reste = tous.filter((x) => !enfants.some((e) => e.id === x.id));
  if (reste.length) groupes.push(construire("", "", reste));
  return { ok: true, exact, groupes };
}
