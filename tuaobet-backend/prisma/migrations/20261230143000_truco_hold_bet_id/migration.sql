-- AlterTable
ALTER TABLE "TrucoHold" ADD COLUMN "betId" TEXT;

-- CreateIndex
CREATE INDEX "TrucoHold_betId_idx" ON "TrucoHold"("betId");

-- AddForeignKey
ALTER TABLE "TrucoHold" ADD CONSTRAINT "TrucoHold_betId_fkey" FOREIGN KEY ("betId") REFERENCES "Bet"("id") ON DELETE SET NULL ON UPDATE CASCADE;