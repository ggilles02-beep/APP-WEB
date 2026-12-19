import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { caissesFor, ticketModelFor } from "@/lib/metiers";
import { shopLines } from "@/lib/ticket";
import { miseChoisie } from "@/lib/tickets-modeles";
import { reglagesPromo } from "@/lib/promotions";
import { libellePaiement } from "@/lib/modes-paiement";

// Gabarit du ticket de cette caisse, gardé sur le poste pour imprimer et prévisualiser sans réseau.
export async function GET(req: Request) {
  const { user, tenant } = await requireUser();
  const s = tenant.settings;
  const code = new URL(req.url).searchParams.get("caisse") ?? "";
  const caisse = caissesFor(s).find((c) => c.code === code);
  const model = ticketModelFor(s, caisse);
  const mise = miseChoisie(s.company, model.mise);
  const logoUrl = model.showLogo && s.posLogo ? `/app/fichier/logo?v=${s.posLogo.version}` : null;
  const labels = Object.fromEntries([...s.paymentMethods, "avoir"].map((m) => [m, libellePaiement(s, m)]));
  return NextResponse.json({
    caisse: code, vendeur: user.name, mise, largeur: mise.largeur || (caisse?.peripheriques?.imprimante?.largeur ?? 80),
    header: model.header || tenant.name, shopLines: shopLines(s), logoUrl, labels,
    promoDetail: reglagesPromo(s.company).ticketDetail, promoEconomie: reglagesPromo(s.company).ticketEconomie,
    pied: model.footer, copies: Math.max(1, Math.min(5, caisse?.prefs.copies ?? 1)),
    options: { showVatDetail: model.showVatDetail, showSeller: model.showSeller, showHash: model.showHash, showCustomer: model.showCustomer, showLogo: !!logoUrl },
  }, { headers: { "cache-control": "no-store" } });
}
