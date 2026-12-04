-- Avis consultatifs du chef de département (N1) et du directeur de laboratoire (N4)
ALTER TYPE "ValidationLevel" ADD VALUE 'N1_DEPARTMENT' BEFORE 'N4_LAB';
ALTER TYPE "ValidationAction" ADD VALUE 'OPINION';
