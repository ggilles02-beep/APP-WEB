/**
 * Fond de l'écran d'accueil (GYL 11 déc.) : une fourmi qui porte une pièce marquée du signe euro.
 * Dessin original, une seule couleur (currentColor), affiché très transparent derrière les tuiles.
 */
export function FourmiEuro({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 400 300" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
      {/* Pièce portée au-dessus de la tête */}
      <circle cx="292" cy="62" r="46" fill="currentColor" fillOpacity=".12" strokeWidth="7" />
      <circle cx="292" cy="62" r="36" strokeWidth="3" strokeDasharray="3 6" />
      <path d="M309 42a24 24 0 1 0 0 40" strokeWidth="8" />
      <path d="M266 56h30M266 70h30" strokeWidth="7" />
      {/* Mandibules qui tiennent la pièce */}
      <path d="M300 150c4-16 6-28 2-40M318 148c8-14 10-26 6-38" strokeWidth="6" />
      {/* Antennes */}
      <path d="M296 156c-10-26-28-40-50-44M314 154c4-30 22-46 46-50" strokeWidth="5" />
      {/* Tête, thorax, abdomen */}
      <ellipse cx="306" cy="172" rx="30" ry="24" fill="currentColor" />
      <path d="M278 182l-14 6" strokeWidth="8" />
      <ellipse cx="236" cy="196" rx="34" ry="20" fill="currentColor" transform="rotate(-8 236 196)" />
      <path d="M204 204l-12 4" strokeWidth="8" />
      <ellipse cx="136" cy="200" rx="62" ry="40" fill="currentColor" transform="rotate(10 136 200)" />
      {/* Pattes */}
      <path d="M248 208l18 30 22 26M232 212l-2 36 -14 30M218 206l-34 24 -26 38" strokeWidth="6" />
      <path d="M244 186l28-22 30-4M226 186l-14-28 -30-16" strokeWidth="5" opacity=".55" />
      {/* Sol */}
      <path d="M40 282h330" strokeWidth="3" strokeDasharray="2 10" opacity=".6" />
    </svg>
  );
}
