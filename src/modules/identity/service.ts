import "server-only";
import type { OtpPurpose, Role, User, VehicleType } from "@prisma/client";
import { capacityFor } from "@/modules/fleet/vehicleTypes";
import { db } from "@/lib/db";
import { badRequest, conflict, forbidden, notFound } from "@/lib/http";
import type { Actor } from "@/lib/auth/actor";
import { writeAudit } from "@/lib/audit";
import { countryForPhone } from "@/lib/phone";
import { recordDocument, storeUpload, validateUpload } from "@/modules/documents/service";
import { agencyRegistrationSchema, clearingAgentSchema, driverRegistrationSchema, MAX_CLEARING_AGENTS } from "./schemas";
import { issueOtp, verifyOtp } from "./otp";

export { verifyOtp } from "./otp";

export async function findUserByPhone(phone: string): Promise<User | null> {
  return db.user.findUnique({ where: { phone } });
}

/** Send an OTP for login, registration, or a key-facts confirmation. */
export async function requestOtp(phone: string, purpose: OtpPurpose, email?: string): Promise<{ demo: boolean; sentTo: string | null }> {
  const existing = await findUserByPhone(phone);
  if (purpose === "LOGIN" && !existing) throw notFound("No account with this number. Please register first.");
  if (purpose === "REGISTER" && existing) throw conflict("This number is already registered. Please log in.", "PHONE_TAKEN");
  return issueOtp(phone, purpose, { email: purpose === "REGISTER" ? email : undefined });
}

export async function loginWithOtp(phone: string, code: string): Promise<{ userId: string; role: Role }> {
  const user = await findUserByPhone(phone);
  if (!user) throw notFound("No account with this number. Please register first.");
  await verifyOtp(phone, "LOGIN", code);
  await writeAudit(db, { actorUserId: user.id, action: "LOGIN", entityType: "User", entityId: user.id });
  return { userId: user.id, role: user.role };
}

export async function registerAgency(form: FormData): Promise<{ userId: string }> {
  const input = agencyRegistrationSchema.parse({
    companyName: form.get("companyName"),
    vatNumber: form.get("vatNumber"),
    companyRegNumber: form.get("companyRegNumber"),
    phone: form.get("phone"),
    companyPhone: form.get("companyPhone"),
    contactName: form.get("contactName") || undefined,
    email: form.get("email") || undefined,
    clearingAgents: parseJsonField(form.get("clearingAgents")),
  });
  if (await findUserByPhone(input.phone)) throw conflict("This number is already registered. Please log in.", "PHONE_TAKEN");
  const vat = await validateUpload(form.get("vatCert"), "VAT certificate");
  const reg = await validateUpload(form.get("regCert"), "Company registration certificate");
  await verifyOtp(input.phone, "REGISTER", String(form.get("otp") ?? ""), { email: input.email });

  const { country, tz } = countryForPhone(input.phone);
  const vatKey = await storeUpload(vat, "ORGANIZATION", "VAT_CERT");
  const regKey = await storeUpload(reg, "ORGANIZATION", "REG_CERT");

  return db.$transaction(async (tx) => {
    const org = await tx.organization.create({
      data: {
        type: "AGENCY",
        name: input.companyName,
        vatNumber: input.vatNumber,
        companyRegNumber: input.companyRegNumber,
        companyPhone: input.companyPhone,
        countryCode: country,
      },
    });
    const user = await tx.user.create({
      data: {
        phone: input.phone,
        name: input.contactName ?? input.companyName,
        role: "AGENCY",
        email: input.email ?? null,
        timezone: tz,
        countryCode: country,
      },
    });
    await tx.membership.create({ data: { userId: user.id, orgId: org.id } });
    if (input.clearingAgents.length) {
      await tx.clearingAgent.createMany({ data: input.clearingAgents.map((a) => ({ orgId: org.id, name: a.name ?? null, phone: a.phone })) });
    }
    const base = { ownerType: "ORGANIZATION" as const, ownerId: org.id, uploadedById: user.id, countryCode: country };
    await recordDocument(tx, { ...base, kind: "VAT_CERT", storageKey: vatKey.storageKey, upload: vat });
    await recordDocument(tx, { ...base, kind: "REG_CERT", storageKey: regKey.storageKey, upload: reg });
    await writeAudit(tx, { actorUserId: user.id, action: "REGISTER_AGENCY", entityType: "Organization", entityId: org.id, after: org });
    return { userId: user.id };
  });
}

/** Multipart forms send lists as a JSON string. Empty = none. */
function parseJsonField(v: FormDataEntryValue | null): unknown {
  if (typeof v !== "string" || !v.trim()) return undefined;
  try {
    return JSON.parse(v);
  } catch {
    throw badRequest("The clearing agents list could not be read. Please try again.");
  }
}

export async function registerDriver(form: FormData): Promise<{ userId: string }> {
  const input = driverRegistrationSchema.parse({
    name: form.get("name"),
    companyName: form.get("companyName") || undefined,
    vehicleType: form.get("vehicleType"),
    vehicleNumber: form.get("vehicleNumber"),
    licenceNumber: form.get("licenceNumber"),
    phone: form.get("phone"),
    email: form.get("email") || undefined,
  });
  if (await findUserByPhone(input.phone)) throw conflict("This number is already registered. Please log in.", "PHONE_TAKEN");
  const rc = await validateUpload(form.get("rcDoc"), "RC document");
  const lic = await validateUpload(form.get("licenceDoc"), "Driving licence document");
  await verifyOtp(input.phone, "REGISTER", String(form.get("otp") ?? ""), { email: input.email });

  const { country, tz } = countryForPhone(input.phone);
  const rcKey = await storeUpload(rc, "DRIVER", "RC");
  const licKey = await storeUpload(lic, "DRIVER", "LICENCE");

  return db.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: { phone: input.phone, name: input.name, role: "DRIVER", email: input.email ?? null, timezone: tz, countryCode: country },
    });
    const driver = await tx.driver.create({
      data: {
        userId: user.id,
        name: input.name,
        companyName: input.companyName ?? null,
        vehicleNumber: input.vehicleNumber,
        vehicleType: input.vehicleType as VehicleType,
        capacityTonnes: capacityFor(input.vehicleType),
        licenceNumber: input.licenceNumber,
        countryCode: country,
      },
    });
    const base = { ownerType: "DRIVER" as const, ownerId: driver.id, uploadedById: user.id, countryCode: country };
    await recordDocument(tx, { ...base, kind: "RC", storageKey: rcKey.storageKey, upload: rc });
    await recordDocument(tx, { ...base, kind: "LICENCE", storageKey: licKey.storageKey, upload: lic });
    await writeAudit(tx, { actorUserId: user.id, action: "REGISTER_DRIVER", entityType: "Driver", entityId: driver.id, after: driver });
    return { userId: user.id };
  });
}

export async function setLanguage(userId: string, language: "en" | "ar"): Promise<void> {
  await db.user.update({ where: { id: userId }, data: { language } });
}

export async function getOrganization(orgId: string) {
  return db.organization.findUnique({ where: { id: orgId } });
}

export async function getUserById(userId: string): Promise<User | null> {
  return db.user.findUnique({ where: { id: userId } });
}

// ---------------------------------------------------------------- clearing agents

function requireAgencyOrg(actor: Actor): string {
  if (actor.role !== "AGENCY" || !actor.orgId) throw forbidden();
  return actor.orgId;
}

export async function listClearingAgents(orgId: string) {
  return db.clearingAgent.findMany({ where: { orgId }, orderBy: { createdAt: "asc" } });
}

/** Add a clearing agent to the actor's agency (sign-up adds the first ones; this is for later). */
export async function addClearingAgent(actor: Actor, raw: unknown) {
  const orgId = requireAgencyOrg(actor);
  const input = clearingAgentSchema.parse(raw);
  return db.$transaction(async (tx) => {
    if ((await tx.clearingAgent.count({ where: { orgId } })) >= MAX_CLEARING_AGENTS) throw badRequest(`You can keep at most ${MAX_CLEARING_AGENTS} clearing agents. Remove one first.`);
    if (await tx.clearingAgent.findUnique({ where: { orgId_phone: { orgId, phone: input.phone } } })) throw conflict("This clearing agent number is already on your list.", "DUPLICATE");
    const agent = await tx.clearingAgent.create({ data: { orgId, name: input.name ?? null, phone: input.phone } });
    await writeAudit(tx, { actorUserId: actor.userId, action: "CLEARING_AGENT_ADDED", entityType: "Organization", entityId: orgId, after: agent });
    return agent;
  });
}

export async function removeClearingAgent(actor: Actor, agentId: string): Promise<void> {
  const orgId = requireAgencyOrg(actor);
  await db.$transaction(async (tx) => {
    const agent = await tx.clearingAgent.findUnique({ where: { id: agentId } });
    if (!agent || agent.orgId !== orgId) throw notFound("Clearing agent not found");
    await tx.clearingAgent.delete({ where: { id: agentId } });
    await writeAudit(tx, { actorUserId: actor.userId, action: "CLEARING_AGENT_REMOVED", entityType: "Organization", entityId: orgId, before: agent });
  });
}
