import { FUSEAU } from "@/lib/fuseau";
import { notFound } from "next/navigation";
import { CrumbExtra } from "@/components/CrumbExtra";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { euros } from "@/lib/money";
import { INV_STATUS, ref } from "@/lib/achats";
import { devaliderInventaire, importerInventaire, saisirInventaire } from "../../achats-actions";
import { mouvementsDepuisValidation } from "@/lib/inventaire-devalidation";
import { listeDepots, stockDesDepots } from "@/lib/inventaire-depots";
import { ScanInventaire } from "@/components/ScanInventaire";
import { codesArticle } from "@/lib/achats";
import { BoutonConfirme } from "@/components/BoutonConfirme";

const ERR: Record<string, string> = { devalide: "Cet inventaire n'est pas validé : rien à dévalider.", fichier: "Choisis d'abord un fichier.", format: "Fichier illisible : CSV ou Excel (.xlsx).", vide: "Le fichier est vide." };

export default async function FicheInventaire({ searchParams }: { searchParams: Promise<{ id?: string; ok?: string; err?: string }> }) {
  const { tenant } = await requireManager();
  const sp = await searchParams;
  const inv = sp.id ? await db.query.inventories.findFirst({ where: and(eq(schema.inventories.id, sp.id), eq(schema.inventories.tenantId, tenant.id)) }) : undefined;
  if (!inv) notFound();
  const ids = inv.lines.map((l) => l.productId);
  const prods = ids.length ? await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenant.id), inArray(schema.products.id, ids)), columns: { id: true, costCents: true, stock: true, sku: true, profile: true, attributes: true } }) : [];
  const deps = listeDepots(inv.depot);
  const stockDep = deps.length && inv.status === "en_cours" ? await stockDesDepots(tenant.id, ids, deps) : null;
  const info = new Map(prods.map((p) => [p.id, stockDep ? { ...p, stock: stockDep.get(p.id)?.cumul ?? 0 } : p]));
  const open = inv.status === "en_cours";
  const st = INV_STATUS[inv.status];
  const counted = inv.lines.filter((l) => l.counted !== null);
  // Stock bloqué à la création ; mouvements depuis (ventes…) : en cours, calculés sur le stock actuel ; validé, figés.
  const mvt = (l: (typeof inv.lines)[number]) => (open ? Math.round(((info.get(l.productId)?.stock ?? l.expected) - l.expected) * 1000) / 1000 : l.mvt ?? 0);
  const gap = counted.reduce((s, l) => s + Math.round(((l.counted ?? 0) - l.expected) * (info.get(l.productId)?.costCents ?? 0)), 0);
  const avecMvt = inv.lines.filter((l) => mvt(l) !== 0).length;
  const depuis = inv.status === "valide" ? await mouvementsDepuisValidation(tenant.id, inv) : { n: 0, articles: 0 };
  return (
    <>
      <div className="row">
        <h1>Inventaire {ref("I", inv.number)}</h1>
        <CrumbExtra texte={`Inventaire ${ref("I", inv.number)}`} />
        <span className="badge" style={{ background: st.bg, color: st.color }}>{st.label}</span>
      </div>
      <p className="muted" style={{ marginTop: "-.5rem" }}>{inv.etablissement ? `Établissement ${inv.etablissement} · dépôt${deps.length > 1 ? "s" : ""} ${deps.join(", ")} · ` : ""}{inv.type === "total" ? "Inventaire total" : "Inventaire tournant"}{inv.dateInventaire ? ` du ${inv.dateInventaire.split("-").reverse().join("/")}` : ""} · {inv.label} · stock bloqué le {inv.createdAt.toLocaleString("fr-FR", { timeZone: FUSEAU })} par {inv.createdBy}{inv.validatedAt ? ` · validé le ${inv.validatedAt.toLocaleString("fr-FR", { timeZone: FUSEAU })} par ${inv.validatedBy}` : ""}</p>
      {sp.ok === "1" && <p className="ok">✅ Comptage enregistré (le stock n&apos;est modifié qu&apos;à la validation).</p>}
      {sp.ok === "valide" && <p className="ok">✅ Inventaire validé : le stock des articles comptés a été mis à jour.</p>}
      {sp.ok === "devalide" && <p className="ok">✅ Inventaire dévalidé : les écarts ont été repris par des contre-mouvements. Corrige les lignes puis revalide.</p>}
      {sp.ok === "import" && <p className="ok">✅ Comptage importé.</p>}
      {sp.err && ERR[sp.err] && <p className="error">{ERR[sp.err]}</p>}
      <div className="row inv-outils">
        <a className="btn btn-sm" href={`/app/achats/imprimer?doc=inventaire&id=${inv.id}`} target="_blank" rel="noreferrer">Feuille de comptage</a>
        <a className="btn btn-sm" href={`/app/achats/imprimer?doc=inventaire&id=${inv.id}&fournisseur=ecarts`} target="_blank" rel="noreferrer">État des écarts</a>
        {inv.status === "valide" && (
          <form action={devaliderInventaire} style={{ display: "inline" }}>
            <input type="hidden" name="id" value={inv.id} />
            <BoutonConfirme className="btn btn-sm btn-danger" message={`Dévalider l'inventaire ${ref("I", inv.number)} ?\n\nLes écarts de stock générés à la validation seront annulés par des mouvements inverses tracés, puis l'inventaire repassera « en cours » pour correction.${depuis.n ? `\n\nAttention : ${depuis.n} mouvement(s) sur ${depuis.articles} article(s) ont eu lieu depuis la validation (ventes, réceptions…). Ils sont conservés ; seul l'écart de l'inventaire est retiré.` : ""}`}>Dévalider</BoutonConfirme>
          </form>
        )}
        {open && (
          <form action={importerInventaire} className="row inv-import">
            <input type="hidden" name="id" value={inv.id} />
            <input type="file" name="fichier" accept=".csv,.txt,.xlsx" aria-label="Fichier de comptage" />
            <select name="mode" aria-label="Mode d'import" defaultValue="remplacer"><option value="remplacer">Remplacer le compté</option><option value="ajouter">Ajouter au compté</option></select>
            <button className="btn btn-sm">Importer un comptage</button>
          </form>
        )}
      </div>
      <div className="stats">
        <div className="card stat"><div className="muted">Articles</div><div className="value">{inv.lines.length}</div></div>
        <div className="card stat"><div className="muted">Comptés</div><div className="value">{counted.length}</div></div>
        <div className="card stat"><div className="muted">Avec écart</div><div className="value">{counted.filter((l) => l.counted !== l.expected).length}</div></div>
        <div className="card stat"><div className="muted">Vendus ou mouvementés depuis</div><div className="value">{avecMvt}</div></div>
        <div className="card stat"><div className="muted">Écart valorisé (prix d&apos;achat)</div><div className="value" style={{ color: gap < 0 ? "#dc2626" : gap > 0 ? "#059669" : undefined }}>{euros(gap)}</div></div>
      </div>
      <form action={saisirInventaire}>
        <input type="hidden" name="id" value={inv.id} />
        {open && <ScanInventaire lignes={inv.lines.map((l) => { const p = prods.find((x) => x.id === l.productId); const c = p ? codesArticle(p.profile, p.attributes) : { ean: null, codes: [] }; return { id: l.productId, name: l.name, codes: [l.sku ?? "", c.ean ?? "", ...c.codes].filter(Boolean) }; })} />}
        <div className="grille-scroll">
        <table className="list grille-saisie">
          <thead><tr><th className="num n-ligne">N°</th><th>Article</th><th>Catégorie</th><th className="num">Stock bloqué</th><th className="num">Compté</th><th className="num">Mouvements depuis</th><th className="num">Stock retenu</th><th className="num">Écart</th></tr></thead>
          <tbody>
            {inv.lines.map((l, i) => {
              const d = l.counted === null ? null : Math.round((l.counted - l.expected) * 1000) / 1000;
              const m = mvt(l);
              const retenu = l.counted === null ? null : Math.max(0, Math.round((l.counted + m) * 1000) / 1000);
              return (
                <tr key={l.productId} className={open && l.counted === null ? "inv-non-compte" : undefined}>
                  <td className="num n-ligne">{i + 1}</td>
                  <td>{l.sku && <span className="muted">{l.sku} · </span>}{l.name}</td>
                  <td>{l.category ?? "—"}</td>
                  <td className="num">{l.expected.toLocaleString("fr-FR")}</td>
                  <td className="num">{open ? <input name={`c_${l.productId}`} inputMode="decimal" defaultValue={l.counted ?? ""} className="qty-in" aria-label={`Compté : ${l.name}`} /> : (l.counted ?? "—")}{l.importe && <small className="muted" title="Quantité importée"> ⇪</small>}</td>
                  <td className="num" style={{ color: m ? "#b45309" : undefined }}>{m ? `${m > 0 ? "+" : ""}${m.toLocaleString("fr-FR")}` : ""}</td>
                  <td className="num"><b>{retenu === null ? "—" : retenu.toLocaleString("fr-FR")}</b></td>
                  <td className="num" style={{ color: d === null || d === 0 ? undefined : d < 0 ? "#dc2626" : "#059669", fontWeight: 600 }}>{d === null ? "—" : `${d > 0 ? "+" : ""}${d.toLocaleString("fr-FR")}`}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
        {open && inv.lines.length - counted.length > 0 && (
          <fieldset className="inv-noncomptes">
            <legend><b>{inv.lines.length - counted.length} article(s) non compté(s)</b> à la validation :</legend>
            <label><input type="radio" name="nonComptes" value="inchanges" defaultChecked /> laisser leur stock inchangé</label>
            <label><input type="radio" name="nonComptes" value="zero" /> mettre leur stock à zéro</label>
          </fieldset>
        )}
        {open && (
          <div className="soc-actions" style={{ marginTop: "1rem" }}>
            <button className="btn" name="action" value="enregistrer">Enregistrer le comptage</button>
            <button className="btn btn-primary" name="action" value="valider">Valider l&apos;inventaire</button>
            <button className="btn btn-danger" name="action" value="abandonner">Abandonner</button>
            
          </div>
        )}
      </form>
    </>
  );
}
