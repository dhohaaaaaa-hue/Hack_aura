// Génère supabase/schema.sql : schéma complet de la base (à exécuter une fois dans l'éditeur SQL de Supabase).
// Le script enregistre aussi l'historique des migrations Prisma (table _prisma_migrations, sommes de contrôle),
// afin que `prisma migrate deploy` n'applique ensuite que les migrations ajoutées plus tard.
// Usage : cd backend && node scripts/export-supabase-sql.mjs
import { execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const migDir = path.join(root, 'prisma/migrations')
const ddl = execFileSync('npx', ['prisma', 'migrate', 'diff', '--from-empty', '--to-schema', 'prisma/schema.prisma', '--script'], { cwd: root, encoding: 'utf8' })
  .split('\n')
  .filter((l) => !l.startsWith('Loaded Prisma config'))
  .join('\n')
  .trim()
const migrations = fs.readdirSync(migDir).filter((d) => fs.existsSync(path.join(migDir, d, 'migration.sql'))).sort()
const rows = migrations.map((name) => {
  const checksum = crypto.createHash('sha256').update(fs.readFileSync(path.join(migDir, name, 'migration.sql'))).digest('hex')
  return `  ('${crypto.randomUUID()}', '${checksum}', now(), '${name}', now(), 1)`
})

const sql = `-- ============================================================================
-- Plateforme R6 — Manifestations scientifiques (UBMA) : schéma complet PostgreSQL
-- À exécuter UNE FOIS sur une base vide : Supabase › SQL Editor › New query › coller › Run.
-- Fichier généré par backend/scripts/export-supabase-sql.mjs à partir de prisma/schema.prisma
-- (${migrations.length} migrations). Ne pas modifier à la main.
-- ============================================================================

-- Historique des migrations Prisma (pour les mises à jour futures : npx prisma migrate deploy)
CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
    "id"                  VARCHAR(36) PRIMARY KEY NOT NULL,
    "checksum"            VARCHAR(64) NOT NULL,
    "finished_at"         TIMESTAMPTZ,
    "migration_name"      VARCHAR(255) NOT NULL,
    "logs"                TEXT,
    "rolled_back_at"      TIMESTAMPTZ,
    "started_at"          TIMESTAMPTZ NOT NULL DEFAULT now(),
    "applied_steps_count" INTEGER NOT NULL DEFAULT 0
);

${ddl}

-- Sécurité Supabase : l'API REST publique (clé « anon ») ne doit donner accès à aucune table.
-- La sécurité au niveau des lignes, activée sans politique, bloque cette API ; l'application,
-- connectée avec DATABASE_URL (propriétaire des tables), n'est pas concernée.
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = current_schema() LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP;
END $$;

INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "started_at", "applied_steps_count") VALUES
${rows.join(',\n')};
`
fs.mkdirSync(path.join(root, '../supabase'), { recursive: true })
fs.writeFileSync(path.join(root, '../supabase/schema.sql'), sql)
console.log(`supabase/schema.sql : ${migrations.length} migrations, ${sql.split('\n').length} lignes`)
