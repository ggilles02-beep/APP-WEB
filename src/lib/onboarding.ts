import { activiteOf } from "@/lib/metiers";
import bcrypt from "bcryptjs";
import { db, schema } from "@/db";
import { METIERS } from "./metiers";

/** Crée un commerce, son compte gérant et un catalogue d'exemple adapté au métier. */
export async function createTenant(input: {
  shopName: string;
  metier: string;
  activite?: string;
  name: string;
  email: string;
  password: string;
  withDemo: boolean;
}) {
  const profile = METIERS[input.metier];
  if (!profile) throw new Error("Métier inconnu");
  const passwordHash = await bcrypt.hash(input.password, 10);

  return db.transaction(async (tx) => {
    const [tenant] = await tx
      .insert(schema.tenants)
      .values({
        name: input.shopName,
        metier: input.metier,
        settings: (() => {
          const st = { ...structuredClone(profile.settings), ticketHeader: input.shopName };
          const a = activiteOf(input.metier, input.activite);
          if (a) {
            st.activite = a.key;
            st.modules = { ...st.modules, ...a.modules };
            if (a.dimensions !== undefined) st.company = { ...(st.company ?? {}), dimensions: { ...(st.company?.dimensions ?? {}), actif: a.dimensions } };
          }
          return st;
        })(),
      })
      .returning();
    const [user] = await tx
      .insert(schema.users)
      .values({
        tenantId: tenant.id,
        email: input.email.toLowerCase().trim(),
        name: input.name,
        passwordHash,
        role: "gerant",
      })
      .returning();

    if (input.withDemo) {
      let numArt = 0;
      for (const [i, cat] of profile.demo.entries()) {
        const [c] = await tx
          .insert(schema.categories)
          .values({ tenantId: tenant.id, name: cat.category, color: cat.color, position: i })
          .returning();
        await tx.insert(schema.products).values(
          cat.products.map((p) => ({
            tenantId: tenant.id,
            sku: `A${String(++numArt).padStart(4, "0")}`,
            categoryId: c.id,
            name: p.name,
            priceCents: p.price,
            vatRate: p.vat,
            type: p.type ?? "produit",
            attributes: p.attributes ?? {},
            stock: profile.settings.modules.stock && p.type !== "prestation" ? 20 : null,
          })),
        );
      }
    }
    return { tenant, user };
  });
}
