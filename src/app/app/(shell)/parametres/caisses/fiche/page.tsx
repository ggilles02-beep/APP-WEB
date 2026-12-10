import Link from "next/link";
import { misesDe } from "@/lib/tickets-modeles";
import { notFound } from "next/navigation";
import { and, asc, eq, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { caissesFor, peripheriquesFor, ticketModelFor } from "@/lib/metiers";
import { PeripheriquesForm } from "./PeripheriquesForm";
import { etablissementsFor } from "@/lib/societe";
import { depotCaisse, depotsDeCaisse, etablissementDeCaisse } from "@/lib/depots-caisse";
import { DepotsCaisse } from "./DepotsCaisse";
import { saveCaisseFiche } from "../../actions";

const TABS = [
  { key: "generalites", label: "Généralités" },
  { key: "preferences", label: "Préférences" },
  { key: "complements", label: "Compléments", later: true },
  { key: "gestion", label: "Gestion", later: true },
  { key: "remise", label: "Remise", later: true },
  { key: "journees", label: "Journées", later: true },
  { key: "fin", label: "Fin de journée", later: true },
  { key: "fonds", label: "Fonds de caisse" },
  { key: "peripheriques", label: "Périphériques" },
];

const fmt = (iso: string) =>
  new Date(iso).toLocaleString("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const money = (c: number) => (c / 100).toFixed(2).replace(".", ",");

function Check({ name, label, checked, hint }: { name: string; label: string; checked: boolean; hint?: string }) {
  return (
    <label className="chk">
      <input type="checkbox" name={name} defaultChecked={checked} />
      <span>{label}{hint && <small>{hint}</small>}</span>
    </label>
  );
}

export default async function FicheCaisse({ searchParams }: { searchParams: Promise<{ code?: string; onglet?: string; ok?: string; new?: string }> }) {
  const { tenant } = await requireManager();
  const sp = await searchParams;
  const c = caissesFor(tenant.settings).find((x) => x.code === sp.code);
  if (!c) notFound();
  const tab = TABS.find((t) => t.key === sp.onglet) ?? TABS[0];
  const clients = tenant.settings.modules.clients
    ? await db.query.customers.findMany({
        where: and(eq(schema.customers.tenantId, tenant.id), eq(schema.customers.type, "client"), isNull(schema.customers.anonymizedAt)),
        orderBy: asc(schema.customers.name),
      })
    : [];
  const S = c.sale;
  const P = c.prefs;
  const M = ticketModelFor(tenant.settings, c);
  const resto = !!(tenant.settings.modules.tables || tenant.settings.modules.salle);

  return (
    <>
      <div className="row" style={{ marginBottom: ".8rem" }}>
        <Link href="/app/parametres/caisses" className="btn">← Caisses</Link>
        <h1 style={{ margin: 0 }}>Caisse {c.code} · {c.label}</h1>
        {c.unavailable && <span className="badge" style={{ background: "#fef2f2", color: "#dc2626" }}>Indisponible</span>}
      </div>
      {sp.new && <p className="ok">Caisse créée. Donne-lui un intitulé puis enregistre.</p>}
      {sp.ok && <p className="ok">✅ Enregistré</p>}

      <nav className="tabs">
        {TABS.map((t) =>
          t.later ? (
            <span key={t.key} className="tab off" title="Bientôt disponible">{t.label}<small>bientôt</small></span>
          ) : (
            <Link key={t.key} href={`/app/parametres/caisses/fiche?code=${c.code}&onglet=${t.key}`} className={`tab ${t.key === tab.key ? "on" : ""}`}>{t.label}</Link>
          ),
        )}
      </nav>

      <form action={saveCaisseFiche} className="card tab-body">
        <input type="hidden" name="code" value={c.code} />
        <input type="hidden" name="onglet" value={tab.key} />

        {tab.key === "generalites" && (
          <>
            <div className="form-grid">
              <div className="field"><label>Code</label><input value={c.code} disabled /></div>
              <div className="field"><label htmlFor="rank">Rang</label><input id="rank" name="rank" type="number" min={1} defaultValue={c.rank} /></div>
              <div className="field" style={{ alignSelf: "end" }}><Check name="unavailable" label="Caisse indisponible" checked={c.unavailable} /></div>
              <div className="field span2"><label htmlFor="label">Intitulé</label><input id="label" name="label" defaultValue={c.label} maxLength={40} required /></div>
              <DepotsCaisse {...etablissementsFor(tenant.settings)} caisse={c.code} etab0={etablissementDeCaisse(tenant.settings, c)} defaut0={depotCaisse(tenant.settings, c)} utilisables0={depotsDeCaisse(tenant.settings, c)} />
            </div>

            <h2>Ticket de vente</h2>
            <div className="form-cols">
              <div>
                {tenant.settings.modules.clients && (
                  <div className="field">
                    <label htmlFor="defaultCustomerId">Client par défaut</label>
                    <select id="defaultCustomerId" name="defaultCustomerId" defaultValue={S.defaultCustomerId}>
                      <option value="">Client de passage</option>
                      {clients.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                    </select>
                  </div>
                )}
                <Check name="customerEntry" label="Saisie du client" checked={S.customerEntry} hint="Choix du client sur l'écran de vente" />
                <Check name="customerByName" label="Saisie du client par son nom" checked={S.customerByName} />
                <Check name="attachLastTicket" label="Rattachement du dernier ticket à un client" checked={S.attachLastTicket} hint="Bientôt pris en compte (déjà possible dans Encaissement > Corrections)" />
                <div className="field" style={{ marginTop: ".8rem" }}>
                  <label htmlFor="customerThreshold">Seuil client obligatoire (€)</label>
                  <input id="customerThreshold" name="customerThreshold" inputMode="decimal" defaultValue={money(S.customerThresholdCents)} />
                  <small className="muted">Au-delà de ce montant, un client doit être choisi. 0 = jamais.</small>
                </div>
                <Check name="gridPreposition" label="Pré-positionnement sur la grille" checked={S.gridPreposition} hint="Revenir sur « Tout » après chaque vente" />
                <Check name="autoNewLine" label="Passage automatique à la ligne" checked={S.autoNewLine} hint="Chaque article ajouté crée une nouvelle ligne" />
                <Check name="showBasePrice" label="Afficher le prix de base" checked={S.showBasePrice} />
                <div className="form-grid" style={{ marginTop: ".8rem" }}>
                  <div className="field">
                    <label htmlFor="priceMode">Prix de vente</label>
                    <select id="priceMode" name="priceMode" defaultValue={S.priceMode}>
                      <option value="ttc">Facturé TTC</option>
                      <option value="ht">Facturé HT (bientôt)</option>
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="zeroPriceControl">Contrôle prix à zéro</label>
                    <select id="zeroPriceControl" name="zeroPriceControl" defaultValue={S.zeroPriceControl}>
                      <option value="aucun">Pas de contrôle</option>
                      <option value="avertir">Avertir</option>
                      <option value="bloquer">Bloquer</option>
                    </select>
                  </div>
                </div>
              </div>
              <div>
                <Check name="pauseBeforeNext" label="Pause avant ticket suivant" checked={S.pauseBeforeNext} hint="Garder l'écran « vente enregistrée » jusqu'à un appui" />
                <Check name="forceUppercase" label="Forcer le clavier en majuscules" checked={S.forceUppercase} hint="Pour la recherche d'article" />
                <Check name="emptyLinesAllowed" label="Lignes vides autorisées" checked={S.emptyLinesAllowed} hint="Bientôt pris en compte" />
                <Check name="invoiceOverThreshold" label="Facture si dépassement du seuil" checked={S.invoiceOverThreshold} hint="Bientôt pris en compte (module facture)" />
                <Check name="invoiceIfCompany" label="Facture si client entreprise" checked={S.invoiceIfCompany} hint="Bientôt pris en compte (module facture)" />
                <Check name="validateChequePrint" label="Valider l'impression des chèques" checked={S.validateChequePrint} hint="Bientôt pris en compte" />
              </div>
            </div>
          </>
        )}

        {tab.key === "preferences" && (
          <>
            <div className="form-cols">
              <div>
                <h2 style={{ marginTop: 0 }}>Impression</h2>
                <Check name="printEnabled" label="Imprimer les tickets sur cette caisse" checked={P.printEnabled} hint="Décoché : aucun ticket imprimé ; l'aperçu et l'envoi par e-mail restent possibles" />
                <Check name="autoPrint" label="Imprimer automatiquement à l'encaissement" checked={P.autoPrint} />
                <div className="form-grid" style={{ marginTop: ".6rem" }}>
                  <div className="field">
                    <label htmlFor="apercu">Aperçu avant impression</label>
                    <select id="apercu" name="apercu" defaultValue={P.apercu}>
                      <option value="auto">Automatique, avant chaque impression</option>
                      <option value="demande">Sur demande (bouton Aperçu)</option>
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="copies">Nombre d&apos;exemplaires</label>
                    <input id="copies" name="copies" type="number" min={1} max={5} defaultValue={P.copies} />
                  </div>
                </div>
                {resto && <input type="hidden" name="resto" value="1" />}
                {resto && <Check name="printAddition" label="Imprimer la note (addition)" checked={P.printAddition} />}
                {resto && <Check name="printKitchen" label="Imprimer le ticket cuisine" checked={P.printKitchen} hint="À venir avec l'envoi en cuisine" />}

                <h2>Tiroir-caisse</h2>
                <div className="field">
                  <label htmlFor="drawer">Ouvrir le tiroir</label>
                  <select id="drawer" name="drawer" defaultValue={P.drawer}>
                    <option value="especes">À l&apos;encaissement en espèces</option>
                    <option value="toujours">À chaque encaissement</option>
                    <option value="jamais">Jamais automatiquement</option>
                  </select>
                  <small className="muted">Indépendant de l&apos;impression : le tiroir s&apos;ouvre même si l&apos;impression est désactivée (liaison réglée dans l&apos;onglet Périphériques). Le bouton « Ouvrir le tiroir » de la caisse dépend du droit donné aux vendeurs.</small>
                </div>
              </div>
              <div>
                <h2 style={{ marginTop: 0 }}>Écran de vente</h2>
                <Check name="confirmEmpty" label="Demander confirmation avant de vider le ticket" checked={P.confirmEmpty} />
                {tenant.settings.modules.tables && (
                  <div className="field" style={{ marginTop: ".8rem" }}>
                    <label htmlFor="defaultService">Service par défaut</label>
                    <select id="defaultService" name="defaultService" defaultValue={P.defaultService}>
                      <option>Sur place</option><option>À emporter</option><option>Livraison</option>
                    </select>
                  </div>
                )}
                <Check name="ownLayout" label="Disposition de l'écran de vente propre à cette caisse" checked={P.ownLayout} hint="Sinon, la disposition commune à toutes les caisses est utilisée" />
                <Link className="btn" href={`/app/parametres/ecran-vente?caisse=${c.code}`} style={{ marginTop: ".6rem" }}>Régler l&apos;écran de vente de cette caisse</Link>
              </div>
            </div>

            <h2>Modèle de ticket</h2>
            <Check name="ownTicket" label="Modèle de ticket propre à cette caisse" checked={P.ownTicket} hint="Sinon, le modèle général (Paramètres > Modèle de ticket) est utilisé" />
            <div className="form-cols">
              <div>
                <div className="field"><label htmlFor="t_header">En-tête</label><input id="t_header" name="t_header" defaultValue={M.header} placeholder={tenant.name} maxLength={60} /></div>
                <div className="field"><label htmlFor="t_footer">Pied de ticket</label><textarea id="t_footer" name="t_footer" defaultValue={M.footer} rows={3} maxLength={300} /></div>
                <div className="field"><label htmlFor="t_mise">Mise en page</label>
                  <select id="t_mise" name="t_mise" defaultValue={M.mise ?? ""}>
                    <option value="">Celle par défaut de l&apos;entreprise</option>
                    {misesDe(tenant.settings.company).filter((x) => !x.sansPrix).map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <Check name="t_showLogo" label="Logo de l'entreprise en tête du ticket" checked={M.showLogo} hint={tenant.settings.posLogo ? undefined : "Aucun logo : à ajouter dans Paramètres > Écran de vente"} />
                <Check name="t_showSeller" label="Nom du vendeur" checked={M.showSeller} />
                <Check name="t_showCustomer" label="Nom du client" checked={M.showCustomer} />
                <Check name="t_showVatDetail" label="Détail de la TVA" checked={M.showVatDetail} />
                <Check name="t_showHash" label="Empreinte du ticket" checked={M.showHash} />
              </div>
            </div>
          </>
        )}

        {tab.key === "peripheriques" && <PeripheriquesForm caisse={`${c.code} · ${c.label}`} per={peripheriquesFor(c)} />}

        {tab.key === "fonds" && (
          <div className="form-cols">
            <div>
              <div className="field">
                <label htmlFor="fundAmount">Fonds de caisse habituel (€)</label>
                <input id="fundAmount" name="fundAmount" inputMode="decimal" defaultValue={money(c.fund.amountCents)} />
                <small className="muted">Montant laissé dans le tiroir pour rendre la monnaie.</small>
              </div>
            </div>
            <div>
              <Check name="countAtOpening" label="Compter le fonds de caisse à l'ouverture" checked={c.fund.countAtOpening} hint="Bientôt pris en compte" />
              <Check name="keepAtClosure" label="Le fonds reste dans le tiroir à la clôture" checked={c.fund.keepAtClosure} hint="Bientôt pris en compte à la clôture" />
            </div>
          </div>
        )}

        <div className="row" style={{ marginTop: "1.2rem" }}>
          <button className="btn btn-primary btn-lg">Enregistrer</button>
          <Link href="/app/parametres/caisses" className="btn">Annuler</Link>
        </div>
        <p className="muted audit">Créée le {fmt(c.createdAt)} par {c.createdBy} · modifiée le {fmt(c.updatedAt)} par {c.updatedBy}</p>
      </form>
    </>
  );
}
