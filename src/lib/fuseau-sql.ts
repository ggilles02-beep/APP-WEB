import { sql } from "drizzle-orm";
import { FUSEAU } from "./fuseau";
/** Fuseau en littéral SQL (pas un paramètre : la même expression peut servir dans SELECT et GROUP BY). FUSEAU est contrôlé. */
export const FUSEAU_SQL = sql.raw(`'${FUSEAU}'`);
