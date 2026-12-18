// Protection NF525 au niveau de la base : déclencheurs sur tickets, lignes, règlements, journal chaîné, clôtures périodiques.
// N'agit que sur un espace jetable créé par le test ; le vidage de table est essayé dans une transaction annulée.
const { spawnSync } = require("child_process");
const run = (q) => spawnSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-At", "-c", q], { env: { ...process.env, PGPASSWORD: "caisse" } });
const sql = (q) => { const r = run(q); if (r.status !== 0) throw new Error(r.stderr.toString()); return r.stdout.toString().trim(); };
const refuse = (q) => { const r = run(q); return r.status !== 0 && /protégé/.test(r.stderr.toString()); };
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
const T = sql("select gen_random_uuid()"), S = sql("select gen_random_uuid()");
sql(`create temp table t as select * from tenants limit 1; update t set id='${T}', name='Test protection'; insert into tenants select * from t`);
sql(`insert into sales (id, tenant_id, number, total_cents, vat_cents, hash, created_at, extra) values ('${S}','${T}',1,1000,167,'h1',now(),'{"x":1,"arrondi":2}'); insert into sale_lines (sale_id,label,quantity,unit_price_cents,vat_rate,total_cents) values ('${S}','A',1,1000,2000,1000); insert into payments (sale_id,method,amount_cents) values ('${S}','especes',1000)`);
v("modifier le total refusé", refuse(`update sales set total_cents=1 where id='${S}'`));
v("modifier l'empreinte refusé", refuse(`update sales set hash='x' where id='${S}'`));
v("modifier l'arrondi refusé", refuse(`update sales set extra=jsonb_set(extra,'{arrondi}','5') where id='${S}'`));
v("supprimer un ticket refusé", refuse(`delete from sales where id='${S}'`));
v("modifier une ligne refusé", refuse(`update sale_lines set total_cents=1 where sale_id='${S}'`));
v("supprimer une ligne refusé", refuse(`delete from sale_lines where sale_id='${S}'`));
v("modifier un règlement refusé", refuse(`update payments set amount_cents=1 where sale_id='${S}'`));
v("supprimer un règlement refusé", refuse(`delete from payments where sale_id='${S}'`));
v("vider la table refusé (transaction annulée)", refuse(`begin; truncate sale_lines; rollback;`));
sql(`update sales set extra=jsonb_set(extra,'{x}','9') where id='${S}'`);
v("autre champ libre modifiable", sql(`select extra->>'x' from sales where id='${S}'`) === "9");
v("arrondi intact", sql(`select extra->>'arrondi' from sales where id='${S}'`) === "2");
sql(`insert into events (tenant_id, type, message, seq, prev_hash, hash) values ('${T}','test','m',1,'0','h')`);
v("journal chaîné : modification refusée", refuse(`update events set message='z' where tenant_id='${T}'`));
v("journal chaîné : suppression refusée", refuse(`delete from events where tenant_id='${T}'`));
v("réglage de restauration autorise (transaction annulée)", run(`begin; set local caisse.restauration='on'; update sales set total_cents=2 where id='${S}'; rollback;`).status === 0);
try { sql(`delete from tenants where id='${T}'`); v("suppression de l'espace entier en cascade", sql(`select count(*) from sales where id='${S}'`) === "0"); }
catch (e) { v("suppression de l'espace entier en cascade", false, e.message.slice(0, 300)); }
console.log(ko ? "ÉCHECS: " + ko : "TOUT OK"); process.exit(ko ? 1 : 0);
