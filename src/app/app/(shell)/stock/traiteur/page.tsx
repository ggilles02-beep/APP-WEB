import Link from "next/link";
import { redirect } from "next/navigation";
import { and, asc, eq, gte, lte, ne } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { todayParis } from "@/lib/encaissements";
import { creerEvenement } from "./actions";
import { LIB_STATUT } from "@/lib/traiteur";

const eur = (c: number) => (c / 100).toFixed(2).replace(".", ",") + " €";

/** Traiteur : événements avec devis, bon de production et liste de courses. Par défaut, les événements à partir d'aujourd'hui. */
export default async function Traiteur({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant, ecrire } = await requireRight("gestion");
  if (!tenant.settings.modules.recettes) redirect("/app/stock");
  const sp = await searchParams;
  const auj = todayParis();
  const du = sp.du === undefined ? auj : sp.du, au = sp.au ?? "";
  const E = schema.evenementsTraiteur;
  const conds = [eq(E.tenantId, tenant.id)];
  if (sp.statut && sp.statut !== "tous") conds.push(eq(E.statut, sp.statut)); else conds.push(ne(E.statut, "annule"));
  if (du) conds.push(gte(E.dateEvenement, du)); if (au) conds.push(lte(E.dateEvenement, au));
  const [evts, clients] = await Promise.all([
    db.select().from(E).where(and(...conds)).orderBy(asc(E.dateEvenement)).limit(300),
    db.select({ id: schema.customers.id, name: schema.customers.name }).from(schema.customers).where(and(eq(schema.customers.tenantId, tenant.id), eq(schema.customers.type, "client"))).orderBy(asc(schema.customers.name)).limit(500),
  ]);
  const nomClient = new Map(clients.map((c) => [c.id, c.name]));
  const tot = new Map<string, number>();
  for (const l of await db.select().from(schema.evenementLignes).where(eq(schema.evenementLignes.tenantId, tenant.id))) tot.set(l.evenementId, (tot.get(l.evenementId) ?? 0) + Math.round(l.qte * l.prixCents));
  return (
    <>
      <h1>Traiteur : événements</h1>
      {sp.err && <p className="error">Donne un nom à l&apos;événement.</p>}
      {ecrire && (
        <form action={creerEvenement} className="card trt-form">
          <input name="nom" placeholder="Nom de l'événement" aria-label="Nom" maxLength={120} required />
          <select name="clientId" aria-label="Client"><option value="">— Client —</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          <input type="date" name="date" defaultValue={auj} aria-label="Date" />
          <input name="convives" inputMode="numeric" placeholder="Convives" aria-label="Convives" className="court" />
          <button className="btn btn-primary">Créer l&apos;événement</button>
        </form>
      )}
      <form data-filtres className="card row filtres" method="get">
        <select name="statut" defaultValue={sp.statut ?? ""} aria-label="Statut"><option value="">Hors annulés</option><option value="devis">Devis</option><option value="confirme">Confirmés</option><option value="realise">Réalisés</option><option value="annule">Annulés</option><option value="tous">Tous</option></select>
        <input type="date" name="du" defaultValue={du} aria-label="Du" /><input type="date" name="au" defaultValue={au} aria-label="Au" />
        <button className="btn btn-sm">Afficher</button>
      </form>
      <div className="card" style={{ padding: 0 }}>
        <table className="t">
          <thead><tr><th>N°</th><th>Date</th><th>Événement</th><th>Client</th><th>Convives</th><th>Statut</th><th>Total TTC</th></tr></thead>
          <tbody>
            {evts.map((e) => (
              <tr key={e.id}>
                <td><Link href={`/app/stock/traiteur/fiche?id=${e.id}`}>{e.number}</Link></td><td>{e.dateEvenement.split("-").reverse().join("/")}</td><td>{e.nom}</td><td>{e.clientId ? nomClient.get(e.clientId) ?? "" : ""}</td><td>{e.convives || ""}</td><td>{LIB_STATUT[e.statut]}</td><td>{eur(tot.get(e.id) ?? 0)}</td>
              </tr>
            ))}
            {!evts.length && <tr><td colSpan={7} className="muted">Aucun événement.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
