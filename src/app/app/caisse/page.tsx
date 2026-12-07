import { enVente } from "@/lib/articles";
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
      products={prods.filter((p) => enVente(p.profile)).map((p) => ({
        id: p.id,
        name: p.name,
        type: p.type,
        priceCents: p.priceCents,
        categoryId: p.categoryId,
        stock: p.stock,
        sku: p.sku,
        keywords: typeof p.profile.motsCles === "string" ? p.profile.motsCles : undefined,
        barcode: typeof p.profile.codeBarre === "string" ? p.profile.codeBarre : typeof p.attributes.code_barre === "string" ? p.attributes.code_barre : null,
      }))}
      customers={customers.map((c) => ({ id: c.id, name: c.name, phone: c.phone }))}
      staff={staff.map((u) => u.name)}
    />
  );
}
