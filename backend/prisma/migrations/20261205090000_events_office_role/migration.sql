-- Service des manifestations : informé des propositions soumises, consultation seule.
-- (Valeurs d'énumération ajoutées dans une migration séparée : PostgreSQL interdit de les utiliser
--  dans la transaction qui les crée.)
ALTER TYPE "RoleCode" ADD VALUE IF NOT EXISTS 'EVENTS_OFFICE';
ALTER TYPE "AccountRole" ADD VALUE IF NOT EXISTS 'EVENTS_OFFICE';
