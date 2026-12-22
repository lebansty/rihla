-- Data only: every approved agency without a credit line gets the default Pay Later credit
-- (src/modules/credit/defaults.ts): INR 10,00,000 / AED 50,000 / SAR 50,000, tenors 30/45/60.
-- Existing credit lines are never touched.
INSERT INTO "CreditLine" ("id", "orgId", "limitMinor", "currency", "allowedTenors", "countryCode", "createdAt", "updatedAt")
SELECT
  'cl_default_' || o."id",
  o."id",
  CASE o."countryCode" WHEN 'AE' THEN 5000000 WHEN 'SA' THEN 5000000 ELSE 100000000 END,
  CASE o."countryCode" WHEN 'AE' THEN 'AED' WHEN 'SA' THEN 'SAR' ELSE 'INR' END,
  ARRAY[30, 45, 60],
  o."countryCode",
  NOW(),
  NOW()
FROM "Organization" o
WHERE o."type" = 'AGENCY'
  AND o."verificationStatus" = 'VERIFIED'
  AND NOT EXISTS (SELECT 1 FROM "CreditLine" c WHERE c."orgId" = o."id");
