import { FUSEAU } from "@/lib/fuseau";
import Link from "next/link";
import { and, desc, eq, gt, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { caissesFor } from "@/lib/metiers";
import { openDays } from "@/lib/journees";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import { Rafraichir } from "@/components/Rafraichir";

const h = (d: Date) => d.toLocaleString("fr-FR", { timeZone: FUSEAU, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });

export default async function CaissesConnectees({ searchParams }: { searchParams: Promise<{ tout?: string }> }) {
  const { tenant } = await requireManager();
  const sp = await searchParams;
  const C = schema.caissesConnexions;
  const [rows, jours] = await Promise.all([
    db.select({ r: C, actif: sql<boolean>`${C.lastSeen} > now() - interval '60 seconds'` }).from(C)
      .where(and(eq(C.tenantId, tenant.id), gt(C.lastSeen, sql`now() - interval '${sql.raw(sp.tout ? "30 days" : "1 day")}'`)))
      .orderBy(desc(C.lastSeen)),
    openDays(tenant.id),
  ]);
  const caisses = caissesFor(tenant.settings);
  const label = (code: string) => caisses.find((c) => c.code === code)?.label ?? code;
  const connectees = new Set(rows.filter((x) => x.actif && x.r.type === "caisse").map((x) => x.r.caisseCode));
  const ouvertes = new Set(jours.map((j) => j.caisseCode));

  return (
    <>
      <Rafraichir />
      <h1>Caisses connectées</h1>
      <div className="row filtres" style={{ gap: ".8rem", marginBottom: ".3rem" }}>
        <span><b id="nb-connectees">{connectees.size}</b> / {caisses.filter((c) => !c.unavailable).length} caisse(s) connectée(s)</span>
        {sp.tout ? <Link href="?">Dernières 24 h</Link> : <Link href="?tout=1">30 derniers jours</Link>}
      </div>
      <ZoneAjustee>
        <table className="list caisses-connectees">
          <thead><tr><th>Caisse</th><th>Poste</th><th>État</th><th>Utilisateur</th><th>Appareil</th><th>Connectée depuis</th><th>Dernier signal</th><th>Journée</th></tr></thead>
          <tbody>
            {rows.map(({ r, actif }) => (
              <tr key={r.id} data-etat={actif ? "connectee" : "deconnectee"}>
                <td><Link href={`/app/parametres/caisses/fiche?code=${r.caisseCode}`}>{r.caisseCode} · {label(r.caisseCode)}</Link></td>
                <td>{r.type === "borne" ? "Borne de prix" : "Caisse"}</td>
                <td>{actif ? <span className="badge ok-badge">Connectée</span> : <span className="badge">Déconnectée</span>}</td>
                <td>{r.userName ?? ""}</td>
                <td title={r.appareil ?? ""}>{(r.appareil ?? "").slice(0, 34)}</td>
                <td>{h(r.openedAt).slice(0, 14)}</td>
                <td>{h(r.lastSeen)}</td>
                <td>{r.type === "caisse" ? (ouvertes.has(r.caisseCode) ? "Ouverte" : "Fermée") : ""}</td>
              </tr>
            ))}
            {caisses.filter((c) => !c.unavailable && !rows.some((x) => x.r.caisseCode === c.code)).map((c) => (
              <tr key={c.code} data-etat="jamais">
                <td><Link href={`/app/parametres/caisses/fiche?code=${c.code}`}>{c.code} · {c.label}</Link></td>
                <td>Caisse</td><td><span className="badge">Aucun signal</span></td><td /><td /><td /><td />
                <td>{ouvertes.has(c.code) ? "Ouverte" : "Fermée"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ZoneAjustee>
    </>
  );
}
