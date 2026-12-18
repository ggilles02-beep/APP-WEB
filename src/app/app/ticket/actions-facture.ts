"use server";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { auxDepuisCode, auxPris, prochainsCodesClients } from "@/lib/codes";

const str = (f: FormData, k: string, n = 120) => String(f.get(k) ?? "").trim().slice(0, n);

/** Complète (ou crée) le client de la facture : son adresse sert à l'en-tête ; le ticket reste inchangé. */
export async function preparerClientFacture(f: FormData) {
  const { user, tenant, d } = await requireUser();
  const saleId = str(f, "sale");
  if (!d.action("factureTicket")) redirect(`/app/ticket/${saleId}?refus=facture`);
  const nom = str(f, "nom"), adresse1 = str(f, "adresse1"), zip = str(f, "zip", 10), city = str(f, "city", 60);
  const ap = str(f, "apercu", 1) ? "&apercu=1" : "";
  const retour = `/app/ticket/${saleId}/facture`;
  if (!nom || !adresse1 || !zip || !city) redirect(`${retour}?client=${str(f, "client", 40)}${ap}&err=${encodeURIComponent("Nom, adresse, code postal et ville sont obligatoires.")}`);
  const profil = { address1: adresse1, address2: str(f, "adresse2"), zip, city, country: str(f, "country", 60), nif: str(f, "tva", 30), siret: str(f, "siret", 20) };
  const id = str(f, "client", 40);
  let c = /^[0-9a-f-]{36}$/i.test(id) ? await db.query.customers.findFirst({ where: and(eq(schema.customers.id, id), eq(schema.customers.tenantId, tenant.id)) }) : undefined;
  if (c) {
    await db.update(schema.customers).set({ name: nom, profile: { ...c.profile, ...profil }, updatedBy: user.name, updatedAt: new Date() }).where(eq(schema.customers.id, c.id));
    await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "facture", message: `Coordonnées du client « ${nom} » complétées pour une facture A4` });
  } else {
    const [code] = await prochainsCodesClients(tenant.id, tenant.settings);
    let aux = auxDepuisCode(tenant.settings, "client", code);
    for (let i = 2; aux && await auxPris(tenant.id, "client", aux); i++) aux = (auxDepuisCode(tenant.settings, "client", code) + i).slice(0, 15);
    [c] = await db.insert(schema.customers).values({ tenantId: tenant.id, code, name: nom, kind: profil.nif || profil.siret ? "entreprise" : "particulier", profile: aux ? { ...profil, codeAux: aux } : profil, createdBy: user.name }).returning();
    await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "facture", message: `Client « ${nom} » créé depuis une facture A4` });
  }
  redirect(`${retour}?client=${c.id}${ap}`);
}
