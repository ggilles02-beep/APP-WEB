// Crée / met à jour les tables de la base (lancé automatiquement au build si DATABASE_URL est défini).
import "dotenv/config";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";

const url = process.env.DATABASE_URL;
if (!url) {
  console.log("DATABASE_URL absent : migration ignorée.");
  process.exit(0);
}
const pool = new pg.Pool({
  connectionString: url,
  ssl: url.includes("sslmode=require") ? { rejectUnauthorized: false } : undefined,
});
await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
console.log("Base de données à jour.");
await pool.end();
