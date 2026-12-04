-- Comptes : profil principal en base, matricule étudiant, e-mail facultatif pour les étudiants
CREATE TYPE "AccountRole" AS ENUM ('STUDENT', 'TEACHER', 'LAB_DIRECTOR', 'ATS', 'DEAN_N2', 'RECTORAT_N3', 'DEPARTMENT_N1', 'EXTERNAL', 'ADMIN');
ALTER TABLE "User" ADD COLUMN "role" "AccountRole" NOT NULL DEFAULT 'EXTERNAL',
  ADD COLUMN "matricule" TEXT,
  ADD COLUMN "affiliation" TEXT,
  ALTER COLUMN "email" DROP NOT NULL;
CREATE UNIQUE INDEX "User_matricule_key" ON "User"("matricule");

-- Profil déduit des rôles existants (le plus élevé l'emporte)
UPDATE "User" u SET "role" = CASE
  WHEN EXISTS (SELECT 1 FROM "UserRole" r WHERE r."userId" = u.id AND r.role = 'ADMIN') THEN 'ADMIN'
  WHEN EXISTS (SELECT 1 FROM "UserRole" r WHERE r."userId" = u.id AND r.role = 'RECTORATE') THEN 'RECTORAT_N3'
  WHEN EXISTS (SELECT 1 FROM "UserRole" r WHERE r."userId" = u.id AND r.role = 'DEAN') THEN 'DEAN_N2'
  WHEN EXISTS (SELECT 1 FROM "UserRole" r WHERE r."userId" = u.id AND r.role = 'DEPARTMENT_HEAD') THEN 'DEPARTMENT_N1'
  WHEN EXISTS (SELECT 1 FROM "UserRole" r WHERE r."userId" = u.id AND r.role = 'LAB_DIRECTOR') THEN 'LAB_DIRECTOR'
  WHEN EXISTS (SELECT 1 FROM "UserRole" r WHERE r."userId" = u.id AND r.role = 'ORGANIZER') THEN 'TEACHER'
  WHEN EXISTS (SELECT 1 FROM "UserRole" r WHERE r."userId" = u.id AND r.role = 'ATS_AGENT') THEN 'ATS'
  ELSE 'EXTERNAL' END::"AccountRole";

-- Un étudiant a un matricule (année + 8 chiffres) ; le personnel et les externes ont un e-mail.
ALTER TABLE "User" ADD CONSTRAINT "User_matricule_format" CHECK ("matricule" IS NULL OR "matricule" ~ '^[0-9]{12}$');
ALTER TABLE "User" ADD CONSTRAINT "User_identifier_by_role" CHECK (
  ("role" = 'STUDENT' AND "matricule" IS NOT NULL) OR ("role" <> 'STUDENT' AND "email" IS NOT NULL)
);

-- Structure organisatrice « Autre », heure de fin et fuseau de la manifestation
ALTER TABLE "Event" ADD COLUMN "laboratoryOther" TEXT,
  ADD COLUMN "endTime" TEXT NOT NULL DEFAULT '18:00',
  ADD COLUMN "timezone" TEXT NOT NULL DEFAULT 'Africa/Algiers';
ALTER TABLE "Event" ADD CONSTRAINT "Event_endTime_format" CHECK ("endTime" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');

-- Tarifs négociables : bornes par catégorie, multiples de 10 DA
ALTER TABLE "EventFee" ADD COLUMN "minAmount" DECIMAL(12,2), ADD COLUMN "maxAmount" DECIMAL(12,2);
ALTER TABLE "EventFee" ADD CONSTRAINT "EventFee_bounds" CHECK (
  ("minAmount" IS NULL OR ("minAmount" >= 0 AND "minAmount" <= "amount" AND mod("minAmount", 10) = 0))
  AND ("maxAmount" IS NULL OR ("maxAmount" >= "amount" AND mod("maxAmount", 10) = 0))
);

-- Inscription : tarif de base, tarif négocié et écart ; le montant dû est le tarif négocié
ALTER TABLE "Registration" ADD COLUMN "basePrice" DECIMAL(12,2),
  ADD COLUMN "negotiatedPrice" DECIMAL(12,2),
  ADD COLUMN "priceDelta" DECIMAL(12,2) NOT NULL DEFAULT 0;
UPDATE "Registration" SET "basePrice" = "amount", "negotiatedPrice" = "amount", "priceDelta" = 0;
ALTER TABLE "Registration" ALTER COLUMN "basePrice" SET NOT NULL, ALTER COLUMN "negotiatedPrice" SET NOT NULL;
ALTER TABLE "Registration" ADD CONSTRAINT "Registration_price_consistency" CHECK (
  "amount" = "negotiatedPrice" AND "priceDelta" = "negotiatedPrice" - "basePrice" AND mod("negotiatedPrice", 10) = 0
);
