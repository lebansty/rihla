/** Approving an agency gives it the default Pay Later credit, without overwriting a limit the admin set. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import type { Actor } from "@/lib/auth/actor";
import { decideVerification } from "./service";

const admin: Actor = {
  userId: "usr_demo_admin", role: "ADMIN", name: "Admin", phone: "+919000000099", timezone: "Asia/Kolkata", language: "en",
  countryCode: "IN", orgId: null, orgName: null, driverId: null, verificationStatus: "VERIFIED",
};
const IN_ORG = "org_test_approval_in";
const AE_ORG = "org_test_approval_ae";
const SET_ORG = "org_test_approval_set";

async function makeOrg(id: string, countryCode: string) {
  await db.organization.create({
    data: { id, type: "AGENCY", name: `Test ${id}`, countryCode, verificationStatus: "PENDING", vatNumber: id, companyRegNumber: id },
  });
}

beforeAll(async () => {
  await db.organization.deleteMany({ where: { id: { in: [IN_ORG, AE_ORG, SET_ORG] } } });
  await makeOrg(IN_ORG, "IN");
  await makeOrg(AE_ORG, "AE");
  await makeOrg(SET_ORG, "IN");
  await db.creditLine.create({ data: { orgId: SET_ORG, limitMinor: 123_00, currency: "INR", allowedTenors: [30], countryCode: "IN" } });
});
afterAll(async () => {
  await db.auditLog.deleteMany({ where: { entityId: { in: [IN_ORG, AE_ORG, SET_ORG] } } });
  await db.organization.deleteMany({ where: { id: { in: [IN_ORG, AE_ORG, SET_ORG] } } });
});

describe("agency approval", () => {
  it("gives an Indian agency ₹10,00,000 of Pay Later credit on 30/45/60 days", async () => {
    await decideVerification(admin, { subject: "AGENCY", id: IN_ORG, decision: "APPROVE" });
    const line = await db.creditLine.findUniqueOrThrow({ where: { orgId: IN_ORG } });
    expect(line).toMatchObject({ limitMinor: 10_00_000_00, currency: "INR", allowedTenors: [30, 45, 60] });
  });

  it("gives a UAE agency AED 50,000", async () => {
    await decideVerification(admin, { subject: "AGENCY", id: AE_ORG, decision: "APPROVE" });
    expect(await db.creditLine.findUniqueOrThrow({ where: { orgId: AE_ORG } })).toMatchObject({ limitMinor: 50_000_00, currency: "AED" });
  });

  it("keeps a limit the admin already set", async () => {
    await decideVerification(admin, { subject: "AGENCY", id: SET_ORG, decision: "APPROVE" });
    expect(await db.creditLine.findUniqueOrThrow({ where: { orgId: SET_ORG } })).toMatchObject({ limitMinor: 123_00, allowedTenors: [30] });
  });
});
