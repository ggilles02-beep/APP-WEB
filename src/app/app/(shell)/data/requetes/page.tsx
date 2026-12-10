import { and, desc, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { DELAI_MS, MAX_ECRITURE, MAX_LIGNES, emailsAutorises, moduleDisponible, structure } from "@/lib/requetes";
import { accesRequetes } from "./acces";
import { Console, Deverrouillage } from "./Console";
import { verrouiller } from "./actions";

/** Data › Requêtes SQL : réservé aux comptes listés sur le serveur (REQUETES_SQL_EMAILS). */
export default async function Requetes() {
  const { tenant, habilite, deverrouille } = await accesRequetes();
  if (!habilite) {
    if (!emailsAutorises().length) {
      return (
        <>
          <h1>Requêtes SQL</h1>
          <p className="card">Module fermé : aucun compte habilité. Pour l&apos;ouvrir, ajoute la variable <code>REQUETES_SQL_EMAILS</code> (ton adresse de connexion) dans les variables d&apos;environnement du serveur, puis redéploie.</p>
        </>
      );
    }
    redirect("/app?refus=1");
  }
  if (!(await moduleDisponible())) {
    return (<><h1>Requêtes SQL</h1><p className="card error">Le rôle restreint de la base n&apos;a pas pu être créé : le module reste fermé.</p></>);
  }
  if (!deverrouille) return (<><h1>Requêtes SQL</h1><Deverrouillage /></>);
  const [tables, hist] = await Promise.all([
    structure(),
    db.query.events.findMany({ where: and(eq(schema.events.tenantId, tenant.id), eq(schema.events.type, "requete")), orderBy: desc(schema.events.createdAt), limit: 15 }),
  ]);
  return (
    <>
      <div className="row">
        <h1>Requêtes SQL <small className="muted">{tenant.name}</small></h1>
        <span className="spacer" />
        <span className="muted rq-garde">Lecture seule par défaut · 1 instruction · {DELAI_MS / 1000} s · {MAX_LIGNES} lignes affichées · écriture : {MAX_ECRITURE} lignes au plus · données de cette entreprise uniquement</span>
        <form action={verrouiller}><button className="btn btn-sm">Verrouiller</button></form>
      </div>
      <Console tables={tables} historique={hist.map((h) => ({ quand: h.createdAt.toLocaleString("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }), qui: h.userName ?? "", texte: h.message }))} />
    </>
  );
}
