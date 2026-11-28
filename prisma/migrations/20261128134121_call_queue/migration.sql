-- AlterTable
ALTER TABLE "Lead" ADD COLUMN     "lastCallOutcome" TEXT;

-- CreateIndex
CREATE INDEX "Lead_ownerId_nextFollowUpAt_idx" ON "Lead"("ownerId", "nextFollowUpAt");
