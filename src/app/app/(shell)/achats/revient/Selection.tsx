import { RechercheAssistee } from "@/components/RechercheAssistee";
import { contient } from "@/lib/recherche-texte";
import Link from "next/link";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { euros } from "@/lib/money";
import { TYPES_FRAIS_DEFAUT, type FraisRevient, type LigneRevient } from "@/lib/revient";
import { taxesNature } from "@/lib/taxes-pieces";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import { RevientForm } from "./RevientForm";
import { CocherTout } from "./CocherTout";
import { validerRevientSelection } from "./actions";

type P = typeof schema.products.$inferSelect;
const str = (p: P, k: string) => (typeof p.profile?.[k] === "string" ? (p.profile[k] as string) : "");
const paDe = (p: P) => (typeof p.profile?.dernierAchatCents === "number" ? (p.profile.dernierAchatCents as number) : p.costCents ?? 0);
const poidsDe = (p: P) => { const x = Number(String(p.profile?.poids ?? "").replace(",", ".")); return Number.isFinite(x) && x > 0 ? x : 0; };

/** Articles vendables (pas les génériques qui ont des dimensionnés). */
async function articles(tenantId: string) {
  const all = await db.query.products.findMany({ where: eq(schema.products.tenantId, tenantId), orderBy: asc(schema.products.name) });
  const parents = new Set(all.map((p) => p.parentId).filter(Boolean));
  return all.filter((p) => !parents.has(p.id));
}

/** Calcul du prix de revient sur une sélection d'articles (GYL 10 déc.) : liste de tous les articles, cases, puis calcul. */
export async function RevientSelection({ tenantId, company, sp, ecrire }: { tenantId: string; company: Record<string, unknown> | undefined; sp: Record<string, string | undefined>; ecrire: boolean }) {
  const ids = (sp.ids ?? "").split(",").filter((x) => /^[0-9a-f-]{36}$/.test(x));
  if (ids.length) {
    const prods = await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenantId), inArray(schema.products.id, ids.slice(0, 500))), orderBy: asc(schema.products.name) });
    const lignes: LigneRevient[] = prods.map((p) => ({
      cle: p.id, productId: p.id, name: p.name, sku: p.sku, qty: p.stock && p.stock > 0 ? p.stock : 1, paCents: paDe(p),
      ecoCents: typeof p.profile?.ecoCents === "number" ? (p.profile.ecoCents as number) : 0, poids: poidsDe(p),
    }));
    const types = Array.isArray(company?.typesFrais) && (company!.typesFrais as unknown[]).length ? (company!.typesFrais as string[]) : TYPES_FRAIS_DEFAUT;
    const frais: FraisRevient[] = types.map((t) => ({ label: t, cents: 0, methode: "valeur" }));
    const retour = `/app/achats/traitements?type=revient&vue=selection${sp.q ? `&q=${encodeURIComponent(sp.q)}` : ""}${sp.famille ? `&famille=${encodeURIComponent(sp.famille)}` : ""}${sp.fournisseur ? `&fournisseur=${encodeURIComponent(sp.fournisseur)}` : ""}`;
    return (
      <>
        <div className="row" style={{ marginBottom: ".4rem" }}>
          <b>Prix de revient de {prods.length} article(s) sélectionné(s)</b>
          <span className="spacer" />
          <Link className="btn btn-sm" href={retour}>Changer la sélection</Link>
        </div>
        <form action={validerRevientSelection} className="card">
          <input type="hidden" name="ids" value={prods.map((p) => p.id).join(",")} />
          <RevientForm lignes={lignes} fraisInit={frais} remisePct={0} eco={taxesNature(company, "reception").eco.revient} saisie />
          {ecrire && (
            <div className="row" style={{ gap: ".8rem", marginTop: ".5rem" }}>
              <label className="chk" style={{ margin: 0 }}><input type="checkbox" name="majBase" defaultChecked /><span>Reporter comme prix de revient de base des articles</span></label>
              <span className="spacer" />
              <button className="btn btn-primary">Valider le calcul</button>
            </div>
          )}
        </form>
      </>
    );
  }
  const tous = await articles(tenantId);
  const q = (sp.q ?? "").trim().toLowerCase();
  const familles = [...new Set(tous.map((p) => str(p, "famille")).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr"));
  const fournisseurs = [...new Set(tous.map((p) => str(p, "fournisseur")).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr"));
  const liste = tous.filter((p) =>
    (!q || [p.sku, p.name, str(p, "codeBarre")].some((v) => (v ?? "").toLowerCase().includes(q))) &&
    (!sp.famille || str(p, "famille") === sp.famille) && (!sp.fournisseur || contient(str(p, "fournisseur"), sp.fournisseur)));
  return (
    <>
      <form data-filtres className="row rv-filtres">
        <input type="hidden" name="type" value="revient" /><input type="hidden" name="vue" value="selection" />
        <input name="q" defaultValue={sp.q} placeholder="Code, libellé, code-barres" aria-label="Recherche article" />
        <select name="famille" defaultValue={sp.famille ?? ""} aria-label="Famille"><option value="">Toutes les familles</option>{familles.map((f) => <option key={f}>{f}</option>)}</select>
        <RechercheAssistee type="fournisseur" name="fournisseur" defaultValue={sp.fournisseur ?? ""} placeholder="Fournisseur" ariaLabel="Fournisseur" />
        <span className="muted">{liste.length} article(s)</span>
      </form>
      <form id="rv-sel" action="/app/achats/traitements" className="rv-sel">
        <input type="hidden" name="type" value="revient" /><input type="hidden" name="vue" value="selection" />
        {sp.q && <input type="hidden" name="q" value={sp.q} />}
        {sp.famille && <input type="hidden" name="famille" value={sp.famille} />}
        {sp.fournisseur && <input type="hidden" name="fournisseur" value={sp.fournisseur} />}
        <ZoneAjustee reserve={52}>
          <table className="list grille-saisie ajustee">
            <thead><tr><th style={{ width: 28 }}><CocherTout form="rv-sel" /></th><th>Code</th><th>Article</th><th>Famille</th><th>Fournisseur</th><th className="num">Stock</th><th className="num">Dernier PA HT</th><th className="num">Revient</th><th>Calculé le</th></tr></thead>
            <tbody>
              {liste.map((p) => (
                <tr key={p.id}>
                  <td><input type="checkbox" name="sel" value={p.id} aria-label={`Sélectionner ${p.name}`} /></td>
                  <td>{p.sku ?? ""}</td><td>{p.name}</td><td>{str(p, "famille")}</td><td>{str(p, "fournisseur")}</td>
                  <td className="num">{p.stock == null ? "—" : p.stock.toLocaleString("fr-FR")}</td>
                  <td className="num">{paDe(p) ? euros(paDe(p)) : "—"}</td>
                  <td className="num">{typeof p.profile?.dernierRevientCents === "number" ? euros(p.profile.dernierRevientCents as number) : "—"}</td>
                  <td>{typeof p.profile?.revientDate === "string" ? (p.profile.revientDate as string).split("-").reverse().join("/") : ""}</td>
                </tr>
              ))}
              {!liste.length && <tr><td colSpan={9} className="muted">Aucun article.</td></tr>}
            </tbody>
          </table>
        </ZoneAjustee>
        <div className="row" style={{ marginTop: ".4rem" }}>
          <span className="muted" data-compte />
          <span className="spacer" />
          <button className="btn btn-primary" name="go" value="1">Calculer le prix de revient de la sélection</button>
        </div>
      </form>
    </>
  );
}
