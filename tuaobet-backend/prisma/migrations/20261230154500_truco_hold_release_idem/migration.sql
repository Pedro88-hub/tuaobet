-- AlterTable
ALTER TABLE "TrucoHold" ADD COLUMN "releaseIdempotencyKey" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "TrucoHold_releaseIdempotencyKey_key" ON "TrucoHold"("releaseIdempotencyKey");

-- One active held seat per user per room
CREATE UNIQUE INDEX "TrucoHold_userId_roomId_held_unique" ON "TrucoHold"("userId", "roomId") WHERE status = 'held';