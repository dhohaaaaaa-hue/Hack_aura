
-- ─── Contraintes complémentaires (non exprimables dans schema.prisma) ───

-- Idempotence des paiements (défense en profondeur) : au plus une transaction réussie par inscription.
CREATE UNIQUE INDEX "PaymentTransaction_one_success_per_registration"
  ON "PaymentTransaction" ("registrationId") WHERE "status" = 'SUCCEEDED';

-- Un seul président de comité par manifestation.
CREATE UNIQUE INDEX "CommitteeMember_one_president_per_event"
  ON "CommitteeMember" ("eventId") WHERE "role" = 'PRESIDENT';

-- Cohérence des données.
ALTER TABLE "EventFee" ADD CONSTRAINT "EventFee_amount_positive" CHECK ("amount" >= 0);
ALTER TABLE "Registration" ADD CONSTRAINT "Registration_amount_positive" CHECK ("amount" >= 0);
ALTER TABLE "EvaluationScore" ADD CONSTRAINT "EvaluationScore_score_range" CHECK ("score" >= 0 AND "score" <= 20);
ALTER TABLE "Event" ADD CONSTRAINT "Event_dates_order" CHECK ("endDate" >= "startDate");
ALTER TABLE "Event" ADD CONSTRAINT "Event_reviewers_range" CHECK ("reviewersPerSubmission" BETWEEN 1 AND 5);
ALTER TABLE "Accommodation" ADD CONSTRAINT "Accommodation_rooms_positive" CHECK ("totalRooms" >= 0);
ALTER TABLE "AccommodationReservation" ADD CONSTRAINT "Reservation_rooms_positive" CHECK ("rooms" >= 1);
