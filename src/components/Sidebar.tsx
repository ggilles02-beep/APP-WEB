"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ChevronDown, LogOut, Menu, X } from "lucide-react";
import { moduleForPath, type NavModule } from "@/lib/navigation";
import { Icon } from "./Icon";

type Props = {
  modules: NavModule[];
  shopName: string;
  metierLabel: string;
  userName: string;
  role: string;
  today: string;
  logout: () => Promise<void>;
  children: React.ReactNode;
};

/** Habillage de l'application : menu latéral (ordinateur, tablette), tiroir + barre d'onglets (téléphone). */
export default function AppChrome({ modules, shopName, metierLabel, userName, role, today, logout, children }: Props) {
  const path = usePathname();
  const search = useSearchParams();
  const qs = search.toString();
  const fullPath = path + (qs ? `?${qs}` : "");
  const isHome = path === "/app";
  const current = modules.find((m) => m.key === moduleForPath(path)) ?? modules[0];
  const isActive = (href: string) => href === fullPath || (href === path && !qs);
  const activeItem = current.sections.flatMap((s) => s.items).find((i) => isActive(i.href));
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [drawer, setDrawer] = useState(false);
  useEffect(() => setDrawer(false), [fullPath]);
  const initials = userName.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();

  const nav = (
    <>
      <div className="sb-brand">
        <div className="sb-logo">{shopName.charAt(0).toUpperCase()}</div>
        <div>
          <b>{shopName}</b>
          <small>{metierLabel}</small>
        </div>
      </div>

      <div className="sb-modules">
        <Link href="/app" className={`sb-mod ${isHome ? "active" : ""}`} title="Accueil">
          <Icon name="home" size={20} />
          <span>Accueil</span>
        </Link>
        {modules.map((m) => (
          <Link
            key={m.key}
            href={m.home}
            className={`sb-mod ${!isHome && m.key === current.key ? "active" : ""}`}
            style={{ "--mod": m.color } as React.CSSProperties}
            title={m.label}
          >
            <Icon name={m.icon} size={20} />
            <span>{m.label}</span>
          </Link>
        ))}
      </div>

      {!isHome && (
        <div className="sb-sections">
          {current.sections.map((s, idx) => {
            const hasActive = s.items.some((i) => isActive(i.href));
            const isOpen = open[s.title] ?? (hasActive || idx === 0 || current.sections.length <= 2);
            return (
              <div key={s.title} className="sb-section">
                <button className="sb-section-head" onClick={() => setOpen({ ...open, [s.title]: !isOpen })} aria-expanded={isOpen}>
                  <span>{s.title}</span>
                  <ChevronDown size={16} style={{ transform: isOpen ? "none" : "rotate(-90deg)", transition: "transform .15s" }} />
                </button>
                {isOpen &&
                  s.items.map((i) => (
                    <Link
                      key={i.href}
                      href={i.href}
                      className={`sb-item ${isActive(i.href) ? "active" : ""}`}
                      style={{ "--mod": current.color } as React.CSSProperties}
                    >
                      <Icon name={i.icon} size={17} />
                      {i.label}
                    </Link>
                  ))}
              </div>
            );
          })}
        </div>
      )}

      <div className="sb-user">
        <div className="avatar">{initials}</div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <b>{userName}</b>
          <small>{role === "gerant" ? "Gérant" : "Vendeur"}</small>
        </div>
        <form action={logout}>
          <button className="icon-btn" title="Se déconnecter" aria-label="Se déconnecter"><LogOut size={18} /></button>
        </form>
      </div>
    </>
  );

  return (
    <div className="shell">
      <aside className={`sidebar ${drawer ? "open" : ""}`}>
        <button className="icon-btn sb-close" onClick={() => setDrawer(false)} aria-label="Fermer le menu"><X size={22} /></button>
        {nav}
      </aside>
      {drawer && <div className="drawer-bg" onClick={() => setDrawer(false)} />}

      <div className="main-wrap">
        <header className="topbar">
          <button className="icon-btn menu-toggle" onClick={() => setDrawer(true)} aria-label="Ouvrir le menu"><Menu size={22} /></button>
          <div className="crumbs">
            {isHome ? (
              <b>Accueil</b>
            ) : (
              <>
                <Link href={current.home} className="crumb-mod" style={{ color: current.color }}>
                  <Icon name={current.icon} size={16} /> {current.label}
                </Link>
                {activeItem && <><span className="sep">/</span><b>{activeItem.label}</b></>}
              </>
            )}
          </div>
          <span className="spacer" />
          <span className="muted topbar-date">{today}</span>
          <Link href="/app/caisse" className="btn btn-primary topbar-cta"><Icon name="caisse" size={17} /> <span>Encaisser</span></Link>
        </header>
        <main className="main">{children}</main>
      </div>

      <nav className="tabbar">
        <Link href="/app" className={isHome ? "active" : ""}><Icon name="home" size={22} /><span>Accueil</span></Link>
        {modules.slice(0, 3).map((m) => (
          <Link key={m.key} href={m.home} className={!isHome && m.key === current.key ? "active" : ""}>
            <Icon name={m.icon} size={22} />
            <span>{m.label}</span>
          </Link>
        ))}
        <button onClick={() => setDrawer(true)}><Menu size={22} /><span>Plus</span></button>
      </nav>
    </div>
  );
}
