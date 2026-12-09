import Link from "next/link";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { readFilters } from "@/lib/encaissements";
import { betweenDays } from "@/lib/periode";
import { PeriodFilter } from "@/components/PeriodFilter";
import { LinesEditor } from "@/components/LinesEditor";
import { productsForLines } from "@/lib/achats";
import { dimOptions } from "@/lib/dimfiltre";
import { DEFAULT_ENTREES, DEFAULT_MARKDOWN } from "@/lib/metiers";
import { etablissementsFor } from "@/lib/societe";
import { euros } from "@/lib/money";
import { SensMotif } from "./SensMotif";
import { saisirPieceExceptionnelle } from "./actions";

type Piece = { cle: string; numero: string; date: Date; sens: string; motif: string; etab: string; lignes: number; qte: number; valeur: number; par: string };

/** Mouvements exceptionnels : saisie d'une pièce en sortie ou en entrée (plusieurs articles) et liste des pièces. */
export default async function Exceptionnels({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant, ecrire } = await requireRight("gestion");
  const sp = await searchParams;
  const f = readFilters({ du: sp.du ?? new Date(Date.now() - 30 * 86400000).toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" }), au: sp.au ?? new Date().toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" }) });
  const sorties = tenant.settings.markdownReasons ?? DEFAULT_MARKDOWN;
  const entrees = tenant.settings.entryReasons ?? DEFAULT_ENTREES;
  const { etablissements } = etablissementsFor(tenant.settings);
  const nomEtab = new Map(etablissements.map((e) => [e.code, e.name]));
  const m = schema.stockMovements;
  const rows = (
    await db
      .select({ m, cost: schema.products.costCents, user: schema.users.name })
      .from(m)
      .innerJoin(schema.products, eq(schema.products.id, m.productId))
      .leftJoin(schema.users, eq(schema.users.id, m.userId))
      .where(and(eq(m.tenantId, tenant.id), inArray(m.type, ["entree", "sortie"]), betweenDays(m.createdAt, f.from, f.to)))
      .orderBy(desc(m.createdAt))
      .limit(5000)
  ).filter((r) => !r.m.note?.startsWith("Réception ") && !r.m.note?.startsWith("Transfert "));
  const tous = [...sorties, ...entrees];
  const pieces = new Map<string, Piece>();
  for (const { m: r, cost, user } of rows) {
    const cle = r.piece ?? r.id;
    const motif = r.motif ?? tous.find((x) => r.note === x || r.note?.startsWith(x + " — ")) ?? (r.type === "entree" ? "Entrée" : "");
    const p = pieces.get(cle) ?? { cle, numero: r.piece ?? "MI-" + r.id.slice(0, 8).toUpperCase(), date: r.createdAt, sens: r.type, motif, etab: r.etablissement ?? "", lignes: 0, qte: 0, valeur: 0, par: user ?? "" };
    p.lignes++; p.qte += r.quantity; p.valeur += Math.round(r.quantity * (cost ?? 0));
    pieces.set(cle, p);
  }
  const sensF = sp.type === "sortie" || sp.type === "entree" ? sp.type : "";
  const liste = [...pieces.values()].filter((p) => !sensF || p.sens === sensF);
  const vueListe = sp.liste === "1";
  const products = vueListe || !ecrire ? [] : await productsForLines(tenant.id);
  const sens0 = sp.sens === "entree" ? "entree" : "sortie";
  return (
    <>
      <div className="row">
        <h1>{vueListe ? "Liste des mouvements exceptionnels" : "Mouvements exceptionnels"}</h1>
        <span className="spacer" />
        {vueListe ? (ecrire && <Link className="btn btn-primary" href="/app/stock/exceptionnels">+ Saisir un mouvement</Link>) : <Link className="btn" href="/app/stock/exceptionnels?liste=1">Liste des pièces</Link>}
        <Link className="btn" href="/app/stock/lignes-internes">Lignes des mouvements</Link>
      </div>
      <p className="muted" style={{ marginTop: "-.5rem" }}>Sortie (casse, démarque, don, usage interne…) ou entrée (retour, correction, entrée exceptionnelle…) hors vente et hors réception. Les motifs se règlent dans Paramètres › Motifs de mouvements. Les réceptions de commandes se font dans <Link href="/app/stock/receptions">Réceptions</Link>.</p>
      {sp.ok && <p className="ok">✅ {sp.ok}</p>}
      {sp.err && <p className="error">{sp.err}</p>}
      {!vueListe && ecrire && (
        <form action={saisirPieceExceptionnelle} className="card" style={{ marginBottom: "1.5rem" }}>
          <h2 className="titre-lignes" style={{ marginTop: 0 }}>Saisir un mouvement exceptionnel</h2>
          <SensMotif sorties={sorties} entrees={entrees} etablissements={etablissements.filter((e) => !e.closed)} sens0={sens0} />
          <h3 className="titre-lignes">Articles</h3>
          <LinesEditor dimOpts={dimOptions(tenant.settings, tenant.metier)} products={products} initial={[]} qtyLabel="Quantité" />
          <button className="btn btn-primary">Enregistrer la pièce</button>
        </form>
      )}
      <PeriodFilter base="/app/stock/exceptionnels" from={f.from} to={f.to}>
        {vueListe && <input type="hidden" name="liste" value="1" />}
        <select name="type" defaultValue={sensF} aria-label="Sens"><option value="">Entrées et sorties</option><option value="sortie">Sorties</option><option value="entree">Entrées</option></select>
      </PeriodFilter>
      <div className="grille-scroll">
        <table className="list grille-saisie">
          <thead><tr><th>Date</th><th>N° pièce</th><th>Sens</th><th>Motif</th><th>Établissement</th><th className="num">Lignes</th><th className="num">Quantité</th><th className="num">Valeur PA</th><th>Par</th></tr></thead>
          <tbody>
            {liste.map((p) => (
              <tr key={p.cle} className={sp.piece === p.numero ? "ligne-nouvelle" : undefined}>
                <td>{p.date.toLocaleString("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}</td>
                <td><Link href={`/app/stock/lignes-internes?du=${f.from}&au=${f.to}&q=${encodeURIComponent(p.numero)}`}>{p.numero}</Link></td>
                <td>{p.sens === "sortie" ? <span className="badge" style={{ background: "#fee2e2", color: "#991b1b" }}>Sortie</span> : <span className="badge" style={{ background: "#d1fae5", color: "#047857" }}>Entrée</span>}</td>
                <td>{p.motif || "—"}</td>
                <td>{p.etab ? `${p.etab} · ${nomEtab.get(p.etab) ?? ""}` : "—"}</td>
                <td className="num">{p.lignes}</td>
                <td className="num" style={{ color: p.qte < 0 ? "#dc2626" : "#059669", fontWeight: 600 }}>{p.qte > 0 ? "+" : ""}{p.qte.toLocaleString("fr-FR")}</td>
                <td className="num">{euros(p.valeur)}</td>
                <td>{p.par || "—"}</td>
              </tr>
            ))}
            {!liste.length && <tr><td colSpan={9} className="muted">Aucun mouvement exceptionnel sur la période.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
