import { euros } from "./money";
import type { TicketData } from "./tickets-modeles";

/** Ticket en texte (imprimante thermique directe) à partir des données du ticket : même mise en page que lib/ticket.ts ticketText.
 *  Sert à la caisse hors connexion, où le serveur n'est pas joignable. */
export function ticketLignes(d: TicketData, width = 48): string[] {
  const sp = (a: string, b: string) => {
    const room = width - b.length - 1;
    const left = a.length > room ? a.slice(0, room) : a;
    return left + " ".repeat(Math.max(1, width - left.length - b.length)) + b;
  };
  const e = (c: number) => euros(c).replace(/[  ]/g, " ");
  const sep = "-".repeat(width);
  const out: string[] = [];
  out.push(`^=**${d.header}`);
  for (const l of d.shopLines) out.push(`^${l}`);
  out.push(sep, `Ticket N° ${d.numero}`, d.date);
  if (d.vendeur) out.push(`Vendeur : ${d.vendeur}`);
  if (d.client) out.push(`Client : ${d.client}`);
  out.push(...d.infos, sep);
  for (const l of d.lignes) {
    out.push(sp(l.label, e(l.totalCents)));
    out.push(`  ${l.qte.toLocaleString("fr-FR")} x ${e(l.puCents)}${l.remiseCents > 0 ? ` (remise -${e(l.remiseCents)})` : ""}`);
    if (l.note) out.push(`  * ${l.note}`);
  }
  out.push(sep, "**" + sp("TOTAL TTC", e(d.totalCents)));
  if (d.arrondiCents) out.push(sp("Arrondi espèces", `${d.arrondiCents > 0 ? "+" : "-"}${e(Math.abs(d.arrondiCents))}`));
  for (const p of d.reglements) out.push(sp(p.label, e(p.montantCents)));
  if (d.points) out.push(`Points fidélité gagnés : ${d.points}`);
  if (d.options.showVatDetail) {
    out.push(sep, sp("TVA          HT", "TVA"));
    for (const v of d.tva) out.push(sp(`${v.taux.padEnd(8)} ${e(v.ht)}`, e(v.tva)));
  }
  out.push(sep);
  for (const l of (d.pied || "").split("\n")) if (l.trim()) out.push(`^${l}`);
  if (d.options.showHash) out.push(`^Empreinte : ${d.empreinte}`);
  return out;
}
