import Link from "next/link";
import { requireRight } from "@/lib/auth";

/** Saisie d'un achat : commande fournisseur ou réception directe (bon de livraison sans commande). */
export default async function SaisieAchat() {
  await requireRight("gestion");
  const choix = [
    { href: "/app/stock/commandes/fiche", titre: "Commande fournisseur", texte: "Préparer et envoyer une commande. Le stock bouge à la réception." },
    { href: "/app/stock/receptions/fiche", titre: "Réception sans commande", texte: "Saisir un bon de livraison reçu : le stock et le prix d'achat moyen sont mis à jour tout de suite." },
    { href: "/app/achats/import", titre: "Import de réceptions", texte: "Créer des réceptions à partir d'un fichier CSV ou Excel (bon de livraison électronique)." },
    { href: "/app/achats/generation#receptions", titre: "Facture fournisseur", texte: "Générer la facture depuis une ou plusieurs réceptions : tu affectes les quantités facturées avant de valider." },
    { href: "/app/achats/generation#reassort", titre: "Commandes depuis le réassort", texte: "Une commande par fournisseur pour les articles sous le seuil d'alerte." },
  ];
  return (
    <>
      <h1>Saisie d&apos;un achat</h1>
      <div className="tiles">
        {choix.map((c) => (
          <Link key={c.href} href={c.href} className="tile" style={{ minHeight: 0 }}>
            <b>{c.titre}</b>
            <span className="muted">{c.texte}</span>
          </Link>
        ))}
      </div>
    </>
  );
}
