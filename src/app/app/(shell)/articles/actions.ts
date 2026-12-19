"use server";

import { tvaDossier } from "@/lib/tva";
import { amorcerPrix, enregistrerPrix } from "@/lib/prix-historique";
import { decouperCodes, profilReferences, type Reference } from "@/lib/referencement";
import { revalidatePath } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { addMovement } from "@/lib/stock";
import { parseEuros } from "@/lib/money";
import { readCustomFields } from "@/lib/custom-fields";
import { dimensionsFor, grillesFor, masquesFor, socBool, socNum } from "@/lib/societe";
import { confArticle, prochainsCodesArticles } from "@/lib/codes";
import { combinaisons, genererDeclinaisons, lireAxes, propager, type Axe } from "@/lib/declinaisons";
import { nettoyerGroupes } from "@/lib/groupes-options";
import { ALLERGENES } from "@/lib/recettes-calc";
import { enregistrerFiche, type FicheDonnees } from "@/lib/recettes";
import { CASES, BARCODE_TYPES, eanValide } from "@/lib/articles";

// Champs texte de la fiche article enregistrés dans products.profile.
const TEXTES = [
  "libelle2", "nature", "division", "commentaire", "rayon", "famille", "sousFamille", "saison", "marque", "collection", "taille", "couleur", "variantes",
  "supprimeLe", "etiquette", "fournisseur", "remplacement", "substitution", "motsCles", "unite", "categorieTarif",
  "familleComptable", "coefBase", "arrondi", "margeSur", "dureeDlc", "poids", "contenance", "conditionnement", "origine", "garantie", "garantieTexte", "refFournisseur",
] as const;
const NOMBRES = ["coef", "margeMin", "remiseMax", "qteRef", "seuilAlerte", "seuilMaxi"] as const;

export async function saveProduct(form: FormData) {
  const { user, tenant } = await requireManager();
  const id = String(form.get("id") ?? "");
  const categoryId = String(form.get("categoryId") ?? "") || null;
  if (categoryId) {
    const cat = await db.query.categories.findFirst({
      where: and(eq(schema.categories.id, categoryId), eq(schema.categories.tenantId, tenant.id)),
    });
    if (!cat) throw new Error("Catégorie inconnue");
  }
  const stockRaw = String(form.get("stock") ?? "").trim();
  const type = String(form.get("type") ?? "produit");
  const txt = (k: string) => String(form.get(k) ?? "").trim();
  const before = id
    ? await db.query.products.findFirst({ where: and(eq(schema.products.id, id), eq(schema.products.tenantId, tenant.id)) })
    : undefined;
  if (id && !before) throw new Error("Article introuvable");

  // Fiche détaillée : on garde les valeurs calculées (dernier prix d'achat, PMP) déjà connues.
  const profile: Record<string, string | boolean | number | null> = {};
  for (const k of ["dernierAchatCents", "pmpCents", "dernierRevientCents", "revientDate", "revientRef", "revientDetail", "allergenes14"]) if (before?.profile[k] != null) profile[k] = before.profile[k];
  { const g = nettoyerGroupes(txt("groupesOptions")); if (g.length) profile.groupesOptions = JSON.stringify(g); }
  for (const k of TEXTES) { const v = txt(k).slice(0, k === "commentaire" ? 1000 : 200); if (v) profile[k] = v; }
  for (const k of NOMBRES) { const v = txt(k).replace(",", "."); if (v !== "" && Number.isFinite(Number(v))) profile[k] = Number(v); }
  { const maxi = Number(profile.seuilMaxi ?? 0); const bas = Number(profile.seuilAlerte ?? socNum(tenant.settings, "stock", "seuilAlerte"));
    if (maxi < 0 || (maxi > 0 && maxi <= bas)) throw new Error("Le seuil maxi doit être supérieur au seuil bas."); }
  if (form.has("allergenes_visible")) {
    const cochés = ALLERGENES.map(([c]) => c).filter((c) => form.get(`all_${c}`) === "on");
    if (cochés.length) profile.allergenes14 = cochés.join(","); else delete profile.allergenes14;
  }
  for (const c of CASES) if (c.key !== "tenuStock") profile[c.key] = form.get(c.key) === "on";
  for (const k of ["suspendu", "ferme", "invisibleWeb", "recalcAuto"]) profile[k] = form.get(k) === "on";
  if (txt("revient")) profile.revientCents = parseEuros(txt("revient"));
  if (txt("eco")) { const e = parseEuros(txt("eco")); if (e > 0) profile.ecoCents = e; }
  const codeBarre = txt("codeBarre").replace(/\s/g, "").slice(0, 40);
  const typeCB = BARCODE_TYPES.includes(txt("typeCodeBarre")) ? txt("typeCodeBarre") : "EAN 13";
  if (codeBarre) {
    if (!eanValide(codeBarre, typeCB)) throw new Error(`Code à barres incorrect pour le type ${typeCB}`);
    const dup = (await codesUtilises(tenant.id, id ? [id] : [])).get(codeBarre);
    if (dup) throw new Error(`Ce code à barres est déjà utilisé par « ${dup} »`);
    profile.codeBarre = codeBarre;
    profile.typeCodeBarre = typeCB;
  }
  // Référencement (GYL 10 déc.) : plusieurs fournisseurs, chacun avec sa référence, son prix d'achat et ses codes-barres.
  if (form.get("rf_present") === "1") {
    const col = (k: string) => form.getAll(k).map((v) => String(v ?? "").trim());
    const fs = col("rf_f"), rs = col("rf_ref"), pas = col("rf_pa"), cs = col("rf_codes"), cds = col("rf_cond");
    const refs: Reference[] = [];
    fs.forEach((f, i) => {
      if (!f) return;
      if (refs.some((r) => r.fournisseur.toLowerCase() === f.toLowerCase())) throw new Error(`Le fournisseur « ${f} » est référencé deux fois`);
      const cond = Number((cds[i] ?? "").replace(",", "."));
      refs.push({ fournisseur: f.slice(0, 80), ref: (rs[i] ?? "").slice(0, 40), paCents: pas[i] ? parseEuros(pas[i]) : null, codes: decouperCodes(cs[i] ?? "").map((c) => c.slice(0, 40)), condit: Number.isFinite(cond) && cond > 0 ? cond : null });
    });
    const libres = decouperCodes(txt("autresLibres")).map((c) => c.slice(0, 40));
    const vus = new Map<string, string>();
    if (codeBarre) vus.set(codeBarre, "le code-barres principal");
    for (const [c, ou] of [...libres.map((c) => [c, "les autres codes"] as const), ...refs.flatMap((r) => r.codes.map((c) => [c, r.fournisseur] as const))]) {
      if (vus.has(c) && vus.get(c) !== ou) throw new Error(`Le code ${c} est saisi deux fois (${vus.get(c)} et ${ou})`);
      vus.set(c, ou);
    }
    const autres = [...vus.keys()].filter((c) => c !== codeBarre);
    if (autres.length) {
      const pris = await codesUtilises(tenant.id, id ? [id] : []);
      for (const c of autres) if (pris.get(c)) throw new Error(`Le code ${c} est déjà utilisé par « ${pris.get(c)} »`);
    }
    for (const [k, v] of Object.entries(profilReferences(refs, libres))) if (v) profile[k] = v;
  } else if (before) {
    for (const k of ["tarifsAchat", "codesFournisseurs", "autresCodes"]) if (before.profile[k] != null) profile[k] = before.profile[k];
  }

  // Les champs du métier repris par la fiche restent aussi dans les attributs (listes, recherche en caisse).
  const attributes = readCustomFields(tenant.settings.productFields, form);
  const keys = new Set(tenant.settings.productFields.map((f) => f.key));
  if (keys.has("marque")) attributes.marque = profile.marque ?? undefined;
  if (keys.has("taille")) attributes.taille = profile.taille ?? undefined;
  if (keys.has("couleur")) attributes.couleur = profile.couleur ?? undefined;
  if (keys.has("code_barre")) attributes.code_barre = profile.codeBarre ?? undefined;
  if (keys.has("duree") && txt("duree")) attributes.duree = Number(txt("duree")) || undefined;
  for (const k of Object.keys(attributes)) if (attributes[k] === undefined) delete attributes[k];

  const tenu = form.has("tenuStock") ? form.get("tenuStock") === "on" : stockRaw !== "";
  // Déclinaisons : grille et valeurs choisies pour chaque dimension utilisée.
  const dims = dimensionsFor(tenant.settings, tenant.metier);
  const grilles = grillesFor(tenant.settings, tenant.metier);
  const axes: Axe[] = [];
  if (dims.actif && !before?.parentId && (form.get("avecDim") === "1" || !form.has("avecDim"))) {
    for (let i = 1; i <= dims.nb; i++) {
      const g = grilles.find((x) => x.code === txt(`dim_grille_${i}`));
      if (!g) continue;
      const vals = form.getAll(`dim_val_${i}`).map(String).filter((v) => g.values.includes(v));
      if (vals.length) axes.push({ dim: i, grille: g.code, values: g.values.filter((v) => vals.includes(v)) });
    }
  }
  if (axes.length) profile.declinaisons = JSON.stringify(axes);
  // Combinaisons décochées dans la grille : elles ne sont pas créées (ou sont désactivées).
  let exclus: string[] = [];
  if (axes.length) {
    const all = new Set(combinaisons(axes).map((c) => c.join("|")));
    try { exclus = (JSON.parse(String(form.get("combos_exclus") ?? "[]")) as unknown[]).map(String).filter((k) => all.has(k)); } catch { exclus = []; }
    profile.combosExclus = JSON.stringify(exclus);
  }
  // Masque de dimensions : verrouillé dès que des déclinaisons existent.
  const lockedMasque = before && (await hasChildren(before.id)) ? String(before.profile.masque ?? "") : null;
  const masque = lockedMasque ?? (form.get("avecDim") === "1" ? txt("masque") : "");
  if (masque && masquesFor(tenant.settings, tenant.metier).some((m) => m.code === masque)) profile.masque = masque;
  else if (before && lireAxes(before.profile).length && !dims.actif) profile.declinaisons = String(before.profile.declinaisons);
  if (tenu) profile.tenuStock = true;
  const decline = axes.length > 0 || (await hasChildren(id));
  const tauxArticle = tenant.settings.vatRates.includes(Number(form.get("vatRate"))) ? Number(form.get("vatRate")) : tvaDossier(tenant.settings);
  // Taux différent de la TVA du dossier : l'article le garde quand le dossier change.
  if (tauxArticle !== tvaDossier(tenant.settings)) profile.tvaPropre = true; else delete profile.tvaPropre;
  const values = {
    name: txt("name").slice(0, 120) || "Sans nom",
    sku: txt("sku") || null,
    type: tenant.settings.productTypes.includes(type as never) ? type : tenant.settings.productTypes[0],
    categoryId,
    priceCents: parseEuros(String(form.get("price") ?? "")),
    costCents: txt("cost") ? parseEuros(txt("cost")) : null,
    vatRate: tauxArticle,
    // Une référence déclinée n'a pas de stock propre : il est suivi par déclinaison.
    stock: tenant.settings.modules.stock && tenu && !decline ? (stockRaw !== "" ? Number(stockRaw.replace(",", ".")) || 0 : before?.stock ?? 0) : null,
    active: form.get("active") === "on",
    attributes,
    profile,
  };
  const S = tenant.settings;
  const cc = confArticle(S);
  if (cc.auto) {
    // Mode automatique : un nouvel article reçoit le code suivant ; un code existant n'est jamais changé.
    values.sku = before ? before.sku ?? (await prochainsCodesArticles(tenant.id, S))[0] : (await prochainsCodesArticles(tenant.id, S))[0];
  } else if (!values.sku) throw new Error("Le code article est obligatoire : un article ne peut pas être créé sans code");
  if (socBool(S, "articles", "prixAchatObligatoire") && values.costCents === null) throw new Error("Le prix d'achat est obligatoire");
  // Le stock passe par un mouvement « ajustement » pour garder l'historique.
  const { stock, ...rest } = values;
  let productId = id;
  let previous: number | null = null;
  if (id && before) {
    previous = before.stock;
    if (values.sku && values.sku !== before.sku) await checkSku(tenant.id, values.sku, id);
    const upd = { ...rest, updatedAt: new Date(), updatedBy: user.name };
    await amorcerPrix(tenant.id, [id]);
    await db.update(schema.products).set(stock === null ? { ...upd, stock: null } : upd).where(eq(schema.products.id, id));
  } else {
    if (values.sku) await checkSku(tenant.id, values.sku, null);
    const [created] = await db.insert(schema.products).values({ ...rest, tenantId: tenant.id, createdBy: user.name }).returning();
    productId = created.id;
  }
  await enregistrerPrix(tenant.id, [productId!], "fiche", "Fiche article");
  // Fiche technique (métiers de la bouche) : enregistrée avec l'article ; le coût de revient par unité alimente le prix de revient de la fiche.
  if (tenant.settings.modules.recettes && form.has("recetteJson")) {
    let d: FicheDonnees | null = null;
    try { d = JSON.parse(String(form.get("recetteJson") ?? "")) as FicheDonnees; } catch { d = null; }
    if (d && Array.isArray(d.lignes)) {
      const cout = await enregistrerFiche(tenant.id, productId!, {
        rendement: Number(d.rendement) || 1, uniteRendement: String(d.uniteRendement ?? "portion"), pertePct: Number(d.pertePct) || 0, minutes: Number(d.minutes) || 0,
        tauxHoraireCents: Number(d.tauxHoraireCents) || 0, fraisCents: Number(d.fraisCents) || 0, margeCiblePct: d.margeCiblePct == null ? null : Number(d.margeCiblePct),
        lignes: d.lignes.map((l) => ({ ingredientId: String(l.ingredientId ?? ""), qte: Number(l.qte) || 0, unite: String(l.unite ?? "") })),
      });
      if (cout !== null) await db.execute(sql`update products set profile = coalesce(profile, '{}'::jsonb) || ${JSON.stringify({ revientCents: cout })}::jsonb where id = ${productId!} and tenant_id = ${tenant.id}`);
    }
  }
  if (stock !== null && stock !== previous) {
    await addMovement({ tenantId: tenant.id, userId: user.id, productId, type: "ajustement", quantity: stock, note: "Saisie dans la fiche article" });
  }

  // Déclinaisons : recopie des données communes, saisie du tableau, puis création des combinaisons manquantes.
  const parent = await db.query.products.findFirst({ where: eq(schema.products.id, productId) });
  let gen = { created: 0, total: 0 };
  if (parent && !parent.parentId) {
    // Le générique transmet ses informations à ses articles dimensionnés, sauf si le gérant a décoché le report.
    if (!before || form.get("propager") === "1" || !(await hasChildren(parent.id)) || form.get("action") === "generer") await propager(parent, user.name);
    await saveVariantRows(form, tenant.id, parent, user.name);
    if (axes.length) gen = await genererDeclinaisons(parent, axes, tenu && tenant.settings.modules.stock, user.name, exclus);
  }
  revalidatePath("/app/articles");
  if (form.get("action") === "generer") redirect(`/app/articles/fiche?id=${productId}&tab=declinaisons&gen=${gen.created}`);
  redirect("/app/articles");
}

async function hasChildren(id: string) {
  if (!id) return false;
  const c = await db.query.products.findFirst({ where: eq(schema.products.parentId, id), columns: { id: true } });
  return !!c;
}

/** Tous les codes-barres du commerce (principal et autres codes), avec le nom de l'article. */
async function codesUtilises(tenantId: string, exceptIds: string[]) {
  const all = await db.query.products.findMany({ where: eq(schema.products.tenantId, tenantId), columns: { id: true, name: true, profile: true } });
  const m = new Map<string, string>();
  for (const x of all) {
    if (exceptIds.includes(x.id)) continue;
    for (const c of codesOf(x.profile)) m.set(c, x.name);
  }
  return m;
}
const codesOf = (p: Record<string, unknown>) =>
  [p.codeBarre, ...String(p.autresCodes ?? "").split(/[\s,;]+/)].map((c) => String(c ?? "").trim()).filter(Boolean);

/** Tableau des déclinaisons de la fiche : codes-barres, autres codes, prix propre, actif. */
async function saveVariantRows(form: FormData, tenantId: string, parent: typeof schema.products.$inferSelect, by: string) {
  const ids = form.getAll("v_id").map(String);
  if (!ids.length) return;
  const kids = await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenantId), eq(schema.products.parentId, parent.id)) });
  const byId = new Map(kids.map((k) => [k.id, k]));
  const taken = await codesUtilises(tenantId, [parent.id, ...kids.map((k) => k.id)]);
  const mine = new Map<string, string>();
  for (const c of codesOf(parent.profile)) mine.set(c, parent.name);
  const actifs = new Set(form.getAll("v_actif").map(String));
  const g = (k: string, i: number) => String(form.getAll(k)[i] ?? "").trim();
  for (let i = 0; i < ids.length; i++) {
    const k = byId.get(ids[i]);
    if (!k) continue;
    const ean = g("v_ean", i).replace(/\s/g, "").slice(0, 40);
    const autres = g("v_autres", i).split(/[\s,;]+/).filter(Boolean).slice(0, 10);
    if (/^\d{13}$/.test(ean) && !eanValide(ean, "EAN 13")) throw new Error(`Code à barres ${ean} incorrect (clé de contrôle) pour « ${k.name} »`);
    for (const c of [ean, ...autres].filter(Boolean)) {
      const who = taken.get(c) ?? mine.get(c);
      if (who) throw new Error(`Le code à barres ${c} est déjà utilisé par « ${who} »`);
      mine.set(c, k.name);
    }
    const prix = g("v_prix", i);
    const pa = g("v_pa", i);
    const profile = { ...k.profile, codeBarre: ean || null, typeCodeBarre: /^\d{13}$/.test(ean) ? "EAN 13" : ean ? "Code interne" : null, autresCodes: autres.join(" ") || null, prixPropre: prix !== "", paPropre: pa !== "" };
    await amorcerPrix(tenantId, [k.id]);
    await db
      .update(schema.products)
      .set({ profile, priceCents: prix !== "" ? parseEuros(prix) : parent.priceCents, costCents: pa !== "" ? parseEuros(pa) : parent.costCents, active: parent.active && actifs.has(k.id), updatedAt: new Date(), updatedBy: by })
      .where(eq(schema.products.id, k.id));
    await enregistrerPrix(tenantId, [k.id], "fiche", "Fiche article (déclinaison)");
  }
}

async function checkSku(tenantId: string, sku: string, exceptId: string | null) {
  const dup = await db.query.products.findFirst({
    where: and(eq(schema.products.tenantId, tenantId), eq(schema.products.sku, sku), isNull(schema.products.parentId), exceptId ? ne(schema.products.id, exceptId) : undefined),
  });
  if (dup) throw new Error(`Le code article ${sku} est déjà utilisé par « ${dup.name} »`);
}

/** Pour la fiche : renvoie le message d'erreur (code en double…) au lieu d'une page d'erreur. */
export async function saveProductForm(form: FormData): Promise<{ error: string } | void> {
  try {
    await saveProduct(form);
  } catch (e) {
    unstable_rethrow(e);
    return { error: e instanceof Error ? e.message : "Enregistrement impossible" };
  }
}
