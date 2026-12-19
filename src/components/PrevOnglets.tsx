import Link from "next/link";

/** Onglets du paramétrage du Prévisionnel (Paramètres) et de son affichage (Statistics). */
export function PrevOnglets({ zone, actif, qs = "" }: { zone: "parametres" | "statistiques"; actif: string; qs?: string }) {
  const items = zone === "parametres"
    ? [["objectifs", "Objectifs", "/app/parametres/previsionnel"], ["charges", "Charges prévues", "/app/parametres/previsionnel/charges"], ["reelles", "Charges réelles (suivi)", "/app/parametres/previsionnel/charges-reelles"], ["reglages", "Réglages et scénarios", "/app/parametres/previsionnel/reglages"]]
    : [["bord", "Tableau de bord", "/app/statistiques/previsionnel"], ["resultat", "Résultat et point mort", "/app/statistiques/previsionnel/resultat"], ["tresorerie", "Trésorerie", "/app/statistiques/previsionnel/tresorerie"], ["details", "Familles, vendeurs, semaines", "/app/statistiques/previsionnel/details"], ["scenarios", "Scénarios", "/app/statistiques/previsionnel/scenarios"], ["reassort", "Besoins de réassort", "/app/statistiques/previsionnel/reassort"]];
  return (
    <div className="tabs" style={{ marginBottom: "1rem" }}>
      {items.map(([k, l, h]) => <Link key={k} className={`tab${actif === k ? " on" : ""}`} href={`${h}${qs ? `?${qs}` : ""}`}>{l}</Link>)}
      <span className="spacer" />
      <Link className="tab" href={zone === "parametres" ? "/app/statistiques/previsionnel" : "/app/parametres/previsionnel"}>{zone === "parametres" ? "Voir le comparatif (Statistics) →" : "Paramétrer (Paramètres) →"}</Link>
    </div>
  );
}
