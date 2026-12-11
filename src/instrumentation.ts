// Au démarrage du serveur (Docker, poste Windows) : passage des sauvegardes automatiques toutes les 5 minutes.
// Sur Vercel, pas de processus permanent : /api/sauvegardes-cron est appelé par une tâche programmée.
export async function register() {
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
