import { FUSEAU } from "@/lib/fuseau";
import Link from "next/link";
import { and, asc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { compterPieces } from "@/lib/fusion-clients";
import { fusionnerClientsAction } from "../actions";

type SP = Record<string, string | undefined>;

export default async function FusionClients({ searchParams }: { searchParams: Promise<SP> }) {
  const { tenant } = await requireManager();
  const sp = await searchParams;
  const T = schema.customers;
  const clients = await db.select({ id: T.id, name: T.name, code: T.code, phone: T.phone, email: T.email, status: T.status, loyaltyPoints: T.loyaltyPoints, profile: T.profile, createdAt: T.createdAt })
    .from(T).where(and(eq(T.tenantId, tenant.id), eq(T.type, "client"), sql`${T.anonymizedAt} is null`)).orderBy(asc(T.name));
  const lib = (c: (typeof clients)[number]) => `${c.name}${c.code ? ` · ${c.code}` : ""}${c.phone ? ` · ${c.phone}` : ""}${c.status === "prospect" ? " (prospect)" : ""}`;
  const a = clients.find((c) => c.id === sp.a), b = clients.find((c) => c.id === sp.b);
  const [na, nb] = await Promise.all([a ? compterPieces(tenant.id, a.id) : null, b ? compterPieces(tenant.id, b.id) : null]);
  const carte = (titre: string, c?: (typeof clients)[number], n?: Awaited<ReturnType<typeof compterPieces>> | null) => (
    <table className="list fusion-carte">
      <thead><tr><th colSpan={2}>{titre}</th></tr></thead>
      <tbody>
        {c && n ? (
          <>
            <tr><td>Client</td><td><Link href={`/app/clients/fiche?id=${c.id}`}>{c.name}</Link></td></tr>
            <tr><td>Code</td><td>{c.code}</td></tr>
            <tr><td>Téléphone</td><td>{[c.phone, c.profile.mobile].filter(Boolean).join(" · ")}</td></tr>
            <tr><td>E-mail</td><td>{c.email}</td></tr>
            <tr><td>Ville</td><td>{[c.profile.zip, c.profile.city].filter(Boolean).join(" ")}</td></tr>
            <tr><td>Créé le</td><td>{c.createdAt.toLocaleDateString("fr-FR", { timeZone: FUSEAU })}</td></tr>
            <tr><td>Tickets</td><td className="num">{n.tickets}</td></tr>
            <tr><td>Pièces de vente</td><td className="num">{n.pieces}</td></tr>
            <tr><td>Rendez-vous</td><td className="num">{n.rdv}</td></tr>
            <tr><td>Points de fidélité</td><td className="num">{c.loyaltyPoints}</td></tr>
          </>
        ) : <tr><td colSpan={2} className="muted">—</td></tr>}
      </tbody>
    </table>
  );
  return (
    <>
      <h1>Fusion de clients</h1>
      {sp.ok && <p className="ok">✅ {sp.ok}</p>}
      {sp.err && <p className="error">{sp.err}</p>}
      <form method="get" className="card row filtres">
        <div className="field"><label htmlFor="fu-a">Client à garder</label>
          <select id="fu-a" name="a" defaultValue={a?.id ?? ""}><option value="">— Choisir —</option>{clients.map((c) => <option key={c.id} value={c.id}>{lib(c)}</option>)}</select></div>
        <div className="field"><label htmlFor="fu-b">Client à supprimer</label>
          <select id="fu-b" name="b" defaultValue={b?.id ?? ""}><option value="">— Choisir —</option>{clients.map((c) => <option key={c.id} value={c.id}>{lib(c)}</option>)}</select></div>
        <button className="btn">Comparer</button>
        {a && b && <Link className="btn" href={`?a=${b.id}&b=${a.id}`}>Inverser</Link>}
        <Link className="btn" href="/app/clients/doublons">Doublons</Link>
      </form>
      <div className="row fusion-cartes">
        {carte("Client gardé", a, na)}
        <span className="fusion-fleche" aria-hidden>⟵</span>
        {carte("Client supprimé", b, nb)}
      </div>
      {a && b && a.id !== b.id && (
        <form action={fusionnerClientsAction} className="card row filtres">
          <input type="hidden" name="garder" value={a.id} /><input type="hidden" name="supprimer" value={b.id} />
          <label className="chk"><input type="checkbox" name="confirme" /><span>Transférer sur « {a.name} » les tickets, pièces, rendez-vous et {b.loyaltyPoints} point(s) de « {b.name} », puis supprimer « {b.name} »</span></label>
          <button className="btn btn-primary">Fusionner</button>
        </form>
      )}
    </>
  );
}
