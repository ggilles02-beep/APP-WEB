// Au démarrage du serveur (Docker, poste Windows) : passage des sauvegardes automatiques toutes les 5 minutes.
// Sur Vercel, pas de processus permanent : /api/sauvegardes-cron est appelé par une tâche programmée.
export async function register() {
  void registerTaches();
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.VERCEL || process.env.SAUVEGARDE_AUTO === "0") return;
  const g = globalThis as unknown as { __sauvegardes?: boolean };
  if (g.__sauvegardes) return;
  g.__sauvegardes = true;
  const passer = async () => {
    try {
      const { passageSauvegardes } = await import("./lib/sauvegarde-planif");
      await passageSauvegardes();
    } catch (e) {
      console.error("Sauvegardes automatiques :", (e as Error).message);
    }
  };
  setTimeout(passer, 30_000);
  setInterval(passer, 5 * 60_000);
}

// Tâches planifiées : le serveur s'appelle lui-même chaque minute (secret interne, propre à ce processus).
async function registerTaches() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.VERCEL || process.env.TACHES_AUTO === "0") return;
  const g = globalThis as unknown as { __taches?: boolean };
  if (g.__taches) return;
  g.__taches = true;
  const secret = Array.from(globalThis.crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, "0")).join("");
  process.env.TACHES_INTERNE = secret;
  const passer = async () => {
    try { await fetch(`http://127.0.0.1:${process.env.PORT || 3000}/api/taches-cron`, { headers: { authorization: `Bearer ${secret}` } }); } catch { /* serveur pas encore prêt */ }
  };
  setTimeout(passer, 45_000);
  setInterval(passer, 60_000);
}
