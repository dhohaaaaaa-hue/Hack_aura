-- Migration additive : aucune table ni donnée supprimée.

-- 1. Un matricule unique pour CHAQUE compte.
--    Étudiant : année (19xx/20xx) + 8 chiffres. Autres : préfixe + 8 chiffres aléatoires.
--    Les comptes existants sans matricule en reçoivent un (tirage répété en cas de collision).
-- Les anciennes contraintes (matricule réservé aux étudiants) sont remplacées plus bas.
ALTER TABLE "User" DROP CONSTRAINT IF EXISTS "User_matricule_format";
ALTER TABLE "User" DROP CONSTRAINT IF EXISTS "User_identifier_by_role";

DO $$
DECLARE
  r RECORD;
  m TEXT;
BEGIN
  FOR r IN SELECT "id", "role"::text AS role FROM "User" WHERE "matricule" IS NULL LOOP
    LOOP
      m := (CASE
              WHEN r.role IN ('ATS', 'EVENTS_OFFICE') THEN 'ATS'
              WHEN r.role = 'EXTERNAL' THEN 'EXT'
              WHEN r.role = 'ADMIN' THEN 'ADM'
              ELSE 'ENS'
            END) || lpad(floor(random() * 100000000)::bigint::text, 8, '0');
      EXIT WHEN NOT EXISTS (SELECT 1 FROM "User" WHERE "matricule" = m);
    END LOOP;
    UPDATE "User" SET "matricule" = m WHERE "id" = r.id;
  END LOOP;
END $$;

ALTER TABLE "User" ALTER COLUMN "matricule" SET NOT NULL;
ALTER TABLE "User" ADD CONSTRAINT "User_matricule_format" CHECK (
  ("role" = 'STUDENT' AND "matricule" ~ '^(19|20)[0-9]{10}$')
  OR ("role" <> 'STUDENT' AND "matricule" ~ '^(ENS|ATS|EXT|ADM)[0-9]{8}$')
);
-- Le personnel et les comptes externes gardent un e-mail obligatoire (connexion, notifications).
ALTER TABLE "User" ADD CONSTRAINT "User_email_unless_student" CHECK ("role" = 'STUDENT' OR "email" IS NOT NULL);

-- 2. Budget détaillé et date de soumission de la proposition.
ALTER TABLE "Event" ADD COLUMN "budgetLines" JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN "submittedAt" TIMESTAMP(3);
UPDATE "Event" e SET "submittedAt" = v.at
  FROM (SELECT "eventId", max("createdAt") AS at FROM "EventValidation" WHERE "action" = 'SUBMIT' GROUP BY "eventId") v
  WHERE v."eventId" = e."id";

-- 3. Notifications rattachées à la manifestation concernée.
ALTER TABLE "Notification" ADD COLUMN "eventId" TEXT;
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Notification_eventId_idx" ON "Notification"("eventId");
