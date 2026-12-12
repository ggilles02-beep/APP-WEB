import Link from "next/link";
import { requireManager } from "@/lib/auth";
import { CIBLES_PROMO, JOURS, TYPES_PROMO, etatPromo, instantParis, reglagesPromo, resumePromo, type PromoDef } from "@/lib/promotions";
import { BoutonConfirme } from "@/components/BoutonConfirme";
import { chargerPromos } from "@/lib/promotions-serveur";
import { etablissementsFor } from "@/lib/societe";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import { ChoixEtablissements } from "@/components/ChoixEtablissements";
import { VuesTri } from "@/components/VuesTri";
import { basculerPromo, dupliquerPromo, supprimerPromo } from "./actions";

const fr = (d: string | null) => (d ? d.split("-").reverse().join("/") : "");
const CLIENTS_COURT = { tous: "Tous", identifies: "Identifiés", fideles: "Fidèles" } as const;
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Gestion › Vente détail › Promotions (GYL 10 déc., niveau C). */
export default async function Promotions({ searchParams, modification = false }: { searchParams: Promise<Record<string, string | undefined>>; modification?: boolean }) {
  const { tenant, ecrire, supprimer } = await requireManager();
  const sp = await searchParams;
  const jour = instantParis().jour;
  const { etablissements } = etablissementsFor(tenant.settings);
  const R = reglagesPromo(tenant.settings.company);
  const toutes = await chargerPromos(tenant.id);
  // GYL 11 déc. : la liste montre par défaut les promotions en cours ; « toutes » pour tout voir.
  const etat = sp.etat === undefined ? (modification ? "" : "encours") : sp.etat === "toutes" ? "" : sp.etat;
  const q = norm(sp.q ?? "");
  // Recherche par date (GYL 10 déc.) : promotions dont la période touche l'intervalle du … au.
  const ok = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : "");
  const du = ok(sp.du), au = ok(sp.au) || du;
  const dansPeriode = (p: PromoDef) => (!du || !p.fin || p.fin >= du) && (!au || !p.debut || p.debut <= au);
  const choixE = (sp.etab ?? "").split(",").filter((c) => etablissements.some((e) => e.code === c));
  // Une promotion sans établissement s'applique à tous : elle ressort quel que soit le choix.
  const dansEtab = (p: PromoDef) => !choixE.length || !p.regle.etablissements.length || p.regle.etablissements.some((c) => choixE.includes(c));
  const vues = toutes.filter((p) => dansEtab(p) && (!etat || etatPromo(p, jour).k === etat) && (!q || norm(`${p.number} ${p.nom}`).includes(q)) && dansPeriode(p));
  const compte = (k: string) => toutes.filter((p) => dansEtab(p) && (!k || etatPromo(p, jour).k === k) && (!q || norm(`${p.number} ${p.nom}`).includes(q)) && dansPeriode(p)).length;
  const lien = (k: string) => `${modification ? "/app/ventes/promotions/modification" : "/app/ventes/promotions"}?${new URLSearchParams(Object.entries({ etat: k || "toutes", q: sp.q, du, au: sp.au, etab: choixE.join(",") }).filter(([, v]) => v) as [string, string][]).toString()}`;
  const qs = new URLSearchParams(Object.entries({ etat: etat || "toutes", q: sp.q, du, au: sp.au, etab: choixE.join(",") }).filter(([, v]) => v) as [string, string][]).toString();
  const cible = (p: PromoDef) => (p.regle.cible === "tous" ? "Tous" : `${CIBLES_PROMO[p.regle.cible]} (${p.regle.valeurs.length})`);
  const quand = (p: PromoDef) => {
    const j = p.regle.jours.length && p.regle.jours.length < 7 ? p.regle.jours.map((x) => JOURS[x - 1]).join(" ") : "";
    const h = p.regle.heureDebut && p.regle.heureFin ? `${p.regle.heureDebut}–${p.regle.heureFin}` : "";
    return [j, h].filter(Boolean).join(" · ") || "Tous les jours";
  };
  const etabs = (p: PromoDef) => [
    p.regle.etablissements.length ? p.regle.etablissements.map((c) => `${c} · ${etablissements.find((e) => e.code === c)?.name ?? c}`).join(", ") : "Tous",
    p.regle.depots.length ? `dépôts ${p.regle.depots.join(", ")}` : "",
  ].filter(Boolean).join(" · ");
  return (
    <>
      <div className="row">
        <h1>{modification ? "Modifier une promotion" : "Promotions en cours"}</h1>
        {!R.actif && <span className="badge" style={{ background: "#fef2f2", color: "#b91c1c" }}>Promotions désactivées dans Paramètres</span>}
        <span className="spacer" />
        <Link className="btn" href="/app/ventes/promotions/analyse">Ventes en promotion</Link>
        <Link className="btn" href="/app/parametres/promotions">Paramètres</Link>
        {ecrire && <Link className="btn btn-primary" href="/app/ventes/promotions/fiche">+ Nouvelle promotion</Link>}
      </div>
      {sp.ok && <p className="ok">✅ {sp.ok}</p>}
      {sp.err && <p className="error">{sp.err}</p>}
      <form data-filtres className="card row filtres filtres-1l" style={{ width: "fit-content" }}>
        <input type="hidden" name="etat" value={etat || "toutes"} />
        <div className="field"><label htmlFor="du">Du</label><input id="du" name="du" type="date" defaultValue={du} /></div>
        <div className="field"><label htmlFor="au">Au</label><input id="au" name="au" type="date" defaultValue={sp.au ?? ""} /></div>
        <ChoixEtablissements options={etablissements.map((e) => ({ code: e.code, name: e.name }))} value={choixE} />
        <div className="field"><label htmlFor="q">Recherche</label><input id="q" name="q" defaultValue={sp.q ?? ""} placeholder="N° ou nom" style={{ width: "12rem" }} /></div>
      </form>
      <VuesTri active={etat || "toutes"} vues={[
        { key: "encours", label: "En cours", href: lien("encours"), n: compte("encours") },
        { key: "avenir", label: "À venir", href: lien("avenir"), n: compte("avenir") },
        { key: "terminee", label: "Terminées", href: lien("terminee"), n: compte("terminee") },
        { key: "inactive", label: "Inactives", href: lien("inactive"), n: compte("inactive") },
        { key: "toutes", label: "Toutes", href: lien(""), n: compte("") },
      ]} />
      <ZoneAjustee key={etat || "toutes"} className="vue-fondu">
        <table className="list">
          <thead><tr><th className="num">N°</th><th>Nom</th><th>État</th><th>Avantage</th><th>Cible</th><th>Période</th><th>Jours et heures</th><th>Établissements</th><th>Clients</th><th>Cumul</th><th /></tr></thead>
          <tbody>
            {vues.map((p) => {
              const e = etatPromo(p, jour);
              return (
                <tr key={p.id}>
                  <td className="num">{p.number}</td>
                  <td><Link href={`/app/ventes/promotions/fiche?id=${p.id}`}><b>{p.nom}</b></Link></td>
                  <td><span className="badge" style={{ background: e.bg, color: e.fg }}>{e.label}</span></td>
                  <td title={TYPES_PROMO[p.regle.type].label}>{resumePromo(p.regle)}</td>
                  <td>{cible(p)}</td>
                  <td>{p.debut || p.fin ? `${fr(p.debut) || "…"} – ${fr(p.fin) || "…"}` : "Permanente"}</td>
                  <td>{quand(p)}</td>
                  <td>{etabs(p)}</td>
                  <td>{CLIENTS_COURT[p.regle.clients]}</td>
                  <td>{p.regle.cumulable ? "Oui" : "Non"}</td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    {ecrire && modification && <Link className="btn btn-sm btn-primary" href={`/app/ventes/promotions/fiche?id=${p.id}`}>Modifier</Link>}{" "}
                    {ecrire && (
                      <>
                        <form action={basculerPromo} style={{ display: "inline" }}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="qs" value={qs} /><button className="btn btn-sm">{p.actif ? "Désactiver" : "Activer"}</button></form>{" "}
                        <form action={dupliquerPromo} style={{ display: "inline" }}><input type="hidden" name="id" value={p.id} /><button className="btn btn-sm">Dupliquer</button></form>{" "}
                      </>
                    )}
                    {supprimer && <form action={supprimerPromo} style={{ display: "inline" }}><input type="hidden" name="id" value={p.id} /><BoutonConfirme className="btn btn-sm btn-danger" message={`Supprimer la promotion « ${p.nom} » ?`}>Supprimer</BoutonConfirme></form>}
                  </td>
                </tr>
              );
            })}
            {!vues.length && <tr><td colSpan={11} className="muted">{etat === "encours" ? "Aucune promotion en cours." : "Aucune promotion."}</td></tr>}
          </tbody>
        </table>
      </ZoneAjustee>
    </>
  );
}
