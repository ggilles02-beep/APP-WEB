// Fuseau horaire des dates affichées, des journées de caisse et des filtres par jour (GYL 19 déc., point 6).
// - Poste Windows (setup Rivtek Gestion) : construit et lancé avec NEXT_PUBLIC_FUSEAU=local, donc l'heure du PC
//   (serveur et fenêtres tournent sur le même PC : même fuseau des deux côtés).
// - Version hébergée : Europe/Paris par défaut, ou le fuseau IANA donné dans NEXT_PUBLIC_FUSEAU.
// Les empreintes NF525 n'en dépendent pas : elles portent sur les dates en UTC.
const PARIS = "Europe/Paris";
function resoudre(): string {
  const v = process.env.NEXT_PUBLIC_FUSEAU;
  let tz = !v ? PARIS : v === "local" ? Intl.DateTimeFormat().resolvedOptions().timeZone || PARIS : v;
  if (!/^[A-Za-z][A-Za-z0-9_+\-/]*$/.test(tz)) tz = PARIS;
  try { new Intl.DateTimeFormat("fr-FR", { timeZone: tz }); } catch { tz = PARIS; }
  return tz;
}
export const FUSEAU = resoudre();
