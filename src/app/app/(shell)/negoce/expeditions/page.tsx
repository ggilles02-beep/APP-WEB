import Link from "next/link";
import { and, desc, eq, notInArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { socBool, socStr, socNum } from "@/lib/societe";
import { clientsNegoce } from "@/lib/negoce-serveur";
import { refDoc } from "@/lib/negoce";
import { changerExpedition, creerExpedition } from "./actions";

const fr = (d?: string | null) => (d ? d.split("-").reverse().join("/") : "—");
const STATUTS: Record<string, { label: string; color: string; bg: string }> = {
  a_preparer: { label: "À expédier", color: "#92400e", bg: "#fef3c7" },
  expediee: { label: "Expédiée", color: "#0e3a5f", bg: "#dcebf7" },
  livree: { label: "Livrée", color: "#047857", bg: "#d1fae5" },
};
const VUES: Record<string, string> = { ouvertes: "En cours", a_preparer: "À expédier", expediee: "Expédiées", livree: "Livrées", toutes: "Toutes" };

/** Expéditions : préparation depuis une livraison négoce, départ avec n° de suivi, livraison. */
export default async function Expeditions({ searchParams }: { searchParams: Promise<{ vue?: string; q?: string; ok?: string; err?: string }> }) {
  const { tenant, ecrire } = await requireRight("gestion");
  const sp = await searchParams;
  if (!socBool(tenant.settings, "logistique", "actif")) return <><h1>Expéditions</h1><p className="muted">Les expéditions sont désactivées (Administration › Logistique).</p></>;
  const vue = sp.vue && sp.vue in VUES ? sp.vue : "ouvertes", q = (sp.q ?? "").trim().toLowerCase();
  const transporteurs = socStr(tenant.settings, "logistique", "transporteurs").split("\n").map((x) => x.trim()).filter(Boolean);
  const [toutes, clients] = await Promise.all([
    db.query.expeditions.findMany({ where: eq(schema.expeditions.tenantId, tenant.id), orderBy: desc(schema.expeditions.number) }),
    clientsNegoce(tenant.id),
  ]);
  const deja = toutes.map((e) => e.docId).filter((x): x is string => !!x);
  const livraisons = await db.query.salesDocs.findMany({
    where: and(eq(schema.salesDocs.tenantId, tenant.id), eq(schema.salesDocs.type, "livraison"), ...(deja.length ? [notInArray(schema.salesDocs.id, deja)] : [])),
    orderBy: desc(schema.salesDocs.number), limit: 100,
  });
  const liste = toutes.filter((e) => (vue === "toutes" || (vue === "ouvertes" ? e.statut !== "livree" : e.statut === vue)) && (!q || `${e.customerName} ${e.suivi}`.toLowerCase().includes(q)));
  return (
    <>
      <h1>Expéditions</h1>
      {sp.ok && <p className="ok">Enregistré.</p>}
      {sp.err && <p className="error">Choisis une livraison ou un client.</p>}
      {/* Une seule ligne : filtres d'affichage puis préparation d'une expédition. */}
      <div className="card row filtres-1l barre-unique" style={{ alignItems: "flex-end", marginBottom: ".4rem", width: "fit-content", maxWidth: "100%" }}>
        <form data-filtres style={{ display: "contents" }}>
          <div className="field"><label htmlFor="v-v">Vue</label><select id="v-v" name="vue" defaultValue={vue}>{Object.entries(VUES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div className="field"><label htmlFor="v-q">Client ou suivi</label><input id="v-q" name="q" defaultValue={sp.q ?? ""} /></div>
        </form>
        {ecrire && (
          <form action={creerExpedition} style={{ display: "contents" }}>
            <span className="crm-sep" aria-hidden="true" />
          <div className="field"><label htmlFor="x-d">Livraison</label><select id="x-d" name="docId"><option value="">—</option>{livraisons.map((d) => <option key={d.id} value={d.id}>{refDoc("livraison", d.number)} · {d.customerName}</option>)}</select></div>
          <div className="field"><label htmlFor="x-c">ou client</label><select id="x-c" name="customerId"><option value="">—</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
          <div className="field"><label htmlFor="x-t">Transporteur</label><select id="x-t" name="transporteur">{transporteurs.map((t) => <option key={t}>{t}</option>)}</select></div>
          <div className="field"><label htmlFor="x-n">Colis</label><input id="x-n" name="colis" type="number" min={1} defaultValue={socNum(tenant.settings, "logistique", "colis") || 1} style={{ width: "4rem" }} /></div>
          <div className="field"><label htmlFor="x-p">Poids (kg)</label><input id="x-p" name="poids" style={{ width: "5rem" }} /></div>
          <div className="field"><label htmlFor="x-dt">Départ prévu</label><input id="x-dt" name="datePrevue" type="date" /></div>
          <button className="btn btn-primary">Préparer</button>
          </form>
        )}
      </div>
      <table className="list an-liste">
        <thead><tr><th>N°</th><th>Client</th><th>Pièce</th><th>Transporteur</th><th className="num">Colis</th><th>Départ</th><th>Suivi</th><th>Statut</th>{ecrire && <th />}</tr></thead>
        <tbody>
          {liste.map((e) => {
            const st = STATUTS[e.statut];
            return (
              <tr key={e.id}>
                <td>EX{String(e.number).padStart(5, "0")}</td><td>{e.customerName}</td>
                <td>{e.docId ? <Link href={`/app/negoce/fiche?id=${e.docId}&lecture=1&retour=/app/negoce/expeditions`} data-pleine-page>{e.note.replace("Livraison ", "")}</Link> : e.note || "—"}</td>
                <td>{e.transporteur || "—"}</td><td className="num">{e.colis}{e.poidsKg ? ` · ${e.poidsKg} kg` : ""}</td>
                <td>{fr(e.dateExpedition ?? e.datePrevue)}</td><td>{e.suivi || "—"}</td>
                <td><span className="badge" style={{ color: st.color, background: st.bg }}>{st.label}</span></td>
                {ecrire && (
                  <td>
                    <form action={changerExpedition} className="row" style={{ gap: ".25rem" }}>
                      <input type="hidden" name="id" value={e.id} />
                      {e.statut === "a_preparer" && <><input name="suivi" placeholder="N° de suivi" aria-label="N° de suivi" style={{ width: "8rem" }} /><button name="action" value="expedier" className="btn btn-sm btn-primary">Expédier</button><button name="action" value="supprimer" className="btn btn-sm btn-danger">Supprimer</button></>}
                      {e.statut === "expediee" && <button name="action" value="livrer" className="btn btn-sm btn-primary">Livrée</button>}
                    </form>
                  </td>
                )}
              </tr>
            );
          })}
          {!liste.length && <tr><td colSpan={ecrire ? 9 : 8} className="muted">Aucune expédition.</td></tr>}
        </tbody>
      </table>
    </>
  );
}
