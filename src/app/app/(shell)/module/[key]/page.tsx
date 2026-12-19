import { FUSEAU } from "@/lib/fuseau";
import { proprietaireId } from "@/lib/maintenance";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { buildModules } from "@/lib/navigation";
import { estFrontOffice } from "@/lib/poste";
import { LOCALE, tr, traduireModules } from "@/lib/i18n";
import { langueRequete } from "@/lib/langue-serveur";
import { Icon } from "@/components/Icon";
import { FourmiEuro } from "@/components/FourmiEuro";
import { socBool } from "@/lib/societe";

/** Page d'un module : toutes ses rubriques, rangées par section, en grandes cartes. */
export default async function ModulePage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const { user, tenant, d } = await requireUser();
  const lang = await langueRequete(user.id, tenant.settings);
  const modules = traduireModules(buildModules(tenant.metier, tenant.settings, d, { requetesSql: user.role === "gerant", proprietaire: (await proprietaireId(tenant.id)) === user.id, frontOffice: await estFrontOffice(tenant.settings) }), lang);
  const mod = modules.find((m) => m.key === key);
  if (key === "clients") redirect("/app/module/data"); // module Clients fondu dans Data
  if (!mod) { if (["encaissement", "gestion", "stock", "statistiques", "data", "parametres", "administration", "crm"].includes(key)) redirect("/app?refus=1"); notFound(); }
  const today = new Date().toLocaleDateString(LOCALE[lang], { timeZone: FUSEAU, weekday: "long", day: "numeric", month: "long", year: "numeric" });

  return (
    <>
      <div className="mod-center">
        {socBool(tenant.settings, "preferences", "fondFourmi") && <FourmiEuro className="fond-fourmi" />}
      <div className="mod-welcome">
        <p className="shop">{tenant.name}</p>
        <p className="muted date">{today}</p>
        <p className="hint desk">{tr(lang, "Choisis une rubrique de « {m} » dans le menu à gauche.", { m: mod.label })}</p>
      </div>
      <nav className="mod-tiles mod-tiles-corner" aria-label="Modules">
        {modules.map((m) => (
          <Link key={m.key} href={m.home} className={`mod-tile m-${m.key} ${m.key === mod.key ? "selected" : ""}`} title={m.description} style={{ "--mod": m.color } as React.CSSProperties}>
            <span className="sq"><Icon name={m.icon} size={40} /></span>
            <b>{m.label}</b>
            <small>{m.description}</small>
          </Link>
        ))}
      </nav>
      </div>
      {mod.sections.flatMap((s) => {
        // Un dossier (arbre des paramètres société) devient une sous-section sur téléphone.
        const plain = s.items.filter((i) => !i.children);
        const groups = [...(plain.length ? [{ title: s.title, items: plain }] : []), ...s.items.filter((i) => i.children).map((g) => ({ title: `${s.title} · ${g.label}`, items: g.children! }))];
        return groups.map((g) => (
          <section key={g.title} className="rub-section rub-mobile">
            <p className="section-title">{g.title}</p>
            <div className="rubriques">
              {g.items.map((i) =>
                i.soon ? (
                  <span key={i.href} className="rubrique soon">
                    <span className="ico"><Icon name={i.icon} size={22} /></span>
                    <span className="lbl">{i.label}</span>
                    <em>à venir</em>
                  </span>
                ) : (
                  <Link key={i.href + i.label} href={i.href} className="rubrique">
                    <span className="ico"><Icon name={i.icon} size={22} /></span>
                    <span className="lbl">{i.label}</span>
                    <ChevronRight size={18} className="go" />
                  </Link>
                ),
              )}
            </div>
          </section>
        ));
      })}
    </>
  );
}
