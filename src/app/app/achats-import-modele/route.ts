import { requireRight } from "@/lib/auth";

/** Modèle de fichier pour l'import de réceptions. */
export async function GET() {
  await requireRight("gestion");
  const lignes = [
    "code;dimension;quantite;prix_achat_ht;fournisseur;bon_livraison",
    "3760000000017;;12;4,50;Grossiste exemple;BL-2026-001",
    "TSHIRT01;M / Noir;6;7,20;Grossiste exemple;BL-2026-001",
    "TSHIRT01;L / Noir;4;7,20;Grossiste exemple;BL-2026-001",
  ];
  return new Response("﻿" + lignes.join("\r\n") + "\r\n", { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="modele-import-receptions.csv"' } });
}
