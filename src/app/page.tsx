import Link from "next/link";
import { ACTIVITES, METIERS } from "@/lib/metiers";

export default function Home() {
  return (
    <div className="center-page">
      <div className="auth-card" style={{ maxWidth: 760, textAlign: "center" }}>
        <h1 style={{ fontSize: "2.2rem" }}>Caisse Pro</h1>
        <p className="muted" style={{ fontSize: "1.1rem" }}>
          Le logiciel de caisse et de gestion en ligne qui s&apos;adapte à votre métier.
        </p>
        <div className="metier-grid" style={{ margin: "2rem 0" }}>
          {Object.entries(METIERS).map(([key, m]) => (
            <div key={key} className="card metier-card">
              <Link href={`/inscription?metier=${key}`} className="metier-card-main" aria-label={`Créer mon espace : ${m.label}`}>
                <div style={{ fontSize: "2rem" }}>{m.icon}</div>
                <b>{m.label}</b>
              </Link>
              <div className="metier-card-acts">
                {(ACTIVITES[key] ?? []).map((a) => <Link key={a.key} className="chip" href={`/inscription?metier=${key}&activite=${a.key}`}>{a.label}</Link>)}
              </div>
            </div>
          ))}
        </div>
        <div className="row" style={{ justifyContent: "center" }}>
          <Link className="btn btn-primary btn-lg" href="/inscription">Créer mon espace</Link>
          <Link className="btn btn-lg" href="/connexion">Se connecter</Link>
        </div>
      </div>
    </div>
  );
}
