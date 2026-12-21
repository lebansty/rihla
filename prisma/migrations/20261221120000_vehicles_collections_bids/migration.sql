-- Vehicle catalogue, vehicle change requests, money collected into Rihla, driver bids.
-- Hand-written so existing rows are kept: columns are renamed (not dropped) and old truck types are mapped.

-- CreateEnum
CREATE TYPE "VehicleType" AS ENUM ('T1_OPEN', 'T1_COVERED', 'T3_OPEN', 'T3_COVERED', 'T3_CHILLER', 'T3_REEFER', 'T3_BOOM', 'T3_BREAKDOWN', 'T5_OPEN', 'T5_COVERED', 'T5_CHILLER', 'T5_REEFER', 'T5_BOOM', 'T5_BREAKDOWN', 'T7_OPEN', 'T7_COVERED', 'T7_CHILLER', 'T7_REEFER', 'T7_BOOM', 'T7_BREAKDOWN', 'T10_OPEN', 'T10_COVERED', 'T10_CHILLER', 'T10_REEFER', 'FT20_CONTAINER', 'FT20_COVERED', 'FT20_CHILLER', 'FT20_REEFER', 'FT40_CONTAINER_TRAILER', 'FT40_FLATBED', 'FT40_SIDE_CURTAIN', 'FT40_TRAILER_CRANE', 'FORKLIFT_3T', 'FORKLIFT_5T', 'FORKLIFT_7T', 'CRANE_100T', 'CRANE_200T');
CREATE TYPE "ChangeRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
CREATE TYPE "CollectionSource" AS ENUM ('AGENCY_DIRECT', 'FINANCE_PARTNER', 'TABBY');
CREATE TYPE "CollectionStatus" AS ENUM ('CREATED', 'PROCESSING', 'AUTHORIZED', 'RECEIVED', 'REFUNDED', 'CANCELLED', 'FAILED');
CREATE TYPE "CollectionPurpose" AS ENUM ('POSTING', 'AWARD', 'DISBURSEMENT');
CREATE TYPE "BidStatus" AS ENUM ('ACTIVE', 'WITHDRAWN', 'AWARD_PENDING_PAYMENT', 'AWARDED', 'LOST');

-- AlterEnum
ALTER TYPE "TripStatus" ADD VALUE 'AWAITING_PAYMENT' BEFORE 'POSTED';
ALTER TYPE "PaymentMethod" ADD VALUE 'TABBY';

-- User email (Tabby needs a buyer email)
ALTER TABLE "User" ADD COLUMN "email" TEXT;

-- Driver: rcNumber -> vehicleNumber (data kept), truckType -> vehicleType (values mapped)
ALTER TABLE "Driver" RENAME COLUMN "rcNumber" TO "vehicleNumber";
ALTER TABLE "Driver" ADD COLUMN "vehicleType" "VehicleType";
UPDATE "Driver" SET "vehicleType" = (CASE "truckType"::text
  WHEN 'FT14' THEN 'T3_COVERED' WHEN 'FT17' THEN 'T5_COVERED' WHEN 'FT19' THEN 'T7_COVERED'
  WHEN 'FT20_CONTAINER' THEN 'FT20_CONTAINER' WHEN 'FT32_SINGLE_AXLE' THEN 'T10_COVERED'
  WHEN 'FT32_MULTI_AXLE' THEN 'T10_OPEN' WHEN 'TRAILER' THEN 'FT40_CONTAINER_TRAILER' END)::"VehicleType"
  WHERE "truckType" IS NOT NULL;
ALTER TABLE "Driver" DROP COLUMN "truckType";

-- Load: truckType -> vehicleType
ALTER TABLE "Load" ADD COLUMN "vehicleType" "VehicleType";
UPDATE "Load" SET "vehicleType" = (CASE "truckType"::text
  WHEN 'FT14' THEN 'T3_COVERED' WHEN 'FT17' THEN 'T5_COVERED' WHEN 'FT19' THEN 'T7_COVERED'
  WHEN 'FT20_CONTAINER' THEN 'FT20_CONTAINER' WHEN 'FT32_SINGLE_AXLE' THEN 'T10_COVERED'
  WHEN 'FT32_MULTI_AXLE' THEN 'T10_OPEN' ELSE 'FT40_CONTAINER_TRAILER' END)::"VehicleType";
ALTER TABLE "Load" ALTER COLUMN "vehicleType" SET NOT NULL;
ALTER TABLE "Load" DROP COLUMN "truckType";

DROP TYPE "TruckType";

-- Trip: agreed price (backfilled from the posted price)
ALTER TABLE "Trip" ADD COLUMN "priceMinor" INTEGER;
UPDATE "Trip" t SET "priceMinor" = l."priceMinor" FROM "Load" l WHERE l."id" = t."loadId";
ALTER TABLE "Trip" ALTER COLUMN "priceMinor" SET NOT NULL;

-- CreateTable
CREATE TABLE "VehicleChangeRequest" (
    "id" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "vehicleType" "VehicleType" NOT NULL,
    "vehicleNumber" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "status" "ChangeRequestStatus" NOT NULL DEFAULT 'PENDING',
    "reason" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decidedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "VehicleChangeRequest_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Collection" (
    "id" TEXT NOT NULL,
    "loadId" TEXT NOT NULL,
    "tripId" TEXT,
    "bidId" TEXT,
    "source" "CollectionSource" NOT NULL,
    "purpose" "CollectionPurpose" NOT NULL,
    "status" "CollectionStatus" NOT NULL DEFAULT 'CREATED',
    "amountMinor" INTEGER NOT NULL,
    "receivedMinor" INTEGER NOT NULL DEFAULT 0,
    "refundedMinor" INTEGER NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "providerRef" TEXT,
    "providerStatus" TEXT,
    "checkoutUrl" TEXT,
    "failureReason" TEXT,
    "autoProcessAt" TIMESTAMP(3),
    "authorizedAt" TIMESTAMP(3),
    "receivedAt" TIMESTAMP(3),
    "countryCode" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Collection_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Bid" (
    "id" TEXT NOT NULL,
    "loadId" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "note" TEXT,
    "status" "BidStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Bid_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "VehicleChangeRequest_status_idx" ON "VehicleChangeRequest"("status");
CREATE INDEX "VehicleChangeRequest_driverId_idx" ON "VehicleChangeRequest"("driverId");
CREATE UNIQUE INDEX "Collection_idempotencyKey_key" ON "Collection"("idempotencyKey");
CREATE INDEX "Collection_loadId_idx" ON "Collection"("loadId");
CREATE INDEX "Collection_status_idx" ON "Collection"("status");
CREATE INDEX "Collection_providerRef_idx" ON "Collection"("providerRef");
CREATE INDEX "Bid_loadId_status_idx" ON "Bid"("loadId", "status");
CREATE INDEX "Bid_driverId_idx" ON "Bid"("driverId");

-- Partial unique indexes (not expressible in the Prisma schema):
-- one PENDING vehicle change per driver; one live bid per driver per load.
CREATE UNIQUE INDEX "VehicleChangeRequest_one_pending" ON "VehicleChangeRequest"("driverId") WHERE "status" = 'PENDING';
CREATE UNIQUE INDEX "Bid_one_live_per_driver" ON "Bid"("loadId", "driverId") WHERE "status" IN ('ACTIVE', 'AWARD_PENDING_PAYMENT');

-- AddForeignKey
ALTER TABLE "VehicleChangeRequest" ADD CONSTRAINT "VehicleChangeRequest_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Collection" ADD CONSTRAINT "Collection_loadId_fkey" FOREIGN KEY ("loadId") REFERENCES "Load"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Collection" ADD CONSTRAINT "Collection_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "Trip"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Bid" ADD CONSTRAINT "Bid_loadId_fkey" FOREIGN KEY ("loadId") REFERENCES "Load"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Bid" ADD CONSTRAINT "Bid_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE CASCADE ON UPDATE CASCADE;
