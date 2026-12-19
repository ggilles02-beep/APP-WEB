import { FUSEAU_SQL } from "@/lib/fuseau-sql";
import { FUSEAU } from "@/lib/fuseau";
import { proprietaireId } from "@/lib/maintenance";
import Link from "next/link";
import { and, eq, gte, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { buildModules } from "@/lib/navigation";
import { estFrontOffice } from "@/lib/poste";
import { quitterPoste } from "@/app/caisse/actions";
import { LOCALE, tr, traduireModules } from "@/lib/i18n";
import { langueRequete } from "@/lib/langue-serveur";
import { euros } from "@/lib/money";
import { todayParis } from "@/lib/encaissements";
import { Icon } from "@/components/Icon";
import { FourmiEuro } from "@/components/FourmiEuro";
import { MENTION_VERSION } from "@/lib/version";
import { socBool } from "@/lib/societe";
import { delaiAlerte, lotsEnAlerte } from "@/lib/dlc";
import { alertesAccueil } from "@/lib/alertes-accueil";

const AFFICHER_RESUME = false;

export default async function Accueil({ searchParams }: { searchParams: Promise<{ refus?: string }> }) {
  const { user, tenant, d } = await requireUser();
  const { refus } = await searchParams;
  const isManager = d.page("/app/articles/fiche") !== "aucun" && d.page("/app/articles/fiche") !== "voir";
  const lang = await langueRequete(user.id, tenant.settings);
  const modules = traduireModules(buildModules(tenant.metier, tenant.settings, d, { requetesSql: user.role === "gerant", proprietaire: (await proprietaireId(tenant.id)) === user.id, frontOffice: await estFrontOffice(tenant.settings) }), lang);
  const s = schema.sales;
  const [today] = await db
    .select({ count: sql<number>`count(*)::int`, total: sql<number>`coalesce(sum(${s.totalCents}),0)::int` })
    .from(s)
    .where(and(eq(s.tenantId, tenant.id), gte(s.createdAt, sql`(${todayParis()}::date)::timestamp AT TIME ZONE ${FUSEAU_SQL}`)));
  const hour = Number(new Date().toLocaleString("fr-FR", { timeZone: FUSEAU, hour: "numeric", hour12: false }));
  const firstName = user.name.split(/\s+/)[0];
  const dateLongue = new Date().toLocaleDateString(LOCALE[lang], { timeZone: FUSEAU, weekday: "long", day: "numeric", month: "long", year: "numeric" });
  // Alerte de péremption (GYL 10 déc.) : affichée seulement s'il y a des lots à écouler.
  const dlcAlerte = d.page("/app/stock/dlc") !== "aucun" ? await lotsEnAlerte(tenant.id, tenant.settings) : [];
  const alertes = await alertesAccueil(tenant, (h) => d.page(h) !== "aucun");
  const avg = today.count ? Math.round(today.total / today.count) : 0;

  const quick = [
    { href: "/app/caisse", icon: "caisse", label: "Nouvelle vente" },
    { href: "/app/encaissements", icon: "reglements", label: "Encaissements du jour" },
    tenant.settings.modules.clients ? { href: "/app/clients/fiche", icon: "client", label: "Nouveau client" } : null,
    isManager ? { href: "/app/articles/fiche", icon: "articles", label: "Nouvel article" } : null,
    d.action("cloture") ? { href: "/app/cloture", icon: "cloture", label: "Clôturer la journée" } : null,
  ].filter((q): q is { href: string; icon: string; label: string } => q !== null && d.page(q.href.split("?")[0]) !== "aucun");

  const foAppareil = user.role === "gerant" && (await estFrontOffice(tenant.settings));
  // Modules réellement ouverts sur ce poste (Encaissement, Stock s'il est activé pour les caisses, Paramètres).
  const nomsFo = modules.map((m) => m.label);
  const listeModulesFo = nomsFo.length > 1 ? `${nomsFo.slice(0, -1).join(", ")} et ${nomsFo[nomsFo.length - 1]}` : (nomsFo[0] ?? "Encaissement");
  return (
    <>
      {foAppareil && (
        <form action={quitterPoste} className="card poste-caisse">
          <span>Cet appareil est un poste de caisse : seuls {listeModulesFo} sont ouverts.</span>
          <button className="btn btn-sm" type="submit">Quitter le mode caisse et ouvrir tout le back office</button>
        </form>
      )}
      {refus === "fo" && <p className="error" role="alert">{tr(lang, "Rubrique non disponible sur une caisse : utiliser le back office.")}</p>}
      {refus && refus !== "fo" && <p className="error" role="alert">{tr(lang, "Ton profil ne donne pas accès à cette page. Demande au gérant de modifier tes droits (Administration > Droits et autorisations).")}</p>}
      <div className="mod-center">
        {socBool(tenant.settings, "preferences", "fondFourmi") && <FourmiEuro className="fond-fourmi" />}
        <div className="mod-welcome">
          <p className="shop">{tenant.name} <span className="badge-beta">{MENTION_VERSION}</span></p>
          <p className="muted date">{dateLongue}</p>
          {dlcAlerte.length > 0 && <p><Link className="badge" style={{ background: "#fef3c7", color: "#92400e", padding: ".25rem .7rem" }} href="/app/stock/dlc">⚠ {dlcAlerte.length} lot(s) périmé(s) ou à moins de {delaiAlerte(tenant.settings)} jour(s) de leur date de péremption</Link></p>}
          {alertes.map((a) => <p key={a.href}><Link className="badge" style={{ background: "#fef3c7", color: "#92400e", padding: ".25rem .7rem" }} href={a.href}>⚠ {a.texte}</Link></p>)}
          <p className="hint">{tr(lang, hour >= 18 ? "Bonsoir {n}, choisis un module." : "Bonjour {n}, choisis un module.", { n: firstName })}</p>
        </div>
        <nav className="mod-tiles mod-tiles-corner" aria-label="Modules">
          {modules.map((m) => (
            <Link key={m.key} href={m.home} className={`mod-tile m-${m.key}`} title={m.description} style={{ "--mod": m.color } as React.CSSProperties}>
              <span className="sq"><Icon name={m.icon} size={46} /></span>
              <b>{m.label}</b>
              <small>{m.description}</small>
            </Link>
          ))}
        </nav>
      </div>

      {/* Blocs « Aujourd'hui » et « Raccourcis » masqués pour le moment (demande GYL, 8 déc.) : passer AFFICHER_RESUME à true pour les remettre. */}
      {AFFICHER_RESUME && (
        <>
      <p className="section-title">Aujourd&apos;hui</p>
      <div className="kpis">
        <div className="card kpi">
          <span className="bubble" style={{ "--mod": "#0e3a5f" } as React.CSSProperties}><Icon name="ventes" size={24} /></span>
          <div><small>Chiffre d&apos;affaires du jour</small><b>{euros(today.total)}</b></div>
        </div>
        <div className="card kpi">
          <span className="bubble" style={{ "--mod": "#0e3a5f" } as React.CSSProperties}><Icon name="ticket" size={22} /></span>
          <div><small>Tickets</small><b>{today.count}</b></div>
        </div>
        <div className="card kpi">
          <span className="bubble" style={{ "--mod": "#db2777" } as React.CSSProperties}><Icon name="remise" size={22} /></span>
          <div><small>Panier moyen</small><b>{euros(avg)}</b></div>
        </div>
      </div>

      <p className="section-title">Raccourcis</p>
      <div className="quick">
        {quick.map((q) => (
          <Link key={q.href + q.label} href={q.href}><Icon name={q.icon} size={20} /> {q.label}</Link>
        ))}
      </div>
        </>
      )}
    </>
  );
}
