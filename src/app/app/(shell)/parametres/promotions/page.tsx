import Link from "next/link";
import { requireManager } from "@/lib/auth";
import { reglagesPromo } from "@/lib/promotions";
import { enregistrerReglagesPromo } from "./actions";

/** Paramètres › Commercial › Promotions : règles générales appliquées à toutes les promotions. */
export default async function ParamPromotions({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const { tenant, ecrire } = await requireManager();
  const { ok } = await searchParams;
  const r = reglagesPromo(tenant.settings.company);
  const c = (name: keyof typeof r, label: string) => <label className="chk"><input type="checkbox" name={name} defaultChecked={r[name] === true} /><span>{label}</span></label>;
  return (
    <>
      <div className="row">
        <h1>Promotions</h1>
        <span className="spacer" />
        <Link className="btn" href="/app/ventes/promotions">Liste des promotions</Link>
      </div>
      {ok && <p className="ok">✅ Enregistré</p>}
      <form action={enregistrerReglagesPromo} className="card" style={{ maxWidth: 560 }}>
        <fieldset disabled={!ecrire} style={{ border: 0, padding: 0, margin: 0, display: "grid", gap: ".35rem" }}>
          {c("actif", "Appliquer les promotions en caisse")}
          {c("cumul", "Cumuler les promotions marquées « cumulables »")}
          {c("remiseManuelle", "Remise manuelle permise sur un article en promotion")}
          {c("ticketDetail", "Ticket : nom de la promotion sous l'article")}
          {c("ticketEconomie", "Ticket : « Vous avez économisé »")}
          {c("etiquettesPromo", "Étiquettes : prix barré et prix promotionnel")}
          <div className="field" style={{ marginTop: ".3rem" }}><label htmlFor="fideles">Client fidèle</label>
            <select id="fideles" name="fideles" defaultValue={r.fideles} style={{ maxWidth: "16rem" }}><option value="carte">Titulaire d&apos;une carte de fidélité</option><option value="points">Client qui a des points</option></select>
          </div>
        </fieldset>
        {ecrire && <div style={{ marginTop: ".6rem" }}><button className="btn btn-primary">Enregistrer</button></div>}
      </form>
    </>
  );
}
