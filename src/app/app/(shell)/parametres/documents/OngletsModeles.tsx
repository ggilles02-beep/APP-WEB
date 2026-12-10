import Link from "next/link";

/** Paramètres › Modèles d'édition : documents et étiquettes au même endroit (GYL 10 déc.). */
export function OngletsModeles({ actif }: { actif: "documents" | "etiquettes" }) {
  return (
    <div className="chips" style={{ marginBottom: ".4rem" }}>
      <Link className={`chip${actif === "documents" ? " on" : ""}`} href="/app/parametres/documents">Documents</Link>
      <Link className={`chip${actif === "etiquettes" ? " on" : ""}`} href="/app/parametres/documents/etiquettes">Étiquettes</Link>
    </div>
  );
}
