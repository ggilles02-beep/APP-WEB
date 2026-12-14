"use client";
// Caisse coupée du serveur (GYL 14 déc.) : file locale des tickets, état de la chaîne par caisse (IndexedDB),
// envoi dans l'ordre au retour du réseau. Le ticket de la caisse fait foi (jamais recalculé par le serveur).

export type TicketHL = {
  clientId: string; caisseCode: string; number: number; prev: string; hash: string; createdAt: string;
  lines: { productId: string; label: string; quantity: number; unitPriceCents: number; vatRate: number; discountCents: number; totalCents: number; note?: string }[];
  payments: { method: string; amountCents: number }[];
  totalCents: number; vatCents: number; customerId: string | null; extra: Record<string, string>;
};
export type EtatChaine = { caisse: string; number: number; hash: string; tenantId: string };

const BASE = "caisse-hors-ligne";
function ouvrir(): Promise<IDBDatabase> {
  return new Promise((ok, ko) => {
    const r = indexedDB.open(BASE, 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore("etat", { keyPath: "caisse" });
      r.result.createObjectStore("file", { keyPath: "clientId" });
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  });
}
async function tx<T>(store: string, mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await ouvrir();
  return new Promise((ok, ko) => {
    const r = f(db.transaction(store, mode).objectStore(store));
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  });
}

export const lireEtat = (caisse: string) => tx<EtatChaine | undefined>("etat", "readonly", (s) => s.get(caisse));
export const ecrireEtat = (e: EtatChaine) => tx("etat", "readwrite", (s) => s.put(e));
export const toutesLesFiles = () => tx<TicketHL[]>("file", "readonly", (s) => s.getAll() as IDBRequest<TicketHL[]>);
const ajouter = (t: TicketHL) => tx("file", "readwrite", (s) => s.put(t));
const retirer = (id: string) => tx("file", "readwrite", (s) => s.delete(id));

/** Empreinte : même formule que le serveur (lib/sales-hors-ligne.ts empreinteTicket). */
export async function empreinte(p: { prev: string; tenantId: string; caisse: string; number: number; total: number; vat: number; at: string; lines: [string, number, number][] }) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(p)));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Relit l'état de la chaîne sur le serveur (en ligne seulement) : à appeler au démarrage et après chaque vente en ligne. */
export async function rafraichirEtat(caisse: string): Promise<EtatChaine | null> {
  try {
    const r = await fetch(`/api/caisse/etat?caisse=${encodeURIComponent(caisse)}`, { cache: "no-store" });
    if (!r.ok) return null;
    const e = (await r.json()) as EtatChaine;
    // Des tickets restent à envoyer : l'état local est devant le serveur, on ne le recule pas.
    if ((await toutesLesFiles()).some((t) => t.caisseCode === caisse)) return await lireEtat(caisse) ?? null;
    await ecrireEtat(e);
    return e;
  } catch { return null; }
}

/** Fabrique et met en file un ticket hors connexion ; fait avancer la chaîne locale. */
export async function enregistrerHorsLigne(caisse: string, t: Omit<TicketHL, "clientId" | "caisseCode" | "number" | "prev" | "hash" | "createdAt">): Promise<{ ok: true; ticket: TicketHL } | { ok: false; error: string }> {
  const etat = await lireEtat(caisse);
  if (!etat) return { ok: false, error: "Caisse jamais connectée au serveur : une première connexion est nécessaire avant de vendre hors connexion." };
  const createdAt = new Date().toISOString();
  const number = etat.number + 1;
  const hash = await empreinte({ prev: etat.hash, tenantId: etat.tenantId, caisse, number, total: t.totalCents, vat: t.vatCents, at: createdAt, lines: t.lines.map((l) => [l.productId, l.quantity, l.totalCents]) });
  const ticket: TicketHL = { ...t, clientId: crypto.randomUUID(), caisseCode: caisse, number, prev: etat.hash, hash, createdAt };
  await ajouter(ticket);
  await ecrireEtat({ ...etat, number, hash });
  return { ok: true, ticket };
}

export const refLocale = (t: { caisseCode: string; number: number }) => `${t.caisseCode}-${String(t.number).padStart(6, "0")}`;

export type BilanEnvoi = { envoyes: number; restants: number; bloque?: string };
/** Envoie la file dans l'ordre. S'arrête au premier refus de séquence (rien n'est perdu : le ticket reste en file). */
export async function envoyerFile(): Promise<BilanEnvoi> {
  const file = (await toutesLesFiles()).sort((a, b) => a.number - b.number);
  let envoyes = 0;
  for (const t of file) {
    try {
      const r = await fetch("/api/caisse/synchro", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(t) });
      const j = await r.json().catch(() => null);
      if (r.ok && j?.ok) { await retirer(t.clientId); envoyes++; continue; }
      return { envoyes, restants: file.length - envoyes, bloque: j?.error ?? `Réponse ${r.status}` };
    } catch {
      return { envoyes, restants: file.length - envoyes };
    }
  }
  return { envoyes, restants: 0 };
}
