CREATE TYPE "SessionReviewStatus" AS ENUM ('OPEN', 'CLEARED', 'ACTION_TAKEN');

ALTER TABLE "PlayerProfile"
    ADD COLUMN "isSuspended" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "moderationNote" TEXT,
    ADD COLUMN "moderatedAt" TIMESTAMP(3);

ALTER TABLE "GameSession"
    ADD COLUMN "reviewStatus" "SessionReviewStatus" NOT NULL DEFAULT 'OPEN',
    ADD COLUMN "reviewedAt" TIMESTAMP(3),
    ADD COLUMN "reviewNote" TEXT;

CREATE INDEX "PlayerProfile_isSuspended_createdAt_idx"
    ON "PlayerProfile"("isSuspended", "createdAt");
CREATE INDEX "GameSession_reviewStatus_completedAt_idx"
    ON "GameSession"("reviewStatus", "completedAt");
