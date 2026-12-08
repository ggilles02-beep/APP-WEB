import Link from "next/link";
import { requireRight } from "@/lib/auth";
import { PERIODES, modelesPour } from "@/lib/analyses-modeles";

/** Analyses des achats : modèles du domaine « Achats » du module Statistics, plus les vues du stock utiles aux achats. */
export default async function AnalysesAchats() {
  const { tenant, d } = await requireRight("gestion");
  const modeles = modelesPour(tenant.metier, tenant.settings.modules).filter((m) => m.domaine === "Achats" || m.id === "stock-ruptures");
  const stats = d.module("statistiques") !== "aucun";
  return (
    <>
      <h1>Analyses des achats</h1>
      <p className="muted" style={{ marginTop: "-.5rem" }}>Calculées sur les réceptions fournisseurs (ce qui est réellement entré en stock). Chaque analyse se règle (période, regroupements, filtres) et peut être enregistrée dans « Mes modèles » du module Statistics.</p>
      {!stats && <p className="error">Ton profil n&apos;a pas accès au module Statistics : demande au gérant d&apos;ouvrir ce droit.</p>}
      <table className="list an-liste">
        <thead><tr><th>Analyse</th><th>Description</th><th>Période</th></tr></thead>
        <tbody>
          {modeles.map((m) => (
            <tr key={m.id}>
              <td>{stats ? <Link href={`/app/statistiques/analyse?modele=${m.id}`}>{m.nom}</Link> : m.nom}</td>
              <td className="muted">{m.description}</td>
              <td>{PERIODES[m.periode]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
