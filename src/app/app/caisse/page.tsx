import { enVente } from "@/lib/articles";
import { lireAxes } from "@/lib/declinaisons";
import { articleRows } from "@/lib/recherche";
import { and, asc, eq, isNull } from "drizzle-orm";
import { maxRemise } from "@/lib/societe";
import { openDays } from "@/lib/journees";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { caissesFor, posLayoutFor } from "@/lib/metiers";
import { currentPoste } from "@/lib/poste";
import Pos from "./Pos";

export default async function CaissePage() {
  const { user, tenant } = await requireUser();
  const s = tenant.settings;
  const [cats, prods, customers, staff] = await Promise.all([
    db.query.categories.findMany({ where: eq(schema.categories.tenantId, tenant.id), orderBy: asc(schema.categories.position) }),
    db.query.products.findMany({
      where: and(eq(schema.products.tenantId, tenant.id), eq(schema.products.active, true)),
      orderBy: asc(schema.products.name),
    }),
    s.modules.clients
      ? db.query.customers.findMany({ where: and(eq(schema.customers.tenantId, tenant.id), isNull(schema.customers.anonymizedAt), eq(schema.customers.closed, false)), orderBy: asc(schema.customers.name) })
      : Promise.resolve([]),
    s.modules.prestataire
      ? db.query.users.findMany({ where: and(eq(schema.users.tenantId, tenant.id), eq(schema.users.active, true)) })
      : Promise.resolve([]),
  ]);

  // Références déclinées : la tuile ouvre le choix taille / couleur… ; une référence sans déclinaison active disparaît.
  const live = prods.filter((p) => enVente(p.profile));
  const liveIds = new Set(live.map((p) => p.id));
  const withKids = new Set(live.filter((p) => p.parentId && liveIds.has(p.parentId)).map((p) => p.parentId!));
  const declined = new Set(prods.filter((p) => p.parentId).map((p) => p.parentId!));
  const byId = new Map(prods.map((p) => [p.id, p]));
  // Déclinaisons dans l'ordre des grilles (XS, S, M… puis les coloris), pas dans l'ordre alphabétique.
  const rank = (p: (typeof prods)[number]) => {
    const axes = lireAxes(byId.get(p.parentId ?? "")?.profile ?? {});
    return (p.variant?.values ?? []).reduce((acc, v, i) => acc * 1000 + Math.max(0, axes[i]?.values.indexOf(v) ?? 999), 0);
  };
  const kept = live.filter((p) => (p.parentId ? liveIds.has(p.parentId) : !declined.has(p.id) || withKids.has(p.id)));
  const sellable = [
    ...kept.filter((p) => !p.parentId),
    ...kept.filter((p) => p.parentId).sort((a, b) => a.parentId!.localeCompare(b.parentId!) || rank(a) - rank(b)),
  ];
  const sellableIds = new Set(sellable.map((p) => p.id));
  const search = await articleRows(tenant.id, s, tenant.metier);
  const caisses = caissesFor(s)
    .filter((c) => !c.unavailable)
    .map((c) => ({ code: c.code, label: c.label, sale: c.sale, prefs: c.prefs, layout: posLayoutFor(tenant.metier, s, c) }));
  const poste = await currentPoste(s);
  const fixed = poste && caisses.some((c) => c.code === poste.caisseCode) ? poste.caisseCode : null;
  const message = s.dailyMessage?.active && s.dailyMessage.text ? s.dailyMessage.text : "";

  return (
    <Pos
      caisses={caisses}
      poste={poste ? { name: poste.name, caisseCode: fixed } : null}
      canChooseCaisse={user.role === "gerant"}
      maxDiscountPct={maxRemise(user.role, s)}
      openCaisses={(await openDays(tenant.id)).map((d) => d.caisseCode)}
      logo={s.posLogo ? { url: `/app/fichier/logo?v=${s.posLogo.version}`, opacity: s.posLogo.opacity, size: s.posLogo.size, position: s.posLogo.position, where: s.posLogo.where } : null}
      message={message}
      shopName={tenant.name}
      metier={tenant.metier}
      cashier={user.name}
      settings={s}
      categories={cats.filter((c) => c.active).map((c) => ({ id: c.id, name: c.name, color: c.color }))}
      products={sellable.map((p) => ({
        id: p.id,
        name: p.name,
        type: p.type,
        priceCents: p.priceCents,
        categoryId: p.categoryId,
        stock: p.stock,
        sku: p.sku,
        keywords: typeof p.profile.motsCles === "string" ? p.profile.motsCles : undefined,
        codes: typeof p.profile.autresCodes === "string" ? p.profile.autresCodes.split(/\s+/).filter(Boolean) : undefined,
        parentId: p.parentId,
        values: p.variant?.values,
        hasVariants: withKids.has(p.id),
        barcode: typeof p.profile.codeBarre === "string" ? p.profile.codeBarre : typeof p.attributes.code_barre === "string" ? p.attributes.code_barre : null,
      }))}
      customers={customers.map((c) => {
        const pr = (c.profile ?? {}) as Record<string, string>;
        return { id: c.id, name: c.name, phone: c.phone, code: c.code, email: c.email, card: c.loyaltyCard, first: pr.firstName, last: pr.lastName, city: pr.city, mobile: pr.mobile };
      })}
      searchRows={search.rows.filter((r) => sellableIds.has(r.id))}
      searchConf={search.conf}
      staff={staff.map((u) => u.name)}
    />
  );
}
