// Aperçu à l'écran d'une pièce avec son modèle de document (choix du modèle, @page, Imprimer, PDF, Fermer).
import Link from "next/link";
import { Suspense } from "react";
import { modeleChoisi, modelesDe, reglagesDocs, taillePage, type DocData, type NatureDoc } from "@/lib/documents";
import { DocRendu } from "./DocRendu";
import { ChoixModele } from "./ChoixModele";
import { ApercuBarre } from "./ApercuBarre";

export function DocImpression({ company, nature, data, logoUrl, modeleId, gerant, retour, exemplaires = 1, format, mailto }: { exemplaires?: number; format?: string; mailto?: string; company: Record<string, unknown> | undefined; nature: NatureDoc; data: DocData; logoUrl: string | null; modeleId?: string; gerant: boolean; retour?: string }) {
  const r = reglagesDocs(company);
  const m = modeleChoisi(r, nature, modeleId);
  return (
    <main className="dr-imprimer">
      <style>{format === "ticket" ? `@page { size: 80mm auto; margin: 0; } .dr-imprimer { max-width: 80mm; }` : `@page { size: ${taillePage(m.config)}; margin: 0; }`}</style>
      <div className="dr-barre no-print">
        <Suspense><ChoixModele modeles={modelesDe(r, nature).map((x) => ({ id: x.id, nom: x.nom + (x.id === (r.defauts[nature] ?? `std-${nature}`) ? " (par défaut)" : "") }))} actuel={m.id} /></Suspense>
        <ApercuBarre cible=".dr-imprimer" fichier={`${nature}-${data.numero}`} retour={retour} />
        {mailto && <a className="btn" href={mailto}>Envoyer par e-mail</a>}
        {gerant && <Link className="btn" href={`/app/parametres/documents?nature=${nature}`}>Personnaliser les modèles</Link>}
      </div>
      <DocRendu c={m.config} d={data} logoUrl={logoUrl} apercu />
      {/* Exemplaires (réglage de la caisse) : visibles seulement à l'impression, un par page. */}
      {Array.from({ length: Math.max(0, Math.min(9, exemplaires) - 1) }, (_, i) => <div key={i} className="dr-copie" aria-hidden><DocRendu c={m.config} d={data} logoUrl={logoUrl} apercu /></div>)}
    </main>
  );
}
