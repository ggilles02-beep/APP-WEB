import { saisirMouvement } from "@/app/app/(shell)/stock/actions";

/** Formulaire de saisie d'un mouvement de stock (entrée, sortie, inventaire). */
export function MovementForm({
  products,
  productId,
  back,
  reasons = [],
  types = ["entree", "sortie", "inventaire"],
}: {
  products: { id: string; name: string; stock: number | null }[];
  productId?: string;
  back: string;
  reasons?: string[];
  types?: ("entree" | "sortie" | "inventaire")[];
}) {
  const TYPES = { entree: "Entrée (réception, retour…)", sortie: "Sortie (casse, perte, usage interne)", inventaire: "Inventaire (quantité comptée)" };
  return (
    <form action={saisirMouvement} className="card">
      <h2 style={{ marginTop: 0 }}>Saisir un mouvement</h2>
      <input type="hidden" name="back" value={back} />
      <div className="grid2">
        <div className="field">
          <label>Article</label>
          {productId ? (
            <input type="hidden" name="productId" value={productId} />
          ) : null}
          <select name={productId ? "_p" : "productId"} defaultValue={productId} disabled={Boolean(productId)} required>
            {!productId && <option value="">— Choisir —</option>}
            {products.map((p) => (
              <option key={p.id} value={p.id}>{p.name} (stock : {p.stock ?? 0})</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>Type</label>
          <select name="type" defaultValue={types[0]}>
            {types.map((k) => <option key={k} value={k}>{TYPES[k]}</option>)}
          </select>
        </div>
        <div className="field">
          <label>Quantité</label>
          <input name="quantity" inputMode="decimal" required placeholder="Ex. : 12" />
        </div>
        {reasons.length > 0 && (
          <div className="field">
            <label>Motif de démarque (pour une sortie)</label>
            <select name="reason" defaultValue="">
              <option value="">—</option>
              {reasons.map((r) => <option key={r}>{r}</option>)}
            </select>
          </div>
        )}
        <div className="field">
          <label>Commentaire</label>
          <input name="note" placeholder="Ex. : bon de livraison n° 4521" />
        </div>
      </div>
      <button className="btn btn-primary">Enregistrer</button>
    </form>
  );
}
