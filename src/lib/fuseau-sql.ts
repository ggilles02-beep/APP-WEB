import { sql } from "drizzle-orm";
import { FUSEAU } from "./fuseau";

/** Fuseau pour « AT TIME ZONE ». Écrit tel quel (valeur contrôlée dans fuseau.ts) : un paramètre lié empêcherait les GROUP BY. */
export const FUSEAU_SQL = sql.raw(`'${FUSEAU}'`);
