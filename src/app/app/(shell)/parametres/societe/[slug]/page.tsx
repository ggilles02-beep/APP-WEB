import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, desc, eq, isNotNull, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { EVENT_TYPES } from "@/lib/events";
import { PAYMENT_LABELS, type TenantSettings } from "@/lib/metiers";
import { todayParis } from "@/lib/encaissements";
import {
  DROITS, LISTES, LISTES_ARTICLES, SOCIETE_BASE, comptesFor, listesFor, listesArticlesFor, listesArticlesItems, listesItems, masquesFor, fournisseursFor, dimensionsFor, grillesFor, MAX_DIMENSIONS, type ListeKey, type ListeArticleKey, droitsVendeur, etablissementsFor, findRubrique, soc,
  type DroitKey, type SocField, type SocRubrique,
} from "@/lib/societe";
import { ValuesTable } from "@/components/ValuesTable";
import { MasquesTable } from "@/components/MasquesTable";
import { importData, saveComptes, saveCoordonnees, saveDroits, saveEtablissements, creerExemplePAP, saveDimensions, saveFournisseurs, saveListes, saveListesArticles, saveRubrique } from "../actions";

type SP = Record<string, string | undefined>;
const rate = (r: number) => `${(r / 100).toLocaleString("fr-FR")} %`;
const pay = (m: string) => PAYMENT_LABELS[m] ?? m;

export default async function SocietePage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<SP> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const { user, tenant } = await requireManager();
  const found = findRubrique(slug);
  if (!found || found.rub.kind === "soon") notFound();
  const { group, rub } = found;
  const s = tenant.settings;

  let body: React.ReactNode;
  if (rub.kind === "form") body = <GenericForm rub={rub} s={s} />;
  else if (slug === "coordonnees") body = <Coordonnees s={s} name={tenant.name} />;
  else if (slug === "comptes") body = <ComptesForm s={s} />;
  else if (slug === "passation") body = <Passation s={s} />;
  else if (slug === "etablissements") body = <Etablissements s={s} />;
  else if (slug === "listes-clients") body = await Listes({ s, tenantId: tenant.id });
  else if (slug === "listes-articles") body = await ListesArticles({ s, tenantId: tenant.id });
  else if (slug === "fournisseurs") body = <Fournisseurs s={s} />;
  else if (slug === "dimensions")
    body = (
      <>
        {sp.exemple && <p className="ok">✅ Jeu d&apos;exemple : {sp.exemple === "0" ? "déjà présent" : `${sp.exemple} articles dimensionnés créés`}. Va dans Gestion &gt; Catalogue &gt; Articles et prix.</p>}
        {await Dimensions({ s, metier: tenant.metier, tenantId: tenant.id })}
        {tenant.metier === "detail" && (
          <form action={creerExemplePAP} className="card soc-card" style={{ marginTop: "1rem" }}>
            <h3 style={{ marginTop: 0 }}>Jeu d&apos;exemple prêt-à-porter</h3>
            <p className="muted">Crée 3 articles génériques pour essayer tout de suite : un t-shirt (6 tailles × 3 coloris), un jean (4 tailles × 2 coloris) et des baskets (7 pointures × 2 coloris), chacun avec ses codes-barres et un peu de stock.</p>
            <button className="btn">Créer le jeu d&apos;exemple</button>
          </form>
        )}
      </>
    );
  else if (slug === "import") body = <Import sp={sp} />;
  else if (slug === "export") body = <Export s={s} />;
  else if (slug === "utilisateurs") body = await Utilisateurs({ s, tenantId: tenant.id, me: user.id });
  else if (slug === "journal") body = await Journal({ tenantId: tenant.id, sp });
  else notFound();

  const errors: Record<string, string> = {
    champs: "Nom, e-mail et mot de passe (8 caractères minimum) sont obligatoires.",
    email: "Un compte existe déjà avec cette adresse e-mail.",
    mdp: "Le nouveau mot de passe doit faire au moins 8 caractères.",
    fichier: "Choisis un fichier CSV.",
    taille: "Fichier trop volumineux (2 Mo maximum).",
  };
  return (
    <>
      <p className="muted soc-path">Paramètres société › {group.label}</p>
      <h1>{rub.label}</h1>
      {sp.ok && slug !== "import" && <p className="ok">✅ Enregistré</p>}
      {sp.err && errors[sp.err] && <p className="error">{errors[sp.err]}</p>}
      {body}
    </>
  );
}

// ---------- Formulaire générique ----------
function Applied({ f }: { f: SocField }) {
  if (f.hint) return <small>{f.hint}{!f.applied && " Bientôt pris en compte."}</small>;
  return f.applied ? null : <small>Bientôt pris en compte</small>;
}
function GenericForm({ rub, s }: { rub: SocRubrique; s: TenantSettings }) {
  const fields = rub.fields ?? [];
  return (
    <form action={saveRubrique} className="card soc-card">
      <input type="hidden" name="slug" value={rub.slug} />
      {rub.intro && <p className="muted">{rub.intro}</p>}
      <div className="grid2">
        {fields.map((f) => {
          const v = soc(s, rub.slug, f.key);
          if (f.type === "bool")
            return (
              <label key={f.key} className="chk" style={{ gridColumn: "1 / -1" }}>
                <input type="checkbox" name={f.key} defaultChecked={v === true} />
                <span>{f.label}<Applied f={f} /></span>
              </label>
            );
          const opts = f.options === "vat" ? s.vatRates.map((r) => [String(r), rate(r)]) : f.options === "payment" ? s.paymentMethods.map((m) => [m, pay(m)]) : (f.options ?? []).map((o) => [o, o]);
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
                <input name={f.key} type={f.type === "number" ? "number" : f.type} step="any" defaultValue={v === undefined ? "" : String(v)} />
              )}
              <span className="soc-hint"><Applied f={f} /></span>
            </div>
          );
        })}
      </div>
      <button className="btn btn-primary">Enregistrer</button>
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
    <form action={saveComptes} className="card soc-card">
      <p className="muted">Comptes utilisés pour la passation comptable. Les valeurs proposées suivent le plan comptable général ; ton comptable peut te donner les siens.</p>
      <div className="grid2">
        <div className="field"><label>Code du journal des ventes</label><Acc n="journal" v={c.journal} /></div>
        <div className="field"><label>Compte client divers</label><Acc n="clientDivers" v={c.clientDivers} /></div>
      </div>
      <h3>Ventes et TVA, par taux</h3>
      <table className="list soc-table">
        <thead><tr><th>Taux</th><th>Compte de ventes (HT)</th><th>Compte de TVA collectée</th></tr></thead>
        <tbody>
          {s.vatRates.map((r) => (
            <tr key={r}><td>{rate(r)}</td><td><Acc n={`v_${r}`} v={c.ventes[r]} /></td><td><Acc n={`t_${r}`} v={c.tva[r]} /></td></tr>
          ))}
        </tbody>
      </table>
      <h3>Règlements</h3>
      <table className="list soc-table">
        <thead><tr><th>Mode de paiement</th><th>Compte de trésorerie</th></tr></thead>
        <tbody>
          {s.paymentMethods.map((m) => <tr key={m}><td>{pay(m)}</td><td><Acc n={`r_${m}`} v={c.reglements[m]} /></td></tr>)}
        </tbody>
      </table>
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
    <form action={saveEtablissements} className="card soc-card">
      <p className="muted">Tes points de vente et les dépôts (lieux de stockage) de chacun. La dernière ligne vide sert à en ajouter un ; vide le code d'une ligne pour la supprimer. Le dépôt d'une caisse se choisit dans sa fiche.</p>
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
      <button className="btn btn-primary">Enregistrer</button>
    </form>
  );
}

// ---------- Listes de choix de la fiche client ----------
async function Listes({ s, tenantId }: { s: TenantSettings; tenantId: string }) {
  const l = listesItems(s);
  const custs = await db.query.customers.findMany({ where: eq(schema.customers.tenantId, tenantId), columns: { profile: true } });
  const champ: Record<ListeKey, string> = { civilites: "civilite", formes: "legalForm", pays: "country", regions: "region", nationalites: "nationality", langues: "language", zones: "zone", origines: "origin", secteurs: "sector" };
  const used = (k: ListeKey) => [...new Set(custs.map((c) => (c.profile as Record<string, unknown>)?.[champ[k]]).filter((v): v is string => typeof v === "string" && !!v))];
  return (
    <form action={saveListes} className="card soc-card">
      <p className="muted">Valeurs proposées dans la fiche client. Le « Commercial » se choisit parmi les utilisateurs. Une valeur utilisée ne peut pas être supprimée : décoche « Actif ».</p>
      <div className="vt-grid">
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
  const champ: Record<ListeArticleKey, string> = { rayons: "rayon", familles: "famille", marques: "marque", collections: "collection", divisions: "division", tailles: "taille", couleurs: "couleur", etiquettes: "etiquette", tarifs: "categorieTarif", unites: "unite" };
  const used = (k: ListeArticleKey) => [...new Set(prods.map((p) => p.profile[champ[k]]).filter((v): v is string => typeof v === "string" && !!v))];
  return (
    <form action={saveListesArticles} className="card soc-card">
      <p className="muted">Valeurs proposées dans la fiche article et dans la recherche. Code facultatif. Une valeur utilisée par des articles ne peut pas être supprimée : décoche « Actif » pour ne plus la proposer.</p>
      <div className="vt-grid">
        {(Object.keys(LISTES_ARTICLES) as ListeArticleKey[]).map((k) => (
          <ValuesTable key={k} name={k} title={LISTES_ARTICLES[k].label} initial={l[k]} used={used(k)} hint={LISTES_ARTICLES[k].hint} />
        ))}
      </div>
      <button className="btn btn-primary">Enregistrer</button>
    </form>
  );
}

function Fournisseurs({ s }: { s: TenantSettings }) {
  const rows = [...fournisseursFor(s), ...Array.from({ length: 3 }, () => ({ code: "", name: "", contact: "", email: "", phone: "", delai: null as number | null }))];
  return (
    <form action={saveFournisseurs} className="card soc-card">
      <p className="muted">Fournisseurs proposés dans la fiche article, les commandes et les réceptions. Code vide = numéro automatique (F0001…). Pour retirer un fournisseur, efface son nom. On peut aussi en créer un depuis la fiche article avec le bouton +.</p>
      <div style={{ overflowX: "auto" }}>
        <table className="list soc-table">
          <thead><tr><th>Code</th><th>Nom</th><th>Contact</th><th>E-mail</th><th>Téléphone</th><th className="num">Délai (j)</th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td><input name="f_code" defaultValue={r.code} aria-label="Code" style={{ width: 90 }} /></td>
                <td><input name="f_name" defaultValue={r.name} aria-label="Nom" /></td>
                <td><input name="f_contact" defaultValue={r.contact} aria-label="Contact" /></td>
                <td><input name="f_email" type="email" defaultValue={r.email} aria-label="E-mail" /></td>
                <td><input name="f_phone" type="tel" defaultValue={r.phone} aria-label="Téléphone" /></td>
                <td className="num"><input name="f_delai" inputMode="numeric" defaultValue={r.delai ?? ""} aria-label="Délai" className="qty-in" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button className="btn btn-primary" style={{ marginTop: "1rem" }}>Enregistrer</button>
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
    <form action={saveDimensions} className="card soc-card">
      <p className="muted">Un article générique se décline selon plusieurs dimensions (taille, couleur…). Chaque combinaison devient un article dimensionné avec son code, son code-barres, son stock et éventuellement son prix. Les grilles regroupent les valeurs possibles d&apos;une dimension ; un masque croise plusieurs grilles.</p>
      <label className="chk" style={{ margin: ".4rem 0 1rem" }}>
        <input type="checkbox" name="actif" defaultChecked={actif} />
        <span>Utiliser les dimensions (articles génériques et dimensionnés)<small>{metier === "detail" ? "Activé par défaut en commerce de détail (tailles, couleurs…)." : metier === "restauration" ? "En restauration : options d'un plat (cuisson, format…)." : "En services : durées ou niveaux d'une prestation."} Désactivé, rien n&apos;apparaît dans la fiche article ni en caisse.</small></span>
      </label>
      <h3>Dimensions</h3>
      <div className="field" style={{ maxWidth: 260 }}>
        <label htmlFor="nb">Nombre de dimensions utilisables</label>
        <select id="nb" name="nb" defaultValue={nb}>{Array.from({ length: MAX_DIMENSIONS }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select>
      </div>
      <div className="grid3">
        {noms.map((n, i) => (
          <div key={i} className="field"><label htmlFor={`nom${i}`}>Dimension {i + 1}</label><input id={`nom${i}`} name={`nom${i}`} defaultValue={n} /></div>
        ))}
      </div>
      <h3>Grilles</h3>
      <p className="muted">Une grille par tableau. « Ajouter une valeur » ajoute une ligne ; « Coller une liste » en ajoute plusieurs d&apos;un coup. Une valeur déjà utilisée par des articles ne peut pas être supprimée : décoche « Actif » pour ne plus la proposer. Pour supprimer une grille, efface son code.</p>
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
      <h3>Masques de dimensions</h3>
      <p className="muted">Un masque est le croisement de plusieurs grilles (ex. « Vêtement » = Tailles × Coloris). À la création d&apos;un article avec dimensions, on choisit un masque : les grilles sont préremplies. Une grille créée ci-dessus est disponible dans les masques après « Enregistrer ».</p>
      <MasquesTable initial={masquesFor(s, metier)} grilles={grillesFor(s, metier).map((g) => ({ code: g.code, label: g.label, dim: g.dim, n: g.values.length }))} noms={noms} max={nb} used={usedMasques} />
      <button className="btn btn-primary">Enregistrer</button>
    </form>
  );
}

// ---------- Import ----------
function Import({ sp }: { sp: SP }) {
  return (
    <>
      {sp.ok && <p className="ok">✅ Import terminé : {sp.crees ?? 0} {sp.type === "clients" ? "client(s)" : "article(s)"} créé(s), {sp.ignores ?? 0} ligne(s) ignorée(s).</p>}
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
  const droits = droitsVendeur(s);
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
      <form action={saveDroits} className="card soc-card" style={{ marginTop: "1rem" }}>
        <h3 style={{ marginTop: 0 }}>Droits des vendeurs</h3>
        <p className="muted">Un gérant a toujours tous les droits. Un vendeur n'accède jamais aux modules Collaborateurs et Paramètres.</p>
        {(Object.keys(DROITS) as DroitKey[]).map((k) => (
          <label key={k} className="chk"><input type="checkbox" name={k} defaultChecked={droits[k]} /><span>{DROITS[k]}</span></label>
        ))}
        <button className="btn btn-primary">Enregistrer les droits</button>
      </form>
    </>
  );
}

// ---------- Journal des évènements ----------
async function Journal({ tenantId, sp }: { tenantId: string; sp: SP }) {
  const valid = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : "");
  const du = valid(sp.du);
  const au = valid(sp.au);
  const type = sp.type && EVENT_TYPES[sp.type] ? sp.type : "";
  const e = schema.events;
  const conds: SQL[] = [eq(e.tenantId, tenantId)];
  if (type) conds.push(eq(e.type, type));
  if (du) conds.push(sql`${e.createdAt} >= (${du}::date)::timestamp AT TIME ZONE 'Europe/Paris'`);
  if (au) conds.push(sql`${e.createdAt} < ((${au}::date + 1))::timestamp AT TIME ZONE 'Europe/Paris'`);
  const rows = await db.select().from(e).where(and(...conds)).orderBy(desc(e.createdAt)).limit(300);
  return (
    <>
      <form className="card soc-card soc-filter" method="get">
        <div className="field"><label>Du</label><input type="date" name="du" defaultValue={du} /></div>
        <div className="field"><label>Au</label><input type="date" name="au" defaultValue={au} /></div>
        <div className="field">
          <label>Type</label>
          <select name="type" defaultValue={type}>
            <option value="">Tous</option>
            {Object.entries(EVENT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        <button className="btn">Filtrer</button>
      </form>
      <div className="table-wrap" style={{ marginTop: "1rem" }}>
        <table className="list">
          <thead><tr><th>Date</th><th>Type</th><th>Utilisateur</th><th>Évènement</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td style={{ whiteSpace: "nowrap" }}>{r.createdAt.toLocaleString("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}</td>
                <td><span className="badge">{EVENT_TYPES[r.type] ?? r.type}</span></td>
                <td>{r.userName || "—"}</td>
                <td>{r.message}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={4} className="muted">Aucun évènement pour ces critères.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="muted" style={{ fontSize: ".85rem" }}>Les 300 derniers évènements sont affichés. Le journal ne peut être ni modifié ni effacé.</p>
    </>
  );
}
