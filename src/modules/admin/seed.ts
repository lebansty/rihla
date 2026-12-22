// Demo data. Everything here is clearly fake: names carry "(Demo)", phone numbers are placeholder ranges,
// and every document is stamped SAMPLE. Used by `npm run seed` and the admin "Reset demo" button.
import { randomUUID } from "crypto";
import type { DocKind, DocOwnerType, Prisma, PrismaClient, VehicleType } from "@prisma/client";
import { capacityFor } from "@/modules/fleet/vehicleTypes";
import { removeStoredFiles, storage } from "@/lib/storage";
import { applyBps } from "@/lib/money";
import { pathLength, resample, bearing, type LatLng } from "@/lib/geo/geo";
import { samplePdf, samplePng } from "./placeholders";
import { DEMO_IDS, DEMO_ACCOUNTS } from "./demoAccounts";

export { DEMO_IDS, DEMO_ACCOUNTS };

const FEE_BPS: Record<number, number> = { 30: 150, 45: 225, 60: 300 };
const DAY = 86_400_000;
const HOUR = 3_600_000;

interface Corridor {
  key: string;
  from: string;
  to: string;
  path: LatLng[];
  hours: number;
  price: [number, number];
  currency: "INR" | "AED";
  country: "IN" | "AE";
  goods: string[];
}

export const CORRIDORS: Corridor[] = [
  {
    key: "MUM-PUN",
    from: "Bhiwandi Logistics Park, Mumbai, Maharashtra",
    to: "Chakan Industrial Area, Pune, Maharashtra",
    path: [[19.2967, 73.0631], [19.033, 73.0297], [18.9894, 73.1175], [18.7865, 73.3409], [18.7546, 73.4062], [18.735, 73.675], [18.7603, 73.8636]],
    hours: 3.2,
    price: [18000, 26000],
    currency: "INR",
    country: "IN",
    goods: ["FMCG cartons", "Auto parts", "Packaged food"],
  },
  {
    key: "DEL-JAI",
    from: "Okhla Industrial Estate, New Delhi",
    to: "Sitapura Industrial Area, Jaipur, Rajasthan",
    path: [[28.5355, 77.271], [28.4595, 77.0266], [28.354, 76.9395], [28.205, 76.797], [27.888, 76.286], [27.388, 75.96], [26.7806, 75.8253]],
    hours: 5.5,
    price: [28000, 38000],
    currency: "INR",
    country: "IN",
    goods: ["Textiles", "Electronics", "Ceramic tiles"],
  },
  {
    key: "CHE-BLR",
    from: "Sriperumbudur SIPCOT, Chennai, Tamil Nadu",
    to: "Peenya Industrial Area, Bengaluru, Karnataka",
    path: [[12.9675, 79.9419], [12.9165, 79.1325], [12.5266, 78.215], [12.7409, 77.8253], [12.9716, 77.5946], [13.0285, 77.5197]],
    hours: 6,
    price: [30000, 40000],
    currency: "INR",
    country: "IN",
    goods: ["Auto components", "White goods", "Pharma (non-cold)"],
  },
  {
    key: "AMD-STV",
    from: "Changodar Industrial Estate, Ahmedabad, Gujarat",
    to: "Sachin GIDC, Surat, Gujarat",
    path: [[22.9311, 72.4427], [22.6916, 72.8634], [22.3072, 73.1812], [21.7051, 72.9959], [21.6264, 73.0152], [21.0866, 72.8829]],
    hours: 4.6,
    price: [22000, 30000],
    currency: "INR",
    country: "IN",
    goods: ["Yarn bales", "Chemicals (non-hazardous)", "Diamonds packaging"],
  },
  {
    key: "DXB-AUH",
    from: "Jebel Ali Free Zone, Dubai, UAE",
    to: "Mussafah Industrial Area, Abu Dhabi, UAE",
    path: [[25.0118, 55.1131], [24.9857, 55.09], [24.864, 54.85], [24.67, 54.64], [24.4, 54.52], [24.3486, 54.5021]],
    hours: 1.6,
    price: [1200, 1800],
    currency: "AED",
    country: "AE",
    goods: ["Building materials", "Retail stock", "Spare parts"],
  },
];

function rng(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function ref(r: () => number, prefix: string) {
  return `${prefix}-${String(100000 + Math.floor(r() * 899999))}`;
}

async function putDoc(
  prisma: PrismaClient,
  ownerType: DocOwnerType,
  ownerId: string,
  kind: DocKind,
  body: Buffer,
  mimeType: "application/pdf" | "image/png",
  country: string,
  verified: boolean,
) {
  const storageKey = `seed/${ownerType.toLowerCase()}/${kind.toLowerCase()}/${randomUUID()}.${mimeType === "image/png" ? "png" : "pdf"}`;
  await storage().put(storageKey, body, mimeType);
  await prisma.document.create({
    data: { ownerType, ownerId, kind, storageKey, mimeType, size: body.length, originalName: `sample-${kind.toLowerCase()}`, countryCode: country, verifiedAt: verified ? new Date() : null },
  });
}

/** Demo accounts are recognisable by their fixed id prefixes; everything else is a real sign-up. */
const DEMO_PREFIX = { user: "usr_demo_", org: "org_demo_", driver: "drv_demo_" } as const;

/**
 * Clear the demo before re-seeding, KEEPING accounts people signed up for themselves:
 * - all activity, for everyone: loads, trips, bids, payments, ledger, audit log, OTPs (money must stay consistent,
 *   so no trip or payment survives on its own);
 * - the demo accounts with their documents, credit lines and vehicle change requests.
 * Real users, agencies, drivers, memberships, their documents, credit limits and vehicle requests stay as they are.
 * Stored files are removed only for documents that were deleted.
 */
async function wipeDemoData(prisma: PrismaClient): Promise<void> {
  const demoDocs = {
    OR: [
      { ownerType: "TRIP" as const },
      { ownerType: "ORGANIZATION" as const, ownerId: { startsWith: DEMO_PREFIX.org } },
      { ownerType: "DRIVER" as const, ownerId: { startsWith: DEMO_PREFIX.driver } },
    ],
  };
  const files = (await prisma.document.findMany({ where: demoDocs, select: { storageKey: true } })).map((d) => d.storageKey);

  await prisma.$transaction([
    // No CASCADE: if a new table ever references these, the reset fails loudly instead of silently wiping it.
    prisma.$executeRawUnsafe(
      `TRUNCATE "Review","Bid","Collection","LedgerEntry","AuditLog","Otp","LocationPing","TripEvent","Repayment","PayoutInstruction","Drawdown","Trip","Load"`,
    ),
    prisma.vehicleChangeRequest.deleteMany({ where: { driverId: { startsWith: DEMO_PREFIX.driver } } }),
    prisma.document.deleteMany({ where: demoDocs }),
    prisma.creditLine.deleteMany({ where: { orgId: { startsWith: DEMO_PREFIX.org } } }),
    prisma.membership.deleteMany({ where: { OR: [{ orgId: { startsWith: DEMO_PREFIX.org } }, { userId: { startsWith: DEMO_PREFIX.user } }] } }),
    prisma.driver.deleteMany({ where: { OR: [{ id: { startsWith: DEMO_PREFIX.driver } }, { userId: { startsWith: DEMO_PREFIX.user } }] } }),
    prisma.organization.deleteMany({ where: { id: { startsWith: DEMO_PREFIX.org } } }),
    prisma.user.deleteMany({ where: { id: { startsWith: DEMO_PREFIX.user } } }),
  ]);

  const failed = await removeStoredFiles(files);
  if (failed) console.warn(`[seed] ${failed} of ${files.length} old demo files could not be deleted from storage`);
}

export async function seedDemo(prisma: PrismaClient): Promise<{ trips: number }> {
  const r = rng(20261219);
  const now = Date.now();

  await wipeDemoData(prisma);

  // ---------- staff users
  await prisma.user.create({ data: { id: DEMO_IDS.adminUser, phone: "+919000000099", name: "Rihla Ops (Demo)", role: "ADMIN", countryCode: "IN" } });
  await prisma.user.create({ data: { id: DEMO_IDS.lenderUser, phone: "+919000000098", name: "Demo Finance Partner desk", role: "LENDER", countryCode: "IN" } });

  // ---------- agencies
  const agencies = [
    { id: DEMO_IDS.agencyOrg, userId: DEMO_IDS.agencyUser, name: "Saffron Lane Traders (Demo)", contact: "Priya Demo", phone: "+919000000001", companyPhone: "+912200000001", vat: "27DEMO0001A1Z5", reg: "DEMO-MH-2020-0001", country: "IN", tz: "Asia/Kolkata", status: "VERIFIED" as const, limit: 1_000_000_00, currency: "INR", tenors: [30, 45, 60] },
    { id: "org_demo_bluewater", userId: "usr_demo_agency2", name: "Bluewater Distribution (Demo)", contact: "Karan Demo", phone: "+919000000003", companyPhone: "+911100000003", vat: "07DEMO0003B1Z2", reg: "DEMO-DL-2019-0003", country: "IN", tz: "Asia/Kolkata", status: "VERIFIED" as const, limit: 500_000_00, currency: "INR", tenors: [30, 45] },
    { id: "org_demo_desertrose", userId: "usr_demo_agency3", name: "Desert Rose Trading Demo LLC", contact: "Omar Demo", phone: "+971500000001", companyPhone: "+97140000001", vat: "100000000000003", reg: "DEMO/DXB/0042", country: "AE", tz: "Asia/Dubai", status: "VERIFIED" as const, limit: 200_000_00, currency: "AED", tenors: [30, 45, 60] },
    { id: "org_demo_pending", userId: "usr_demo_agency4", name: "Pending Paper Co (Demo)", contact: "Neha Demo", phone: "+919000000005", companyPhone: "+912000000005", vat: "27DEMO0005C1Z9", reg: "DEMO-MH-2024-0005", country: "IN", tz: "Asia/Kolkata", status: "PENDING" as const, limit: 0, currency: "INR", tenors: [] as number[] },
  ];
  const creditLineIds: Record<string, string> = {};
  for (const a of agencies) {
    const verified = a.status === "VERIFIED";
    await prisma.organization.create({
      data: { id: a.id, type: "AGENCY", name: a.name, vatNumber: a.vat, companyRegNumber: a.reg, companyPhone: a.companyPhone, countryCode: a.country, verificationStatus: a.status, verifiedAt: verified ? new Date(now - 70 * DAY) : null, createdAt: new Date(now - (verified ? 75 : 1) * DAY) },
    });
    await prisma.user.create({ data: { id: a.userId, phone: a.phone, name: a.contact, role: "AGENCY", countryCode: a.country, timezone: a.tz } });
    await prisma.membership.create({ data: { userId: a.userId, orgId: a.id } });
    await putDoc(prisma, "ORGANIZATION", a.id, "VAT_CERT", await samplePdf("VAT / GST registration certificate", [`Company: ${a.name}`, `VAT number: ${a.vat}`, "Issued by: Sample Tax Authority (fictional)"]), "application/pdf", a.country, verified);
    await putDoc(prisma, "ORGANIZATION", a.id, "REG_CERT", await samplePdf("Certificate of incorporation", [`Company: ${a.name}`, `Registration no: ${a.reg}`, "Registrar: Sample Registry (fictional)"]), "application/pdf", a.country, verified);
    // Clearing agents for customs paperwork (cascade-deleted with the demo org on reset).
    await prisma.clearingAgent.createMany({
      data: (a.country === "AE"
        ? [{ name: "Jebel Ali Clearing (Demo)", phone: "+97140000101" }, { name: "Port Rashid Customs Desk (Demo)", phone: "+97140000102" }]
        : [{ name: "Nhava Sheva Clearing (Demo)", phone: "+912200000101" }]
      ).map((c) => ({ orgId: a.id, ...c })),
    });
    if (verified) {
      const cl = await prisma.creditLine.create({ data: { orgId: a.id, limitMinor: a.limit, currency: a.currency, allowedTenors: a.tenors, countryCode: a.country } });
      creditLineIds[a.id] = cl.id;
    }
  }

  // ---------- drivers
  const drivers = [
    { id: "drv_demo_arjun", userId: DEMO_IDS.driverUser, name: "Arjun Rao (Demo)", company: null, phone: "+919000000002", rc: "MH12DM0001", lic: "MH12-20200000001", truck: "T10_OPEN", cap: 10, country: "IN", tz: "Asia/Kolkata", status: "VERIFIED" as const },
    { id: "drv_demo_imran", userId: "usr_demo_drv2", name: "Imran Shaikh (Demo)", company: "Konkan Roadlines (Demo)", phone: "+919000000011", rc: "MH04DM0002", lic: "MH04-20180000002", truck: "T10_COVERED", cap: 10, country: "IN", tz: "Asia/Kolkata", status: "VERIFIED" as const },
    { id: "drv_demo_gurpreet", userId: "usr_demo_drv3", name: "Gurpreet Singh (Demo)", company: "Konkan Roadlines (Demo)", phone: "+919000000012", rc: "DL01DM0003", lic: "DL01-20170000003", truck: "FT20_CONTAINER", cap: 12, country: "IN", tz: "Asia/Kolkata", status: "VERIFIED" as const },
    { id: "drv_demo_senthil", userId: "usr_demo_drv4", name: "Senthil Kumar (Demo)", company: "Southern Star Transport (Demo)", phone: "+919000000013", rc: "TN09DM0004", lic: "TN09-20160000004", truck: "T7_COVERED", cap: 7, country: "IN", tz: "Asia/Kolkata", status: "VERIFIED" as const },
    { id: "drv_demo_rakesh", userId: "usr_demo_drv5", name: "Rakesh Patel (Demo)", company: null, phone: "+919000000014", rc: "GJ01DM0005", lic: "GJ01-20190000005", truck: "T5_COVERED", cap: 5, country: "IN", tz: "Asia/Kolkata", status: "VERIFIED" as const },
    { id: "drv_demo_faisal", userId: "usr_demo_drv6", name: "Faisal Khan (Demo)", company: null, phone: "+971500000002", rc: "DXB12345", lic: "DXB-LIC-000006", truck: "FT40_CONTAINER_TRAILER", cap: 30, country: "AE", tz: "Asia/Dubai", status: "VERIFIED" as const },
    { id: "drv_demo_rashid", userId: "usr_demo_drv8", name: "Rashid Al Amiri (Demo)", company: "Gulf Haulage (Demo)", phone: "+971500000003", rc: "AUH67890", lic: "AUH-LIC-000008", truck: "FT40_CONTAINER_TRAILER", cap: 30, country: "AE", tz: "Asia/Dubai", status: "VERIFIED" as const },
    { id: "drv_demo_pending", userId: "usr_demo_drv7", name: "Vikram Joshi (Demo)", company: null, phone: "+919000000015", rc: "MH14PD0042", lic: "MH14-20210000042", truck: "T10_OPEN", cap: 10, country: "IN", tz: "Asia/Kolkata", status: "PENDING" as const },
  ];
  for (const d of drivers) {
    const verified = d.status === "VERIFIED";
    await prisma.user.create({ data: { id: d.userId, phone: d.phone, name: d.name, role: "DRIVER", countryCode: d.country, timezone: d.tz } });
    await prisma.driver.create({
      data: { id: d.id, userId: d.userId, name: d.name, companyName: d.company, vehicleNumber: d.rc, licenceNumber: d.lic, vehicleType: d.truck as VehicleType, capacityTonnes: capacityFor(d.truck as VehicleType) ?? d.cap, countryCode: d.country, verificationStatus: d.status, verifiedAt: verified ? new Date(now - 65 * DAY) : null, available: true },
    });
    await putDoc(prisma, "DRIVER", d.id, "RC", samplePng(`RC ${d.rc}`, [222, 232, 214]), "image/png", d.country, verified);
    await putDoc(prisma, "DRIVER", d.id, "LICENCE", await samplePdf("Driving licence", [`Name: ${d.name}`, `Licence no: ${d.lic}`, "Class: Heavy goods vehicle (fictional)"]), "application/pdf", d.country, verified);
  }

  // ---------- historical trips
  const corridorPlan: { corridor: string; agencies: string[]; drivers: string[] }[] = [
    { corridor: "MUM-PUN", agencies: [DEMO_IDS.agencyOrg, "org_demo_bluewater"], drivers: ["drv_demo_arjun", "drv_demo_imran"] },
    { corridor: "DEL-JAI", agencies: ["org_demo_bluewater"], drivers: ["drv_demo_gurpreet", "drv_demo_arjun"] },
    { corridor: "CHE-BLR", agencies: [DEMO_IDS.agencyOrg, "org_demo_bluewater"], drivers: ["drv_demo_senthil"] },
    { corridor: "AMD-STV", agencies: [DEMO_IDS.agencyOrg], drivers: ["drv_demo_rakesh", "drv_demo_imran"] },
    { corridor: "DXB-AUH", agencies: ["org_demo_desertrose"], drivers: ["drv_demo_faisal", "drv_demo_rashid"] },
  ];
  const weights = [0.32, 0.2, 0.18, 0.18, 0.12];
  const perWeek = [3, 3, 4, 4, 5, 6, 6, 4]; // 35 closed/settled history trips; + 5 live/recent below = 40
  const driverById = Object.fromEntries(drivers.map((d) => [d.id, d]));
  let overdueMade = 0;
  let count = 0;
  const closedTrips: { tripId: string; driverId: string; orgId: string; at: number }[] = [];

  const pick = <T,>(arr: T[]) => arr[Math.floor(r() * arr.length)];
  const pickCorridor = () => {
    let x = r();
    for (let i = 0; i < weights.length; i++) {
      if ((x -= weights[i]) <= 0) return i;
    }
    return 0;
  };

  type Status = "CLOSED" | "IN_TRANSIT" | "ACCEPTED" | "DELIVERED" | "CANCELLED" | "POSTED";
  async function createTrip(opts: { corridor: Corridor; agencyId: string; driverId: string | null; createdAt: number; status: Status; payLater: boolean; tenor: number }) {
    const c = opts.corridor;
    const price = Math.round((c.price[0] + r() * (c.price[1] - c.price[0])) / (c.currency === "INR" ? 500 : 50)) * (c.currency === "INR" ? 500 : 50) * 100;
    const dist = Math.round(pathLength(c.path) * 1.15);
    const dur = Math.round(c.hours * 3600);
    const geometry = resample(c.path, 40);
    const driver = opts.driverId ? driverById[opts.driverId] : null;
    const truck = (driver?.truck ?? pick(["T10_OPEN", "T7_COVERED", "FT20_CONTAINER"])) as VehicleType;
    const t0 = opts.createdAt;
    const accepted = t0 + (1 + r() * 5) * HOUR;
    const atPickup = accepted + (2 + r() * 6) * HOUR;
    const pickupVerified = atPickup + 0.5 * HOUR;
    const started = pickupVerified + 0.3 * HOUR;
    const atDrop = started + dur * 1000 * (1 + r() * 0.3);
    const delivered = atDrop + 0.6 * HOUR;
    const podVerified = delivered + (2 + r() * 18) * HOUR;
    const driverPaid = podVerified + (3 + r() * 20) * 60_000;
    const s = opts.status;
    const reached = (stage: number) => {
      const order: Record<Status, number> = { POSTED: 0, CANCELLED: 0, ACCEPTED: 1, IN_TRANSIT: 3, DELIVERED: 5, CLOSED: 7 };
      return order[s] >= stage;
    };

    const load = await prisma.load.create({
      data: {
        agencyOrgId: opts.agencyId,
        createdById: agencies.find((a) => a.id === opts.agencyId)!.userId,
        pickupAddress: c.from,
        pickupLat: c.path[0][0],
        pickupLng: c.path[0][1],
        dropAddress: c.to,
        dropLat: c.path[c.path.length - 1][0],
        dropLng: c.path[c.path.length - 1][1],
        pickupWindowStart: new Date(t0 + 6 * HOUR),
        pickupWindowEnd: new Date(t0 + 10 * HOUR),
        goodsType: pick(c.goods),
        // Never heavier than the vehicle can carry (drivers only see loads that fit).
        weightTonnes: Math.min(Math.round((4 + r() * 10) * 10) / 10, capacityFor(truck) ?? 10),
        vehicleType: truck,
        priceMinor: price,
        currency: c.currency,
        paymentMethod: opts.payLater ? "PAY_LATER" : "DIRECT",
        tenorDays: opts.payLater ? opts.tenor : null,
        keyFactsAcceptedAt: opts.payLater ? new Date(t0) : null,
        distanceMeters: dist,
        durationSeconds: dur,
        routeGeometry: geometry as unknown as Prisma.InputJsonValue,
        countryCode: c.country,
        createdAt: new Date(t0),
      },
    });
    const trip = await prisma.trip.create({
      data: {
        loadId: load.id,
        driverId: s === "POSTED" ? null : opts.driverId,
        status: s,
        priceMinor: price,
        pickupOtp: String(1000 + Math.floor(r() * 8999)),
        deliveryOtp: String(1000 + Math.floor(r() * 8999)),
        acceptedAt: reached(1) ? new Date(accepted) : null,
        arrivedPickupAt: reached(2) ? new Date(atPickup) : null,
        pickupVerifiedAt: reached(3) ? new Date(pickupVerified) : null,
        startedAt: reached(3) ? new Date(started) : null,
        arrivedDropAt: reached(5) ? new Date(atDrop) : null,
        deliveredAt: reached(5) ? new Date(delivered) : null,
        podVerifiedAt: reached(7) ? new Date(podVerified) : null,
        closedAt: reached(7) ? new Date(driverPaid) : null,
        cancelledAt: s === "CANCELLED" ? new Date(t0 + 3 * HOUR) : null,
        countryCode: c.country,
        createdAt: new Date(t0),
      },
    });
    const ev: Prisma.TripEventCreateManyInput[] = [{ tripId: trip.id, type: "STATUS", toStatus: "POSTED", note: opts.payLater ? `Load posted with Rihla Pay Later (${opts.tenor} days)` : "Load posted (pay directly)", createdAt: new Date(t0) }];
    const add = (type: string, at: number, note: string, from?: string, to?: string) =>
      ev.push({ tripId: trip.id, type, note, createdAt: new Date(at), fromStatus: from as never, toStatus: to as never });
    if (s === "CANCELLED") add("STATUS", t0 + 3 * HOUR, "Cancelled: plan changed", "POSTED", "CANCELLED");
    if (reached(1)) add("STATUS", accepted, `Accepted by ${driver?.name}`, "POSTED", "ACCEPTED");
    if (reached(3)) {
      add("STATUS", atPickup, "Driver arrived at pickup", "ACCEPTED", "AT_PICKUP");
      add("PICKUP_OTP_VERIFIED", pickupVerified, "Pickup code verified, goods loaded");
      add("STATUS", started, "Trip started, GPS sharing on", "AT_PICKUP", "IN_TRANSIT");
    }
    if (reached(5)) {
      add("STATUS", atDrop, "Driver arrived at drop", "IN_TRANSIT", "AT_DROP");
      add("STATUS", delivered, "Delivery code verified, proof of delivery uploaded", "AT_DROP", "DELIVERED");
    }
    if (reached(7)) {
      add("STATUS", podVerified, "Agency confirmed delivery", "DELIVERED", "POD_VERIFIED");
      add("STATUS", driverPaid, "Driver paid in full. Trip closed.", "POD_VERIFIED", "CLOSED");
    }

    // ---- money. Every rupee/dirham reaches Rihla first (agency prepayment or partner disbursement); Rihla pays the driver.
    const ccy = c.currency;
    const ledger: Prisma.LedgerEntryCreateManyInput[] = [];
    const txn = (at: number, refType: string, refId: string, memo: string, lines: [string, number, number][]) => {
      const txnId = randomUUID();
      for (const [account, dr, cr] of lines) ledger.push({ txnId, account, debitMinor: dr, creditMinor: cr, currency: ccy, refType, refId, memo, countryCode: c.country, createdAt: new Date(at) });
    };
    const payDriver = async (drawdownId: string | null) => {
      const at = driverPaid;
      const utr = ref(r, "RIH-UTR");
      const p = await prisma.payoutInstruction.create({
        data: { tripId: trip.id, drawdownId, driverId: opts.driverId!, stage: "FULL", amountMinor: price, currency: ccy, idempotencyKey: `trip:${trip.id}:full`, status: "PAID", lenderTxnRef: utr, paidAt: new Date(at), countryCode: c.country, createdAt: new Date(at - 4000) },
      });
      txn(at, "PayoutInstruction", p.id, `Freight paid to driver in full by Rihla (${utr})`, [
        [`DRIVER_PAYABLE:${trip.id}`, price, 0],
        ["RIHLA_FUNDS_HELD", 0, price],
      ]);
      add("PAYOUT_INSTRUCTED", at - 4000, "Rihla sent the payment to the driver");
      add("DRIVER_PAID", at, `Full freight paid to driver by Rihla · ${utr}`);
    };
    if (!opts.payLater) {
      const colRef = ref(r, "RIH-COL");
      const refunded = s === "CANCELLED";
      const col = await prisma.collection.create({
        data: { loadId: load.id, tripId: trip.id, source: "AGENCY_DIRECT", purpose: "POSTING", status: refunded ? "REFUNDED" : "RECEIVED", amountMinor: price, receivedMinor: price, refundedMinor: refunded ? price : 0, currency: ccy, idempotencyKey: `load:${load.id}:prepay`, providerRef: colRef, receivedAt: new Date(t0), countryCode: c.country, createdAt: new Date(t0) },
      });
      txn(t0, "Collection", col.id, `Agency paid freight to Rihla (${colRef})`, [
        ["RIHLA_FUNDS_HELD", price, 0],
        [`AGENCY_PREPAYMENT:${load.id}`, 0, price],
      ]);
      add("FUNDS_RECEIVED", t0 + 1000, `Rihla received the freight from the agency · ${colRef}`);
      if (refunded) {
        txn(t0 + 3 * HOUR, "Collection", col.id, "Load cancelled: freight refunded to agency", [
          [`AGENCY_PREPAYMENT:${load.id}`, price, 0],
          ["RIHLA_FUNDS_HELD", 0, price],
        ]);
        add("REFUNDED", t0 + 3 * HOUR + 1000, "Freight refunded to the agency");
      }
      if (reached(7)) {
        txn(podVerified, "Trip", trip.id, "Delivery confirmed: agency prepayment released to the driver", [
          [`AGENCY_PREPAYMENT:${load.id}`, price, 0],
          [`DRIVER_PAYABLE:${trip.id}`, 0, price],
        ]);
        await payDriver(null);
      }
    }
    if (opts.payLater && reached(1)) {
      const feeBps = FEE_BPS[opts.tenor];
      const fee = applyBps(price, feeBps);
      const dueDate = reached(5) ? new Date(delivered + opts.tenor * DAY) : null;
      let ddStatus: Prisma.DrawdownCreateInput["status"] = "APPROVED";
      let repaidAt: number | null = null;
      if (reached(7) && dueDate) {
        if (dueDate.getTime() < now) {
          if (overdueMade < 1 && opts.tenor === 30) {
            ddStatus = "OVERDUE";
            overdueMade++;
          } else {
            ddStatus = "REPAID";
            repaidAt = dueDate.getTime() - (r() < 0.85 ? r() * 6 * DAY : -2 * DAY);
          }
        } else if (r() < 0.35) {
          ddStatus = "REPAID";
          repaidAt = Math.min(now - HOUR, driverPaid + (3 + r() * 10) * DAY);
        } else {
          ddStatus = dueDate.getTime() - now < 7 * DAY ? "DUE" : "DRIVER_PAID";
        }
      }
      const loanRef = ref(r, "DFP-LN");
      const orgId = opts.agencyId;
      const dd = await prisma.drawdown.create({
        data: {
          tripId: trip.id,
          creditLineId: creditLineIds[orgId],
          principalMinor: price,
          feeMinor: fee,
          feeBps,
          currency: ccy,
          tenorDays: opts.tenor,
          status: ddStatus,
          lenderLoanRef: loanRef,
          approvedAt: new Date(accepted + 2000),
          dueDate,
          repaidAt: repaidAt ? new Date(repaidAt) : null,
          countryCode: c.country,
          createdAt: new Date(accepted),
        },
      });
      add("FINANCE_REQUESTED", accepted, "Loan request sent to Demo Finance Partner");
      add("FINANCE_APPROVED", accepted + 2000, `Demo Finance Partner approved loan ${loanRef}`);
      txn(accepted + 2000, "Drawdown", dd.id, `Loan ${loanRef} approved: principal + finance fee owed by agency`, [
        [`LOAN_RECEIVABLE:${orgId}`, price + fee, 0],
        [`DRIVER_PAYABLE:${trip.id}`, 0, price],
        ["PARTNER_FEE_INCOME", 0, fee],
      ]);
      // After delivery the partner disburses the freight to Rihla; Rihla then pays the driver 100%.
      if (reached(7)) {
        const dsb = ref(r, "DFP-DSB");
        const at = podVerified + 60_000;
        const col = await prisma.collection.create({
          data: { loadId: load.id, tripId: trip.id, source: "FINANCE_PARTNER", purpose: "DISBURSEMENT", status: "RECEIVED", amountMinor: price, receivedMinor: price, currency: ccy, idempotencyKey: `trip:${trip.id}:disburse`, providerRef: dsb, receivedAt: new Date(at), countryCode: c.country, createdAt: new Date(podVerified) },
        });
        txn(at, "Collection", col.id, `Demo Finance Partner disbursed the freight to Rihla (${dsb})`, [
          ["RIHLA_FUNDS_HELD", price, 0],
          ["PARTNER_SETTLEMENT", 0, price],
        ]);
        add("DISBURSEMENT_REQUESTED", podVerified + 1000, "Rihla asked Demo Finance Partner to disburse the freight");
        add("FUNDS_RECEIVED", at, `Demo Finance Partner disbursed the freight to Rihla · ${dsb}`);
        await payDriver(dd.id);
      }
      if (repaidAt) {
        const rpy = ref(r, "DFP-RPY");
        await prisma.repayment.create({ data: { drawdownId: dd.id, amountMinor: price + fee, currency: ccy, reference: rpy, paidAt: new Date(repaidAt), countryCode: c.country } });
        txn(repaidAt, "Drawdown", dd.id, `Agency repaid finance partner (${rpy})`, [
          ["PARTNER_SETTLEMENT", price + fee, 0],
          [`LOAN_RECEIVABLE:${orgId}`, 0, price + fee],
        ]);
        add("LOAN_REPAID", repaidAt, `Agency repaid ${rpy}`);
      }
    }
    if (ledger.length) await prisma.ledgerEntry.createMany({ data: ledger });
    await prisma.tripEvent.createMany({ data: ev });
    count++;
    return { trip, load, geometry, dur };
  }

  for (let w = 0; w < perWeek.length; w++) {
    for (let i = 0; i < perWeek[w]; i++) {
      const ci = pickCorridor();
      const plan = corridorPlan[ci];
      const corridor = CORRIDORS[ci];
      const weekStart = now - (8 - w) * 7 * DAY;
      const createdAt = Math.min(weekStart + r() * 7 * DAY, now - 4 * DAY);
      const done = await createTrip({
        corridor,
        agencyId: pick(plan.agencies),
        driverId: pick(plan.drivers),
        createdAt,
        status: "CLOSED",
        payLater: r() < 0.78,
        tenor: pick([30, 30, 45, 60]),
      });
      closedTrips.push({ tripId: done.trip.id, driverId: done.trip.driverId!, orgId: done.load.agencyOrgId, at: createdAt + 2 * DAY });
    }
  }

  // ---------- reviews on most closed trips, both ways (mostly good, a few honest 3s)
  const AGENCY_SAYS = ["On time and careful with the cartons.", "Good communication on the way.", "Arrived a little late but goods were fine.", null, "Very professional, will book again."];
  const DRIVER_SAYS = ["Loading was quick, payment came on time.", "Clear instructions and documents ready.", "Had to wait 2 hours at pickup.", null, "Good agency to work with."];
  const reviewRows = closedTrips
    .filter(() => r() < 0.8)
    .flatMap((t) => {
      const ra = r() < 0.15 ? 3 : r() < 0.5 ? 4 : 5;
      const rd = r() < 0.15 ? 3 : r() < 0.5 ? 4 : 5;
      const at = new Date(t.at);
      const agencyUser = agencies.find((a) => a.id === t.orgId)!.userId;
      const driverUser = driverById[t.driverId].userId;
      return [
        { tripId: t.tripId, authorRole: "AGENCY" as const, authorUserId: agencyUser, driverId: t.driverId, orgId: t.orgId, rating: ra, comment: ra === 3 ? AGENCY_SAYS[2] : pick(AGENCY_SAYS), createdAt: at, updatedAt: at },
        ...(r() < 0.75 ? [{ tripId: t.tripId, authorRole: "DRIVER" as const, authorUserId: driverUser, driverId: t.driverId, orgId: t.orgId, rating: rd, comment: rd === 3 ? DRIVER_SAYS[2] : pick(DRIVER_SAYS), createdAt: at, updatedAt: at }] : []),
      ];
    });
  if (reviewRows.length) await prisma.review.createMany({ data: reviewRows });

  // ---------- live / recent trips (so the live map and queues have something to show)
  const mk = (key: string) => CORRIDORS.find((c) => c.key === key)!;
  const live1 = await createTrip({ corridor: mk("MUM-PUN"), agencyId: "org_demo_bluewater", driverId: "drv_demo_imran", createdAt: now - 6 * HOUR, status: "IN_TRANSIT", payLater: true, tenor: 30 });
  const live2 = await createTrip({ corridor: mk("DXB-AUH"), agencyId: "org_demo_desertrose", driverId: "drv_demo_rashid", createdAt: now - 4 * HOUR, status: "IN_TRANSIT", payLater: true, tenor: 45 });
  await createTrip({ corridor: mk("CHE-BLR"), agencyId: "org_demo_bluewater", driverId: "drv_demo_senthil", createdAt: now - 3 * HOUR, status: "ACCEPTED", payLater: true, tenor: 30 });
  const delivered = await createTrip({ corridor: mk("DEL-JAI"), agencyId: "org_demo_bluewater", driverId: "drv_demo_gurpreet", createdAt: now - 30 * HOUR, status: "DELIVERED", payLater: true, tenor: 45 });
  await createTrip({ corridor: mk("AMD-STV"), agencyId: DEMO_IDS.agencyOrg, driverId: "drv_demo_rakesh", createdAt: now - 2 * DAY, status: "CANCELLED", payLater: false, tenor: 30 });
  // An open load from another agency, so the driver's marketplace is not empty.
  await createTrip({ corridor: mk("DEL-JAI"), agencyId: "org_demo_bluewater", driverId: "drv_demo_arjun", createdAt: now - 1 * HOUR, status: "POSTED", payLater: true, tenor: 30 });

  // Fix the live trips' timestamps to "now" and give them GPS trails part-way along the route.
  for (const [live, fraction] of [[live1, 0.45], [live2, 0.6]] as const) {
    const pts = resample(live.geometry, 40);
    const upto = Math.floor(pts.length * fraction);
    const started = now - live.dur * 1000 * fraction;
    await prisma.trip.update({ where: { id: live.trip.id }, data: { startedAt: new Date(started), pickupVerifiedAt: new Date(started - 0.3 * HOUR), arrivedPickupAt: new Date(started - HOUR), acceptedAt: new Date(started - 3 * HOUR) } });
    await prisma.locationPing.createMany({
      data: pts.slice(0, upto).map((p, i) => ({
        tripId: live.trip.id,
        lat: p[0],
        lng: p[1],
        accuracy: 12,
        speed: 14,
        heading: i < pts.length - 1 ? bearing(p, pts[i + 1]) : null,
        recordedAt: new Date(started + ((now - started) * i) / Math.max(1, upto - 1)),
      })),
    });
  }
  // The delivered trip was delivered 2 h ago (inside the confirmation window) and has photos for review.
  await prisma.trip.update({ where: { id: delivered.trip.id }, data: { arrivedDropAt: new Date(now - 2.5 * HOUR), deliveredAt: new Date(now - 2 * HOUR) } });
  await prisma.drawdown.updateMany({ where: { tripId: delivered.trip.id }, data: { dueDate: new Date(now - 2 * HOUR + 45 * DAY) } });
  await prisma.tripEvent.updateMany({ where: { tripId: delivered.trip.id, toStatus: "DELIVERED" }, data: { createdAt: new Date(now - 2 * HOUR) } });
  await prisma.tripEvent.updateMany({ where: { tripId: delivered.trip.id, toStatus: "AT_DROP" }, data: { createdAt: new Date(now - 2.5 * HOUR) } });
  await putDoc(prisma, "TRIP", delivered.trip.id, "PICKUP_PHOTO", samplePng("LOADED TRUCK", [236, 226, 210]), "image/png", "IN", false);
  await putDoc(prisma, "TRIP", delivered.trip.id, "POD", samplePng("SIGNED DELIVERY NOTE", [226, 236, 226]), "image/png", "IN", false);

  await prisma.auditLog.create({ data: { action: "DEMO_SEEDED", entityType: "System", entityId: "seed", after: { trips: count } } });
  return { trips: count };
}
