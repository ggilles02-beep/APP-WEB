import { ExportTableau } from "@/components/ExportTableau";
import Link from "next/link";
import { requireRight } from "@/lib/auth";
import { DELAIS_ALERTE, delaiAlerte, lotsDlc } from "@/lib/dlc";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import { enregistrerDlc, reglerAlerteDlc } from "./actions";

const fr = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "");
const ETATS: Record<string, { label: string; bg: string; fg: string }> = {
  perime: { label: "Périmé", bg: "#fee2e2", fg: "#991b1b" },
  alerte: { label: "À écouler", bg: "#fef3c7", fg: "#92400e" },
  ok: { label: "Valide", bg: "#d1fae5", fg: "#047857" },
  sans: { label: "Date à saisir", bg: "#f3f4f6", fg: "#6b7280" },
};

/** Stock › Dates de péremption (GYL 10 déc.) : lots des articles périssables, alerte avant la date de fin. */
export default async function Dlc({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant, ecrire } = await requireRight("gestion");
  const sp = await searchParams;
  const vue = sp.vue ?? "alerte";
  const q = (sp.q ?? "").trim().toLowerCase();
  const tous = await lotsDlc(tenant.id, tenant.settings);
  const delai = delaiAlerte(tenant.settings);
  const familles = [...new Set(tous.map((l) => l.famille).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr"));
  const lots = tous.filter((l) =>
    (vue === "tous" || (vue === "stock" ? l.restant > 0 : vue === "sans" ? l.etat === "sans" : l.restant > 0 && (l.etat === "alerte" || l.etat === "perime"))) &&
    (!sp.famille || l.famille === sp.famille) && (!q || [l.name, l.sku ?? "", l.ref].some((v) => v.toLowerCase().includes(q))));
  const retour = new URLSearchParams(Object.entries({ vue, famille: sp.famille ?? "", q: sp.q ?? "" }).filter(([, v]) => v)).toString();
  const nb = (v: string) => tous.filter((l) => (v === "alerte" ? l.restant > 0 && (l.etat === "alerte" || l.etat === "perime") : v === "stock" ? l.restant > 0 : v === "sans" ? l.etat === "sans" : true)).length;
  return (
    <>
      <div className="row">
        <h1>Dates de péremption</h1>
        <span className="spacer" />
        {ecrire && (
          <form action={reglerAlerteDlc} className="row">
            <label htmlFor="dlc-j" style={{ margin: 0 }}>Alerte</label>
            <select id="dlc-j" name="jours" defaultValue={String(delai)}>{DELAIS_ALERTE.map((j) => <option key={j} value={j}>{j} jour{j > 1 ? "s" : ""} avant</option>)}</select>
            <button className="btn btn-sm">Appliquer</button>
          </form>
        )}
      </div>
      {sp.ok && <p className="ok">✅ {sp.ok} date(s) enregistrée(s).</p>}
      <div className="chips" style={{ marginBottom: ".35rem" }}>
        {[["alerte", "En alerte"], ["stock", "En stock"], ["sans", "Date à saisir"], ["tous", "Tous les lots"]].map(([k, l]) => (
          <Link key={k} className={`chip ${vue === k ? "on" : ""}`} href={`/app/stock/dlc?vue=${k}`}>{l} ({nb(k)})</Link>
        ))}
      </div>
      <form data-filtres className="row filtres">
        <input type="hidden" name="vue" value={vue} />
        <div className="field"><label htmlFor="dlc-q">Article ou réception</label><input id="dlc-q" name="q" defaultValue={sp.q ?? ""} /></div>
        <div className="field"><label htmlFor="dlc-f">Famille</label><select id="dlc-f" name="famille" defaultValue={sp.famille ?? ""}><option value="">Toutes</option>{familles.map((f) => <option key={f}>{f}</option>)}</select></div>
      </form>
      <form action={enregistrerDlc}>
        <input type="hidden" name="retour" value={retour} />
        <ZoneAjustee reserve={52}>
          <ExportTableau cible="tbl-dlc" titre="Dates de péremption" />
        <table className="list grille-saisie" id="tbl-dlc">
            <thead><tr><th>Code</th><th>Article</th><th>Famille</th><th>Réception</th><th>Date d&apos;achat</th><th>Date de péremption</th><th className="num">Jours restants</th><th className="num">Qté reçue</th><th className="num">Qté restante</th><th>État</th></tr></thead>
            <tbody>
              {lots.map((l) => {
                const e = ETATS[l.etat];
                return (
                  <tr key={`${l.receptionId}_${l.ligne}`}>
                    <td>{l.sku ?? ""}</td><td>{l.name}</td><td>{l.famille}</td>
                    <td><Link href={`/app/achats/imprimer?doc=reception&id=${l.receptionId}`} target="_blank">{l.ref}</Link></td>
                    <td>{fr(l.debut)}</td>
                    <td>{ecrire ? (<><input type="date" name={`dlc_${l.receptionId}_${l.ligne}`} defaultValue={l.dlc ?? ""} aria-label={`Date de péremption ${l.name} ${l.ref}`} style={{ width: "8.5rem" }} /><input type="hidden" name={`orig_${l.receptionId}_${l.ligne}`} value={l.saisie ? l.dlc ?? "" : l.dlc ?? ""} /></>) : fr(l.dlc)}</td>
                    <td className="num" style={{ color: l.jours != null && l.jours <= delai ? "#b91c1c" : undefined, fontWeight: l.jours != null && l.jours <= delai ? 600 : undefined }}>{l.jours ?? "—"}</td>
                    <td className="num">{l.qty.toLocaleString("fr-FR")}</td>
                    <td className="num">{l.restant.toLocaleString("fr-FR")}</td>
                    <td><span className="badge" style={{ background: e.bg, color: e.fg }}>{e.label}</span></td>
                  </tr>
                );
              })}
              {!lots.length && <tr><td colSpan={10} className="muted">Aucun lot.</td></tr>}
            </tbody>
          </table>
        </ZoneAjustee>
        {ecrire && lots.length > 0 && <div className="row" style={{ marginTop: ".4rem" }}><span className="spacer" /><button className="btn btn-primary">Enregistrer les dates</button></div>}
      </form>
    </>
  );
}
