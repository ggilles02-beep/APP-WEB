import Link from "next/link";
import { misesDe } from "@/lib/tickets-modeles";
import { notFound } from "next/navigation";
import { and, asc, eq, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { PAYMENT_LABELS, caissesFor, optionsCaisse, peripheriquesFor, posLayoutFor, ticketModelFor } from "@/lib/metiers";
import { EcranCaisse } from "./EcranCaisse";
import { libellePaiement } from "@/lib/modes-paiement";
import { articleRows } from "@/lib/recherche";
import type { TenantSettings } from "@/lib/metiers";
import { PeripheriquesForm } from "./PeripheriquesForm";
import { etablissementsFor } from "@/lib/societe";
import { depotCaisse, depotsDeCaisse, etablissementDeCaisse } from "@/lib/depots-caisse";
import { DepotsCaisse } from "./DepotsCaisse";
import { PrefsVendeurs } from "./PrefsVendeurs";
import { PrefsPaiement } from "./PrefsPaiement";
import { ReglagesBlocs } from "./ReglagesBlocs";
import { modelesPerso } from "@/lib/catalogue-peripheriques";
import { removeLogo, saveCaisseFiche, saveLogo } from "../../actions";

const TABS: { key: string; label: string; later?: boolean }[] = [
  { key: "generalites", label: "Généralités" },
  { key: "preferences", label: "Préférences" },
  { key: "ecran", label: "Écran de caisse" },
  { key: "complements", label: "Compléments" },
  { key: "gestion", label: "Gestion" },
  { key: "remise", label: "Remise" },
  { key: "retours", label: "Retours" },
  { key: "journee", label: "Journée" },
  { key: "peripheriques", label: "Périphériques" },
];

const fmt = (iso: string) =>
  new Date(iso).toLocaleString("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const money = (c: number) => (c / 100).toFixed(2).replace(".", ",");

function Check({ name, label, checked, hint, value }: { name: string; label: string; checked: boolean; hint?: string; value?: string }) {
  return (
    <label className="chk">
      <input type="checkbox" name={name} value={value} defaultChecked={checked} />
      <span>{label}{hint && <small>{hint}</small>}</span>
    </label>
  );
}

export default async function FicheCaisse({ searchParams }: { searchParams: Promise<{ code?: string; onglet?: string; ok?: string; new?: string; logo?: string }> }) {
  const { tenant } = await requireManager();
  const sp = await searchParams;
  const c = caissesFor(tenant.settings).find((x) => x.code === sp.code);
  if (!c) notFound();
  const ANCIENS: Record<string, string> = { journees: "journee", fin: "journee", fonds: "journee" };
  const tab = TABS.find((t) => t.key === (ANCIENS[sp.onglet ?? ""] ?? sp.onglet)) ?? TABS[0];
  const clients = tenant.settings.modules.clients
    ? await db.query.customers.findMany({
        where: and(eq(schema.customers.tenantId, tenant.id), eq(schema.customers.type, "client"), isNull(schema.customers.anonymizedAt)),
        orderBy: asc(schema.customers.name),
      })
    : [];
  const utilisateurs = tab.key === "preferences" ? (await db.query.users.findMany({ where: and(eq(schema.users.tenantId, tenant.id), eq(schema.users.active, true)), orderBy: asc(schema.users.name) })).map((u) => ({ id: u.id, name: u.name })) : [];
  const S = c.sale;
  const P = c.prefs;
  const M = ticketModelFor(tenant.settings, c);
  const resto = !!(tenant.settings.modules.tables || tenant.settings.modules.salle);
  const O = optionsCaisse(c);
  const modes = tenant.settings.paymentMethods;

  return (
    <>
      <div className="row" style={{ marginBottom: ".8rem" }}>
        <Link href="/app/parametres/caisses" className="btn">← Caisses</Link>
        <h1 style={{ margin: 0 }}>Caisse {c.code} · {c.label}</h1>
        {c.unavailable && <span className="badge" style={{ background: "#fef2f2", color: "#dc2626" }}>Indisponible</span>}
        <span className="spacer" />
        <Link href={`/app/parametres/caisses/dupliquer?source=${c.code}`} className="btn btn-sm">Dupliquer sur d&apos;autres caisses</Link>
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

      {tab.key === "ecran" ? (
        <div className="card tab-body">
          <EcranCaisse
            caisse={c.code}
            titre={`Caisse ${c.code} · ${c.label}`}
            modes={(O.complements.paiements.length ? modes.filter((m) => O.complements.paiements.includes(m)) : modes).map((m) => ({ code: m, label: libellePaiement(tenant.settings, m) }))}
            propre={!!(P.ownLayout && c.layout)}
            layout={posLayoutFor(tenant.metier, tenant.settings, c)}
            {...await touchesData(tenant.id, tenant.settings, tenant.metier)}
          />
          <LogoCaisse logo={tenant.settings.posLogo} retour={`/app/parametres/caisses/fiche?code=${c.code}&onglet=ecran`} err={sp.logo} />
        </div>
      ) : (
      <form action={saveCaisseFiche} className="card tab-body">
        <input type="hidden" name="code" value={c.code} />
        <input type="hidden" name="onglet" value={tab.key} />

        {tab.key === "generalites" && (
          <div className="cg">
            <div className="form-grid cg-tete">
              <div className="field"><label>Code</label><input value={c.code} disabled size={5} /></div>
              <div className="field"><label htmlFor="rank">Rang</label><input id="rank" name="rank" type="number" min={1} defaultValue={c.rank} /></div>
              <div className="field"><label htmlFor="label">Intitulé</label><input id="label" name="label" defaultValue={c.label} maxLength={40} required /></div>
              <div className="field" style={{ alignSelf: "end" }}><Check name="unavailable" label="Caisse indisponible" checked={c.unavailable} /></div>
            </div>
            <div className="form-grid">
              <DepotsCaisse {...etablissementsFor(tenant.settings)} caisse={c.code} etab0={etablissementDeCaisse(tenant.settings, c)} defaut0={depotCaisse(tenant.settings, c)} utilisables0={depotsDeCaisse(tenant.settings, c)} />
            </div>

            <h2>Ticket de vente</h2>
            <div className="form-grid cg-vente">
              {tenant.settings.modules.clients && (
                <div className="field">
                  <label htmlFor="defaultCustomerId">Client par défaut</label>
                  <select id="defaultCustomerId" name="defaultCustomerId" defaultValue={S.defaultCustomerId}>
                    <option value="">Client de passage</option>
                    {clients.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                  </select>
                </div>
              )}
              <div className="field">
                <label htmlFor="customerThreshold">Seuil client obligatoire (€)</label>
                <input id="customerThreshold" name="customerThreshold" inputMode="decimal" defaultValue={money(S.customerThresholdCents)} title="Au-delà de ce montant, un client doit être choisi. 0 = jamais." />
              </div>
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
            <div className="cg-cases">
              <Check name="customerEntry" label="Saisie du client" checked={S.customerEntry} />
              <Check name="customerByName" label="Saisie du client par son nom" checked={S.customerByName} />
              <Check name="attachLastTicket" label="Rattachement du dernier ticket à un client" checked={S.attachLastTicket} />
              <Check name="gridPreposition" label="Pré-positionnement sur la grille" checked={S.gridPreposition} />
              <Check name="autoNewLine" label="Passage automatique à la ligne" checked={S.autoNewLine} />
              <Check name="showBasePrice" label="Afficher le prix de base" checked={S.showBasePrice} />
              <Check name="pauseBeforeNext" label="Pause avant ticket suivant" checked={S.pauseBeforeNext} />
              <Check name="forceUppercase" label="Forcer le clavier en majuscules" checked={S.forceUppercase} />
              <Check name="emptyLinesAllowed" label="Lignes vides autorisées" checked={S.emptyLinesAllowed} />
              <Check name="invoiceOverThreshold" label="Facture si dépassement du seuil" checked={S.invoiceOverThreshold} />
              <Check name="invoiceIfCompany" label="Facture si client entreprise" checked={S.invoiceIfCompany} />
              <Check name="validateChequePrint" label="Valider l'impression des chèques" checked={S.validateChequePrint} />
            </div>
          </div>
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
              </div>
            </div>

            <h2>Fonctionnement de la caisse</h2>
            <div className="pf-blocs">
              <div className="pf-col">
                <PrefsVendeurs v={P.vendeur} users={utilisateurs} />
              </div>
              <div className="pf-col">
                <PrefsPaiement p={P.paiement} modes={modes.map((m) => ({ code: m, label: libellePaiement(tenant.settings, m) }))} actifs={O.complements.paiements} />
              </div>
            </div>
            <div className="pf-blocs" style={{ marginTop: ".6rem" }}>
              <div className="pf-col"><ReglagesBlocs onglet="preferences" prefs={P} colonne={0} /></div>
              <div className="pf-col"><ReglagesBlocs onglet="preferences" prefs={P} colonne={1} /></div>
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
                <Check name="t_showLogo" label="Logo de l'entreprise en tête du ticket" checked={M.showLogo} hint={tenant.settings.posLogo ? undefined : "Aucun logo : à ajouter dans l'onglet Écran de caisse"} />
                <Check name="t_showSeller" label="Nom du vendeur" checked={M.showSeller} />
                <Check name="t_showCustomer" label="Nom du client" checked={M.showCustomer} />
                <Check name="t_showVatDetail" label="Détail de la TVA" checked={M.showVatDetail} />
                <Check name="t_showHash" label="Empreinte du ticket" checked={M.showHash} />
              </div>
            </div>
          </>
        )}

        {tab.key === "complements" && (
          <div className="form-cols">
            <div>
              <Check name="afficherStock" label="Afficher le stock sur les touches articles" checked={O.complements.afficherStock} />
            </div>
          </div>
        )}

        {tab.key === "gestion" && (
          <div className="form-grid">
            <div className="field">
              <label htmlFor="stockNegatif">Vente sans stock</label>
              <select id="stockNegatif" name="stockNegatif" defaultValue={O.gestion.stockNegatif}>
                <option value="autoriser">Autoriser</option><option value="avertir">Avertir</option><option value="bloquer">Bloquer</option>
              </select>
            </div>
            <div className="field"><label htmlFor="verrouillageMin">Verrouillage après inactivité (min, 0 = jamais)</label><input id="verrouillageMin" name="verrouillageMin" type="number" min={0} max={240} defaultValue={O.gestion.verrouillageMin} /></div>
            <div className="field" style={{ alignSelf: "end" }}><Check name="parametrageCaisse" label="Paramétrage depuis la caisse (administrateur)" checked={O.gestion.parametrageCaisse} /></div>
          </div>
        )}

        {tab.key === "remise" && (
          <div className="form-grid">
            <div className="field"><label htmlFor="ligneMaxPct">Remise maxi par ligne (%)</label><input id="ligneMaxPct" name="ligneMaxPct" type="number" min={0} max={100} step="0.5" defaultValue={O.remise.ligneMaxPct} /></div>
            <div className="field"><label htmlFor="ticketMaxPct">Remise maxi sur le ticket (%)</label><input id="ticketMaxPct" name="ticketMaxPct" type="number" min={0} max={100} step="0.5" defaultValue={O.remise.ticketMaxPct} /></div>
            <div className="field" style={{ alignSelf: "end" }}><Check name="offrir" label="Offrir un article" checked={O.remise.offrir} /></div>
          </div>
        )}

        {tab.key === "retours" && (
          <div className="form-grid">
            <div className="field">
              <label htmlFor="retourMode">Retour client</label>
              <select id="retourMode" name="retourMode" defaultValue={O.retours.mode}>
                <option value="controle">Avec contrôle : ticket d&apos;origine scanné</option>
                <option value="libre">Sans contrôle : retour libre</option>
              </select>
            </div>
            <div className="field"><label htmlFor="delaiJours">Délai de retour (jours, 0 = illimité)</label><input id="delaiJours" name="delaiJours" type="number" min={0} max={3650} defaultValue={O.retours.delaiJours} /></div>
          </div>
        )}

        {tab.key === "peripheriques" && <PeripheriquesForm caisse={`${c.code} · ${c.label}`} code={c.code} per={peripheriquesFor(c)} perso={modelesPerso(tenant.settings.company as Record<string, unknown> | undefined)} />}

        {tab.key === "journee" && (
          <div className="pf-blocs">
            <div className="pf-col">
              <section className="pf-bloc">
                <h3 className="se-sub">Ouverture</h3>
                <div className="field pf-ligne" style={{ marginLeft: 0 }}>
                  <label htmlFor="ouverture">Ouverture de la journée</label>
                  <select id="ouverture" name="ouverture" defaultValue={O.journees.ouverture}>
                    <option value="manuelle">Manuelle</option>
                    <option value="automatique">Automatique</option>
                  </select>
                </div>
                <Check name="countAtOpening" label="Compter le fonds de caisse à l'ouverture" checked={c.fund.countAtOpening} />
              </section>
              <ReglagesBlocs onglet="journee" prefs={P} ids={["ouvfer"]} />
              <section className="pf-bloc">
                <h3 className="se-sub">Fin de journée</h3>
                <div className="field pf-ligne" style={{ marginLeft: 0 }}>
                  <label htmlFor="heureFermeture">Rappel de fermeture</label>
                  <input id="heureFermeture" name="heureFermeture" type="time" defaultValue={O.journees.heureFermeture} />
                </div>
                <div className="field pf-ligne" style={{ marginLeft: 0 }}>
                  <label htmlFor="ecartTolere">Écart toléré (€)</label>
                  <input id="ecartTolere" name="ecartTolere" inputMode="decimal" defaultValue={money(O.fin.ecartTolereCents)} />
                </div>
                <Check name="comptageObligatoire" label="Comptage du tiroir obligatoire" checked={O.fin.comptageObligatoire} />
                <Check name="zAuto" label="Proposer la clôture Z à la dernière fermeture" checked={O.fin.zAuto} />
              </section>
            </div>
            <div className="pf-col">
              <section className="pf-bloc">
                <h3 className="se-sub">Fonds de caisse</h3>
                <div className="field pf-ligne" style={{ marginLeft: 0 }}>
                  <label htmlFor="fundAmount">Fonds habituel (€)</label>
                  <input id="fundAmount" name="fundAmount" inputMode="decimal" defaultValue={money(c.fund.amountCents)} />
                </div>
                <Check name="keepAtClosure" label="Le fonds reste dans le tiroir à la clôture" checked={c.fund.keepAtClosure} />
              </section>
              <ReglagesBlocs onglet="journee" prefs={P} ids={["alertes", "controle"]} />
            </div>
          </div>
        )}

        <div className="row" style={{ marginTop: "1.2rem" }}>
          <button className="btn btn-primary btn-lg">Enregistrer</button>
          <Link href="/app/parametres/caisses" className="btn">Annuler</Link>
        </div>
        <p className="muted audit">Créée le {fmt(c.createdAt)} par {c.createdBy} · modifiée le {fmt(c.updatedAt)} par {c.updatedBy}</p>
      </form>
      )}
    </>
  );
}

/** Catégories, articles et recherche pour le paramétrage des touches d'articles. */
async function touchesData(tenantId: string, s: TenantSettings, metier: string) {
  const [cats, prods, search] = await Promise.all([
    db.query.categories.findMany({ where: eq(schema.categories.tenantId, tenantId), orderBy: asc(schema.categories.position) }),
    db.select({ id: schema.products.id, name: schema.products.name, priceCents: schema.products.priceCents, categoryId: schema.products.categoryId, parentId: schema.products.parentId })
      .from(schema.products).where(and(eq(schema.products.tenantId, tenantId), eq(schema.products.active, true))).orderBy(asc(schema.products.name)),
    articleRows(tenantId, s, metier),
  ]);
  return { categories: cats.filter((c) => c.active).map((c) => ({ id: c.id, name: c.name, color: c.color })), produits: prods, rows: search.rows, conf: search.conf };
}

type Logo = NonNullable<import("@/lib/metiers").TenantSettings["posLogo"]>;
/** Logo de l'entreprise en fond de l'écran de caisse (réglage commun à toutes les caisses). */
function LogoCaisse({ logo, retour, err }: { logo?: Logo; retour: string; err?: string }) {
  return (
    <form action={saveLogo} className="ec-logo" id="logo">
      <input type="hidden" name="retour" value={retour} />
      <fieldset>
        <legend>Logo en fond d&apos;écran (toutes les caisses)</legend>
        {err === "taille" && <p className="error">Fichier trop lourd : 500 Ko maximum.</p>}
        {err === "format" && <p className="error">Format non reconnu : PNG, JPG ou WebP.</p>}
        {err === "fichier" && <p className="error">Choisis d&apos;abord un fichier image.</p>}
        <div className="ec-logo-l">
          <div className="logo-preview">{logo ? <img src={`/app/fichier/logo?v=${logo.version}`} alt="Logo actuel" /> : <span className="muted">Aucun logo</span>}</div>
          <div className="field"><label>{logo ? "Remplacer" : "Fichier"}</label><input type="file" name="logo" accept="image/png,image/jpeg,image/webp" /></div>
          <div className="field"><label>Où</label>
            <select name="where" defaultValue={logo?.where ?? "both"}>
              <option value="both">Articles et ticket vide</option>
              <option value="articles">Derrière les articles</option>
              <option value="ticket">Dans le ticket vide</option>
            </select>
          </div>
          <div className="field"><label>Place</label>
            <select name="position" defaultValue={logo?.position ?? "center"}>
              <option value="center">Centré</option><option value="top">En haut</option><option value="bottom">En bas</option>
            </select>
          </div>
          <div className="field"><label>Taille</label>
            <select name="size" defaultValue={logo?.size ?? "m"}>
              <option value="s">Petite</option><option value="m">Moyenne</option><option value="l">Grande</option>
            </select>
          </div>
          <div className="field"><label>Opacité %</label><input type="number" name="opacity" min={5} max={60} step={1} defaultValue={logo?.opacity ?? 12} /></div>
          <button className="btn btn-primary">Enregistrer le logo</button>
          {logo && <button className="btn btn-danger" formAction={removeLogo}>Retirer</button>}
        </div>
      </fieldset>
    </form>
  );
}
