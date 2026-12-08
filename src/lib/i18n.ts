// Langue de l'interface : langue de l'utilisateur (ou automatique selon le navigateur), sinon langue de l'espace.
import { DICT, LANGUES, type Langue } from "./i18n-dict";
import type { TenantSettings } from "./metiers";
import type { NavItem, NavModule } from "./navigation";

export { LANGUES, type Langue };
const IDX: Record<Langue, number> = { fr: -1, en: 0, es: 1, ar: 2 };
export const estLangue = (v: unknown): v is Langue => LANGUES.some((l) => l.code === v);
export const dirDe = (l: Langue) => LANGUES.find((x) => x.code === l)?.dir ?? "ltr";

/** Langue du navigateur (en-tête Accept-Language), si elle est proposée. */
export function langueNavigateur(acceptLanguage: string | null): Langue | null {
  for (const part of (acceptLanguage ?? "").split(",")) {
    const code = part.trim().slice(0, 2).toLowerCase();
    if (estLangue(code)) return code;
  }
  return null;
}

/** Langue d'affichage d'un utilisateur : son choix, sinon celle de l'espace (français par défaut).
 *  « auto » = langue du navigateur de l'utilisateur, si elle est proposée. */
export function langueDe(userId: string, s: TenantSettings, acceptLanguage: string | null): Langue {
  const espace = s.company?.langue;
  const choix = (s.company?.languesUtilisateurs ?? {})[userId] ?? espace ?? "fr";
  if (estLangue(choix)) return choix;
  if (choix === "auto") return langueNavigateur(acceptLanguage) ?? (estLangue(espace) ? espace : "fr");
  return "fr";
}

/** Traduit un texte français ({x} remplacés par vars). */
export function tr(l: Langue, fr: string, vars?: Record<string, string>): string {
  const i = IDX[l];
  let out = i < 0 ? fr : DICT[fr]?.[i] ?? fr;
  for (const [k, v] of Object.entries(vars ?? {})) out = out.replace(`{${k}}`, v);
  return out;
}

/** Table complète d'une langue, pour les composants côté navigateur. */
export function table(l: Langue): Record<string, string> {
  const i = IDX[l];
  if (i < 0) return {};
  return Object.fromEntries(Object.entries(DICT).map(([k, v]) => [k, v[i]]));
}

/** Menus traduits (libellés, sections, descriptions). */
export function traduireModules(mods: NavModule[], l: Langue): NavModule[] {
  if (l === "fr") return mods;
  const items = (xs: NavItem[]): NavItem[] => xs.map((i) => ({ ...i, label: tr(l, i.label), children: i.children ? items(i.children) : undefined }));
  return mods.map((m) => ({ ...m, label: tr(l, m.label), description: tr(l, m.description), sections: m.sections.map((s) => ({ ...s, title: tr(l, s.title), items: items(s.items) })) }));
}

/** Format des dates et nombres de chaque langue. */
export const LOCALE: Record<Langue, string> = { fr: "fr-FR", en: "en-GB", es: "es-ES", ar: "ar-u-nu-latn" };
