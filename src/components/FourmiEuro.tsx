import { useId } from "react";

/**
 * Fourmi de profil qui porte une pièce d'un euro dressée devant elle, tenue par les mandibules et les pattes avant
 * (GYL 11 déc. : plus naturel, pas cartoon). Dessin original : corps segmenté, six pattes articulées, antennes coudées,
 * pièce en relief avec reflet métallique. Lisible en icône comme en grand fond d'accueil.
 */
export function FourmiEuro({ className }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  const g = (n: string) => `${n}${id}`;
  const u = (n: string) => `url(#${g(n)})`;
  return (
    <svg className={className} viewBox="0 0 480 380" aria-hidden="true" focusable="false" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <defs>
        <linearGradient id={g("ch")} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#9a5a36" /><stop offset=".35" stopColor="#5e2f1a" /><stop offset="1" stopColor="#1d0e08" /></linearGradient>
        <linearGradient id={g("pa")} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#2a140b" /><stop offset=".5" stopColor="#6b3820" /><stop offset="1" stopColor="#2a140b" /></linearGradient>
        <linearGradient id={g("pf")} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff1b8" /><stop offset=".28" stopColor="#e9b63c" /><stop offset=".6" stopColor="#b9801a" /><stop offset="1" stopColor="#7a4c0b" /></linearGradient>
        <linearGradient id={g("pr")} x1="1" y1="1" x2="0" y2="0"><stop offset="0" stopColor="#fff0b0" /><stop offset=".5" stopColor="#c48a1e" /><stop offset="1" stopColor="#6e430a" /></linearGradient>
        <radialGradient id={g("pi")} cx="35%" cy="28%" r="90%"><stop offset="0" stopColor="#f8d36a" /><stop offset=".55" stopColor="#d9a028" /><stop offset="1" stopColor="#9a6410" /></radialGradient>
        <radialGradient id={g("sol")} cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#1d0e08" stopOpacity=".38" /><stop offset="1" stopColor="#1d0e08" stopOpacity="0" /></radialGradient>
        <filter id={g("fl")}><feGaussianBlur stdDeviation="1.1" /></filter>
        <filter id={g("om")} x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="2" dy="5" stdDeviation="4" floodColor="#1d0e08" floodOpacity=".4" /></filter>
      </defs>
      <ellipse cx="250" cy="346" rx="190" ry="14" fill={u("sol")} />
      {/* Pattes du côté éloigné */}
      <g stroke="#2a140b" strokeWidth="5" opacity=".75">
        <path d="M268 222L296 170L336 160" />
        <path d="M236 248L262 288L252 340" />
        <path d="M206 248L186 290L172 340" />
      </g>
      {/* Antennes (fines, coudées) */}
      <g stroke="#3a1c0f" strokeWidth="2.6">
        <path d="M322 186L304 146L270 118L246 118" />
        <path d="M330 190L318 150L290 120L268 108" opacity=".7" />
      </g>
      {/* Abdomen segmenté */}
      <g filter={u("om")}>
        <path d="M44 258c-8-44 28-86 78-86 44 0 72 30 70 62 0 34-38 58-82 58-36 0-60-10-66-34z" fill={u("ch")} />
      </g>
      <g stroke="#150a05" strokeWidth="2" opacity=".55"><path d="M96 176c-14 22-14 66 2 94" /><path d="M126 174c-12 24-12 62 0 98" /><path d="M156 182c-10 22-10 54-2 84" /></g>
      <path d="M70 214c14-22 44-34 76-30" stroke="#d99a68" strokeWidth="5" opacity=".28" filter={u("fl")} />
      {/* Pétiole (deux nœuds) */}
      <path d="M190 232q10-18 20-8l-2 20q-10 8-18-2z" fill="#2c160c" />
      <ellipse cx="190" cy="236" rx="9" ry="11" fill="#3a1c0f" /><ellipse cx="206" cy="230" rx="8" ry="10" fill="#3a1c0f" />
      {/* Thorax (mésosome) */}
      <g filter={u("om")}>
        <path d="M206 224c4-22 26-32 52-26 24 6 40 22 34 38-4 14-22 20-44 18-24-2-44-8-42-30z" fill={u("ch")} />
      </g>
      <path d="M222 214c12-10 32-12 50-4" stroke="#e0a878" strokeWidth="4" opacity=".3" filter={u("fl")} />
      {/* Pattes avant levées, qui tiennent la pièce */}
      <g stroke={u("pa")} strokeWidth="6">
        <path d="M260 224L282 180L326 170" />
        <path d="M254 232L276 192L322 192" opacity=".9" />
      </g>
      <g fill="#2a140b"><circle cx="282" cy="180" r="4" /><circle cx="276" cy="192" r="4" /></g>
      {/* Pattes sur le sol */}
      <g stroke="#2a140b" strokeWidth="6.5">
        <path d="M232 246L252 290L240 342" />
        <path d="M208 248L176 296L156 342" />
      </g>
      <g stroke="#6b3820" strokeWidth="2" opacity=".6"><path d="M234 248L252 290" /><path d="M206 250L176 296" /></g>
      <g stroke="#150a05" strokeWidth="3.4"><path d="M240 342l-9 2M156 342l-9 2" /></g>
      {/* Tête */}
      <g filter={u("om")}>
        <path d="M288 196c10-20 40-24 58-8 10 10 8 30-6 40-16 12-46 8-56-8-4-8-4-18 4-24z" fill={u("ch")} />
      </g>
      <path d="M300 192c10-8 28-10 40-2" stroke="#e0a878" strokeWidth="3.4" opacity=".35" filter={u("fl")} />
      <ellipse cx="322" cy="196" rx="6.5" ry="8" fill="#0b0503" /><ellipse cx="320" cy="193" rx="1.8" ry="2.4" fill="#fff" opacity=".7" />
      {/* Mandibules sur le bord de la pièce */}
      <path d="M342 218q16 4 22-8M338 226q18 8 28-8" stroke="#1d0e08" strokeWidth="4.5" />
      {/* Pièce d'un euro dressée */}
      <g filter={u("om")}>
        <circle cx="398" cy="150" r="76" fill={u("pr")} />
        <circle cx="398" cy="150" r="70" fill={u("pf")} />
        <circle cx="398" cy="150" r="56" fill={u("pi")} stroke="#8a5a10" strokeWidth="2" />
      </g>
      <circle cx="398" cy="150" r="63" stroke="#7a4c0b" strokeWidth="1.5" strokeDasharray="1.5 4.5" opacity=".8" />
      <path d="M360 118a58 58 0 0 1 56-36" stroke="#fffbe0" strokeWidth="5" opacity=".6" filter={u("fl")} />
      <path d="M430 206a58 58 0 0 0 28-30" stroke="#5a3606" strokeWidth="5" opacity=".35" filter={u("fl")} />
      {/* € en relief : ombre, puis gravure, puis reflet */}
      <g strokeLinecap="butt">
        <path d="M425 128a30 30 0 1 0 0 44" stroke="#fff3c0" strokeWidth="9" opacity=".7" transform="translate(1.5 1.5)" />
        <path d="M368 142h50M368 158h50" stroke="#fff3c0" strokeWidth="7" opacity=".7" transform="translate(1.5 1.5)" />
        <path d="M425 128a30 30 0 1 0 0 44" stroke="#6a3f06" strokeWidth="9" />
        <path d="M368 142h50M368 158h50" stroke="#6a3f06" strokeWidth="7" />
      </g>
      {/* Mandibules devant la pièce, patte avant tenant le bord */}
      <path d="M342 218q16 4 22-8" stroke="#1d0e08" strokeWidth="4.5" />
      <path d="M326 170l8-3M322 192l8-1" stroke="#1d0e08" strokeWidth="4" />
    </svg>
  );
}
