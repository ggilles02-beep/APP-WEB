"use client";
// Impression du ticket et ouverture du tiroir-caisse selon les réglages de la caisse.
import { ticketTexte, journaliserImpression } from "@/app/app/ticket/actions";
import { envoyer, liaisonDirecte, ticketBytes, tiroirBytes } from "@/lib/escpos";
import type { CaissePrefs, Peripheriques } from "@/lib/metiers";

export type Impression = { prefs: CaissePrefs; per: Peripheriques };

/** Le tiroir doit-il s'ouvrir pour cet encaissement ? */
export function tiroirAOuvrir(prefs: CaissePrefs, per: Peripheriques, methods: string[]) {
  if (per.tiroir.branchement === "aucun" || prefs.drawer === "jamais") return false;
  return prefs.drawer === "toujours" || methods.includes("especes");
}

/** Envoie le ticket (et l'impulsion du tiroir si demandé). Renvoie un message à afficher, ou "" si tout va bien. */
export async function imprimerTicket(id: string, { prefs, per }: Impression, opts: { tiroir?: boolean; mise?: string; frame?: HTMLIFrameElement | null; local?: { lignes: string[]; navigateur: () => void } } = {}): Promise<string> {
  if (!prefs.printEnabled) return opts.tiroir ? ouvrirTiroir({ prefs, per }, true) : "L'impression est désactivée sur cette caisse.";
  try {
    // Chaque impression est journalisée : 1re = original, suivantes = DUPLICATA (ticket hors connexion : pas de journal serveur).
    let rang: number | undefined;
    if (!opts.local && (liaisonDirecte(per.imprimante) || opts.frame?.contentWindow)) {
      const j = await journaliserImpression(id);
      if (!j.ok) return j.error;
      rang = j.rang;
    }
    if (liaisonDirecte(per.imprimante)) {
      const r = opts.local ? { ok: true as const, lines: opts.local.lignes } : await ticketTexte(id, rang);
      if (!r.ok) return r.error;
      await envoyer(per.imprimante, ticketBytes(r.lines, per.imprimante, { copies: prefs.copies, tiroir: opts.tiroir && per.tiroir.branchement === "imprimante" ? per.tiroir : null }));
      return "";
    }
    if (opts.local) opts.local.navigateur();
    else if (opts.frame?.contentWindow) {
      const f = opts.frame;
      // Recharge l'aperçu avec le rang de cette impression (DUPLICATA n° k) avant d'imprimer.
      await new Promise<void>((ok) => { f.onload = () => ok(); f.src = `/app/ticket/${id}?apercu=1&rang=${rang}${opts.mise ? `&mise=${encodeURIComponent(opts.mise)}` : ""}`; });
      f.contentWindow?.print();
    }
    else window.open(`/app/ticket/${id}?print=1`, "_blank");
    return ""; // le pilote de l'imprimante peut ouvrir le tiroir à l'impression
  } catch (e) {
    return `Impression : ${(e as Error).message}`;
  }
}

/** Impulsion d'ouverture du tiroir seule. */
export async function ouvrirTiroir({ per }: Impression, auto = false): Promise<string> {
  // À l'encaissement, sans liaison directe, on ne dérange pas le vendeur : le pilote de l'imprimante peut s'en charger.
  if (auto && !liaisonDirecte(per.imprimante)) return "";
  if (per.tiroir.branchement === "aucun") return "Aucun tiroir-caisse déclaré sur cette caisse.";
  if (per.tiroir.branchement === "independant") return "Tiroir indépendant : ouverture directe à venir (pont d'impression).";
  if (!liaisonDirecte(per.imprimante))
    return "Tiroir relié à une imprimante gérée par le système : il ne s'ouvre qu'à l'impression, si le pilote de l'imprimante est réglé pour cela. Pour l'ouvrir sans imprimer, choisis une liaison USB ou série (Paramètres > Caisses > Périphériques).";
  try {
    await envoyer(per.imprimante, new Uint8Array(tiroirBytes(per.tiroir)));
    return "";
  } catch (e) {
    return `Tiroir : ${(e as Error).message}`;
  }
}

/** Impression de l'aperçu sans réglages de caisse (consultation des ventes) : journalisée, avec la marque DUPLICATA des réimpressions. */
export async function imprimerApercu(id: string, frame: HTMLIFrameElement | null, mise?: string): Promise<string> {
  if (!frame?.contentWindow) return "";
  const j = await journaliserImpression(id);
  if (!j.ok) return j.error;
  await new Promise<void>((ok) => { frame.onload = () => ok(); frame.src = `/app/ticket/${id}?apercu=1&rang=${j.rang}${mise ? `&mise=${encodeURIComponent(mise)}` : ""}`; });
  frame.contentWindow?.print();
  return "";
}
