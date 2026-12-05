-- Supabase expose le schéma public par son API REST (clé « anon », publique).
-- L'application n'utilise pas cette API : elle se connecte au serveur PostgreSQL avec DATABASE_URL.
-- Activer la sécurité au niveau des lignes SANS politique interdit tout accès via l'API REST,
-- tandis que le propriétaire des tables (utilisateur de DATABASE_URL) n'est pas concerné.
-- Sans effet sur un PostgreSQL ordinaire (Docker, Neon, local).
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = current_schema() LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP;
END $$;
