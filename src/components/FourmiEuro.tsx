import { useId } from "react";

/**
 * Fourmi qui porte une pièce d'un euro à bras levés (GYL 11 déc. : « elle doit vraiment la porter »).
 * Dessin original en bleu marine et orange de la charte, avec ombres et reflets.
 * `fond` : version très transparente pour le fond de l'accueil ; sinon pleine couleur (logo, icône).
 */
export function FourmiEuro({ className, fond = true }: { className?: string; fond?: boolean }) {
  const id = useId().replace(/:/g, "");
  const g = (n: string) => `${n}${id}`;
  return (
    <svg className={className} viewBox="0 0 400 420" aria-hidden="true" focusable="false" fill="none" strokeLinecap="round" strokeLinejoin="round" style={fond ? undefined : { opacity: 1 }}>
      <defs>
        <radialGradient id={g("pc")} cx="38%" cy="32%" r="80%"><stop offset="0" stopColor="#ffe08a" /><stop offset=".55" stopColor="#f5a623" /><stop offset="1" stopColor="#c76f08" /></radialGradient>
        <radialGradient id={g("co")} cx="40%" cy="30%" r="85%"><stop offset="0" stopColor="#2b6ea3" /><stop offset="1" stopColor="#0c2f4f" /></radialGradient>
        <linearGradient id={g("ab")} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#1f5f94" /><stop offset="1" stopColor="#0a2a47" /></linearGradient>
        <filter id={g("om")} x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="5" stdDeviation="5" floodColor="#0a2a47" floodOpacity=".35" /></filter>
      </defs>
      <ellipse cx="200" cy="404" rx="96" ry="9" fill="#0a2a47" opacity=".18" />
      {/* Pattes du bas */}
      <g stroke="#0c2f4f" strokeWidth="11">
        <path d="M172 338q-26 26-30 58" /><path d="M228 338q26 26 30 58" />
        <path d="M168 318q-44 14-62 44" strokeWidth="9" opacity=".8" /><path d="M232 318q44 14 62 44" strokeWidth="9" opacity=".8" />
      </g>
      <g fill="#0c2f4f"><ellipse cx="140" cy="398" rx="17" ry="7" /><ellipse cx="260" cy="398" rx="17" ry="7" /></g>
      {/* Abdomen, thorax */}
      <g filter={`url(#${g("om")})`}>
        <ellipse cx="200" cy="326" rx="44" ry="48" fill={`url(#${g("ab")})`} />
        <ellipse cx="200" cy="262" rx="33" ry="30" fill={`url(#${g("co")})`} />
      </g>
      <path d="M170 300q30 8 60 0" stroke="#f59e0b" strokeWidth="6" opacity=".9" />
      <path d="M174 322q26 8 52 0" stroke="#f59e0b" strokeWidth="5" opacity=".7" />
      <ellipse cx="186" cy="300" rx="12" ry="22" fill="#fff" opacity=".1" transform="rotate(14 186 300)" />
      {/* Bras levés qui tiennent la pièce */}
      <g stroke="#0c2f4f" strokeWidth="13">
        <path d="M176 246q-46-24-40-92" /><path d="M224 246q46-24 40-92" />
      </g>
      <g stroke="#1f5f94" strokeWidth="5" opacity=".6"><path d="M174 244q-42-22-37-86" /><path d="M226 244q42-22 37-86" /></g>
      {/* Pièce */}
      <g filter={`url(#${g("om")})`}>
        <circle cx="200" cy="96" r="82" fill={`url(#${g("pc")})`} stroke="#b45f06" strokeWidth="6" />
        <circle cx="200" cy="96" r="66" stroke="#b45f06" strokeWidth="3" opacity=".7" />
        <circle cx="200" cy="96" r="72" stroke="#ffe9a8" strokeWidth="2" strokeDasharray="2 7" opacity=".9" />
      </g>
      <path d="M236 70a44 44 0 1 0 0 52" stroke="#8a4a05" strokeWidth="13" />
      <path d="M150 88h56M150 106h56" stroke="#8a4a05" strokeWidth="11" />
      <path d="M236 68a44 44 0 0 0-72 2" stroke="#fff3c4" strokeWidth="4" opacity=".7" />
      <path d="M150 50q30-26 66-20" stroke="#fff" strokeWidth="7" opacity=".5" />
      {/* Mains sur le bord de la pièce */}
      <g fill="#0c2f4f"><circle cx="138" cy="150" r="14" /><circle cx="262" cy="150" r="14" /></g>
      <g fill="#2b6ea3" opacity=".55"><circle cx="134" cy="146" r="5" /><circle cx="258" cy="146" r="5" /></g>
      {/* Tête */}
      <g filter={`url(#${g("om")})`}><circle cx="200" cy="214" r="34" fill={`url(#${g("co")})`} /></g>
      <path d="M184 196q-6-26-28-38M216 196q6-26 28-38" stroke="#0c2f4f" strokeWidth="5" />
      <circle cx="154" cy="156" r="5" fill="#f59e0b" /><circle cx="246" cy="156" r="5" fill="#f59e0b" />
      <ellipse cx="186" cy="210" rx="9" ry="11" fill="#fff" /><ellipse cx="214" cy="210" rx="9" ry="11" fill="#fff" />
      <circle cx="188" cy="212" r="5" fill="#0a2a47" /><circle cx="212" cy="212" r="5" fill="#0a2a47" />
      <circle cx="190" cy="209" r="1.8" fill="#fff" /><circle cx="214" cy="209" r="1.8" fill="#fff" />
      <path d="M188 228q12 9 24 0" stroke="#f59e0b" strokeWidth="4" />
    </svg>
  );
}
