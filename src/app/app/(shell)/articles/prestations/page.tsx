import Link from "next/link";
import { Check, FileText, Plus, Trash2 } from "lucide-react";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { formatVat } from "@/lib/metiers";
import { listesArticlesItems } from "@/lib/societe";
import { valeurListe } from "@/lib/societe";
import { dureeOf } from "@/lib/salle";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import { enregistrerPrestation, supprimerPrestation } from "./actions";

const MSG: Record<string, string> = { cree: "Prestation créée.", modif: "Prestation enregistrée.", supprimee: "Prestation supprimée.", desactivee: "Prestation déjà vendue ou planifiée : désactivée au lieu d'être supprimée." };
const ERR: Record<string, string> = { nom: "Le libellé est obligatoire.", prix: "Prix invalide.", tva: "Taux de TVA invalide.", code: "Le code est obligatoire : une prestation ne peut pas être créée sans code.", codepris: "Ce code est déjà utilisé par un autre article." };
const eur = (c: number) => (c / 100).toFixed(2).replace(".", ",");

/** Data › Articles › Prestations (GYL 10 déc.) : créer, modifier, supprimer une prestation. */
export default async function PrestationsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant } = await requireManager();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().toLowerCase();
  const voir = sp.voir === "toutes" ? "toutes" : sp.voir === "inactives" ? "inactives" : "actives";
  const rows = await db.query.products.findMany({
    where: and(eq(schema.products.tenantId, tenant.id), eq(schema.products.type, "prestation")),
    orderBy: asc(schema.products.name),
  });
  const ids = rows.map((r) => r.id);
  const ventes = ids.length
    ? await db.select({ id: schema.saleLines.productId, n: sql<number>`count(*)` }).from(schema.saleLines).where(inArray(schema.saleLines.productId, ids)).groupBy(schema.saleLines.productId)
    : [];
  const vendues = new Map(ventes.map((v) => [v.id, Number(v.n)]));
  const liste = rows
    .filter((r) => voir === "toutes" || (voir === "actives" ? r.active : !r.active))
    .filter((r) => !q || `${r.sku ?? ""} ${r.name}`.toLowerCase().includes(q));
  const familles = listesArticlesItems(tenant.settings).familles.filter((x) => x.active).map((x) => valeurListe(x.code, x.label));
  const vendeurs = await db.select({ name: schema.users.name }).from(schema.users).where(and(eq(schema.users.tenantId, tenant.id), eq(schema.users.active, true))).orderBy(schema.users.name);
  const taux = tenant.settings.vatRates;
  const ligne = (p: (typeof rows)[number] | null) => {
    const fid = `pr-${p?.id ?? "new"}`;
    const prof = (p?.profile ?? {}) as Record<string, unknown>;
    const fam = String(prof.famille ?? "");
    return (
      <tr key={fid} className={p && !p.active ? "muted" : undefined}>
        <td><input form={fid} name="sku" defaultValue={p?.sku ?? ""} maxLength={40} style={{ width: "5rem" }} aria-label="Code" /></td>
        <td><input form={fid} name="name" defaultValue={p?.name ?? ""} maxLength={120} required style={{ width: "12rem" }} aria-label="Libellé" placeholder={p ? "" : "Nouvelle prestation"} /></td>
        <td>
          <select form={fid} name="famille" defaultValue={fam} style={{ width: "8rem" }} aria-label="Famille">
            <option value="">—</option>
            {[...new Set([...familles, ...(fam ? [fam] : [])])].map((x) => <option key={x}>{x}</option>)}
          </select>
        </td>
        <td className="num"><input form={fid} name="prix" defaultValue={p ? eur(p.priceCents) : ""} inputMode="decimal" style={{ width: "5.5rem", textAlign: "right" }} aria-label="Prix TTC" required /></td>
        <td>
          <select form={fid} name="tva" defaultValue={String(p?.vatRate ?? taux[0])} aria-label="TVA" style={{ width: "5rem" }}>
            {taux.map((t) => <option key={t} value={t}>{formatVat(t)}</option>)}
          </select>
        </td>
        <td className="num"><input form={fid} name="duree" defaultValue={p ? String(dureeOf(p) || "") : ""} inputMode="numeric" style={{ width: "4rem", textAlign: "right" }} aria-label="Durée (min)" /></td>
        <td>
          <select form={fid} name="prestataire" defaultValue={String(prof.prestataire ?? "")} style={{ width: "7rem" }} aria-label="Prestataire">
            <option value="">—</option>
            {vendeurs.map((v) => <option key={v.name}>{v.name}</option>)}
          </select>
        </td>
        <td><input form={fid} type="checkbox" name="active" defaultChecked={p ? p.active : true} aria-label="Active" /></td>
        <td className="num">{p ? vendues.get(p.id) ?? 0 : ""}</td>
        <td style={{ whiteSpace: "nowrap" }}>
          <button form={fid} className="btn btn-sm btn-primary" title={p ? "Enregistrer" : "Créer"} aria-label={p ? "Enregistrer" : "Créer"}>{p ? <Check size={14} /> : <Plus size={14} />}</button>
          {p && <> <Link className="btn btn-sm" href={`/app/articles/fiche?id=${p.id}`} title="Fiche article" aria-label="Fiche"><FileText size={14} /></Link></>}
          {p && <> <button form={`${fid}-del`} className="btn btn-sm btn-danger" title={vendues.get(p.id) ? "Désactiver (déjà vendue)" : "Supprimer"} aria-label={vendues.get(p.id) ? "Désactiver" : "Supprimer"}><Trash2 size={14} /></button></>}
        </td>
      </tr>
    );
  };

  return (
    <>
      <h1>Prestations</h1>
      <form data-filtres key={`${q}|${voir}`} className="card row filtres" style={{ width: "fit-content", flexWrap: "nowrap" }}>
        <div className="field"><input name="q" defaultValue={sp.q ?? ""} placeholder="Code ou libellé" aria-label="Recherche" style={{ width: "10rem" }} /></div>
        <div className="field">
          <select name="voir" defaultValue={voir} aria-label="Statut">
            <option value="actives">Actives</option><option value="inactives">Inactives</option><option value="toutes">Toutes</option>
          </select>
        </div>
        <span className="muted">{liste.length} prestation{liste.length > 1 ? "s" : ""}</span>
      </form>
      {sp.ok && MSG[sp.ok] && <p className="ok">{MSG[sp.ok]}</p>}
      {sp.err && ERR[sp.err] && <p className="error">{ERR[sp.err]}</p>}
      {[null, ...liste].map((p) => (
        <form key={`f-${p?.id ?? "new"}`} id={`pr-${p?.id ?? "new"}`} action={enregistrerPrestation} hidden>
          {p && <input type="hidden" name="id" value={p.id} />}
        </form>
      ))}
      {liste.map((p) => (
        <form key={`d-${p.id}`} id={`pr-${p.id}-del`} action={supprimerPrestation} hidden><input type="hidden" name="id" value={p.id} /></form>
      ))}
      <ZoneAjustee>
        <table className="list prestations">
          <thead><tr><th>Code</th><th>Libellé</th><th>Famille</th><th className="num">Prix TTC</th><th>TVA</th><th className="num">Durée (min)</th><th>Prestataire</th><th>Active</th><th className="num">Vendue</th><th /></tr></thead>
          <tbody>
            {ligne(null)}
            {liste.map((p) => ligne(p))}
            {!liste.length && <tr><td colSpan={10} className="muted">Aucune prestation.</td></tr>}
          </tbody>
        </table>
      </ZoneAjustee>
    </>
  );
}
