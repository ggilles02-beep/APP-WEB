import Link from "next/link";
import { requireManager } from "@/lib/auth";
import { emetteurDe, exemple, modelesDe, natureDoc, NATURES_DOC, reglagesDocs, type NatureDoc } from "@/lib/documents";
import { DocRendu } from "@/components/DocRendu";
import { actionModele } from "./actions";

export default async function Documents({ searchParams }: { searchParams: Promise<{ nature?: string; ok?: string }> }) {
  const { tenant } = await requireManager();
  const sp = await searchParams;
  const nature = (natureDoc(sp.nature ?? "")?.key ?? "facture") as NatureDoc;
  const r = reglagesDocs(tenant.settings.company);
  const { emetteur, logoUrl } = emetteurDe(tenant);
  const modeles = modelesDe(r, nature);
  const defaut = r.defauts[nature] ?? modeles[0].id;
  const data = exemple(nature, emetteur);
  const groupes = ["Vente négoce", "Achat", "Stock"] as const;
  return (
    <>
      <h1>Modèles de documents</h1>
      <p className="muted" style={{ marginTop: "-.4rem" }}>
        Choisis une nature de pièce, puis personnalise un modèle fourni (il est copié, l&apos;original reste disponible) ou l&apos;un de tes modèles.
        Le modèle par défaut sert à l&apos;impression ; un autre peut être choisi au moment d&apos;imprimer. Le ticket de caisse a son propre <Link href="/app/parametres/ticket">modèle de ticket</Link>.
      </p>
      {sp.ok && <p className="ok">✅ Modèles mis à jour.</p>}
      <div className="docm">
        <nav className="docm-natures">
          {groupes.map((g) => (
            <div key={g}>
              <small>{g}</small>
              {NATURES_DOC.filter((n) => n.groupe === g).map((n) => {
                const nb = r.modeles.filter((m) => m.nature === n.key).length;
                return (
                  <Link key={n.key} href={`?nature=${n.key}`} className={n.key === nature ? "active" : ""}>
                    {n.label}{nb > 0 && <em>{nb}</em>}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="docm-liste">
          {modeles.map((m) => (
            <div key={m.id} className={`docm-carte${m.id === defaut ? " defaut" : ""}`}>
              <Link href={`/app/parametres/documents/modele?id=${m.id}&nature=${nature}`} className="docm-vignette" aria-label={`Personnaliser ${m.nom}`}>
                <div className="docm-mini"><DocRendu c={m.config} d={data} logoUrl={logoUrl} apercu /></div>
              </Link>
              <div className="docm-info">
                <b>{m.nom}</b>
                <span className="muted">{m.fourni ? "Modèle fourni" : "Mon modèle"}{m.id === defaut && <span className="badge docm-badge">Par défaut</span>}</span>
              </div>
              <form action={actionModele} className="docm-actions">
                <input type="hidden" name="id" value={m.id} />
                <input type="hidden" name="nature" value={nature} />
                <Link className="btn btn-sm btn-primary" href={`/app/parametres/documents/modele?id=${m.id}&nature=${nature}`}>{m.fourni ? "Personnaliser" : "Modifier"}</Link>
                <button className="btn btn-sm" name="op" value="dupliquer">Dupliquer</button>
                {m.id !== defaut && <button className="btn btn-sm" name="op" value="defaut">Par défaut</button>}
                {!m.fourni && <button className="btn btn-sm btn-danger" name="op" value="supprimer">Supprimer</button>}
              </form>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
