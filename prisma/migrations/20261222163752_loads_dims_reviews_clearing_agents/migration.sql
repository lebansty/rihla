-- AlterTable
ALTER TABLE "Load" ADD COLUMN     "deliveryOtpRequired" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "heightM" DOUBLE PRECISION,
ADD COLUMN     "lengthM" DOUBLE PRECISION,
ADD COLUMN     "pieces" INTEGER,
ADD COLUMN     "widthM" DOUBLE PRECISION;

-- CreateTable
CREATE TABLE "ClearingAgent" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "name" TEXT,
    "phone" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClearingAgent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Review" (
    "id" TEXT NOT NULL,
    "tripId" TEXT NOT NULL,
    "authorRole" "Role" NOT NULL,
    "authorUserId" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "comment" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Review_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ClearingAgent_orgId_phone_key" ON "ClearingAgent"("orgId", "phone");

-- CreateIndex
CREATE INDEX "Review_driverId_authorRole_idx" ON "Review"("driverId", "authorRole");

-- CreateIndex
CREATE INDEX "Review_orgId_authorRole_idx" ON "Review"("orgId", "authorRole");

-- CreateIndex
CREATE UNIQUE INDEX "Review_tripId_authorRole_key" ON "Review"("tripId", "authorRole");

-- AddForeignKey
ALTER TABLE "ClearingAgent" ADD CONSTRAINT "ClearingAgent_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Review" ADD CONSTRAINT "Review_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "Trip"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Review" ADD CONSTRAINT "Review_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Review" ADD CONSTRAINT "Review_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
