import Link from "next/link";

/** Logo Rivtek Gestion (ticket marine, R et trait orange, nom) pour les pages publiques. */
export function MarqueCaisse({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="vit-marque" aria-label="Rivtek Gestion : accueil">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo/rivtek-gestion-horizontal.svg" alt="Rivtek Gestion" width={183} height={56} className="vit-logo-img" />
    </Link>
  );
}
