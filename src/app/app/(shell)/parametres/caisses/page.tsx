import { ZoneAjustee } from "@/components/ZoneAjustee";
import { etablissementsFor } from "@/lib/societe";
import { depotCaisse, depotsDeCaisse } from "@/lib/depots-caisse";
import Link from "next/link";
import { requireManager } from "@/lib/auth";
import { caissesFor } from "@/lib/metiers";
import { euros } from "@/lib/money";
import { createCaisse } from "../actions";

export default async function Caisses() {
  const { tenant } = await requireManager();
  const caisses = caissesFor(tenant.settings);
  return (
    <>
      <div className="row" style={{ marginBottom: "1rem" }}>
        <h1 style={{ margin: 0 }}>Caisses</h1>
        <span className="spacer" />
        <Link href="/app/parametres/caisses/dupliquer" className="btn">Dupliquer un paramétrage</Link>
        <form action={createCaisse}><button className="btn btn-primary">+ Nouvelle caisse</button></form>
      </div>
      <ZoneAjustee>
        <table className="list">
          <thead>
            <tr><th>Code</th><th>Rang</th><th>Intitulé</th><th>Dépôt</th><th className="num">Fonds de caisse</th><th>Écran de vente</th><th>État</th><th /></tr>
          </thead>
          <tbody>
            {caisses.map((c) => (
              <tr key={c.code}>
                <td><b>{c.code}</b></td>
                <td>{c.rank}</td>
                <td>{c.label}</td>
                <td>{etablissementsFor(tenant.settings).depots.filter((d) => depotsDeCaisse(tenant.settings, c).includes(d.code)).map((d) => d.code === depotCaisse(tenant.settings, c) ? <b key={d.code}>{d.name} </b> : <span key={d.code}>{d.name} </span>)}</td>
                <td className="num">{euros(c.fund.amountCents)}</td>
                <td>{c.prefs.ownLayout ? "Disposition propre" : "Disposition commune"}</td>
                <td>{c.unavailable ? <span className="badge" style={{ background: "#fef2f2", color: "#dc2626" }}>Indisponible</span> : <span className="badge" style={{ background: "#ecfdf5", color: "#059669" }}>Disponible</span>}</td>
                <td className="num"><Link href={`/app/parametres/caisses/fiche?code=${c.code}`}>Modifier</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </ZoneAjustee>
    </>
  );
}
