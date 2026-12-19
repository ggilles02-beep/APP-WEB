import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { estFrontOffice } from "@/lib/poste";
import { caissesFor } from "@/lib/metiers";
import { changerEspace, espacesLies, logout } from "@/app/(auth)/actions";
import { lierPoste } from "./actions";

export const metadata = { title: "Rivtek Gestion — Encaissement" };

/** Lien direct du front office : après connexion, ouvre la caisse de cet appareil ; sinon propose de choisir la caisse (mémorisée). */
export default async function LienCaisse({ searchParams }: { searchParams: Promise<{ refus?: string }> }) {
  const { user, tenant, d } = await currentUser("/caisse");
  if (await estFrontOffice(tenant.settings)) redirect("/app/caisse");
  const sp = await searchParams;
  const caisses = caissesFor(tenant.settings).filter((c) => !c.unavailable);
  const peut = d.gerant || d.action("choixCaisse");
  const espaces = await espacesLies(user);
  return (
    <div className="center-page">
      <div className="card auth-card" style={{ maxWidth: 460 }}>
        <h1>Caisse</h1>
        <p className="muted" style={{ margin: ".2rem 0 .6rem" }}>{tenant.name} · {user.name}</p>
        {espaces.length > 0 && (
          <form action={changerEspace} className="field">
            <input type="hidden" name="suite" value="/caisse" />
            <label htmlFor="espace">Espace</label>
            <select id="espace" name="espace" defaultValue={user.id}>
              {espaces.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
            <button className="btn btn-sm" style={{ marginTop: ".3rem" }}>Changer d&apos;espace</button>
          </form>
        )}
        {peut ? (
          <form action={lierPoste}>
            <div className="field">
              <label htmlFor="caisseCode">Caisse de cet appareil</label>
              <select id="caisseCode" name="caisseCode" required defaultValue={caisses[0]?.code}>
                {caisses.map((c) => <option key={c.code} value={c.code}>{c.code} · {c.label}</option>)}
              </select>
            </div>
            <button className="btn btn-primary" style={{ width: "100%", minHeight: 44 }}>Ouvrir la caisse</button>
          </form>
        ) : <p className="error">{sp.refus ? "Ce profil ne peut pas choisir la caisse. " : ""}Demande au gérant de lier cet appareil à une caisse.</p>}
        <form action={logout} style={{ marginTop: ".8rem" }}><button className="btn btn-sm">Se déconnecter</button></form>
      </div>
    </div>
  );
}
