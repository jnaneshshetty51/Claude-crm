-- AlterTable
ALTER TABLE "Lead" ADD COLUMN     "furthestStage" TEXT NOT NULL DEFAULT 'NEW',
ADD COLUMN     "meetingAt" TIMESTAMP(3),
ADD COLUMN     "onboardingAt" TIMESTAMP(3),
ADD COLUMN     "stageChangedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "Task" ADD COLUMN     "kind" TEXT NOT NULL DEFAULT 'FOLLOW_UP';

-- CreateTable
CREATE TABLE "Payment" (
    "id" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "mode" TEXT NOT NULL,
    "reference" TEXT,
    "note" TEXT,
    "paidAt" TIMESTAMP(3) NOT NULL,
    "recordedById" TEXT,
    "voidedAt" TIMESTAMP(3),
    "voidReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Payment_paidAt_idx" ON "Payment"("paidAt");

-- CreateIndex
CREATE INDEX "Payment_leadId_idx" ON "Payment"("leadId");

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ---- Move existing leads onto the new pipeline: NEW → CONTACTED → QUALIFIED → MEETING → ONBOARDING → PAYMENT → WON | LOST
UPDATE "Lead" SET "stage" = 'MEETING'   WHERE "stage" = 'PROPOSAL';
UPDATE "Lead" SET "stage" = 'PAYMENT'   WHERE "stage" = 'NEGOTIATION';
UPDATE "Activity" SET "body" = replace(replace("body", 'PROPOSAL', 'MEETING'), 'NEGOTIATION', 'PAYMENT') WHERE "type" = 'STAGE_CHANGE';
-- furthest stage reached: current stage for live leads; lost leads count as at least Contacted
UPDATE "Lead" SET "furthestStage" = CASE WHEN "stage" = 'LOST' THEN 'CONTACTED' ELSE "stage" END;
UPDATE "Lead" SET "stageChangedAt" = COALESCE("closedAt", "updatedAt");
