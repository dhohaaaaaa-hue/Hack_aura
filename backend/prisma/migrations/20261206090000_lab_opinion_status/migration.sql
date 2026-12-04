-- Étape « avis du directeur de laboratoire » entre la soumission et la décision du doyen (ajout seul).
ALTER TYPE "EventStatus" ADD VALUE IF NOT EXISTS 'PENDING_LAB_OPINION' BEFORE 'PENDING_N2';
