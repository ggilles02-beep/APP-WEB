import Link from "next/link";

/** Logo du logiciel (médaillon marine + euro) et son nom, pour les pages publiques. */
export function MarqueCaisse({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="vit-marque" aria-label="Caisse Pro : accueil">
      <span className="vit-logo" aria-hidden>€</span>
      <b>Caisse Pro</b>
    </Link>
  );
}
