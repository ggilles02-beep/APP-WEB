import { FUSEAU } from "@/lib/fuseau";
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
import { modelesDe, reglagesDocs } from "@/lib/documents";
import { modelesPerso } from "@/lib/catalogue-peripheriques";
import { removeLogo, saveCaisseFiche, saveLogo } from "../../actions";

const TABS: { key: string; label: string; later?: boolean }[] = [
  { key: "generalites", label: "Généralités" },
  { key: "preferences", label: "Préférences" },
  { key: "ecran", label: "Écran de caisse" },
  { key: "gestion", label: "Gestion" },
  { key: "journee", label: "Journée" },
  { key: "miseenforme", label: "Mise en forme" },
  { key: "ticket", label: "Ticket de caisse" },
  { key: "impression", label: "Impression" },
  { key: "peripheriques", label: "Périphériques" },
];

const fmt = (iso: string) =>
  new Date(iso).toLocaleString("fr-FR", { timeZone: FUSEAU, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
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
  const ANCIENS: Record<string, string> = { journees: "journee", fin: "journee", fonds: "journee", complements: "gestion", remise: "gestion", retours: "gestion" };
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
  const standard = [{ v: "", l: "Modèle actuel" }];
  const company = tenant.settings.company as Record<string, unknown> | undefined;
  const ticketsMises = misesDe(company).map((m) => ({ v: m.id, l: m.nom }));
  const docsR = reglagesDocs(company);
  const modelesImpression: Record<string, { v: string; l: string }[]> = {
    standard,
    ticket: [...standard, ...ticketsMises],
    aucun: [{ v: "", l: "Aucun" }, ...ticketsMises],
    "doc:transfert": [...standard, ...modelesDe(docsR, "transfert").map((m) => ({ v: m.id, l: m.nom }))],
    "doc:achat_commande": [...standard, ...modelesDe(docsR, "achat_commande").map((m) => ({ v: m.id, l: m.nom }))],
    "doc:devis": [...standard, ...modelesDe(docsR, "devis").map((m) => ({ v: m.id, l: m.nom }))],
    "doc:facture": [...standard, ...modelesDe(docsR, "facture").map((m) => ({ v: m.id, l: m.nom }))],
    "doc:reception": [...standard, ...modelesDe(docsR, "reception").map((m) => ({ v: m.id, l: m.nom }))],
  };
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

      <nav className="tabs fiche-tabs">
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
          <div className="pf-trois">
            <div className="pf-col">
              <section className="pf-bloc">
                <h3 className="se-sub">Impression</h3>
                <Check name="printEnabled" label="Imprimer les tickets sur cette caisse" checked={P.printEnabled} />
                <Check name="autoPrint" label="Imprimer à l'encaissement" checked={P.autoPrint} />
                <div className="field pf-ligne" style={{ marginLeft: 0 }}>
                  <label htmlFor="apercu">Aperçu</label>
                  <select id="apercu" name="apercu" defaultValue={P.apercu}>
                    <option value="auto">Automatique</option>
                    <option value="demande">Sur demande</option>
                  </select>
                </div>
                {resto && <input type="hidden" name="resto" value="1" />}
                {resto && <Check name="printAddition" label="Imprimer la note (addition)" checked={P.printAddition} />}
                {resto && <Check name="printKitchen" label="Imprimer le ticket cuisine" checked={P.printKitchen} />}
              </section>
              <section className="pf-bloc">
                <h3 className="se-sub">Tiroir-caisse</h3>
                <div className="field pf-ligne" style={{ marginLeft: 0 }}>
                  <label htmlFor="drawer">Ouvrir le tiroir</label>
                  <select id="drawer" name="drawer" defaultValue={P.drawer}>
                    <option value="especes">En espèces</option>
                    <option value="toujours">À chaque encaissement</option>
                    <option value="jamais">Jamais</option>
                  </select>
                </div>
              </section>
              <section className="pf-bloc">
                <h3 className="se-sub">Écran de vente</h3>
                <Check name="confirmEmpty" label="Confirmer avant de vider le ticket" checked={P.confirmEmpty} />
                {tenant.settings.modules.tables && (
                  <div className="field pf-ligne" style={{ marginLeft: 0 }}>
                    <label htmlFor="defaultService">Service par défaut</label>
                    <select id="defaultService" name="defaultService" defaultValue={P.defaultService}>
                      <option>Sur place</option><option>À emporter</option><option>Livraison</option>
                    </select>
                  </div>
                )}
              </section>
            </div>
            <div className="pf-col">
              <PrefsVendeurs v={P.vendeur} users={utilisateurs} />
              <ReglagesBlocs onglet="preferences" prefs={P} ids={["execution", "livrer"]} />
            </div>
            <div className="pf-col">
              <PrefsPaiement p={P.paiement} modes={modes.map((m) => ({ code: m, label: libellePaiement(tenant.settings, m) }))} actifs={O.complements.paiements} />
              <ReglagesBlocs onglet="preferences" prefs={P} ids={["attente"]} />
            </div>
          </div>
        )}

        {tab.key === "ticket" && (
          <div className="pf-trois pf-ticket">
            <input type="hidden" name="t_present" value="1" />
            <div className="pf-col">
              <ReglagesBlocs onglet="ticket" prefs={P} ids={["tkt"]} avant={{ tkt: (
                <>
                  <div className="field pf-ligne" style={{ marginLeft: 0 }}>
                    <label htmlFor="t_mise">Modèle</label>
                    <select id="t_mise" name="t_mise" defaultValue={M.mise ?? ""}>
                      <option value="">Défaut entreprise</option>
                      <optgroup label="Modèles proposés">{misesDe(tenant.settings.company).filter((x) => !x.sansPrix && x.fourni).map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}</optgroup>
                      {misesDe(tenant.settings.company).some((x) => !x.fourni) && <optgroup label="Modèles de l'entreprise">{misesDe(tenant.settings.company).filter((x) => !x.sansPrix && !x.fourni).map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}</optgroup>}
                    </select>
                  </div>
                  <div className="field pf-ligne" style={{ marginLeft: 0 }}>
                    <label htmlFor="copies">Exemplaires</label>
                    <input id="copies" name="copies" type="number" min={1} max={5} defaultValue={P.copies} />
                  </div>
                </>
              ) }} modeles={modelesImpression} />
              <ReglagesBlocs onglet="ticket" prefs={P} ids={["facture", "devis"]} modeles={modelesImpression} />
            </div>
            <div className="pf-col">
              <ReglagesBlocs onglet="ticket" prefs={P} ids={["optpres"]} avant={{ optpres: (
                <>
                  <Check name="t_showLogo" label="Impression du logo" checked={M.showLogo} />
                  <Check name="t_showSeller" label="Nom du vendeur" checked={M.showSeller} />
                  <Check name="t_showCustomer" label="Nom du client" checked={M.showCustomer} />
                  <Check name="t_showVatDetail" label="Détail de la TVA" checked={M.showVatDetail} />
                  <Check name="t_showHash" label="Empreinte du ticket" checked={M.showHash} />
                </>
              ) }} modeles={modelesImpression} />
              <ReglagesBlocs onglet="ticket" prefs={P} ids={["langue"]} modeles={modelesImpression} />
            </div>
            <div className="pf-col">
              <section className="pf-bloc">
                <h3 className="se-sub">Modèle propre à cette caisse</h3>
                <Check name="ownTicket" label="Utiliser un modèle propre à cette caisse" checked={P.ownTicket} />
                <div className="field pf-ligne" style={{ marginLeft: 0 }}>
                  <label htmlFor="t_header">En-tête</label>
                  <input id="t_header" name="t_header" defaultValue={M.header} placeholder={tenant.name} maxLength={60} />
                </div>
              </section>
              <ReglagesBlocs onglet="ticket" prefs={P} ids={["msgjour"]} modeles={modelesImpression} apres={{ msgjour: (
                <div className="field pf-ligne" style={{ marginLeft: 0 }}>
                  <label htmlFor="t_footer">Pied</label>
                  <input id="t_footer" name="t_footer" defaultValue={M.footer} maxLength={300} />
                </div>
              ) }} />
            </div>
          </div>
        )}

        {tab.key === "gestion" && (
          <div className="pf-trois">
            <div className="pf-col">
              <section className="pf-bloc">
                <h3 className="se-sub">Stock et ventes</h3>
                <div className="field pf-ligne" style={{ marginLeft: 0 }}>
                  <label htmlFor="stockNegatif">Vente sans stock</label>
                  <select id="stockNegatif" name="stockNegatif" defaultValue={O.gestion.stockNegatif}>
                    <option value="autoriser">Autoriser</option><option value="avertir">Avertir</option><option value="bloquer">Bloquer</option>
                  </select>
                </div>
                <Check name="afficherStock" label="Afficher le stock sur les touches articles" checked={O.complements.afficherStock} />
              </section>
              <section className="pf-bloc">
                <h3 className="se-sub">Accès</h3>
                <div className="field pf-ligne" style={{ marginLeft: 0 }}>
                  <label htmlFor="verrouillageMin">Verrouillage (min)</label>
                  <input id="verrouillageMin" name="verrouillageMin" type="number" min={0} max={240} defaultValue={O.gestion.verrouillageMin} />
                </div>
                <Check name="parametrageCaisse" label="Paramétrage depuis la caisse" checked={O.gestion.parametrageCaisse} />
              </section>
              <section className="pf-bloc">
                <h3 className="se-sub">Retours</h3>
                <div className="field pf-ligne" style={{ marginLeft: 0 }}>
                  <label htmlFor="retourMode">Retour client</label>
                  <select id="retourMode" name="retourMode" defaultValue={O.retours.mode}>
                    <option value="controle">Avec contrôle</option>
                    <option value="libre">Sans contrôle</option>
                  </select>
                </div>
                <div className="field pf-ligne" style={{ marginLeft: 0 }}><label htmlFor="delaiJours">Délai (jours, 0 = illimité)</label><input id="delaiJours" name="delaiJours" type="number" min={0} max={3650} defaultValue={O.retours.delaiJours} /></div>
              </section>
              <ReglagesBlocs onglet="gestion" prefs={P} ids={["demarque"]} />
            </div>
            <div className="pf-col">
              <ReglagesBlocs onglet="gestion" prefs={P} ids={["remises"]} />
            </div>
            <div className="pf-col">
              <section className="pf-bloc">
                <h3 className="se-sub">Plafonds de la caisse</h3>
                <div className="field pf-ligne" style={{ marginLeft: 0 }}><label htmlFor="ligneMaxPct">Maxi par ligne (%)</label><input id="ligneMaxPct" name="ligneMaxPct" type="number" min={0} max={100} step="0.5" defaultValue={O.remise.ligneMaxPct} /></div>
                <div className="field pf-ligne" style={{ marginLeft: 0 }}><label htmlFor="ticketMaxPct">Maxi sur le ticket (%)</label><input id="ticketMaxPct" name="ticketMaxPct" type="number" min={0} max={100} step="0.5" defaultValue={O.remise.ticketMaxPct} /></div>
                <Check name="offrir" label="Offrir un article" checked={O.remise.offrir} />
              </section>
              <ReglagesBlocs onglet="gestion" prefs={P} ids={["seuils"]} />
            </div>
          </div>
        )}

        {tab.key === "miseenforme" && (
          <div className="pf-blocs">
            <div className="pf-col"><ReglagesBlocs onglet="miseenforme" prefs={P} colonne={0} /></div>
            <div className="pf-col"><ReglagesBlocs onglet="miseenforme" prefs={P} colonne={1} /></div>
          </div>
        )}

        {tab.key === "impression" && (
          <>
            <div className="pf-blocs">
              <div className="pf-col"><ReglagesBlocs onglet="impression" prefs={P} ids={["clotures", "reglements"]} modeles={modelesImpression} /></div>
              <div className="pf-col"><ReglagesBlocs onglet="impression" prefs={P} ids={["stats"]} modeles={modelesImpression} /></div>
            </div>
            <div style={{ marginTop: ".6rem" }}><ReglagesBlocs onglet="impression" prefs={P} ids={["bons"]} modeles={modelesImpression} /></div>
          </>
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
