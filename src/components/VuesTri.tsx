"use client";
// Choix de vue / de tri dynamique (GYL 11 déc.) : pastille qui glisse vers la vue choisie dès le clic,
// compteur par vue, barre de chargement pendant l'affichage de la nouvelle vue.
import Link from "next/link";
import { useLayoutEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

export type Vue = { key: string; label: string; href: string; n?: number | string };

export function VuesTri({ vues, active, style }: { vues: Vue[]; active: string; style?: React.CSSProperties }) {
  const router = useRouter();
  const [choisie, setChoisie] = useState(active);
  const [attente, demarrer] = useTransition();
  const boite = useRef<HTMLDivElement>(null);
  const [ind, setInd] = useState<{ x: number; w: number } | null>(null);
  useLayoutEffect(() => { if (!attente) setChoisie(active); }, [active, attente]);
  useLayoutEffect(() => {
    const el = boite.current?.querySelector<HTMLElement>(`[data-vue="${CSS.escape(choisie)}"]`);
    if (el) setInd({ x: el.offsetLeft, w: el.offsetWidth });
  }, [choisie, vues.length]);
  return (
    <div ref={boite} className={`vues-tri${attente ? " attente" : ""}`} role="tablist" style={style}>
      {ind && <span className="vt-ind" style={{ transform: `translateX(${ind.x}px)`, width: ind.w }} aria-hidden />}
      {vues.map((v) => (
        <Link
          key={v.key}
          href={v.href}
          data-vue={v.key}
          data-pleine-page
          role="tab"
          aria-selected={choisie === v.key}
          className={`vt-btn${choisie === v.key ? " on" : ""}`}
          scroll={false}
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
            e.preventDefault();
            if (v.key === choisie) return;
            setChoisie(v.key);
            demarrer(() => router.push(v.href, { scroll: false }));
          }}
        >
          {v.label}
          {v.n !== undefined && v.n !== "" && <small className="vt-n">{v.n}</small>}
        </Link>
      ))}
      <span className="vt-charge" aria-hidden />
    </div>
  );
}
