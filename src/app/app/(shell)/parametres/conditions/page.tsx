import Link from "next/link";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { lireConditions, lireGenerales, lireGroupes, resumeGenerales, type Condition } from "@/lib/conditions";
import { listesArticlesFor } from "@/lib/societe";
import { euros } from "@/lib/money";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import { enregistrerCondition, enregistrerGenerales, enregistrerGroupe, supprimerCondition, supprimerGroupe } from "./actions";

type SP = Record<string, string | undefined>;
const VUES = { conditions: "Conditions de prix", groupes: "Groupes de clients", generales: "Conditions générales des tiers" } as const;

export default async function Conditions({ searchParams }: { searchParams: Promise<SP> }) {
  const { tenant } = await requireManager();
  const sp = await searchParams;
  const s = tenant.settings;
  const vue = (sp.vue && sp.vue in VUES ? sp.vue : "conditions") as keyof typeof VUES;
  const sens = sp.sens === "achat" ? "achat" : "vente";
  const T = schema.customers;
  const [tiers, cats] = await Promise.all([
    db.select({ id: T.id, name: T.name, code: T.code, type: T.type }).from(T).where(and(eq(T.tenantId, tenant.id), eq(T.closed, false))).orderBy(asc(T.name)),
    db.select({ id: schema.categories.id, name: schema.categories.name }).from(schema.categories).where(eq(schema.categories.tenantId, tenant.id)).orderBy(asc(schema.categories.name)),
  ]);
  const clients = tiers.filter((t) => t.type === "client");
  const fournisseurs = tiers.filter((t) => t.type === "fournisseur");
  const nomTiers = new Map(tiers.map((t) => [t.id, t.name]));
  const groupes = lireGroupes(s);
  const familles = listesArticlesFor(s).familles;
  const conds = lireConditions(s).filter((c) => c.sens === sens);
  const ids = conds.filter((c) => c.cible.type === "article" && c.cible.valeur).map((c) => c.cible.valeur!);
  const arts = ids.length ? await db.select({ id: schema.products.id, name: schema.products.name, sku: schema.products.sku }).from(schema.products).where(and(eq(schema.products.tenantId, tenant.id), inArray(schema.products.id, ids))) : [];
  const nomArt = new Map(arts.map((a) => [a.id, `${a.sku ? a.sku + " · " : ""}${a.name}`]));
  const ed: Condition | undefined = lireConditions(s).find((c) => c.id === sp.id);
  const e = ed ?? ({ id: "", libelle: "", sens, tiers: { type: "tous" }, cible: { type: "tous" }, calcul: "remise", cumul: "cascade", priorite: 0, actif: true } as Condition);
  const tiersTxt = (c: Condition) => (c.tiers.type === "tous" ? "Tous" : c.tiers.type === "groupe" ? `Groupe ${groupes.find((g) => g.code === c.tiers.id)?.label ?? c.tiers.id}` : nomTiers.get(c.tiers.id ?? "") ?? "?");
  const cibleTxt = (c: Condition) => (c.cible.type === "tous" ? "Tous les articles" : c.cible.type === "categorie" ? `Catégorie ${cats.find((x) => x.id === c.cible.valeur)?.name ?? "?"}` : c.cible.type === "famille" ? `Famille ${c.cible.valeur}` : nomArt.get(c.cible.valeur ?? "") ?? "Article ?");
  const valTxt = (c: Condition) => (c.calcul === "remise" ? `${c.remisePct} %` : c.calcul === "prix" ? `Prix net ${euros(c.prixCents ?? 0)}` : (c.paliers ?? []).map((p) => `≥ ${p.qte} : ${p.remisePct} %`).join(" ; "));
  const gEd = groupes.find((g) => g.code === sp.groupe);
  const genEd = sp.tiers ? lireGenerales(s)[sp.tiers] : undefined;

  return (
    <>
      <h1>Conditions commerciales</h1>
      <div className="onglets-bloc">
      <nav className="tabs">
        {(Object.keys(VUES) as (keyof typeof VUES)[]).map((k) => <Link key={k} href={`?vue=${k}`} className={`tab ${k === vue ? "on" : ""}`}>{VUES[k]}</Link>)}
      </nav>
      {sp.ok && <p className="ok">✅ Enregistré</p>}
      {sp.err && <p className="error">{sp.err}</p>}

      {vue === "conditions" && (
        <>
          <div className="row filtres" style={{ gap: ".6rem", margin: ".3rem 0" }}>
            <Link className={`btn btn-sm ${sens === "vente" ? "btn-primary" : ""}`} href="?sens=vente">Vente</Link>
            <Link className={`btn btn-sm ${sens === "achat" ? "btn-primary" : ""}`} href="?sens=achat">Achat</Link>
          </div>
          <form action={enregistrerCondition} className="card cond-form" key={e.id || "nouvelle"}>
            <input type="hidden" name="id" value={e.id} />
            <input type="hidden" name="sens" value={e.id ? e.sens : sens} />
            <input name="libelle" defaultValue={e.libelle} placeholder="Libellé" aria-label="Libellé" maxLength={60} required />
            <select name="tiersType" defaultValue={e.tiers.type} aria-label="Pour">
              <option value="tous">Tous les {sens === "vente" ? "clients" : "fournisseurs"}</option>
              <option value="tiers">{sens === "vente" ? "Un client" : "Un fournisseur"}</option>
              {sens === "vente" && <option value="groupe">Un groupe de clients</option>}
            </select>
            {sens === "vente" ? (
              <select name="client" defaultValue={e.tiers.type === "tiers" ? e.tiers.id : ""} aria-label="Client"><option value="">— Client —</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.code ? `${c.code} · ` : ""}{c.name}</option>)}</select>
            ) : (
              <select name="fournisseur" defaultValue={e.tiers.type === "tiers" ? e.tiers.id : ""} aria-label="Fournisseur"><option value="">— Fournisseur —</option>{fournisseurs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
            )}
            {sens === "vente" && <select name="groupe" defaultValue={e.tiers.type === "groupe" ? e.tiers.id : ""} aria-label="Groupe"><option value="">— Groupe —</option>{groupes.map((g) => <option key={g.code} value={g.code}>{g.label}</option>)}</select>}
            <select name="cibleType" defaultValue={e.cible.type} aria-label="Sur">
              <option value="tous">Tous les articles</option><option value="categorie">Une catégorie</option><option value="famille">Une famille</option><option value="article">Un article</option>
            </select>
            <select name="categorie" defaultValue={e.cible.type === "categorie" ? e.cible.valeur : ""} aria-label="Catégorie"><option value="">— Catégorie —</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
            <select name="famille" defaultValue={e.cible.type === "famille" ? e.cible.valeur : ""} aria-label="Famille"><option value="">— Famille —</option>{familles.map((x) => <option key={x}>{x}</option>)}</select>
            <input name="article" defaultValue={e.cible.type === "article" ? arts.find((a) => a.id === e.cible.valeur)?.sku ?? e.cible.valeur : ""} placeholder="Réf. article" aria-label="Référence article" />
            <select name="calcul" defaultValue={e.calcul} aria-label="Calcul"><option value="remise">Remise %</option><option value="prix">Prix net HT</option><option value="paliers">Paliers de quantité</option></select>
            <input name="remisePct" defaultValue={e.remisePct ?? ""} placeholder="Remise %" aria-label="Remise %" inputMode="decimal" className="court" />
            <input name="prix" defaultValue={e.prixCents != null ? (e.prixCents / 100).toFixed(2).replace(".", ",") : ""} placeholder="Prix net €" aria-label="Prix net HT" inputMode="decimal" className="court" />
            <input name="paliers" defaultValue={(e.paliers ?? []).map((p) => `${p.qte}:${p.remisePct}`).join(" ; ")} placeholder="Paliers 10:5 ; 50:10" aria-label="Paliers" />
            <input type="date" name="debut" defaultValue={e.debut ?? ""} aria-label="Début" />
            <input type="date" name="fin" defaultValue={e.fin ?? ""} aria-label="Fin" />
            <select name="cumul" defaultValue={e.cumul} aria-label="Cumul"><option value="cascade">En cascade</option><option value="exclusive">Exclusive</option></select>
            <input name="priorite" defaultValue={e.priorite || ""} placeholder="Priorité" aria-label="Priorité" inputMode="numeric" className="court" />
            <label className="chk"><input type="checkbox" name="actif" defaultChecked={e.actif} /><span>Active</span></label>
            <button className="btn btn-primary">{e.id ? "Enregistrer" : "Créer"}</button>
            {e.id && <Link className="btn" href={`?sens=${e.sens}`}>Nouvelle</Link>}
          </form>
          <ZoneAjustee>
            <table className="list conds">
              <thead><tr><th>Libellé</th><th>Pour</th><th>Sur</th><th>Valeur</th><th>Validité</th><th>Cumul</th><th>Active</th><th /></tr></thead>
              <tbody>
                {conds.map((c) => (
                  <tr key={c.id} data-id={c.id}>
                    <td><Link href={`?sens=${sens}&id=${c.id}`}>{c.libelle}</Link></td>
                    <td>{tiersTxt(c)}</td><td>{cibleTxt(c)}</td><td>{valTxt(c)}</td>
                    <td>{c.debut || c.fin ? `${c.debut?.split("-").reverse().join("/") ?? "…"} → ${c.fin?.split("-").reverse().join("/") ?? "…"}` : ""}</td>
                    <td>{c.cumul === "exclusive" ? "Exclusive" : "Cascade"}</td><td>{c.actif ? "Oui" : "Non"}</td>
                    <td><form action={supprimerCondition}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="sens" value={sens} /><button className="btn btn-sm" title="Supprimer">✕</button></form></td>
                  </tr>
                ))}
                {!conds.length && <tr><td colSpan={8} className="muted">Aucune condition.</td></tr>}
              </tbody>
            </table>
          </ZoneAjustee>
        </>
      )}

      {vue === "groupes" && (
        <>
          <form action={enregistrerGroupe} className="card cond-form" key={gEd?.code ?? "nouveau"}>
            <input name="code" defaultValue={gEd?.code ?? ""} placeholder="Code" aria-label="Code" required readOnly={!!gEd} className="court" />
            <input name="label" defaultValue={gEd?.label ?? ""} placeholder="Libellé (ex. Revendeurs)" aria-label="Libellé" />
            <select name="membres" multiple size={6} defaultValue={gEd?.membres ?? []} aria-label="Clients du groupe">{clients.map((c) => <option key={c.id} value={c.id}>{c.code ? `${c.code} · ` : ""}{c.name}</option>)}</select>
            <button className="btn btn-primary">{gEd ? "Enregistrer" : "Créer"}</button>
            {gEd && <Link className="btn" href="?vue=groupes">Nouveau</Link>}
          </form>
          <table className="list conds">
            <thead><tr><th>Code</th><th>Groupe</th><th>Clients</th><th /></tr></thead>
            <tbody>
              {groupes.map((g) => (
                <tr key={g.code}><td><Link href={`?vue=groupes&groupe=${g.code}`}>{g.code}</Link></td><td>{g.label}</td><td>{g.membres.map((m) => nomTiers.get(m) ?? "?").join(", ")}</td>
                  <td><form action={supprimerGroupe}><input type="hidden" name="code" value={g.code} /><button className="btn btn-sm" title="Supprimer">✕</button></form></td></tr>
              ))}
              {!groupes.length && <tr><td colSpan={4} className="muted">Aucun groupe.</td></tr>}
            </tbody>
          </table>
        </>
      )}

      {vue === "generales" && (
        <>
          <form action={enregistrerGenerales} className="card cond-form" key={sp.tiers ?? "nouveau"}>
            <select name="tiers" defaultValue={sp.tiers ?? ""} aria-label="Tiers" required>
              <option value="">— Client ou fournisseur —</option>
              <optgroup label="Clients">{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>
              <optgroup label="Fournisseurs">{fournisseurs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>
            </select>
            <input name="escompte" defaultValue={genEd?.escomptePct ?? ""} placeholder="Escompte %" aria-label="Escompte %" inputMode="decimal" className="court" />
            <input name="franco" defaultValue={genEd?.francoCents ? (genEd.francoCents / 100).toFixed(2).replace(".", ",") : ""} placeholder="Franco HT €" aria-label="Franco de port HT" inputMode="decimal" className="court" />
            <input name="reglement" defaultValue={genEd?.reglement ?? ""} placeholder="Règlement (ex. 30 j fin de mois)" aria-label="Conditions de règlement" />
            <input name="encours" defaultValue={genEd?.encoursCents ? (genEd.encoursCents / 100).toFixed(2).replace(".", ",") : ""} placeholder="Encours maxi €" aria-label="Encours maximum" inputMode="decimal" className="court" />
            <button className="btn btn-primary">Enregistrer</button>
          </form>
          <table className="list conds">
            <thead><tr><th>Tiers</th><th>Conditions</th></tr></thead>
            <tbody>
              {Object.entries(lireGenerales(s)).map(([id, g]) => <tr key={id}><td><Link href={`?vue=generales&tiers=${id}`}>{nomTiers.get(id) ?? "?"}</Link></td><td>{resumeGenerales(g)}</td></tr>)}
              {!Object.keys(lireGenerales(s)).length && <tr><td colSpan={2} className="muted">Aucune condition générale.</td></tr>}
            </tbody>
          </table>
        </>
      )}
      </div>
    </>
  );
}
