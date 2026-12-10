-- Module « Requêtes SQL » (GYL 10 déc.) : un rôle de connexion restreint « caisse_requetes ».
-- Chaque requête passe par ce rôle, sur une connexion à part : il ne voit que les lignes de l'entreprise
-- enregistrée pour sa connexion (table requetes_connexions, qu'il ne peut ni lire ni modifier),
-- ne peut ni créer, ni modifier, ni supprimer de table, et ne lit pas les mots de passe.
-- L'application garde ses droits habituels (propriétaire des tables : la sécurité par ligne ne s'applique pas à elle).
-- Si la base refuse la création du rôle (droits insuffisants), la migration passe quand même et le module reste fermé.
CREATE TABLE IF NOT EXISTS "requetes_connexions" ("pid" integer PRIMARY KEY, "tenant_id" uuid NOT NULL, "cree_le" timestamptz NOT NULL DEFAULT now());
--> statement-breakpoint
CREATE OR REPLACE FUNCTION requetes_entreprise() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT tenant_id FROM requetes_connexions WHERE pid = pg_backend_pid()
$$;
--> statement-breakpoint
DO $$
DECLARE
  t text;
  cond text;
BEGIN
  BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'caisse_requetes') THEN
      CREATE ROLE caisse_requetes LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
    END IF;
    EXECUTE format('GRANT CONNECT ON DATABASE %I TO caisse_requetes', current_database());
    GRANT USAGE ON SCHEMA public TO caisse_requetes;
    REVOKE ALL ON FUNCTION requetes_entreprise() FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION requetes_entreprise() TO caisse_requetes;
    FOR t IN
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> 'requetes_connexions'
    LOOP
      IF t = 'tenants' THEN
        cond := 'id = requetes_entreprise()';
      ELSIF t IN ('sale_lines', 'payments') THEN
        cond := 'sale_id IN (SELECT id FROM public.sales)';
      ELSIF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = t AND column_name = 'tenant_id') THEN
        cond := 'tenant_id = requetes_entreprise()';
      ELSE
        CONTINUE; -- table sans entreprise : non accessible
      END IF;
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
      EXECUTE format('DROP POLICY IF EXISTS requetes_entreprise ON public.%I', t);
      EXECUTE format('CREATE POLICY requetes_entreprise ON public.%I TO caisse_requetes USING (%s) WITH CHECK (%s)', t, cond, cond);
      IF t = 'users' THEN
        GRANT SELECT (id, tenant_id, email, name, role, active, created_at) ON public.users TO caisse_requetes;
      ELSIF t = 'tenants' THEN
        GRANT SELECT ON public.tenants TO caisse_requetes;
      ELSE
        EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO caisse_requetes', t);
      END IF;
    END LOOP;
  EXCEPTION WHEN insufficient_privilege OR invalid_grant_operation THEN
    RAISE NOTICE 'Module Requêtes SQL : rôle caisse_requetes non créé (%), module fermé.', SQLERRM;
  END;
END $$;
