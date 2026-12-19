"use client";

import { CommandesFenetre } from "./CommandesFenetre";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ChevronDown, LogOut, Rows2, Rows4, Menu, X } from "lucide-react";
import { flatItems, moduleForPath, type NavItem, type NavModule } from "@/lib/navigation";
import { Icon } from "./Icon";
import { FicheWindow, useFicheLinks } from "./FicheWindow";

type Props = {
  modules: NavModule[];
  shopName: string;
  metierLabel: string;
  userName: string;
  role: string;
  lecture?: boolean;
  lang?: string;
  dir?: string;
  tr?: Record<string, string>;
  langues?: { code: string; label: string }[];
  choixLangue?: string;
  setLangue?: (f: FormData) => Promise<void>;
  today: string;
  logout: () => Promise<void>;
  espaces?: { liste: { id: string; name: string }[]; actif: string; changer: (f: FormData) => Promise<void> };
  compact?: boolean;
  /** Commandes de fenêtre (installation locale) ; absent en ligne. */
  fenetre?: { arret: boolean } | null;
  setAffichage?: (f: FormData) => Promise<void>;
  children: React.ReactNode;
};

/** Habillage de l'application : menu latéral (ordinateur, tablette), tiroir + barre d'onglets (téléphone). */
export default function AppChrome({ modules, shopName, metierLabel, userName, role, lecture = false, lang = "fr", dir = "ltr", tr = {}, langues = [], choixLangue = "", setLangue, today, logout, espaces, compact = false, setAffichage, fenetre = null, children }: Props) {
  const t = (s: string) => tr[s] ?? s;
  // Langue et sens d'écriture de la page (l'arabe s'écrit de droite à gauche).
  useEffect(() => { document.documentElement.lang = lang; document.documentElement.dir = dir; }, [lang, dir]);
  const path = usePathname();
  const search = useSearchParams();
  const qs = search.toString();
  const fullPath = path + (qs ? `?${qs}` : "");
  const isHome = path === "/app";
  // Module choisi en dernier (ex. DATA) : il reste affiché tant que la page fait partie de ses rubriques.
  const [pref, setPref] = useState<string | null>(null);
  useEffect(() => {
    const mm = path.match(/^\/app\/module\/([a-z]+)/);
    if (mm) { window.sessionStorage.setItem("module_courant", mm[1]); setPref(mm[1]); }
    else setPref(window.sessionStorage.getItem("module_courant"));
  }, [path]);
  // Longueur de la rubrique la plus précise d'un module qui contient la page (0 si aucune).
  const prise = (m: NavModule) => Math.max(0, ...m.sections.flatMap((sec) => flatItems(sec.items).map((i) => { const h = i.href.split("?")[0]; return !i.soon && (h === path || path.startsWith(h + "/")) ? h.length : 0; })));
  const meilleure = Math.max(0, ...modules.map(prise));
  const owns = (m: NavModule) => meilleure > 0 && prise(m) === meilleure;
  const prefMod = modules.find((m) => m.key === pref);
  const parDefaut = modules.find((m) => m.key === moduleForPath(path));
  // Chaque rubrique n'a qu'une place : on retient le module qui la contient (ex. Étiquettes → Data), sinon le module par défaut de l'adresse.
  // Fiches de commande et de réception fournisseur : pièces d'achat, donc Gestion (GYL 11 déc. : « je sors de Gestion et ça me met dans Stock »).
  const force = /^\/app\/stock\/(commandes|receptions)(\/|$)/.test(path) ? modules.find((m) => m.key === "gestion") : undefined;
  const current = force ?? (prefMod && owns(prefMod) ? prefMod : undefined) ?? (parDefaut && owns(parDefaut) ? parDefaut : undefined) ?? modules.find(owns) ?? parDefaut ?? modules[0];
  // Rubrique en cours : adresse exacte, sinon même page (ex. après « ?ok=1 ») si aucune rubrique n'a l'adresse exacte.
  const allHrefs = modules.flatMap((m) => m.sections.flatMap((s) => flatItems(s.items))).map((i) => i.href);
  const exact = allHrefs.includes(fullPath);
  const isActive = (href: string) => href === fullPath || (href === path && (!qs || !exact));
  const activeItem = current.sections.flatMap((s) => flatItems(s.items)).find((i) => isActive(i.href));
  // Menu en accordéon : une seule section ouverte, celle de la rubrique en cours (sinon la première du module).
  const parentOf = (href: string) => { const h = href.split("?")[0]; return h !== current.home && path.startsWith(h + "/"); };
  const activeSection =
    current.sections.find((sec) => flatItems(sec.items).some((i) => isActive(i.href)))?.title ??
    current.sections
      .flatMap((sec) => flatItems(sec.items).filter((i) => parentOf(i.href)).map((i) => ({ t: sec.title, l: i.href.split("?")[0].length })))
      .sort((a, b) => b.l - a.l)[0]?.t ??
    null;
  const [openSection, setOpenSection] = useState<string | null>(activeSection ?? current.sections[0]?.title ?? null);
  // Dans l'arbre des paramètres société : un seul dossier ouvert, celui de la rubrique en cours.
  const activeFolder = current.sections.flatMap((s) => s.items).find((i) => i.children?.some((c) => isActive(c.href)))?.href ?? null;
  const [openFolder, setOpenFolder] = useState<string | null>(activeFolder);
  useEffect(() => {
    setOpenSection(activeSection ?? current.sections[0]?.title ?? null);
    setOpenFolder(activeFolder);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fullPath, current.key]);

  const leaf = (i: NavItem) =>
    i.soon ? (
      <span key={i.href} className="sb-item soon" title={t("Bientôt disponible")}>
        <Icon name={i.icon} size={17} />
        {i.label}
        <em>{t("à venir")}</em>
      </span>
    ) : (
      <Link key={i.href + i.label} href={i.href} className={`sb-item ${isActive(i.href) ? "active" : ""}`}>
        <Icon name={i.icon} size={17} />
        {i.label}
      </Link>
    );
  const folder = (i: NavItem) => {
    const isOpen = openFolder === i.href;
    return (
      <div key={i.href} className={`sb-folder ${isOpen ? "open" : ""}`}>
        <button className="sb-item sb-folder-head" onClick={() => setOpenFolder(isOpen ? null : i.href)} aria-expanded={isOpen}>
          <ChevronDown size={15} className="sb-folder-chev" style={{ transform: isOpen ? "none" : "rotate(-90deg)" }} />
          <Icon name={i.icon} size={17} />
          {i.label}
        </button>
        {isOpen && <div className="sb-folder-items">{i.children!.map(leaf)}</div>}
      </div>
    );
  };
  const [drawer, setDrawer] = useState(false);
  // Fiches et formulaires : ouverts dans une fenêtre au-dessus de la page en cours.
  const router = useRouter();
  const [win, setWin] = useState<{ href: string; title: string } | null>(null);
  useFicheLinks(setWin);
  useEffect(() => setDrawer(false), [fullPath]);
  const initials = userName.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();

  const nav = (
    <>
      <div className="sb-brand">
        <div className="sb-logo"><img src="/logo/rivtek-gestion-icone.svg" alt="" width={40} height={40} /></div>
        <div>
          <b>{shopName}</b>
          <small>{metierLabel}</small>
        </div>
      </div>

      <div className="sb-modules">
        <Link href="/app" className={`sb-mod ${isHome ? "active" : ""}`} title={t("Accueil")}>
          <Icon name="home" size={20} />
          <span>{t("Accueil")}</span>
        </Link>
        {modules.map((m) => {
          const isCurrent = !isHome && m.key === current.key;
          return (
            <div key={m.key} className={`sb-group ${isCurrent ? "current" : ""}`} style={{ "--mod": m.color } as React.CSSProperties}>
              <Link href={m.home} className={`sb-mod ${isCurrent ? "active" : ""}`} title={m.label}>
                <Icon name={m.icon} size={20} />
                <span>{m.label}</span>
                <ChevronDown size={16} className="sb-chev" style={{ transform: isCurrent ? "none" : "rotate(-90deg)" }} />
              </Link>
              {isCurrent && (
                <div className="sb-sections">
                  {m.sections.map((s) => {
                    const isOpen = openSection === s.title;
                    if (s.flat) return <div key={s.title} className="sb-section sb-flat">{s.items.map((i) => (i.children ? folder(i) : leaf(i)))}</div>;
                    return (
                      <div key={s.title} className="sb-section">
                        <button className="sb-section-head" onClick={() => setOpenSection(isOpen ? null : s.title)} aria-expanded={isOpen}>
                          <span>{s.title}</span>
                          <ChevronDown size={15} style={{ transform: isOpen ? "none" : "rotate(-90deg)", transition: "transform .15s" }} />
                        </button>
                        {isOpen && s.items.map((i) => (i.children ? folder(i) : leaf(i)))}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {espaces && (
        <form action={espaces.changer} className="sb-espace">
          <select name="espace" defaultValue={espaces.actif} aria-label={t("Espace")} title={t("Changer d'espace")} onChange={(e) => e.currentTarget.form?.requestSubmit()}>
            {espaces.liste.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
        </form>
      )}
      <div className="sb-user">
        <div className="avatar">{initials}</div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <b>{userName}</b>
          <small>{role}</small>
        </div>
        {setAffichage && (
          <form action={setAffichage}>
            <input type="hidden" name="mode" value={compact ? "normal" : "compact"} />
            <button className="icon-btn" title={t(compact ? "Affichage compact (actif) : passer en affichage aéré" : "Affichage aéré : passer en affichage compact")} aria-label={t(compact ? "Passer en affichage aéré" : "Passer en affichage compact")} aria-pressed={compact}>{compact ? <Rows4 size={18} /> : <Rows2 size={18} />}</button>
          </form>
        )}
        {setLangue && langues.length > 0 && (
            <form action={setLangue} className="sb-langue">
              <select name="langue" defaultValue={choixLangue} aria-label={t("Langue")} title={t("Langue")} onChange={(e) => e.currentTarget.form?.requestSubmit()}>
                {langues.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
              </select>
            </form>
          )}
          <form action={logout}>
          <button className="icon-btn" title={t("Se déconnecter")} aria-label={t("Se déconnecter")}><LogOut size={18} /></button>
        </form>
      </div>
    </>
  );

  return (
    <div className={`shell ${compact ? "compact" : ""}`}>
      <aside className={`sidebar ${drawer ? "open" : ""}`}>
        <button className="icon-btn sb-close" onClick={() => setDrawer(false)} aria-label={t("Fermer le menu")}><X size={22} /></button>
        {nav}
      </aside>
      {drawer && <div className="drawer-bg" onClick={() => setDrawer(false)} />}

      <div className="main-wrap">
        <header className="topbar">
          <button className="icon-btn menu-toggle" onClick={() => setDrawer(true)} aria-label={t("Ouvrir le menu")}><Menu size={22} /></button>
          <div className="crumbs">
            {isHome ? (
              <b>{t("Accueil")}</b>
            ) : (
              <>
                <Link href={current.home} className="crumb-mod" style={{ color: current.color }}>
                  <Icon name={current.icon} size={16} /> {current.label}
                </Link>
                {activeItem && <><span className="sep">/</span><b>{activeItem.label}</b></>}
                <span id="crumb-extra" className="crumb-extra" />
              </>
            )}
          </div>
          <span className="spacer" />
          <span className="muted topbar-date">{today}</span>
          {modules.some((m) => m.key === "encaissement") && <Link href="/app/caisse" className="btn btn-primary topbar-cta"><Icon name="caisse" size={17} /> <span>{t("Encaisser")}</span></Link>}
          {fenetre && <CommandesFenetre arret={fenetre.arret} />}
        </header>
        <main className={`main${lecture ? " lecture-seule" : ""}`}>{lecture && <p className="lecture-bandeau">{t("Consultation seule : ton profil ne permet pas de modifier cette rubrique.")}</p>}{children}</main>
      </div>
      {win && (
        <FicheWindow
          key={win.href}
          win={win}
          onClose={(changed) => {
            setWin(null);
            if (changed) router.refresh();
          }}
        />
      )}

      <nav className="tabbar">
        <Link href="/app" className={isHome ? "active" : ""}><Icon name="home" size={22} /><span>{t("Accueil")}</span></Link>
        {modules.slice(0, 3).map((m) => (
          <Link key={m.key} href={m.home} className={!isHome && m.key === current.key ? "active" : ""}>
            <Icon name={m.icon} size={22} />
            <span>{m.label}</span>
          </Link>
        ))}
        <button onClick={() => setDrawer(true)}><Menu size={22} /><span>{t("Plus")}</span></button>
      </nav>
    </div>
  );
}
