import { requetesAutorisees } from "@/lib/requetes";
import { Suspense } from "react";
import { cookies } from "next/headers";
import { setAffichage } from "./affichage-actions";
import { requireUser } from "@/lib/auth";
import { METIERS } from "@/lib/metiers";
import { buildModules } from "@/lib/navigation";
import { LANGUES, LOCALE, dirDe, table, tr, traduireModules } from "@/lib/i18n";
import { langueRequete } from "@/lib/langue-serveur";
import { setLangue } from "./langue-actions";
import AppChrome from "@/components/Sidebar";
import { logout } from "@/app/(auth)/actions";

export default async function ShellLayout({ children }: { children: React.ReactNode }) {
  const { user, tenant, d, niveau } = await requireUser();
  const lang = await langueRequete(user.id, tenant.settings);
  const modules = traduireModules(buildModules(tenant.metier, tenant.settings, d, { requetesSql: requetesAutorisees(user) }), lang);
  const choixLangue = String((tenant.settings.company?.languesUtilisateurs ?? {})[user.id] ?? "");
  const langues = [{ code: "", label: tr(lang, "Langue de l'espace") }, ...LANGUES.map((l) => ({ code: l.code, label: l.label })), { code: "auto", label: tr(lang, "Automatique (navigateur)") }];
  // Affichage compact : choix de l'utilisateur sur cet appareil, sinon réglage par défaut du gérant (compact).
  const pref = (await cookies()).get("affichage")?.value;
  const compact = pref ? pref === "compact" : tenant.settings.company?.affichageCompact !== false;
  const today = new Date().toLocaleDateString(LOCALE[lang], { timeZone: "Europe/Paris", weekday: "long", day: "numeric", month: "long" });
  return (
    <Suspense>
      <AppChrome
        modules={modules}
        shopName={tenant.name}
        metierLabel={tr(lang, METIERS[tenant.metier]?.label ?? "")}
        userName={user.name}
        role={tr(lang, d.profil.label)}
        lang={lang}
        dir={dirDe(lang)}
        tr={table(lang)}
        langues={langues}
        choixLangue={choixLangue}
        setLangue={setLangue}
        lecture={niveau === "voir"}
        today={today}
        logout={logout}
        compact={compact}
        setAffichage={setAffichage}
      >
        {children}
      </AppChrome>
    </Suspense>
  );
}
