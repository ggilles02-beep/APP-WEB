import { FUSEAU } from "@/lib/fuseau";
import { famillesComptables } from "@/lib/familles-comptables";
import { tvaDossier } from "@/lib/tva";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { and, asc, eq, gte, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { PRODUCT_TYPES, formatVat } from "@/lib/metiers";
import { knownSuppliers } from "@/lib/achats";
import { dimensionsFor, grillesFor, masquesFor, listesArticlesFor, soc, socBool, sousFamillesChoix } from "@/lib/societe";
import { prochainEan } from "@/lib/declinaisons";
import { prochainsCodesArticles } from "@/lib/codes";
import { enVente } from "@/lib/articles";
import { partagesDe } from "@/lib/groupes-options";
import { saveProductForm } from "../actions";
import { ArticleForm, type ArticleData, type RecetteProps } from "./ArticleForm";
import { chargerRecettes, ficheDeProduit, ingredientsPossibles, lireAllergenes } from "@/lib/recettes";

// Champs personnalisés déjà repris par la fiche (dimensions, marque, code-barres, durée).
const REPRIS = new Set(["marque", "taille", "couleur", "code_barre", "duree"]);

export default async function FicheArticle({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant } = await requireManager();
  const sp = await searchParams;
  const id = sp.id && /^[0-9a-f-]{36}$/i.test(sp.id) ? sp.id : undefined;
  const p = id ? await db.query.products.findFirst({ where: and(eq(schema.products.id, id), eq(schema.products.tenantId, tenant.id)) }) : undefined;
  if (id && !p) notFound();
  // Une déclinaison s'ouvre dans la fiche de sa référence, onglet Déclinaisons.
  if (p?.parentId) redirect(`/app/articles/fiche?id=${p.parentId}&tab=declinaisons`);
  const s = tenant.settings;
  const fmt = (d: Date) => d.toLocaleString("fr-FR", { timeZone: FUSEAU, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

  const [cats, all, suppliers] = await Promise.all([
    db.query.categories.findMany({ where: eq(schema.categories.tenantId, tenant.id), orderBy: asc(schema.categories.position) }),
    db.query.products.findMany({ where: eq(schema.products.tenantId, tenant.id), columns: { id: true, name: true, sku: true, profile: true, parentId: true, variant: true, stock: true, active: true, priceCents: true, costCents: true }, orderBy: asc(schema.products.name) }),
    knownSuppliers(tenant.id),
  ]);
  const fourn = new Set(suppliers);
  for (const x of all) if (typeof x.profile.fournisseur === "string" && x.profile.fournisseur) fourn.add(x.profile.fournisseur);

  let stats = null;
  if (p) {
    const since = new Date(Date.now() - 365 * 86400000);
    const [r] = await db
      .select({
        qty: sql<number>`coalesce(sum(${schema.saleLines.quantity}), 0)::float`,
        total: sql<number>`coalesce(sum(${schema.saleLines.totalCents}), 0)::int`,
        tickets: sql<number>`count(distinct ${schema.sales.id})::int`,
        last: sql<Date | null>`max(${schema.sales.createdAt})`,
      })
      .from(schema.saleLines)
      .innerJoin(schema.sales, eq(schema.sales.id, schema.saleLines.saleId))
      .where(and(eq(schema.saleLines.productId, p.id), eq(schema.sales.tenantId, tenant.id), gte(schema.sales.createdAt, since)));
    stats = { qty: Math.round((r?.qty ?? 0) * 1000) / 1000, totalCents: r?.total ?? 0, tickets: r?.tickets ?? 0, last: r?.last ? fmt(new Date(r.last)) : "" };
  }

  const a: ArticleData | null = p
    ? {
        id: p.id,
        sku: p.sku ?? "",
        name: p.name,
        type: p.type,
        categoryId: p.categoryId ?? "",
        priceCents: p.priceCents,
        costCents: p.costCents,
        vatRate: p.vatRate,
        stock: p.stock,
        active: p.active,
        profile: p.profile,
        attributes: p.attributes,
        createdAt: fmt(p.createdAt),
        createdBy: p.createdBy ?? "",
        updatedAt: p.updatedAt ? fmt(p.updatedAt) : "",
        updatedBy: p.updatedBy ?? "",
      }
    : null;
  // Déclinaisons dans l'ordre des grilles (taille, puis couleur…).
  const kids = p ? all.filter((x) => x.parentId === p.id) : [];
  const order = (k: (typeof all)[number]) => {
    const axes = (() => { try { return JSON.parse(String(p?.profile.declinaisons ?? "[]")) as { values: string[] }[]; } catch { return []; } })();
    return (k.variant?.values ?? []).reduce((acc, v, i) => acc * 1000 + Math.max(0, axes[i]?.values.indexOf(v) ?? 999), 0);
  };
  kids.sort((x, y) => (x.active === y.active ? order(x) - order(y) : x.active ? -1 : 1));
  const inSale = p ? p.active && enVente(p.profile) : true;

  let recette: RecetteProps | undefined;
  if (s.modules.recettes) {
    const [ing, fiche] = await Promise.all([ingredientsPossibles(tenant.id, p?.id), p ? ficheDeProduit(tenant.id, p.id) : Promise.resolve(null)]);
    const an = p ? (await chargerRecettes(tenant.id)).analyser(p.id) : null;
    recette = {
      ingredients: ing, fiche, allergenesPropres: lireAllergenes(p?.profile as Record<string, unknown> | undefined), allergenesDerives: an?.allergenes ?? [],
      ecartPct: an?.ecartPct ?? null, margeDefaut: 70,
    };
  }
  return (
    <div className="cf-page">
      <div className="row">
        <h1>{p ? p.name : "Nouvel article"}{p?.sku && <small className="muted cf-h-code"> {p.sku}</small>}</h1>
        {p && typeof p.profile.nature === "string" && p.profile.nature && <span className="badge">{p.profile.nature}</span>}
        {p && !inSale && <span className="badge" style={{ background: "#fee2e2", color: "#991b1b" }}>Hors vente</span>}
        <span className="spacer" />
        {p && !kids.length && <Link className="btn" href={`/app/stock/article?id=${p.id}`}>Stock et mouvements</Link>}
        {sp.gen && <span className="badge" style={{ background: "#d1fae5", color: "#047857" }}>{sp.gen === "0" ? "Articles dimensionnés à jour" : `${sp.gen} article(s) dimensionné(s) créé(s)`}</span>}
        <Link className="btn hors-fenetre" href="/app/articles">← Articles</Link>
      </div>
      <ArticleForm
        recette={recette}
        a={a}
        metier={tenant.metier}
        partagesNoms={partagesDe(s).map((g) => g.nom)}
        listes={listesArticlesFor(s)}
        sousFamilles={sousFamillesChoix(s)}
        famillesCompta={(await famillesComptables(tenant.id, true)).map((f) => ({ code: f.code, label: f.label }))}
        categories={cats.map((c) => ({ id: c.id, name: c.name + (c.active ? "" : " (désactivée)") }))}
        productTypes={s.productTypes.map((t) => ({ key: t, label: PRODUCT_TYPES[t] }))}
        vatRates={s.vatRates.map((r) => ({ rate: r, label: formatVat(r) }))}
        defaultVat={tvaDossier(s)}
        suppliers={[...fourn].sort()}
        others={all.filter((x) => x.id !== p?.id && x.parentId !== p?.id).map((x) => ({ id: x.id, label: (x.sku ? `${x.sku} · ` : "") + x.name }))}
        customFields={s.productFields.filter((f) => !REPRIS.has(f.key))}
        stockModule={s.modules.stock}
        autoCode={socBool(s, "articles", "codeAuto")}
        nextCode={socBool(s, "articles", "codeAuto") ? (await prochainsCodesArticles(tenant.id, s))[0] : ""}
        refRequired={socBool(s, "articles", "referenceObligatoire")}
        costRequired={socBool(s, "articles", "prixAchatObligatoire")}
        nextEan={await prochainEan(tenant.id)}
        dims={dimensionsFor(s, tenant.metier)}
        grilles={grillesFor(s, tenant.metier)}
        masques={masquesFor(s, tenant.metier)}
        initialTab={sp.tab}
        variants={kids.map((k) => ({
          id: k.id,
          values: k.variant?.values ?? [],
          sku: k.sku ?? "",
          ean: typeof k.profile.codeBarre === "string" ? k.profile.codeBarre : "",
          autres: typeof k.profile.autresCodes === "string" ? k.profile.autresCodes : "",
          prix: k.profile.prixPropre === true ? (k.priceCents / 100).toFixed(2).replace(".", ",") : "",
          pa: k.profile.paPropre === true && k.costCents != null ? (k.costCents / 100).toFixed(2).replace(".", ",") : "",
          pr: typeof k.profile.revientCents === "number" ? (k.profile.revientCents / 100).toFixed(2).replace(".", ",") : k.costCents != null ? (k.costCents / 100).toFixed(2).replace(".", ",") : "",
          stock: k.stock,
          active: k.active,
        }))}
        stats={stats}
        action={saveProductForm}
      />
    </div>
  );
}
