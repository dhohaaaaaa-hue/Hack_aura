-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "accommodationInfo" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "accommodationQuota" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Submission" ADD COLUMN     "finalAt" TIMESTAMP(3),
ADD COLUMN     "finalKey" TEXT,
ADD COLUMN     "finalName" TEXT;

-- CreateTable
CREATE TABLE "Accommodation" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "registrationId" TEXT NOT NULL,
    "nights" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Accommodation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Proceedings" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "pages" INTEGER NOT NULL,
    "papers" INTEGER NOT NULL,
    "isbn" TEXT NOT NULL,
    "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "bibId" TEXT,
    "bibCitation" TEXT,
    "bibAt" TIMESTAMP(3),
    "asjpId" TEXT,
    "doi" TEXT,
    "asjpAt" TIMESTAMP(3),
    "reportSentAt" TIMESTAMP(3),

    CONSTRAINT "Proceedings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Accommodation_registrationId_key" ON "Accommodation"("registrationId");

-- CreateIndex
CREATE UNIQUE INDEX "Proceedings_eventId_key" ON "Proceedings"("eventId");

-- AddForeignKey
ALTER TABLE "Accommodation" ADD CONSTRAINT "Accommodation_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Accommodation" ADD CONSTRAINT "Accommodation_registrationId_fkey" FOREIGN KEY ("registrationId") REFERENCES "Registration"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Proceedings" ADD CONSTRAINT "Proceedings_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;
