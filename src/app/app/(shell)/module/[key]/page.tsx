import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { buildModules } from "@/lib/navigation";
import { Icon } from "@/components/Icon";

/** Page d'un module : toutes ses rubriques, rangées par section, en grandes cartes. */
export default async function ModulePage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const { user, tenant } = await requireUser();
  const mod = buildModules(tenant.metier, tenant.settings, user.role === "gerant").find((m) => m.key === key);
  if (!mod) notFound();

  return (
    <>
      <div className="mod-head">
        <span className="sq"><Icon name={mod.icon} size={30} /></span>
        <div>
          <h1>{mod.label}</h1>
          <p className="muted">{mod.description}</p>
        </div>
      </div>
      {mod.sections.map((s) => (
        <section key={s.title} className="rub-section">
          <p className="section-title">{s.title}</p>
          <div className="rubriques">
            {s.items.map((i) => (
              <Link key={i.href + i.label} href={i.href} className="rubrique">
                <span className="ico"><Icon name={i.icon} size={22} /></span>
                <span className="lbl">{i.label}</span>
                <ChevronRight size={18} className="go" />
              </Link>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
