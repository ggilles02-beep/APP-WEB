import Link from "next/link";
import { requireRight } from "@/lib/auth";

/** Saisie d'une pièce de vente négoce. */
export default async function SaisieNegoce() {
  await requireRight("gestion");
  const choix = [
    { type: "devis", titre: "Devis", texte: "Proposition de prix au client. Se transforme en commande une fois accepté." },
    { type: "commande", titre: "Commande client", texte: "Commande ferme, à livrer en une ou plusieurs fois." },
    { type: "livraison", titre: "Bon de livraison direct", texte: "Marchandise remise sans commande : le stock sort tout de suite." },
    { type: "facture", titre: "Facture directe", texte: "Vente facturée immédiatement, sans bon de livraison : le stock sort à la facture." },
  ];
  return (
    <>
      <h1>Saisie d&apos;une vente négoce</h1>
      <p className="muted" style={{ marginTop: "-.5rem" }}>Ventes aux professionnels, hors caisse, en prix hors taxes. Le parcours complet : devis → commande → livraison → facture.</p>
      <div className="tiles">
        {choix.map((c) => (
          <Link key={c.type} href={`/app/negoce/fiche?type=${c.type}`} className="tile" style={{ minHeight: 0 }}>
            <b>{c.titre}</b>
            <span className="muted">{c.texte}</span>
          </Link>
        ))}
      </div>
      <p className="muted">Avoirs et acomptes : à venir.</p>
    </>
  );
}
