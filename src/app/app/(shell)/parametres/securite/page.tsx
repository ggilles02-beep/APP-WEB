import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { uriTotp } from "@/lib/totp";
import { preparerTotp, activerTotp, desactiverTotp } from "./actions";

/** Sécurité du compte : double authentification par application (code à 6 chiffres), facultative. */
export default async function Securite({ searchParams }: { searchParams: Promise<{ err?: string; ok?: string }> }) {
  const { user } = await requireUser();
  const sp = await searchParams;
  const row = await db.query.users.findFirst({ where: eq(schema.users.id, user.id), columns: { totpSecret: true, totpActif: true, email: true } });
  const actif = !!row?.totpActif && !!row?.totpSecret;
  const enCours = !actif && !!row?.totpSecret;
  return (
    <>
      <h1>Sécurité du compte</h1>
      {sp.ok === "active" && <p className="ok" role="status">Double authentification activée.</p>}
      {sp.ok === "inactive" && <p className="ok" role="status">Double authentification désactivée.</p>}
      {sp.err === "code" && <p className="error" role="alert">Code incorrect.</p>}
      {sp.err === "mdp" && <p className="error" role="alert">Mot de passe incorrect.</p>}
      <h2 className="sv-titre">Double authentification</h2>
      <p>Statut : <strong data-testid="totp-statut">{actif ? "activée" : "désactivée"}</strong></p>
      {!actif && !enCours && <form action={preparerTotp}><button className="btn primary">Activer</button></form>}
      {enCours && row?.totpSecret && (
        <form action={activerTotp} style={{ display: "grid", gap: 8, maxWidth: 420 }}>
          <div>Clé à saisir dans l&apos;application d&apos;authentification : <code data-testid="totp-secret">{row.totpSecret}</code></div>
          <div className="muted" style={{ wordBreak: "break-all" }}>{uriTotp(row.totpSecret, row.email ?? user.name)}</div>
          <label>Code à 6 chiffres<input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required /></label>
          <div><button className="btn primary">Valider</button></div>
        </form>
      )}
      {actif && (
        <form action={desactiverTotp} style={{ display: "grid", gap: 8, maxWidth: 420 }}>
          <label>Mot de passe<input name="mdp" type="password" autoComplete="current-password" required /></label>
          <label>Code à 6 chiffres<input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required /></label>
          <div><button className="btn">Désactiver</button></div>
        </form>
      )}
    </>
  );
}
