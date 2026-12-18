import Link from "next/link";
import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { groupesDoublons, reglesDoublons, type FicheComparee } from "@/lib/doublons";
import { etablissementsFor } from "@/lib/societe";
import { fournisseursDe } from "@/lib/tiers";
import { ZoneAjustee } from "@/components/ZoneAjustee";

type SP = Record<string, string | undefined>;
const TYPES = { clients: "Clients et prospects", fournisseurs: "Fournisseurs", etablissements: "Établissements", commerciaux: "Commerciaux" } as const;

export default async function Doublons({ searchParams }: { searchParams: Promise<SP> }) {
  const { tenant } = await requireManager();
  const sp = await searchParams;
  const type = (sp.type && sp.type in TYPES ? sp.type : "clients") as keyof typeof TYPES;
  const regles = reglesDoublons(tenant.settings);
  // La recherche des doublons existants marche même si l'alerte à l'enregistrement n'est pas activée (critères par défaut).
  const r = { ...regles, actif: true };
  let liste: FicheComparee[] = [];
  if (type === "clients") {
    const T = schema.customers;
    const cs = await db.select({ id: T.id, name: T.name, code: T.code, email: T.email, phone: T.phone, profile: T.profile, status: T.status }).from(T)
      .where(and(eq(T.tenantId, tenant.id), eq(T.type, "client"), sql`${T.anonymizedAt} is null`));
    liste = cs.map((c) => ({ id: c.id, libelle: `${c.name}${c.code ? ` · ${c.code}` : ""}${c.status === "prospect" ? " (prospect)" : ""}`, nom: c.name, email: c.email, tel: c.phone, tel2: c.profile.mobile, siret: c.profile.siret }));
  } else if (type === "fournisseurs") {
    liste = (await fournisseursDe(tenant.id)).map((x) => ({ id: x.code, libelle: `${x.code} · ${x.name}`, nom: x.name, email: x.email, tel: x.phone, tel2: x.profile?.mobile, siret: x.profile?.siret }));
  } else if (type === "etablissements") {
    liste = etablissementsFor(tenant.settings).etablissements.map((x) => ({ id: x.code, libelle: `${x.code} · ${x.name}`, nom: x.name, email: x.profile?.email, tel: x.profile?.phone, tel2: x.profile?.mobile, siret: x.siret }));
  } else {
    const us = await db.query.users.findMany({ where: eq(schema.users.tenantId, tenant.id), columns: { id: true, name: true, email: true } });
    liste = us.map((u) => ({ id: u.id, libelle: u.name, nom: u.name, email: u.email }));
  }
  const groupes = groupesDoublons(liste, type === "commerciaux" ? { ...r, email: false } : r);
  return (
    <>
      <h1>Doublons</h1>
      <div className="onglets-bloc">
      <nav className="tabs">
        {(Object.keys(TYPES) as (keyof typeof TYPES)[]).map((k) => <Link key={k} href={`?type=${k}`} className={`tab ${k === type ? "on" : ""}`}>{TYPES[k]}</Link>)}
      </nav>
      {!regles.actif && <p className="muted">Alerte à l&apos;enregistrement désactivée : <Link href="/app/parametres/societe/clients?onglet=doublons">Paramètres › Société › Gestion des doublons</Link></p>}
      <ZoneAjustee>
        <table className="list doublons">
          <thead><tr><th>Fiches</th><th>Motif</th><th /></tr></thead>
          <tbody>
            {groupes.map((g) => (
              <tr key={g.fiches[0].id}>
                <td>{g.fiches.map((f) => f.libelle).join(" | ")}</td>
                <td>{g.raisons.join(", ")}</td>
                <td>{type === "clients" && <Link className="btn btn-sm" href={`/app/clients/fusion?a=${g.fiches[0].id}&b=${g.fiches[1].id}`}>Fusionner</Link>}</td>
              </tr>
            ))}
            {!groupes.length && <tr><td colSpan={3} className="muted">Aucun doublon.</td></tr>}
          </tbody>
        </table>
      </ZoneAjustee>
      </div>
    </>
  );
}
