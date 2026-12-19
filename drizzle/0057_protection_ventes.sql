-- Protection NF525 au niveau de la base (décision GYL, 18 déc. 2026) : tickets, lignes, règlements, journal chaîné et clôtures périodiques ne se modifient ni ne se suppriment par SQL.
-- Exceptions : suppression de l'espace entier (la ligne tenants a disparu), restauration d'une sauvegarde (réglage de transaction caisse.restauration), clôture Z (closure_id de NULL vers une valeur), vendeur et champs libres d'un ticket.
-- Portage SQL Server : mêmes règles en déclencheurs INSTEAD OF (voir docs de portage).
CREATE OR REPLACE FUNCTION protection_ventes() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('caisse.restauration', true) = 'on' THEN RETURN COALESCE(NEW, OLD); END IF;
  IF TG_OP = 'DELETE' THEN
    IF NOT EXISTS (SELECT 1 FROM tenants WHERE id = OLD.tenant_id) THEN RETURN OLD; END IF;
    RAISE EXCEPTION 'Ticket protégé (NF525) : suppression interdite' USING ERRCODE = 'P0001';
  END IF;
  IF NEW.tenant_id IS DISTINCT FROM OLD.tenant_id OR NEW.number IS DISTINCT FROM OLD.number OR NEW.customer_id IS DISTINCT FROM OLD.customer_id
     OR NEW.cancels_sale_id IS DISTINCT FROM OLD.cancels_sale_id OR NEW.total_cents IS DISTINCT FROM OLD.total_cents OR NEW.discount_cents IS DISTINCT FROM OLD.discount_cents
     OR NEW.vat_cents IS DISTINCT FROM OLD.vat_cents OR NEW.hash IS DISTINCT FROM OLD.hash OR NEW.day_id IS DISTINCT FROM OLD.day_id OR NEW.caisse IS DISTINCT FROM OLD.caisse
     OR NEW.caisse_number IS DISTINCT FROM OLD.caisse_number OR NEW.prev_hash IS DISTINCT FROM OLD.prev_hash OR NEW.hash_version IS DISTINCT FROM OLD.hash_version
     OR NEW.created_at IS DISTINCT FROM OLD.created_at OR (NEW.extra->'arrondi') IS DISTINCT FROM (OLD.extra->'arrondi')
     OR (OLD.closure_id IS NOT NULL AND NEW.closure_id IS DISTINCT FROM OLD.closure_id) THEN
    RAISE EXCEPTION 'Ticket protégé (NF525) : modification interdite' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION protection_lignes() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('caisse.restauration', true) = 'on' THEN RETURN COALESCE(NEW, OLD); END IF;
  IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM sales WHERE id = OLD.sale_id) THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'Ligne ou règlement de ticket protégé (NF525) : modification interdite' USING ERRCODE = 'P0001';
END $$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION protection_journal() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('caisse.restauration', true) = 'on' THEN RETURN COALESCE(NEW, OLD); END IF;
  IF OLD.seq IS NULL THEN RETURN COALESCE(NEW, OLD); END IF;
  IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM tenants WHERE id = OLD.tenant_id) THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'Journal chaîné protégé (NF525) : modification interdite' USING ERRCODE = 'P0001';
END $$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION protection_clotures() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('caisse.restauration', true) = 'on' THEN RETURN COALESCE(NEW, OLD); END IF;
  IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM tenants WHERE id = OLD.tenant_id) THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'Clôture protégée (NF525) : modification interdite' USING ERRCODE = 'P0001';
END $$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION protection_vidage() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('caisse.restauration', true) = 'on' THEN RETURN NULL; END IF;
  RAISE EXCEPTION 'Table protégée (NF525) : vidage interdit' USING ERRCODE = 'P0001';
END $$;--> statement-breakpoint
DROP TRIGGER IF EXISTS protection_sales ON sales;--> statement-breakpoint
CREATE TRIGGER protection_sales BEFORE UPDATE OR DELETE ON sales FOR EACH ROW EXECUTE FUNCTION protection_ventes();--> statement-breakpoint
DROP TRIGGER IF EXISTS protection_sale_lines ON sale_lines;--> statement-breakpoint
CREATE TRIGGER protection_sale_lines BEFORE UPDATE OR DELETE ON sale_lines FOR EACH ROW EXECUTE FUNCTION protection_lignes();--> statement-breakpoint
DROP TRIGGER IF EXISTS protection_payments ON payments;--> statement-breakpoint
CREATE TRIGGER protection_payments BEFORE UPDATE OR DELETE ON payments FOR EACH ROW EXECUTE FUNCTION protection_lignes();--> statement-breakpoint
DROP TRIGGER IF EXISTS protection_events ON events;--> statement-breakpoint
CREATE TRIGGER protection_events BEFORE UPDATE OR DELETE ON events FOR EACH ROW EXECUTE FUNCTION protection_journal();--> statement-breakpoint
DROP TRIGGER IF EXISTS protection_clotures_periodiques ON clotures_periodiques;--> statement-breakpoint
CREATE TRIGGER protection_clotures_periodiques BEFORE UPDATE OR DELETE ON clotures_periodiques FOR EACH ROW EXECUTE FUNCTION protection_clotures();--> statement-breakpoint
DROP TRIGGER IF EXISTS protection_vidage_sales ON sales;--> statement-breakpoint
CREATE TRIGGER protection_vidage_sales BEFORE TRUNCATE ON sales FOR EACH STATEMENT EXECUTE FUNCTION protection_vidage();--> statement-breakpoint
DROP TRIGGER IF EXISTS protection_vidage_sale_lines ON sale_lines;--> statement-breakpoint
CREATE TRIGGER protection_vidage_sale_lines BEFORE TRUNCATE ON sale_lines FOR EACH STATEMENT EXECUTE FUNCTION protection_vidage();--> statement-breakpoint
DROP TRIGGER IF EXISTS protection_vidage_payments ON payments;--> statement-breakpoint
CREATE TRIGGER protection_vidage_payments BEFORE TRUNCATE ON payments FOR EACH STATEMENT EXECUTE FUNCTION protection_vidage();--> statement-breakpoint
DROP TRIGGER IF EXISTS protection_vidage_events ON events;--> statement-breakpoint
CREATE TRIGGER protection_vidage_events BEFORE TRUNCATE ON events FOR EACH STATEMENT EXECUTE FUNCTION protection_vidage();
