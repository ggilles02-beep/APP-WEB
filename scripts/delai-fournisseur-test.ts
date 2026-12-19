// Délai de paiement : la fiche du fournisseur passe avant le défaut de « Délais et conservation ».
import { execFileSync } from "child_process";
import { delaisFournisseurs, plusJours } from "../src/lib/delai-fournisseur";
import { db, schema } from "../src/db";
import { eq } from "drizzle-orm";
const sql = (q: string) => execFileSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-At", "-c", q], { env: { ...process.env, PGPASSWORD: "caisse" } }).toString().trim();
let ko = 0; const v = (n: string, ok: boolean, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
(async () => {
  const T = sql(`select id from tenants where name like '%Lumi%' limit 1`) || sql("select tenant_id from users where email='demo-detail@caisse.test'");
  const t = await db.query.tenants.findFirst({ where: eq(schema.tenants.id, T) });
  if (!t) throw new Error("espace introuvable");
  const s = structuredClone(t.settings); s.company = { ...(s.company ?? {}), delais: { delaiFournisseur: 45 } };
  sql(`delete from tiers where tenant_id='${T}' and name in ('ZZ Propre','ZZ Defaut','ZZ Zero')`);
  sql(`insert into tiers (tenant_id, type, name, profile) values ('${T}','fournisseur','ZZ Propre','{"delaiPaiement":"15"}'::jsonb),('${T}','fournisseur','ZZ Defaut','{}'::jsonb),('${T}','fournisseur','ZZ Zero','{"delaiPaiement":"0"}'::jsonb)`);
  try {
    const d = await delaisFournisseurs(T, s);
    v("défaut = 45 j (Délais et conservation)", d.defaut === 45, String(d.defaut));
    v("fournisseur avec délai propre = 15 j", d.de("ZZ Propre") === 15);
    v("fournisseur sans délai propre = défaut", d.de("zz defaut") === 45);
    v("délai propre 0 = comptant (prioritaire)", d.de("ZZ Zero") === 0);
    v("fournisseur inconnu = défaut", d.de("Inconnu") === 45);
    v("échéance 2026-12-19 + 15 j", plusJours("2026-12-19", 15) === "2027-01-03");
  } finally { sql(`delete from tiers where tenant_id='${T}' and name in ('ZZ Propre','ZZ Defaut','ZZ Zero')`); }
  console.log(ko ? "KO: " + ko : "TOUT OK"); process.exit(ko ? 1 : 0);
})();
