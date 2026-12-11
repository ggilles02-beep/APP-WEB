"use client";
// Sauvegarde sur un dossier du poste (clé USB, disque externe) : API d'accès aux fichiers de Chrome / Edge.
// Le dossier choisi est mémorisé dans le navigateur (IndexedDB) ; l'autorisation peut devoir être redonnée après redémarrage.

type Dossier = FileSystemDirectoryHandle & {
  queryPermission?: (o: { mode: "readwrite" }) => Promise<PermissionState>;
  requestPermission?: (o: { mode: "readwrite" }) => Promise<PermissionState>;
  values?: () => AsyncIterable<FileSystemHandle>;
};
const BASE = "caisse-sauvegarde", MAGASIN = "poste", CLE = "dossier";

export const posteCompatible = () => typeof window !== "undefined" && "showDirectoryPicker" in window;

function ouvrir(): Promise<IDBDatabase> {
  return new Promise((ok, ko) => {
    const r = indexedDB.open(BASE, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(MAGASIN);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  });
}
async function idb<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await ouvrir();
  return new Promise((ok, ko) => { const r = f(db.transaction(MAGASIN, mode).objectStore(MAGASIN)); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
}
export async function dossierPoste(): Promise<Dossier | null> {
  if (!posteCompatible()) return null;
  try { return ((await idb("readonly", (s) => s.get(CLE))) as Dossier) ?? null; } catch { return null; }
}
export async function choisirDossierPoste(): Promise<Dossier> {
  const d = (await (window as unknown as { showDirectoryPicker: (o: object) => Promise<Dossier> }).showDirectoryPicker({ id: "sauvegardes", mode: "readwrite" }));
  await idb("readwrite", (s) => s.put(d, CLE));
  return d;
}
/** Autorisation d'écrire : demandée seulement si `demander` (il faut un clic de l'utilisateur). */
export async function autorise(d: Dossier, demander: boolean) {
  const p = (await d.queryPermission?.({ mode: "readwrite" })) ?? "granted";
  if (p === "granted") return true;
  if (!demander) return false;
  return (await d.requestPermission?.({ mode: "readwrite" })) === "granted";
}

/** Télécharge une sauvegarde neuve, l'écrit dans le dossier, garde les `conserver` dernières. Renvoie le nom du fichier. */
export async function ecrireSurPoste(conserver: number, auto = false, motDePasse = "") {
  const d = await dossierPoste();
  if (!d) throw new Error("Aucun dossier choisi sur ce poste.");
  if (!(await autorise(d, !auto))) throw new Error("Le navigateur n'a pas l'autorisation d'écrire dans ce dossier.");
  let r: Response;
  if (motDePasse) { const f = new FormData(); f.set("poste", "1"); f.set("motDePasse", motDePasse); r = await fetch("/app/sauvegardes/export", { method: "POST", body: f }); }
  else r = await fetch(`/app/sauvegardes/export?poste=1${auto ? "&auto=1" : ""}`);
  if (r.status === 401) throw new Error(motDePasse ? "Mot de passe incorrect." : "Sauvegarde non chiffrée : saisis ton mot de passe.");
  if (!r.ok) throw new Error(`Sauvegarde refusée (${r.status}).`);
  const nom = r.headers.get("X-Fichier") ?? `sauvegarde-${Date.now()}.json.gz`;
  const f = await d.getFileHandle(nom, { create: true });
  const w = await f.createWritable();
  await w.write(await r.blob());
  await w.close();
  // Copies conservées : les plus anciennes sont effacées.
  if (d.values) {
    const noms: string[] = [];
    for await (const h of d.values()) if (h.kind === "file" && /^sauvegarde-.*\.(json\.gz|cwsave)$/.test(h.name)) noms.push(h.name);
    noms.sort((a, b) => a.replace(/^.*-(\d{8}-\d{6})-.*$/, "$1").localeCompare(b.replace(/^.*-(\d{8}-\d{6})-.*$/, "$1")));
    for (const n of noms.slice(0, Math.max(0, noms.length - Math.max(1, conserver)))) await d.removeEntry(n).catch(() => {});
  }
  localStorage.setItem("sauvegarde-poste", String(Date.now()));
  return nom;
}
