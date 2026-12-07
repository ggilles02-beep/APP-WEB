"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { DEFAULT_DENOMINATIONS, POS_BLOCKS, POS_FUNCTIONS, type PosBlockKey, type PosFunctionKey, type TenantSettings } from "@/lib/metiers";

async function update(path: string, mutate: (s: TenantSettings) => void) {
  const { tenant } = await requireManager();
  const s = structuredClone(tenant.settings);
  mutate(s);
  await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
  revalidatePath("/app", "layout");
  redirect(`${path}?ok=1`);
}

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const lines = (v: string) => [...new Set(v.split(/\r?\n/).map((x) => x.trim()).filter(Boolean))];

export async function saveEtablissement(f: FormData) {
  const { tenant } = await requireManager();
  const name = str(f, "name") || tenant.name;
  await db.update(schema.tenants).set({ name }).where(eq(schema.tenants.id, tenant.id));
  await update("/app/parametres/etablissement", (s) => {
    s.shop = {
      legalName: str(f, "legalName"), address: str(f, "address"), zip: str(f, "zip"), city: str(f, "city"),
      phone: str(f, "phone"), siret: str(f, "siret"), vatNumber: str(f, "vatNumber"),
    };
  });
}

export async function saveCaisses(f: FormData) {
  await update("/app/parametres/caisses", (s) => {
    const l = lines(str(f, "registers"));
    s.registers = l.length ? l : ["Caisse 1"];
  });
}

export async function saveDemarque(f: FormData) {
  await update("/app/parametres/demarque", (s) => {
    s.markdownReasons = lines(str(f, "reasons"));
  });
}

export async function saveEspeces(f: FormData) {
  await update("/app/parametres/especes", (s) => {
    s.cashDenominations = DEFAULT_DENOMINATIONS.filter((d) => f.get(`d_${d}`) === "on");
  });
}

export async function saveTicket(f: FormData) {
  await update("/app/parametres/ticket", (s) => {
    s.ticketHeader = str(f, "ticketHeader");
    s.ticketFooter = str(f, "ticketFooter");
    s.ticketOptions = {
      showVatDetail: f.get("showVatDetail") === "on",
      showSeller: f.get("showSeller") === "on",
      showHash: f.get("showHash") === "on",
      showCustomer: f.get("showCustomer") === "on",
    };
  });
}

export async function saveEcranVente(f: FormData) {
  await update("/app/parametres/ecran-vente", (s) => {
    const keys = Object.keys(POS_FUNCTIONS) as PosFunctionKey[];
    const color = (v: string) => (/^#[0-9a-fA-F]{6}$/.test(v) ? v : "#0c3558");
    const functions = keys
      .map((key) => ({
        key,
        label: str(f, `label_${key}`).slice(0, 30) || POS_FUNCTIONS[key],
        color: color(str(f, `color_${key}`)),
        visible: f.get(`visible_${key}`) === "on",
        order: Number(str(f, `order_${key}`)) || 99,
      }))
      .sort((a, b) => a.order - b.order)
      .map(({ order: _o, ...rest }) => rest);
    const size = str(f, "tileSize");
    const columns = Number(str(f, "columns"));
    s.posLayout = {
      functions,
      tileSize: size === "s" || size === "l" ? size : "m",
      columns: [3, 4, 5, 6].includes(columns) ? columns : 0,
      showThumb: f.get("showThumb") === "on",
      blocks: Object.fromEntries((Object.keys(POS_BLOCKS) as PosBlockKey[]).map((k) => [k, f.get(`block_${k}`) === "on"])) as Record<PosBlockKey, boolean>,
    };
  });
}

export async function resetEcranVente() {
  await update("/app/parametres/ecran-vente", (s) => {
    delete s.posLayout;
  });
}
