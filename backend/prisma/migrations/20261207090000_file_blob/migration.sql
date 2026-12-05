-- CreateTable
CREATE TABLE "FileBlob" (
    "storageKey" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FileBlob_pkey" PRIMARY KEY ("storageKey")
);

-- AddForeignKey
ALTER TABLE "FileBlob" ADD CONSTRAINT "FileBlob_storageKey_fkey" FOREIGN KEY ("storageKey") REFERENCES "StoredFile"("storageKey") ON DELETE CASCADE ON UPDATE CASCADE;

