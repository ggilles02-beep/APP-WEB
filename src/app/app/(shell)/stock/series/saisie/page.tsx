import Link from "next/link";
import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { articlesSuivis } from "@/lib/series";
import { saisirSeriesReception } from "../actions";

/** Saisie (ou scan) des numéros de série des articles suivis d'une réception. */
export default async function SaisieSeries({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant, ecrire } = await requireRight("gestion");
  const sp = await searchParams;
  const r = sp.reception ? await db.query.receptions.findFirst({ where: and(eq(schema.receptions.id, sp.reception), eq(schema.receptions.tenantId, tenant.id)) }) : undefined;
  if (!r) return <p className="error">Réception introuvable.</p>;
  const ref = "R" + String(r.number).padStart(5, "0");
  const suivis = await articlesSuivis(db, tenant.id, r.lines.map((l) => l.productId));
  const lignes = r.lines.filter((l) => suivis.has(l.productId));
  const deja = await db.select({ productId: schema.numerosSerie.productId, numero: schema.numerosSerie.numero }).from(schema.numerosSerie)
    .where(and(eq(schema.numerosSerie.tenantId, tenant.id), sql`${schema.numerosSerie.historique} @> ${JSON.stringify([{ type: "reception", ref }])}::jsonb`));
  const complet = lignes.every((l) => deja.filter((d) => d.productId === l.productId).length >= l.qty);
  return (
    <>
      <h1>Numéros de série · réception {ref}</h1>
      <p className="muted" style={{ marginTop: "-.5rem" }}>Scanne ou saisis un numéro par ligne pour chaque article suivi. {r.supplier}{r.deliveryNote ? ` · BL ${r.deliveryNote}` : ""}</p>
      {sp.ok && <p className="ok">✅ {sp.ok}</p>}
      {sp.err && <p className="error">{sp.err}</p>}
      {!lignes.length && <p className="muted">Aucun article de cette réception n&apos;est suivi par numéro de série.</p>}
      {complet && lignes.length > 0 && <p className="ok">Tous les numéros de série de cette réception sont saisis.</p>}
      <form action={saisirSeriesReception}>
        <input type="hidden" name="reception" value={r.id} />
        <div className="series-grille">
          {lignes.map((l) => {
            const d = deja.filter((x) => x.productId === l.productId).map((x) => x.numero);
            const reste = Math.max(0, l.qty - d.length);
            return (
              <div key={l.productId} className="card">
                <b>{l.name}</b>
                <div className="muted" style={{ fontSize: ".85rem" }}>Reçu : {l.qty} · saisis : {d.length}{reste ? ` · reste ${reste}` : " ✓"}</div>
                {d.length > 0 && <div className="series-deja">{d.join(" · ")}</div>}
                {reste > 0 && ecrire && <textarea name={`s_${l.productId}`} rows={Math.min(8, reste + 1)} placeholder={`${reste} numéro(s), un par ligne`} aria-label={`Numéros de série ${l.name}`} />}
              </div>
            );
          })}
        </div>
        <div className="row" style={{ gap: ".5rem", marginTop: "1rem" }}>
          {!complet && ecrire && <button className="btn btn-primary">Enregistrer les numéros</button>}
          <Link className="btn" href="/app/stock/receptions">Plus tard</Link>
        </div>
      </form>
    </>
  );
}
