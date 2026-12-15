// Crée la base « caisse » dans le PostgreSQL embarqué si elle n'existe pas encore (installation Windows de test).
import pg from "pg";

const url = new URL(process.env.DATABASE_URL);
const nom = url.pathname.slice(1);
url.pathname = "/postgres";
const client = new pg.Client({ connectionString: url.toString() });
await client.connect();
const { rowCount } = await client.query("select 1 from pg_database where datname = $1", [nom]);
if (!rowCount) {
  await client.query(`create database "${nom.replace(/"/g, "")}" encoding 'UTF8' template template0`);
  console.log(`Base ${nom} créée.`);
}
await client.end();
