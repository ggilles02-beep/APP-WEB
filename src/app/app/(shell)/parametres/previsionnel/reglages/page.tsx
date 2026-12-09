import { requireManager } from "@/lib/auth";
import { PrevOnglets } from "@/components/PrevOnglets";
import { configPrev } from "@/lib/previsionnel";
import { enregistrerReglagesPrev } from "../actions";

/** Réglages du Prévisionnel : scénarios, seuil d'alerte, trésorerie de départ, TVA moyennes, délais, couverture du réassort. */
export default async function ReglagesPrev({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const { tenant } = await requireManager();
  const { ok } = await searchParams;
  const c = configPrev(tenant.settings);
  const champ = (id: string, label: string, v: string | number, aide: string) => (
    <div className="field"><label htmlFor={id}>{label}</label><input id={id} name={id} defaultValue={String(v).replace(".", ",")} inputMode="decimal" /><small className="muted">{aide}</small></div>
  );
  return (
    <>
      <h1>Prévisionnel : réglages</h1>
      <PrevOnglets zone="parametres" actif="reglages" />
      {ok && <p className="ok">✅ Réglages enregistrés.</p>}
      <form action={enregistrerReglagesPrev} className="card">
        <h3 style={{ marginTop: 0 }}>Scénarios et alertes</h3>
        <div className="form-grid">
          {champ("coefPrudent", "Scénario prudent (% vs réaliste)", c.coefPrudent, "Ex. −10 : 10 % sous le réaliste")}
          {champ("coefOptimiste", "Scénario optimiste (% vs réaliste)", c.coefOptimiste, "Ex. 10 : 10 % au-dessus")}
          {champ("seuilAlerte", "Seuil d'alerte (%)", c.seuilAlerte, "Écart objectif / réalisé qui déclenche une alerte")}
        </div>
        <h3>Trésorerie</h3>
        <div className="form-grid">
          {champ("tresoInitiale", "Trésorerie au 1er janvier (€)", c.tresoInitialeCents / 100, "Solde des comptes en début d'année")}
          {champ("tvaVentes", "TVA moyenne des ventes (%)", c.tvaVentes / 100, "Pour passer le CA prévu en TTC")}
          {champ("tvaAchats", "TVA moyenne des achats (%)", c.tvaAchats / 100, "Pour les achats prévus et la TVA déductible")}
          {champ("delaiFournisseurs", "Délai de paiement fournisseurs (jours)", c.delaiFournisseurs, "Décale le paiement des achats")}
          {champ("delaiClientsNegoce", "Délai de paiement clients négoce (jours)", c.delaiClientsNegoce, "Échéance par défaut des factures")}
        </div>
        <h3>Réassort</h3>
        <div className="form-grid">
          {champ("couverture", "Couverture visée (jours de vente)", c.couverture, "Stock à avoir pour couvrir les ventes prévues")}
        </div>
        <div className="soc-actions" style={{ marginTop: "1rem" }}><button className="btn btn-primary">Enregistrer</button></div>
      </form>
    </>
  );
}
