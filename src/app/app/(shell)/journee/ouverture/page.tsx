import { FUSEAU } from "@/lib/fuseau";
import Link from "next/link";
import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { DEFAULT_DENOMINATIONS, caissesFor } from "@/lib/metiers";
import { euros } from "@/lib/money";
import { currentPoste } from "@/lib/poste";
import { openDays } from "@/lib/journees";
import { todayParis } from "@/lib/encaissements";
import CashCount from "@/components/CashCount";
import { ouvrirJournee } from "../actions";

const fmt = (d: Date) => d.toLocaleString("fr-FR", { timeZone: FUSEAU, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export default async function Ouverture({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; caisse?: string; attente?: string }> }) {
  const { user, tenant } = await requireUser();
  const sp = await searchParams;
  const s = tenant.settings;
  const poste = await currentPoste(s);
  const fixed = user.role !== "gerant" && poste ? poste.caisseCode : null;
  const open = await openDays(tenant.id);
  const openCodes = new Set(open.map((d) => d.caisseCode));
  const caisses = caissesFor(s).filter((c) => !c.unavailable && (!fixed || c.code === fixed));
  const closedCaisses = caisses.filter((c) => !openCodes.has(c.code));
  const wanted = closedCaisses.find((c) => c.code === (sp.caisse ?? poste?.caisseCode)) ?? closedCaisses[0];
  const staff = await db.query.users.findMany({ where: and(eq(schema.users.tenantId, tenant.id), eq(schema.users.active, true)), orderBy: asc(schema.users.name) });
  const okCaisse = sp.ok ? caissesFor(s).find((c) => c.code === sp.ok) : null;

  return (
    <>
      <h1>Ouverture de journée</h1>
      {okCaisse && <p className="ok">✅ Journée ouverte sur « {okCaisse.label} ». <Link href="/app/caisse">Commencer à vendre</Link></p>}
      {sp.attente && <p className="error">⚠️ {sp.attente} ticket(s) en attente d'un jour précédent. <Link href="/app/caisse?attente=1">Les reprendre ou les abandonner</Link></p>}
      {sp.err === "deja" && <p className="error">La journée est déjà ouverte sur cette caisse.</p>}
      {sp.err === "caisse" && <p className="error">Caisse inconnue ou indisponible.</p>}

      {open.length > 0 && (
        <div className="card day-open-list">
          <b>Journées en cours</b>
          {open.map((d) => (
            <div key={d.id} className="row">
              <span className="badge">{d.caisseLabel}</span>
              <span>du {d.workDate.split("-").reverse().join("/")}</span>
              <span className="muted">ouverte le {fmt(d.openedAt)} par {d.openedBy} · fonds {euros(d.openingFundCents)}</span>
              <span className="spacer" />
              <Link className="btn" href={`/app/journee/fermeture?id=${d.id}`}>Fermer</Link>
            </div>
          ))}
        </div>
      )}

      {wanted ? (
        <form action={ouvrirJournee} className="card soc-card" style={{ marginTop: "1rem" }}>
          <div className="grid2">
            <div className="field">
              <label>Caisse</label>
              {fixed ? (
                <><input value={wanted.label} disabled /><input type="hidden" name="caisse" value={wanted.code} /></>
              ) : (
                <select name="caisse" defaultValue={wanted.code}>
                  {closedCaisses.map((c) => <option key={c.code} value={c.code}>{c.code} · {c.label}</option>)}
                </select>
              )}
            </div>
            <div className="field"><label>Date de travail</label><input type="date" name="date" defaultValue={todayParis()} readOnly={user.role !== "gerant"} required /></div>
            <div className="field">
              <label>Vendeur</label>
              <select name="seller" defaultValue={user.name}>
                {staff.map((u) => <option key={u.id} value={u.name}>{u.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label>Fonds de caisse de départ (€)</label>
              <input name="fund" inputMode="decimal" defaultValue={(wanted.fund.amountCents / 100).toFixed(2).replace(".", ",")} />
            </div>
          </div>
          {wanted.fund.countAtOpening && (
            <CashCount
              denominations={s.cashDenominations ?? DEFAULT_DENOMINATIONS}
              expected={wanted.fund.amountCents}
              title="Comptage du fonds de caisse"
              hint="Compte le tiroir : le montant compté remplace le fonds saisi ci-dessus."
              name="fundCounted"
            />
          )}
          <div className="soc-actions" style={{ marginTop: "1rem" }}>
            <button className="btn btn-primary" name="thenSell" value="1">Ouvrir et vendre</button>
            <button className="btn">Ouvrir la journée</button>
          </div>
        </form>
      ) : (
        <p className="muted" style={{ marginTop: "1rem" }}>Toutes les caisses disponibles ont déjà leur journée ouverte.</p>
      )}
    </>
  );
}
