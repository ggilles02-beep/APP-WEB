"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useState } from "react";
import { moduleForPath, type NavModule } from "@/lib/navigation";

export default function Sidebar({ modules }: { modules: NavModule[] }) {
  const path = usePathname();
  const search = useSearchParams();
  const current = modules.find((m) => m.key === moduleForPath(path)) ?? modules[0];
  const fullPath = path + (search.toString() ? `?${search}` : "");
  const activeSection =
    current.sections.find((s) => s.items.some((i) => i.href === fullPath || i.href === path))?.title ?? current.sections[0].title;
  const [open, setOpen] = useState<string>(activeSection);

  return (
    <div className="nav-module">
      <Link href="/app" className="nav-home">← Accueil</Link>
      <div className="nav-module-title">{current.icon} {current.label}</div>
      {current.sections.map((s) => {
        const isOpen = open === s.title || current.sections.length === 1;
        return (
          <div key={s.title} className={`nav-section ${isOpen ? "open" : ""}`}>
            {current.sections.length > 1 && (
              <button className="nav-section-head" onClick={() => setOpen(s.title)}>
                <span>{s.icon} {s.title}</span>
                <span>{isOpen ? "▾" : "▸"}</span>
              </button>
            )}
            {isOpen && (
              <div className="nav-items">
                {s.items.map((i) => {
                  const active = i.href === fullPath || (i.href === path && !search.toString());
                  return (
                    <Link key={i.href} href={i.href} className={active ? "active" : ""}>
                      <span className="ico">{i.icon}</span> {i.label}
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
