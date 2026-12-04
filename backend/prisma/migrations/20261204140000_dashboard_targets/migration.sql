-- Objectifs annuels du tableau de bord de pilotage
CREATE TABLE "DashboardTarget" (
    "year" INTEGER NOT NULL,
    "events" INTEGER NOT NULL DEFAULT 0,
    "participants" INTEGER NOT NULL DEFAULT 0,
    "submissions" INTEGER NOT NULL DEFAULT 0,
    "budgetEnvelope" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "DashboardTarget_pkey" PRIMARY KEY ("year")
);
ALTER TABLE "DashboardTarget" ADD CONSTRAINT "DashboardTarget_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "DashboardTarget" ADD CONSTRAINT "DashboardTarget_values_positive" CHECK ("events" >= 0 AND "participants" >= 0 AND "submissions" >= 0 AND "budgetEnvelope" >= 0 AND "year" BETWEEN 2000 AND 2100);
