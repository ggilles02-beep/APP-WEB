import Link from "next/link";
import { CrumbExtra } from "@/components/CrumbExtra";

/**
 * Écran de saisie unique (GYL, 9 déc. : « une grille prête pour la saisie et une zone de choix de type de document ») :
 * bande compacte de choix du type de pièce ; la pièce choisie s'affiche dessous, grille prête à saisir.
 */
export function TypesPiece({ titre, base, types, actif }: { titre: string; base: string; types: { cle: string; label: string }[]; actif: string }) {
  return (
    <nav className="types-piece" aria-label={titre}>
      <CrumbExtra texte={types.find((t) => t.cle === actif)?.label ?? ""} />
      <b>{titre}</b>
      {types.map((t) => (
        <Link key={t.cle} href={`${base}?type=${t.cle}`} className={t.cle === actif ? "on" : undefined} aria-current={t.cle === actif ? "page" : undefined}>{t.label}</Link>
      ))}
    </nav>
  );
}
