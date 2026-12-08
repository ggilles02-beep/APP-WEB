import Link from "next/link";
import { requireRight } from "@/lib/auth";
import { PERIODES, modelesPour } from "@/lib/analyses-modeles";

/** Analyses des ventes négoce : modèles du domaine « Vente négoce » du module Statistics. */
export default async function AnalysesNegoce() {
  const { tenant, d } = await requireRight("gestion");
  const modeles = modelesPour(tenant.metier, tenant.settings.modules).filter((m) => m.domaine === "Vente négoce");
  const stats = d.module("statistiques") !== "aucun";
  return (
    <>
      <h1>Analyses des ventes négoce</h1>
      <p className="muted" style={{ marginTop: "-.5rem" }}>Calculées sur les factures négoce (date de facture), en hors taxes, avec la marge au prix d&apos;achat actuel. Chaque analyse se règle (période, regroupements, filtres) et peut être enregistrée dans « Mes modèles » du module Statistics.</p>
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
