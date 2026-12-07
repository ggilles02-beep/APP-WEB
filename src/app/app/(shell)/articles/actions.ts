"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, ne, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { addMovement } from "@/lib/stock";
import { parseEuros } from "@/lib/money";
import { readCustomFields } from "@/lib/custom-fields";
import { socBool, socNum, socStr } from "@/lib/societe";
import { CASES, BARCODE_TYPES, eanValide } from "@/lib/articles";

// Champs texte de la fiche article enregistrés dans products.profile.
const TEXTES = [
  "libelle2", "nature", "division", "commentaire", "rayon", "famille", "marque", "collection", "taille", "couleur", "variantes",
  "supprimeLe", "etiquette", "fournisseur", "remplacement", "substitution", "motsCles", "unite", "categorieTarif",
  "coefBase", "arrondi", "margeSur", "poids", "contenance", "conditionnement", "origine", "garantie", "refFournisseur",
] as const;
const NOMBRES = ["coef", "margeMin", "remiseMax", "qteRef", "seuilAlerte"] as const;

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
  for (const k of ["dernierAchatCents", "pmpCents"]) if (before?.profile[k] != null) profile[k] = before.profile[k];
  for (const k of TEXTES) { const v = txt(k).slice(0, k === "commentaire" ? 1000 : 200); if (v) profile[k] = v; }
  for (const k of NOMBRES) { const v = txt(k).replace(",", "."); if (v !== "" && Number.isFinite(Number(v))) profile[k] = Number(v); }
  for (const c of CASES) if (c.key !== "tenuStock") profile[c.key] = form.get(c.key) === "on";
  for (const k of ["suspendu", "ferme", "invisibleWeb", "recalcAuto"]) profile[k] = form.get(k) === "on";
  if (txt("revient")) profile.revientCents = parseEuros(txt("revient"));
  const codeBarre = txt("codeBarre").replace(/\s/g, "").slice(0, 40);
  const typeCB = BARCODE_TYPES.includes(txt("typeCodeBarre")) ? txt("typeCodeBarre") : "EAN 13";
  if (codeBarre) {
    if (!eanValide(codeBarre, typeCB)) throw new Error(`Code à barres incorrect pour le type ${typeCB}`);
    const dup = await db.query.products.findFirst({
      where: and(eq(schema.products.tenantId, tenant.id), sql`${schema.products.profile}->>'codeBarre' = ${codeBarre}`, id ? ne(schema.products.id, id) : undefined),
    });
    if (dup) throw new Error(`Ce code à barres est déjà utilisé par « ${dup.name} »`);
    profile.codeBarre = codeBarre;
    profile.typeCodeBarre = typeCB;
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
  const values = {
    name: txt("name").slice(0, 120) || "Sans nom",
    sku: txt("sku") || null,
    type: tenant.settings.productTypes.includes(type as never) ? type : tenant.settings.productTypes[0],
    categoryId,
    priceCents: parseEuros(String(form.get("price") ?? "")),
    costCents: txt("cost") ? parseEuros(txt("cost")) : null,
    vatRate: tenant.settings.vatRates.includes(Number(form.get("vatRate"))) ? Number(form.get("vatRate")) : tenant.settings.vatRates[0],
    stock: tenant.settings.modules.stock && tenu ? (stockRaw !== "" ? Number(stockRaw.replace(",", ".")) || 0 : before?.stock ?? 0) : null,
    active: form.get("active") === "on",
    attributes,
    profile,
  };
  const S = tenant.settings;
  if (!id && !values.sku && socBool(S, "articles", "codeAuto")) {
    // Numérotation automatique (Paramètres société > Articles) : préfixe + compteur.
    const prefix = socStr(S, "articles", "prefixe");
    const width = Math.min(10, Math.max(1, socNum(S, "articles", "longueur") || 5));
    const all = await db.query.products.findMany({ where: eq(schema.products.tenantId, tenant.id), columns: { sku: true } });
    const max = Math.max(0, ...all.map((p) => (p.sku?.startsWith(prefix) ? Number(p.sku.slice(prefix.length)) || 0 : 0)));
    values.sku = prefix + String(max + 1).padStart(width, "0");
  }
  if (socBool(S, "articles", "referenceObligatoire") && !values.sku) throw new Error("La référence de l'article est obligatoire");
  if (socBool(S, "articles", "prixAchatObligatoire") && values.costCents === null) throw new Error("Le prix d'achat est obligatoire");
  // Le stock passe par un mouvement « ajustement » pour garder l'historique.
  const { stock, ...rest } = values;
  let productId = id;
  let previous: number | null = null;
  if (id && before) {
    previous = before.stock;
    if (values.sku && values.sku !== before.sku) await checkSku(tenant.id, values.sku, id);
    const upd = { ...rest, updatedAt: new Date(), updatedBy: user.name };
    await db.update(schema.products).set(stock === null ? { ...upd, stock: null } : upd).where(eq(schema.products.id, id));
  } else {
    if (values.sku) await checkSku(tenant.id, values.sku, null);
    const [created] = await db.insert(schema.products).values({ ...rest, tenantId: tenant.id, createdBy: user.name }).returning();
    productId = created.id;
  }
  if (stock !== null && stock !== previous) {
    await addMovement({ tenantId: tenant.id, userId: user.id, productId, type: "ajustement", quantity: stock, note: "Saisie dans la fiche article" });
  }
  revalidatePath("/app/articles");
  redirect("/app/articles");
}

async function checkSku(tenantId: string, sku: string, exceptId: string | null) {
  const dup = await db.query.products.findFirst({
    where: and(eq(schema.products.tenantId, tenantId), eq(schema.products.sku, sku), exceptId ? ne(schema.products.id, exceptId) : undefined),
  });
  if (dup) throw new Error(`Le code article ${sku} est déjà utilisé par « ${dup.name} »`);
}
