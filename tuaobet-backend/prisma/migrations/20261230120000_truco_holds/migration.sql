-- CreateEnum
CREATE TYPE "TrucoHoldStatus" AS ENUM ('held', 'captured', 'released', 'settled', 'refunded');

-- CreateTable
CREATE TABLE "TrucoHold" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "matchId" TEXT,
    "amountCents" INTEGER NOT NULL,
    "status" "TrucoHoldStatus" NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TrucoHold_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrucoSettlement" (
    "id" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "potCents" INTEGER NOT NULL,
    "rakeCents" INTEGER NOT NULL,
    "payload" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TrucoSettlement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TrucoHold_idempotencyKey_key" ON "TrucoHold"("idempotencyKey");

-- CreateIndex
CREATE INDEX "TrucoHold_roomId_status_idx" ON "TrucoHold"("roomId", "status");

-- CreateIndex
CREATE INDEX "TrucoHold_matchId_idx" ON "TrucoHold"("matchId");

-- CreateIndex
CREATE INDEX "TrucoHold_userId_status_idx" ON "TrucoHold"("userId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "TrucoSettlement_matchId_key" ON "TrucoSettlement"("matchId");

-- AddForeignKey
ALTER TABLE "TrucoHold" ADD CONSTRAINT "TrucoHold_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;