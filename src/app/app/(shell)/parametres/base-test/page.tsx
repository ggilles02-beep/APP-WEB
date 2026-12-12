import { requireManager } from "@/lib/auth";
import { compterBaseTest, DEFAUT_BASE_TEST } from "@/lib/base-test";
import { alimenter, retirer } from "./actions";

export const maxDuration = 300;

type SP = Record<string, string | undefined>;
const CHAMPS = [
  ["articles", "Articles"], ["fournisseurs", "Fournisseurs"], ["clients", "Clients"], ["pieces", "Pièces d'achat et de vente"], ["tickets", "Tickets de caisse"], ["jours", "Sur les derniers jours"],
] as const;

export default async function BaseTest({ searchParams }: { searchParams: Promise<SP> }) {
  const { tenant } = await requireManager();
  const sp = await searchParams;
  // NF525 (C5 de l'audit) : la base de test crée de vrais tickets chaînés, elle est réservée aux espaces de démonstration.
  if (tenant.settings.company?.espaceDemo !== true) return <><h1>Base de test</h1><p className="error">Réservée aux espaces de démonstration : elle créerait de vrais tickets dans la chaîne fiscale.</p></>;
  const n = await compterBaseTest(tenant.id);
  return (
    <>
      <h1>Base de test</h1>
      {sp.ok && <p className="ok">✅ {sp.ok}</p>}
      {sp.err && <p className="error">{sp.err}</p>}
      <form action={alimenter} className="card row filtres base-test">
        {CHAMPS.map(([k, l]) => (
          <div className="field" key={k}><label htmlFor={`bt-${k}`}>{l}</label><input id={`bt-${k}`} name={k} inputMode="numeric" defaultValue={DEFAUT_BASE_TEST[k]} size={4} /></div>
        ))}
        <button className="btn btn-primary">Alimenter la base</button>
      </form>
      <form action={alimenter} className="card row filtres base-test">
        {CHAMPS.map(([k]) => <input key={k} type="hidden" name={k} value={k === "tickets" ? "8" : k === "jours" ? "1" : "0"} />)}
        <button className="btn">Créer 8 tickets du jour</button>
      </form>
      <table className="list base-test-n">
        <thead><tr><th>Données de test présentes</th><th className="num">Nombre</th></tr></thead>
        <tbody>
          <tr><td>Articles</td><td className="num">{n.articles}</td></tr>
          <tr><td>Clients et fournisseurs</td><td className="num">{n.tiers}</td></tr>
          <tr><td>Commandes fournisseur</td><td className="num">{n.commandes}</td></tr>
          <tr><td>Réceptions</td><td className="num">{n.receptions}</td></tr>
          <tr><td>Factures fournisseur</td><td className="num">{n.facturesFournisseurs}</td></tr>
          <tr><td>Pièces de vente négoce</td><td className="num">{n.piecesVente}</td></tr>
          <tr><td>Tickets de caisse</td><td className="num">{n.tickets}</td></tr>
        </tbody>
      </table>
      <form action={retirer} className="card row filtres base-test">
        <label className="chk"><input type="checkbox" name="confirme" /><span>Retirer les données de test</span></label>
        <button className="btn">Retirer</button>
      </form>
    </>
  );
}
