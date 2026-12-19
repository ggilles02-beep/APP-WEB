import { FUSEAU } from "@/lib/fuseau";
import { FUSEAU_SQL } from "@/lib/fuseau-sql";
import { codesExistants } from "@/lib/codes";
import { tauxProposes, tvaDossier } from "@/lib/tva";
import { famillesComptables, usageFamillesComptables } from "@/lib/familles-comptables";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import { libellePaiement } from "@/lib/modes-paiement";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { and, asc, desc, eq, isNotNull, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { EVENT_TYPES } from "@/lib/events";
import { PAYMENT_LABELS, type TenantSettings } from "@/lib/metiers";
import { todayParis } from "@/lib/encaissements";
import {
  LISTES, LISTES_ARTICLES, LISTES_PARAM_ARTICLES, SOCIETE_BASE, ONGLETS_RUBRIQUE, PARENT_RUBRIQUE, comptesFor, listesFor, listesArticlesFor, listesArticlesItems, listesItems, masquesFor, dimensionsFor, grillesFor, MAX_DIMENSIONS, type ListeKey, type ListeArticleKey, etablissementsFor, findRubrique, soc,
  type SocField, type SocRubrique,
} from "@/lib/societe";
import { FecPage } from "./FecPage";
import { ValuesTable } from "@/components/ValuesTable";
import { MasquesTable } from "@/components/MasquesTable";
import { importData, saveComptes, saveFamillesComptables, saveCoordonnees, saveEtablissements, creerExemplePAP, saveDimensions, saveMasques, saveListes, saveListesArticles, saveRubrique, saveTvaDossier } from "../actions";

type SP = Record<string, string | undefined>;
const rate = (r: number) => `${(r / 100).toLocaleString("fr-FR")} %`;

export default async function SocietePage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<SP> }) {
  const { slug: slugUrl } = await params;
  const sp = await searchParams;
  const parent = PARENT_RUBRIQUE[slugUrl];
  if (parent) {
    const q = new URLSearchParams(Object.entries(sp).filter(([, v]) => v !== undefined) as [string, string][]);
    q.set("onglet", slugUrl);
    redirect(`${SOCIETE_BASE}/${parent}?${q.toString()}`);
  }
  const onglets = ONGLETS_RUBRIQUE[slugUrl];
  const slug = onglets?.some((o) => o.slug === sp.onglet) ? (sp.onglet as string) : onglets?.some((o) => o.slug === slugUrl) ? slugUrl : onglets?.[0]?.slug ?? slugUrl;
  const { user, tenant } = await requireManager();
  const found = findRubrique(slug);
  if (!found || found.rub.kind === "soon") notFound();
  const { group } = found;
  const rub = found.rub;
  const rubTitre = findRubrique(slugUrl)?.rub ?? rub;
  const s = tenant.settings;

  let body: React.ReactNode;
  if (rub.kind === "form") body = (
    <>
      <GenericForm rub={rub} s={s} exist={rub.slug === "clients" ? await codesExistants(tenant.id) : undefined} />
      {rub.slug === "preferences" && <TvaDossierForm s={s} tenantId={tenant.id} />}
    </>
  );
  else if (slug === "coordonnees") body = <Coordonnees s={s} name={tenant.name} />;
  else if (slug === "comptes") body = <ComptesForm s={s} />;
  else if (slug === "familles-comptables") body = await FamillesComptablesPage({ tenantId: tenant.id, erreur: sp.erreur });
  else if (slug === "passation") body = <Passation s={s} />;
  else if (slug === "fec") body = await FecPage({ s, tenantId: tenant.id, du: sp.du, au: sp.au });
  else if (slug === "etablissements") body = <Etablissements s={s} />;
  else if (slug === "listes-clients") body = await Listes({ s, tenantId: tenant.id });
  else if (slug === "listes-articles") body = await ListesArticles({ s, tenantId: tenant.id });
  else if (slug === "fournisseurs") redirect("/app/data/fournisseurs"); // fournisseurs dans la table tiers (Data › Fournisseurs)
  else if (slug === "dimensions")
    body = (
      <>
        {sp.exemple && <p className="ok">✅ Jeu d&apos;exemple : {sp.exemple === "0" ? "déjà présent" : `${sp.exemple} articles dimensionnés créés`}. Va dans Gestion &gt; Catalogue &gt; Articles et prix.</p>}
        {await Dimensions({ s, metier: tenant.metier, tenantId: tenant.id })}
        {tenant.metier === "detail" && (
          <form action={creerExemplePAP} className="dim-exemple">
            <span>Jeu d&apos;exemple prêt-à-porter</span>
            <button className="btn btn-sm">Créer le jeu d&apos;exemple</button>
          </form>
        )}
      </>
    );
  else if (slug === "masques") body = await MasquesPage({ s, metier: tenant.metier, tenantId: tenant.id });
  else if (slug === "import") body = <Import sp={sp} />;
  else if (slug === "export") body = <Export s={s} />;
  else if (slug === "utilisateurs") body = await Utilisateurs({ s, tenantId: tenant.id, me: user.id });
  else if (slug === "journal") body = await Journal({ tenantId: tenant.id, sp });
  else notFound();

  const errors: Record<string, string> = {
    champs: "Nom, e-mail et mot de passe (10 caractères minimum) sont obligatoires.",
    email: "Un compte existe déjà avec cette adresse e-mail.",
    mdp: "Le nouveau mot de passe doit faire au moins 10 caractères.",
    pin: "Le code serveur doit faire 4 à 6 chiffres, sans répétition ni suite évidente (1111, 1234…).",
    fichier: "Choisis un fichier CSV.",
    "longueur-borne": "La longueur d'un code doit être comprise entre 3 et 10 chiffres.",
    "longueur-baisse": "Des codes existent déjà : leur longueur ne peut plus être réduite, seulement agrandie.",
    "seuil-maxi": "Le seuil maxi doit être supérieur au seuil bas (ou 0 pour ne pas en avoir).",
    "tva-aucune": "Coche au moins un taux de TVA disponible.",
    "compte-borne": "La longueur des comptes doit être comprise entre 6 et 10 chiffres.",
    "compte-baisse": "La longueur des comptes ne peut plus être réduite, seulement agrandie.",
    "compte-confirm": "Coche la confirmation pour agrandir la longueur des comptes.",
    "compte-long": "Un compte saisi dépasse la longueur des comptes réglée.",
    "longueur-confirm": "Coche la confirmation pour agrandir la longueur des codes.",
    taille: "Fichier trop volumineux (2 Mo maximum).",
  };
  return (
    <>
      <p className="muted soc-path">Paramètres société › {group.label}</p>
      <h1>{rubTitre.label}</h1>
      {onglets && (
        <div className="tabs">
          {onglets.map((o) => <Link key={o.slug} href={`${SOCIETE_BASE}/${slugUrl}?onglet=${o.slug}`} className={`tab${o.slug === slug ? " on" : ""}`}>{o.label}</Link>)}
        </div>
      )}
      {sp.ok && slug !== "import" && <p className="ok">✅ Enregistré</p>}
      {sp.err && errors[sp.err] && <p className="error">{errors[sp.err]}</p>}
      {sp.doublon && <p className="error">Doublon possible : même nom que {sp.doublon}.</p>}
      {body}
    </>
  );
}

// ---------- Formulaire générique ----------
function Applied({ f }: { f: SocField }) {
  if (f.hint) return <small>{f.hint}{!f.applied && " Bientôt pris en compte."}</small>;
  return f.applied ? null : <small>Bientôt pris en compte</small>;
}
function GenericForm({ rub, s, exist }: { rub: SocRubrique; s: TenantSettings; exist?: { client: number; fournisseur: number } }) {
  const fields = rub.fields ?? [];
  return (
    <form action={saveRubrique} className="card soc-card">
      <input type="hidden" name="slug" value={rub.slug} />
      {rub.intro && <p className="muted">{rub.intro}</p>}
      <div className={rub.slug === "preferences" ? "grid2 pref-serre" : "grid2"}>
        {fields.map((f) => {
          const v = soc(s, rub.slug, f.key) ?? (rub.slug === "preferences" ? soc(s, "defaut", f.key) : undefined);
          if (f.type === "bool")
            return (
              <label key={f.key} className="chk" style={{ gridColumn: "1 / -1" }}>
                <input type="checkbox" name={f.key} defaultChecked={v === true} />
                <span>{f.label}<Applied f={f} /></span>
              </label>
            );
          const opts = f.options === "vat" ? s.vatRates.map((r) => [String(r), rate(r)]) : f.options === "payment" ? s.paymentMethods.map((m) => [m, libellePaiement(s, m)]) : (f.options ?? []).map((o) => [o, o]);
          return (
            <div key={f.key} className="field" style={f.type === "textarea" ? { gridColumn: "1 / -1" } : undefined}>
              <label>{f.label}{f.suffix && <span className="muted"> ({f.suffix})</span>}</label>
              {f.type === "select" ? (
                <select name={f.key} defaultValue={String(v ?? opts[0]?.[0] ?? "")}>
                  {opts.map(([val, lab]) => <option key={val} value={val}>{lab}</option>)}
                </select>
              ) : f.type === "textarea" ? (
                <textarea name={f.key} rows={4} defaultValue={String(v ?? "")} />
              ) : (
                <input name={f.key} type={f.type === "number" ? "number" : f.type} step={f.key.startsWith("longueur") ? 1 : "any"} {...(f.key.startsWith("longueur") ? { min: exist && (f.key === "longueurF" ? exist.fournisseur : exist.client) > 0 ? Number(v ?? 0) || 3 : 3, max: 10 } : {})} defaultValue={v === undefined ? "" : String(v)} />
              )}
              <span className="soc-hint"><Applied f={f} /></span>
            </div>
          );
        })}
      </div>
      {exist && (exist.client > 0 || exist.fournisseur > 0) && (
        <label className="chk"><input type="checkbox" name="confirmLongueur" /><span>Je confirme l'agrandissement d'une longueur de code : {exist.client} code(s) client et {exist.fournisseur} code(s) fournisseur existent déjà, ils ne changent pas, et la longueur ne pourra plus diminuer.</span></label>
      )}
      <button className="btn btn-primary">Enregistrer</button>
    </form>
  );
}

// ---------- TVA du dossier (Paramètres par défaut > Préférences) ----------
async function TvaDossierForm({ s, tenantId }: { s: TenantSettings; tenantId: string }) {
  const dossier = tvaDossier(s);
  const suivent = Number((await db.execute(sql`select count(*)::int as n from products where tenant_id = ${tenantId} and coalesce(profile ->> 'tvaPropre', '') <> 'true'`)).rows[0]?.n ?? 0);
  const propres = Number((await db.execute(sql`select count(*)::int as n from products where tenant_id = ${tenantId} and coalesce(profile ->> 'tvaPropre', '') = 'true'`)).rows[0]?.n ?? 0);
  const taux = tauxProposes(s);
  return (
    <form action={saveTvaDossier} className="card soc-card tva-dossier" style={{ marginTop: ".6rem" }}>
      <h3 style={{ margin: "0 0 .3rem" }}>TVA du dossier</h3>
      <table className="tva-table">
        <thead><tr><th></th>{taux.map((r) => <th key={r}>{rate(r)}</th>)}</tr></thead>
        <tbody>
          <tr><th>Disponible</th>{taux.map((r) => <td key={r}><input type="checkbox" name={`vr_${r}`} defaultChecked={s.vatRates.includes(r)} aria-label={`Taux ${rate(r)} disponible`} /></td>)}</tr>
          <tr><th>TVA du dossier (proposée pour un nouvel article)</th>{taux.map((r) => <td key={r}><input type="radio" name="vatDefault" value={r} defaultChecked={r === dossier} aria-label={`TVA du dossier ${rate(r)}`} /></td>)}</tr>
        </tbody>
      </table>
      <div className="tva-pied"><button className="btn btn-primary">Enregistrer la TVA</button><small className="muted">{suivent} article(s) suivent la TVA du dossier ; {propres} article(s) ont un taux propre.</small></div>
    </form>
  );
}

// ---------- Coordonnées ----------
function Coordonnees({ s, name }: { s: TenantSettings; name: string }) {
  const sh = s.shop ?? {};
  const c = (s.company?.coordonnees ?? {}) as Record<string, string>;
  const F = ({ n, l, v, wide, type }: { n: string; l: string; v?: string; wide?: boolean; type?: string }) => (
    <div className="field" style={wide ? { gridColumn: "1 / -1" } : undefined}><label>{l}</label><input name={n} type={type} defaultValue={v} /></div>
  );
  return (
    <form action={saveCoordonnees} className="card soc-card">
      <p className="muted">Identité de la société. L'enseigne, la raison sociale, l'adresse, le SIRET et le n° de TVA sont imprimés sur les tickets.</p>
      <div className="grid2">
        <F n="code" l="Code société" v={c.code} />
        <F n="forme" l="Forme juridique" v={c.forme} />
        <div className="field"><label>Enseigne</label><input name="name" defaultValue={name} required /></div>
        <F n="legalName" l="Raison sociale" v={sh.legalName} />
      </div>
      <fieldset className="soc-group"><legend>Adresse</legend>
        <div className="grid2">
          <F n="address" l="Adresse" v={sh.address} />
          <F n="zip" l="Code postal" v={sh.zip} />
          <F n="address2" l="Adresse (suite)" v={c.address2} />
          <F n="city" l="Ville" v={sh.city} />
          <F n="address3" l="Adresse (suite)" v={c.address3} />
          <F n="pays" l="Pays" v={c.pays || "France"} />
          <F n="division" l="Division territoriale" v={c.division} />
        </div>
      </fieldset>
      <fieldset className="soc-group"><legend>Contact</legend>
        <div className="grid2">
          <F n="phone" l="Téléphone" v={sh.phone} />
          <F n="email" l="E-mail" v={c.email} type="email" />
          <F n="fax" l="Fax" v={c.fax} />
          <F n="web" l="Site internet" v={c.web} />
          <F n="contact" l="Contact" v={c.contact} />
        </div>
      </fieldset>
      <fieldset className="soc-group"><legend>Identification</legend>
        <div className="grid2">
          <F n="vatNumber" l="N° TVA intracom. (NIF)" v={sh.vatNumber} />
          <F n="naf" l="Code APE / NAF" v={c.naf} />
          <F n="siret" l="SIRET" v={sh.siret} />
          <F n="capital" l="Capital" v={c.capital} />
          <F n="rcs" l="RCS / RM" v={c.rcs} />
          <F n="texteJuridique" l="Texte juridique" v={c.texteJuridique} />
        </div>
      </fieldset>
      <button className="btn btn-primary">Enregistrer</button>
    </form>
  );
}

// ---------- Comptes comptables ----------
function ComptesForm({ s }: { s: TenantSettings }) {
  const c = comptesFor(s);
  const Acc = ({ n, v }: { n: string; v: string }) => <input name={n} defaultValue={v} className="acc" inputMode="numeric" />;
  return (
    <form action={saveComptes} className="card dim-page">
      <div className="grid2">
        <div className="field"><label>Nombre de chiffres des comptes (6 à 10, ne peut qu'augmenter)</label><input name="longueur" type="number" min={c.longueur} max={10} defaultValue={c.longueur} className="acc" /></div>
        <label className="chk"><input type="checkbox" name="confirmLongueur" /><span>Je confirme l'agrandissement : tous les comptes (généraux et familles comptables) sont complétés de zéros à droite, et la longueur ne pourra plus diminuer.</span></label>
        <div className="field"><label>Code du journal des ventes</label><Acc n="journal" v={c.journal} /></div>
        <div className="field"><label>Compte client divers</label><Acc n="clientDivers" v={c.clientDivers} /></div>
      </div>
      <div className="dim-cols">
        <section className="dim-panel">
      <h3>Ventes et TVA, par taux</h3>
      <table className="list soc-table">
        <thead><tr><th>Taux</th><th>Compte de ventes (HT)</th><th>Compte de TVA collectée</th></tr></thead>
        <tbody>
          {s.vatRates.map((r) => (
            <tr key={r}><td>{rate(r)}</td><td><Acc n={`v_${r}`} v={c.ventes[r]} /></td><td><Acc n={`t_${r}`} v={c.tva[r]} /></td></tr>
          ))}
        </tbody>
      </table>
        </section>
        <section className="dim-panel">
      <h3>Règlements</h3>
      <table className="list soc-table">
        <thead><tr><th>Mode de paiement</th><th>Compte de trésorerie</th></tr></thead>
        <tbody>
          {s.paymentMethods.map((m) => <tr key={m}><td>{libellePaiement(s, m)}</td><td><Acc n={`r_${m}`} v={c.reglements[m]} /></td></tr>)}
        </tbody>
      </table>
        </section>
      </div>
      <h3>Comptes auxiliaires des clients et des fournisseurs</h3>
      <div className="grid2">
        <div className="field"><label>Compte collectif clients</label><Acc n="collectifClient" v={c.collectifClient} /></div>
        <div className="field"><label>Compte collectif fournisseurs</label><Acc n="collectifFournisseur" v={c.collectifFournisseur} /></div>
        <div className="field"><label>Préfixe auxiliaire clients</label><input name="auxPrefixeClient" defaultValue={c.auxPrefixeClient} className="acc" maxLength={6} /></div>
        <div className="field"><label>Préfixe auxiliaire fournisseurs</label><input name="auxPrefixeFournisseur" defaultValue={c.auxPrefixeFournisseur} className="acc" maxLength={6} /></div>
        <div className="field"><label>Longueur du code auxiliaire</label><input name="auxLongueur" type="number" min={3} max={10} defaultValue={c.auxLongueur} className="acc" /></div>
        <label className="se-chk"><input type="checkbox" name="auxAuto" defaultChecked={c.auxAuto} /> Code auxiliaire automatique (sinon saisi à la main, unique)</label>
      </div>
      <h3>Écarts de caisse</h3>
      <div className="grid2">
        <div className="field"><label>Excédent de caisse</label><Acc n="ecartPlus" v={c.ecartPlus} /></div>
        <div className="field"><label>Manque de caisse</label><Acc n="ecartMoins" v={c.ecartMoins} /></div>
      </div>
      <button className="btn btn-primary">Enregistrer</button>
    </form>
  );
}

// ---------- Passation comptable ----------
function Passation({ s }: { s: TenantSettings }) {
  const today = todayParis();
  const first = today.slice(0, 8) + "01";
  const logiciel = String(soc(s, "comptables", "logiciel") ?? "EBP");
  return (
    <div className="card soc-card">
      <p className="muted">
        Génère les écritures du journal des ventes (une écriture par jour : règlements au débit, ventes HT et TVA au crédit), à importer dans ton logiciel de comptabilité
        ({logiciel}, ou tout logiciel qui accepte un fichier CSV). Les comptes se règlent dans <Link href={`${SOCIETE_BASE}/comptes`}>Comptes comptables</Link>.
      </p>
      <form action="/app/societe-fichiers" method="get" className="grid2">
        <input type="hidden" name="type" value="passation" />
        <div className="field"><label>Du</label><input type="date" name="du" defaultValue={first} required /></div>
        <div className="field"><label>Au</label><input type="date" name="au" defaultValue={today} required /></div>
        <div className="field">
          <label>Format</label>
          <select name="format" defaultValue="csv">
            <option value="csv">CSV (Date ; Journal ; Compte ; Pièce ; Libellé ; Débit ; Crédit)</option>
            <option value="txt">Texte à largeur fixe (import ASCII)</option>
          </select>
        </div>
        <div className="field" style={{ alignSelf: "end" }}><button className="btn btn-primary">Télécharger les écritures</button></div>
      </form>
      <p className="muted" style={{ fontSize: ".85rem" }}>Dans {logiciel} : menu d'import des écritures, puis choisis le fichier téléchargé ; colonnes séparées par des points-virgules, dates au format JJ/MM/AAAA.</p>
    </div>
  );
}

// ---------- Établissements et dépôts ----------
function Etablissements({ s }: { s: TenantSettings }) {
  const { etablissements, depots } = etablissementsFor(s);
  const eRows = [...etablissements, { code: "", name: "", address: "", zip: "", city: "", siret: "" }];
  const dRows = [...depots, { code: "", name: "", etablissement: etablissements[0]?.code ?? "" }];
  return (
    <form action={saveEtablissements} className="card dim-page">
      <div className="dim-cols">
        <section className="dim-panel">
      <h3>Établissements</h3>
      <div className="table-wrap">
        <table className="list soc-table">
          <thead><tr><th>Code</th><th>Nom</th><th>Adresse</th><th>CP</th><th>Ville</th><th>SIRET</th></tr></thead>
          <tbody>
            {eRows.map((e, i) => (
              <tr key={i}>
                <td><input name="e_code" defaultValue={e.code} className="acc" placeholder={e.code ? "" : "Nouveau"} /></td>
                <td><input name="e_name" defaultValue={e.name} /></td>
                <td><input name="e_address" defaultValue={e.address} /></td>
                <td><input name="e_zip" defaultValue={e.zip} className="acc" /></td>
                <td><input name="e_city" defaultValue={e.city} /></td>
                <td><input name="e_siret" defaultValue={e.siret} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
        </section>
        <section className="dim-panel">
      <h3>Dépôts</h3>
      <div className="table-wrap">
        <table className="list soc-table">
          <thead><tr><th>Code</th><th>Nom</th><th>Établissement</th></tr></thead>
          <tbody>
            {dRows.map((d, i) => (
              <tr key={i}>
                <td><input name="d_code" defaultValue={d.code} className="acc" placeholder={d.code ? "" : "Nouveau"} /></td>
                <td><input name="d_name" defaultValue={d.name} /></td>
                <td>
                  <select name="d_etab" defaultValue={d.etablissement}>
                    {etablissements.map((e) => <option key={e.code} value={e.code}>{e.code} · {e.name}</option>)}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
        </section>
      </div>
      <button className="btn btn-primary" style={{ marginTop: ".5rem" }}>Enregistrer</button>
    </form>
  );
}

// ---------- Listes de choix de la fiche client ----------
async function Listes({ s, tenantId }: { s: TenantSettings; tenantId: string }) {
  const l = listesItems(s);
  const custs = await db.query.customers.findMany({ where: and(eq(schema.customers.tenantId, tenantId), eq(schema.customers.type, "client")), columns: { profile: true } });
  const champ: Record<ListeKey, string> = { civilites: "civilite", formes: "legalForm", pays: "country", regions: "region", nationalites: "nationality", langues: "language", zones: "zone", origines: "origin", secteurs: "sector" };
  const used = (k: ListeKey) => [...new Set(custs.map((c) => (c.profile as Record<string, unknown>)?.[champ[k]]).filter((v): v is string => typeof v === "string" && !!v))];
  return (
    <form action={saveListes} className="card dim-page pleine">
      <div className="vt-grid pleine-zone vt-serre">
        {(Object.keys(LISTES) as ListeKey[]).map((k) => (
          <ValuesTable key={k} name={k} title={LISTES[k].label} initial={l[k]} used={used(k)} withCode={false} />
        ))}
      </div>
      <button className="btn btn-primary">Enregistrer</button>
    </form>
  );
}

async function ListesArticles({ s, tenantId }: { s: TenantSettings; tenantId: string }) {
  const l = listesArticlesItems(s);
  const prods = await db.query.products.findMany({ where: eq(schema.products.tenantId, tenantId), columns: { profile: true } });
  const champ: Record<ListeArticleKey, string> = { rayons: "rayon", familles: "famille", saisons: "saison", marques: "marque", collections: "collection", divisions: "division", tailles: "taille", couleurs: "couleur", etiquettes: "etiquette", tarifs: "categorieTarif", unites: "unite", valeursOptions: "valeursOptions" };
  const used = (k: ListeArticleKey) => [...new Set(prods.map((p) => p.profile[champ[k]]).filter((v): v is string => typeof v === "string" && !!v))];
  return (
    <form action={saveListesArticles} className="card dim-page pleine">
      <div className="vt-grid pleine-zone vt-serre">
        {(Object.keys(LISTES_ARTICLES) as ListeArticleKey[]).filter((k) => !LISTES_PARAM_ARTICLES.includes(k)).map((k) => (
          <ValuesTable key={k} name={k} title={LISTES_ARTICLES[k].label} initial={l[k]} used={used(k)} hint={LISTES_ARTICLES[k].hint} />
        ))}
      </div>
      <button className="btn btn-primary">Enregistrer</button>
    </form>
  );
}


async function Dimensions({ s, metier, tenantId }: { s: TenantSettings; metier: string; tenantId: string }) {
  const { actif, nb, noms } = dimensionsFor(s, metier);
  const grilles = [...grillesFor(s, metier), { code: "", label: "", dim: 1, values: [] as string[], items: [] }];
  const kids = await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenantId), isNotNull(schema.products.parentId)), columns: { variant: true } });
  const used = [...new Set(kids.flatMap((k) => k.variant?.values ?? []))];
  const parents = await db.query.products.findMany({ where: eq(schema.products.tenantId, tenantId), columns: { profile: true } });
  const usedMasques = [...new Set(parents.map((p) => p.profile.masque).filter((v): v is string => typeof v === "string" && !!v))];
  return (
    <form action={saveDimensions} className="card dim-page">
      <div className="dim-top">
        <label className="chk">
          <input type="checkbox" name="actif" defaultChecked={actif} />
          <span>Utiliser les dimensions</span>
        </label>
        <div className="field">
          <label htmlFor="nb">Nombre de dimensions</label>
          <select id="nb" name="nb" defaultValue={nb}>{Array.from({ length: MAX_DIMENSIONS }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select>
        </div>
        {noms.map((n, i) => (
          <div key={i} className="field"><label htmlFor={`nom${i}`}>Dimension {i + 1}</label><input id={`nom${i}`} name={`nom${i}`} defaultValue={n} /></div>
        ))}
        <button className="btn btn-primary">Enregistrer</button>
      </div>
      <div className="dim-cols dim-un">
        <section className="dim-panel">
          <h3>Grilles</h3>
      <div className="dim-grilles">
        {grilles.map((g, i) => (
          <div key={i} className={`dim-grille ${g.code ? "" : "new"}`}>
            <input type="hidden" name="g_idx" value={i} />
            {!g.code && <p className="dim-new">Nouvelle grille</p>}
            <div className="dim-grille-head">
              <div className="field"><label htmlFor={`gc${i}`}>Code</label><input id={`gc${i}`} name="g_code" defaultValue={g.code} placeholder={g.code ? "" : "Ex. LONGUEURS"} /></div>
              <div className="field"><label htmlFor={`gl${i}`}>Libellé</label><input id={`gl${i}`} name="g_label" defaultValue={g.label} /></div>
              <div className="field">
                <label htmlFor={`gd${i}`}>Dimension</label>
                <select id={`gd${i}`} name="g_dim" defaultValue={g.dim}>{noms.map((n, j) => <option key={j} value={j + 1}>{j + 1} · {n}</option>)}</select>
              </div>
            </div>
            <ValuesTable name={`gv${i}`} initial={g.items ?? []} used={used} />
          </div>
        ))}
      </div>
        </section>
      </div>
    </form>
  );
}

async function MasquesPage({ s, metier, tenantId }: { s: TenantSettings; metier: string; tenantId: string }) {
  const { nb, noms } = dimensionsFor(s, metier);
  const parents = await db.query.products.findMany({ where: eq(schema.products.tenantId, tenantId), columns: { profile: true } });
  const usedMasques = [...new Set(parents.map((p) => p.profile.masque).filter((v): v is string => typeof v === "string" && !!v))];
  return (
    <form action={saveMasques} className="card dim-page">
      {grillesFor(s, metier).map((g) => <input key={g.code} type="hidden" name="vg" value={`${g.code}:${g.dim}`} />)}
      <div className="dim-top"><h3 style={{ margin: 0 }}>Masques de dimensions</h3><button className="btn btn-primary">Enregistrer</button></div>
      <div className="dim-panel dim-pleine">
        <MasquesTable initial={masquesFor(s, metier)} grilles={grillesFor(s, metier).map((g) => ({ code: g.code, label: g.label, dim: g.dim, n: g.values.length }))} noms={noms} max={nb} used={usedMasques} />
      </div>
    </form>
  );
}

// ---------- Import ----------
function Import({ sp }: { sp: SP }) {
  return (
    <>
      {sp.ok && <p className="ok">✅ Import terminé : {sp.crees ?? 0} {sp.type === "clients" ? "client(s)" : "article(s)"} créé(s), {sp.ignores ?? 0} ligne(s) ignorée(s). {sp.rapport && <a href={`/app/rapport?id=${sp.rapport}`}>Revoir le rapport imprimable</a>}</p>}
      <div className="soc-two">
        <form action={importData} className="card">
          <h3 style={{ marginTop: 0 }}>Articles</h3>
          <p className="muted">Fichier CSV (séparateur ; ou ,) avec une ligne d'en-tête. Colonnes reconnues : <b>nom</b>, <b>prix_ttc</b>, reference, tva (ex. 20), categorie, stock, prix_achat. Les catégories inconnues sont créées ; une référence déjà existante est ignorée.</p>
          <input type="hidden" name="kind" value="articles" />
          <div className="field"><input type="file" name="file" accept=".csv,text/csv" required /></div>
          <div className="soc-actions">
            <button className="btn btn-primary">Importer les articles</button>
            <a className="btn" href={`/app/societe-fichiers?type=modele-articles`}>Modèle de fichier</a>
          </div>
        </form>
        <form action={importData} className="card">
          <h3 style={{ marginTop: 0 }}>Clients</h3>
          <p className="muted">Colonnes reconnues : <b>nom</b>, email, telephone, notes. La mise en forme de « Formatage des zones clients » est appliquée.</p>
          <input type="hidden" name="kind" value="clients" />
          <div className="field"><input type="file" name="file" accept=".csv,text/csv" required /></div>
          <div className="soc-actions">
            <button className="btn btn-primary">Importer les clients</button>
            <a className="btn" href={`/app/societe-fichiers?type=modele-clients`}>Modèle de fichier</a>
          </div>
        </form>
      </div>
    </>
  );
}

// ---------- Export ----------
function Export({ s }: { s: TenantSettings }) {
  const today = todayParis();
  const first = today.slice(0, 8) + "01";
  const items = [
    { type: "articles", label: "Articles et prix", desc: "Catalogue complet : référence, catégorie, prix, TVA, stock." },
    ...(s.modules.clients ? [{ type: "clients", label: "Clients", desc: "Fichier clients (sans les clients anonymisés)." }] : []),
    { type: "categories", label: "Catégories d'articles", desc: "Nom, ordre, couleur, active ou non." },
  ];
  return (
    <>
      <div className="card soc-card">
        <h3 style={{ marginTop: 0 }}>Fichiers de base</h3>
        <ul className="soc-exports">
          {items.map((i) => (
            <li key={i.type}>
              <div><b>{i.label}</b><small className="muted">{i.desc}</small></div>
              <a className="btn" href={`/app/societe-fichiers?type=${i.type}`}>Télécharger (CSV)</a>
            </li>
          ))}
        </ul>
      </div>
      <form className="card soc-card" action="/app/societe-fichiers" method="get" style={{ marginTop: "1rem" }}>
        <h3 style={{ marginTop: 0 }}>Ventes sur une période</h3>
        <div className="grid2">
          <div className="field"><label>Du</label><input type="date" name="du" defaultValue={first} /></div>
          <div className="field"><label>Au</label><input type="date" name="au" defaultValue={today} /></div>
          <div className="field">
            <label>Contenu</label>
            <select name="type" defaultValue="tickets">
              <option value="tickets">Tickets (un ticket par ligne)</option>
              <option value="lignes">Lignes de tickets (un article par ligne)</option>
            </select>
          </div>
          <div className="field" style={{ alignSelf: "end" }}><button className="btn btn-primary">Télécharger (CSV)</button></div>
        </div>
      </form>
    </>
  );
}

// ---------- Utilisateurs et droits ----------
async function Utilisateurs({ s, tenantId, me }: { s: TenantSettings; tenantId: string; me: string }) {
  const members = await db.query.users.findMany({ where: eq(schema.users.tenantId, tenantId), orderBy: asc(schema.users.name) });
  return (
    <>
      <div className="card soc-card">
        <div className="row"><h3 style={{ margin: 0 }}>Utilisateurs</h3><span className="spacer" /><Link className="btn btn-primary" href="/app/parametres/societe/utilisateur">+ Nouvel utilisateur</Link></div>
        <table className="list" style={{ marginTop: ".8rem" }}>
          <thead><tr><th>Nom</th><th>E-mail</th><th>Rôle</th><th>Statut</th><th /></tr></thead>
          <tbody>
            {members.map((m) => (
              <tr key={m.id} style={m.active ? undefined : { opacity: .6 }}>
                <td><b>{m.name}</b>{m.id === me && <small className="muted"> (toi)</small>}</td>
                <td>{m.email}</td>
                <td>{m.role === "gerant" ? "Gérant" : "Vendeur"}</td>
                <td>{m.active ? "Actif" : "Désactivé"}</td>
                <td className="num"><Link className="btn" href={`/app/parametres/societe/utilisateur?id=${m.id}`}>Modifier</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="card soc-card" style={{ marginTop: "1rem" }}>
        <h3 style={{ marginTop: 0 }}>Droits</h3>
        <p className="muted">Les droits se règlent par profil (gérant, responsable, vendeur, caissier…), module par module et rubrique par rubrique.</p>
        <Link className="btn btn-primary" href="/app/parametres/societe/droits">Droits et autorisations</Link>
      </div>
    </>
  );
}

// ---------- Journal des évènements ----------
async function Journal({ tenantId, sp }: { tenantId: string; sp: SP }) {
  const valid = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : "");
  const auj = todayParis();
  const du = sp.du === undefined ? auj : valid(sp.du);
  const au = sp.au === undefined ? auj : valid(sp.au);
  const type = sp.type && EVENT_TYPES[sp.type] ? sp.type : "";
  const e = schema.events;
  const conds: SQL[] = [eq(e.tenantId, tenantId)];
  if (type) conds.push(eq(e.type, type));
  if (du) conds.push(sql`${e.createdAt} >= (${du}::date)::timestamp AT TIME ZONE ${FUSEAU_SQL}`);
  if (au) conds.push(sql`${e.createdAt} < ((${au}::date + 1))::timestamp AT TIME ZONE ${FUSEAU_SQL}`);
  const rows = await db.select().from(e).where(and(...conds)).orderBy(desc(e.createdAt)).limit(300);
  return (
    <>
      <form data-filtres className="card soc-card soc-filter" method="get">
        <div className="field"><label>Du</label><input type="date" name="du" defaultValue={du} /></div>
        <div className="field"><label>Au</label><input type="date" name="au" defaultValue={au} /></div>
        <div className="field">
          <label>Type</label>
          <select name="type" defaultValue={type}>
            <option value="">Tous</option>
            {Object.entries(EVENT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
      </form>
      <ZoneAjustee>
        <table className="list">
          <thead><tr><th>Date</th><th>Type</th><th>Utilisateur</th><th>Évènement</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td style={{ whiteSpace: "nowrap" }}>{r.createdAt.toLocaleString("fr-FR", { timeZone: FUSEAU, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}</td>
                <td><span className="badge">{EVENT_TYPES[r.type] ?? r.type}</span></td>
                <td>{r.userName || "—"}</td>
                <td>{r.message}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={4} className="muted">Aucun évènement pour ces critères.</td></tr>}
          </tbody>
        </table>
      </ZoneAjustee>
      <p className="muted" style={{ fontSize: ".85rem" }}>Les 300 derniers évènements sont affichés. Le journal ne peut être ni modifié ni effacé.</p>
    </>
  );
}

// ---------- Familles comptables des articles ----------
async function FamillesComptablesPage({ tenantId, erreur }: { tenantId: string; erreur?: string }) {
  const fams = await famillesComptables(tenantId);
  const usage = await usageFamillesComptables(tenantId);
  const Acc = ({ n, v }: { n: string; v: string }) => <input name={n} defaultValue={v} className="acc" inputMode="numeric" maxLength={12} />;
  const lignes = [...fams.map((f) => ({ f, id: f.id })), ...Array.from({ length: 2 }, () => ({ f: null as (typeof fams)[number] | null, id: "" }))];
  return (
    <form action={saveFamillesComptables} className="card dim-page pleine">
      {erreur && <p className="err">{erreur}</p>}
      <div className="table-wrap">
        <table className="list soc-table fc-table">
          <thead><tr><th>Code</th><th>Libellé</th><th>Ventes</th><th>Achats</th><th>TVA collectée</th><th>TVA déductible</th><th>Actif</th><th>Suppr.</th></tr></thead>
          <tbody>
            {lignes.map(({ f, id }, i) => (
              <tr key={id || `n${i}`}>
                <td><input type="hidden" name="fc_id" value={id} /><input name="fc_code" defaultValue={f?.code ?? ""} className="fc-code" maxLength={12} placeholder="Nouveau" /></td>
                <td><input name="fc_label" defaultValue={f?.label ?? ""} maxLength={60} /></td>
                <td><Acc n="fc_vente" v={f?.compteVente ?? ""} /></td>
                <td><Acc n="fc_achat" v={f?.compteAchat ?? ""} /></td>
                <td><Acc n="fc_tvav" v={f?.compteTvaVente ?? ""} /></td>
                <td><Acc n="fc_tvaa" v={f?.compteTvaAchat ?? ""} /></td>
                <td><input type="checkbox" name={`fc_actif_${i}`} defaultChecked={f ? f.active : true} /></td>
                <td>{f && <input type="checkbox" name={`fc_del_${i}`} disabled={(usage.get(f.code) ?? 0) > 0} title={(usage.get(f.code) ?? 0) > 0 ? "Des articles y sont rattachés" : "Supprimer"} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button className="btn btn-primary">Enregistrer</button>
    </form>
  );
}
