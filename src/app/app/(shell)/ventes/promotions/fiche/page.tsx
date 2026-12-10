import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { etatPromo, instantParis } from "@/lib/promotions";
import { valeursCibles, versDef } from "@/lib/promotions-serveur";
import { etablissementsFor } from "@/lib/societe";
import { PromoForm } from "./PromoForm";

/** Fiche d'une promotion (création ou modification). */
export default async function FichePromo({ searchParams }: { searchParams: Promise<{ id?: string; err?: string; ok?: string }> }) {
  const { tenant, ecrire, d } = await requireManager();
  const sp = await searchParams;
  const row = sp.id && /^[0-9a-f-]{36}$/.test(sp.id) ? await db.query.promotions.findFirst({ where: and(eq(schema.promotions.id, sp.id), eq(schema.promotions.tenantId, tenant.id)) }) : undefined;
  if (sp.id && !row) notFound();
  const promo = row ? versDef(row) : null;
  const v0 = await valeursCibles(tenant.id, tenant.settings);
  // Prix d'achat et de revient : seulement pour les profils autorisés.
  const voirPA = d.gerant || d.action("voirPrixAchat");
  const valeurs = voirPA ? v0 : { ...v0, articles: v0.articles.map((a) => ({ ...a, pa: null, pr: null })) };
  const { etablissements, depots } = etablissementsFor(tenant.settings);
  const e = promo ? etatPromo(promo, instantParis().jour) : null;
  return (
    <>
      <div className="row">
        <Link href="/app/ventes/promotions" className="btn">← Promotions</Link>
        <h1 style={{ margin: 0 }}>{promo ? `Promotion N° ${promo.number}` : "Nouvelle promotion"}</h1>
        {e && <span className="badge" style={{ background: e.bg, color: e.fg }}>{e.label}</span>}
        {row?.updatedAt && <small className="muted">Modifiée le {row.updatedAt.toLocaleString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" })} par {row.updatedBy}</small>}
      </div>
      {sp.ok && <p className="ok">✅ Copie créée, inactive : ajuste-la puis active-la.</p>}
      {sp.err && <p className="error">{sp.err}</p>}
      <PromoForm promo={promo} valeurs={valeurs} etablissements={etablissements.map((x) => ({ code: x.code, name: x.name }))} depots={depots.map((x) => ({ code: x.code, name: x.name, etablissement: x.etablissement }))} voirPA={voirPA} ecrire={ecrire} />
    </>
  );
}
