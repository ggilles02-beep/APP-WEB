import Link from "next/link";

/** Logo du logiciel (médaillon marine + euro) et son nom, pour les pages publiques. */
export function MarqueCaisse({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="vit-marque" aria-label="Rivtek Gestion : accueil">
      <span className="vit-logo" aria-hidden>€</span>
      <b>Rivtek Gestion</b>
    </Link>
  );
}
