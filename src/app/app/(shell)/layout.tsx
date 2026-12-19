import { FUSEAU } from "@/lib/fuseau";
import { proprietaireId } from "@/lib/maintenance";
import { DoubleClicFichiers } from "@/components/DoubleClicFichiers";
import { FermerListes } from "@/components/FermerListes";
import { Suspense } from "react";
import { cookies } from "next/headers";
import { setAffichage } from "./affichage-actions";
import { requireUser } from "@/lib/auth";
import { METIERS } from "@/lib/metiers";
import { buildModules } from "@/lib/navigation";
import { estFrontOffice } from "@/lib/poste";
import { LANGUES, LOCALE, dirDe, table, tr, traduireModules } from "@/lib/i18n";
import { langueRequete } from "@/lib/langue-serveur";
import { setLangue } from "./langue-actions";
import { SauvegardePosteAuto } from "@/components/SauvegardePosteAuto";
import { confSauvegarde } from "@/lib/sauvegarde";
import AppChrome from "@/components/Sidebar";
import { FiltresAuto } from "@/components/FiltresAuto";
import { socBool } from "@/lib/societe";
import { AideFourmi } from "@/components/AideFourmi";
import { controleLocal } from "@/app/app/fenetre-actions";
import { logout, espacesLies, changerEspace } from "@/app/(auth)/actions";

export default async function ShellLayout({ children }: { children: React.ReactNode }) {
  const { user, tenant, d, niveau } = await requireUser();
  const lang = await langueRequete(user.id, tenant.settings);
  const modules = traduireModules(buildModules(tenant.metier, tenant.settings, d, { requetesSql: user.role === "gerant", proprietaire: (await proprietaireId(tenant.id)) === user.id, frontOffice: await estFrontOffice(tenant.settings) }), lang);
  const choixLangue = String((tenant.settings.company?.languesUtilisateurs ?? {})[user.id] ?? "");
  const langues = [{ code: "", label: tr(lang, "Langue de l'espace") }, ...LANGUES.map((l) => ({ code: l.code, label: l.label })), { code: "auto", label: tr(lang, "Automatique (navigateur)") }];
  // Affichage compact : choix de l'utilisateur sur cet appareil, sinon réglage par défaut du gérant (compact).
  const pref = (await cookies()).get("affichage")?.value;
  const compact = pref ? pref === "compact" : tenant.settings.company?.affichageCompact !== false;
  const today = new Date().toLocaleDateString(LOCALE[lang], { timeZone: FUSEAU, weekday: "long", day: "numeric", month: "long" });
  const espaces = await espacesLies(user);
  const sv = user.role === "gerant" ? confSauvegarde(tenant.settings.company) : null;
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
        espaces={espaces.length ? { liste: espaces, actif: user.id, changer: changerEspace } : undefined}
        compact={compact}
        setAffichage={setAffichage}
        fenetre={process.env.VERCEL ? null : { arret: !!(await controleLocal()) }}
      >
        {sv?.auto && sv.poste.actif && <SauvegardePosteAuto heures={{ "6h": 6, "12h": 12, jour: 24, semaine: 168 }[sv.frequence]} conserver={sv.conserver} />}
        <FiltresAuto />
        <DoubleClicFichiers />
        <FermerListes />
        {socBool(tenant.settings, "preferences", "aideFourmi") && <AideFourmi userId={user.id} />}
        {children}
      </AppChrome>
    </Suspense>
  );
}
