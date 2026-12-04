-- Avis officiel (PDF) du directeur de laboratoire, document distinct des pièces du dossier.
CREATE TABLE "EventAvis" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "fileId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "opinion" TEXT NOT NULL,
    "comment" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EventAvis_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "EventAvis_opinion_check" CHECK ("opinion" IN ('FAVORABLE', 'RESERVE', 'DEFAVORABLE'))
);
CREATE UNIQUE INDEX "EventAvis_fileId_key" ON "EventAvis"("fileId");
CREATE INDEX "EventAvis_eventId_createdAt_idx" ON "EventAvis"("eventId", "createdAt");
ALTER TABLE "EventAvis" ADD CONSTRAINT "EventAvis_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EventAvis" ADD CONSTRAINT "EventAvis_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "StoredFile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "EventAvis" ADD CONSTRAINT "EventAvis_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
