/**
 * The 5-minute investor demo script (README §Demo script), end to end:
 * investor view → agency posts a Pay Later load → driver accepts → loan approved, credit drops →
 * pickup OTP + photo (nothing paid yet) → simulated GPS replay → delivery OTP + POD → agency confirms →
 * finance partner disburses to Rihla → Rihla pays the driver 100% → agency repays → admin verification, live map
 * and payments ledger. Then: Direct load + driver bidding, Tabby (mock checkout) and a vehicle change request.
 */
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import path from "path";
import fs from "fs";
import os from "os";

const PHOTO = path.join(os.tmpdir(), "rihla-e2e-photo.png");
// Minimal valid 1×1 PNG
fs.writeFileSync(PHOTO, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"));

const money = (s: string | null) => Number((s ?? "").replace(/[^\d.]/g, ""));

async function demoLogin(page: Page, who: "agency" | "driver" | "admin" | "lender" | "agency-uae" | "driver-uae") {
  await page.goto("/login");
  await page.getByTestId(`demo-login-${who}`).click();
  await page.waitForURL(new RegExp(`/${who.replace("-uae", "")}`));
}

test.describe.configure({ mode: "serial" });

test("investor demo script works end to end", async ({ browser, request }) => {
  // Fresh demo data
  const admin0 = await request.post("/api/auth/demo-login", { data: { userId: "usr_demo_admin" } });
  expect(admin0.ok()).toBeTruthy();
  const reset = await request.post("/api/admin/reset");
  expect(reset.ok(), await reset.text()).toBeTruthy();

  // 1. Investor dashboard (public in demo mode)
  const pub = await browser.newPage();
  await pub.goto("/investor");
  await expect(pub.getByText("Total trips")).toBeVisible();
  await expect(pub.getByText("Demo data")).toBeVisible();
  await expect(pub.getByTestId("investor-stats")).toContainText(/\d/);
  await pub.close();

  // 2. Agency posts a Mumbai → Pune load with Pay Later (30 days) and accepts the key facts with OTP
  const agencyCtx: BrowserContext = await browser.newContext();
  const agency = await agencyCtx.newPage();
  agency.on("dialog", (d) => d.accept());
  await demoLogin(agency, "agency");
  const availableBefore = money(await agency.getByTestId("credit-available").textContent());
  expect(availableBefore).toBeGreaterThan(28000);

  await agency.bringToFront();

  await agency.goto("/agency/post");
  await agency.getByTestId("lane-mumbai").click();
  await expect(agency.getByTestId("route-summary")).toContainText("km", { timeout: 30_000 });
  await agency.getByLabel("Goods type").fill("FMCG cartons (demo)");
  await agency.getByLabel("Weight (tonnes)").fill("9");
  await agency.getByLabel("Vehicle needed").selectOption("T10_OPEN");
  await agency.getByLabel(/Price offered/).fill("28000");
  await agency.getByTestId("method-paylater").click();
  await agency.getByRole("button", { name: "30 days" }).click();
  await agency.getByTestId("submit-load").click();
  await expect(agency.getByTestId("key-facts")).toBeVisible();
  await expect(agency.getByTestId("key-facts")).toContainText("Total repayable");
  await agency.getByTestId("send-key-facts-otp").click();
  await agency.locator("#kf-otp").fill("123456");
  await agency.getByTestId("submit-load").click();
  await agency.waitForURL(/\/agency\/loads\/[a-z0-9]+$/);
  const loadId = agency.url().split("/").pop()!;
  const pickupOtp = (await agency.getByTestId("pickup-otp").textContent())!.trim();
  expect(pickupOtp).toMatch(/^\d{4}$/);

  // 3. Driver (phone-sized, with GPS) accepts the load
  const driverCtx = await browser.newContext({ viewport: { width: 360, height: 780 }, geolocation: { latitude: 19.2967, longitude: 73.0631 }, permissions: ["geolocation"], isMobile: true, hasTouch: true });
  const driver = await driverCtx.newPage();
  await demoLogin(driver, "driver");
  await driver.bringToFront();
  await driver.goto("/driver/loads");
  const card = driver.locator(`[data-testid=load-card][data-load-id="${loadId}"]`);
  await expect(card).toBeVisible();
  await card.getByTestId("accept-load").click();
  await driver.waitForURL(/\/driver\/trips\//);
  const tripId = driver.url().split("/").pop()!;

  // 4. Agency sees the driver; the finance partner approves; available credit drops by the trip price
  await agency.bringToFront();
  await agency.reload();
  await expect(agency.getByTestId("assigned-driver")).toContainText("Arjun Rao");
  await expect(agency.getByTestId("payment-card")).toContainText("APPROVED", { timeout: 30_000 });
  await agency.bringToFront();
  await agency.goto("/agency");
  await expect.poll(async () => money(await agency.getByTestId("credit-available").textContent())).toBe(availableBefore - 28000);

  // 5. Driver: arrived at pickup → pickup OTP → photo. Nothing is paid at pickup.
  await driver.bringToFront();
  await driver.getByTestId("arrived-pickup").click();
  await driver.locator("#pickup-otp").fill(pickupOtp);
  await driver.getByTestId("verify-pickup").click();
  await expect(driver.getByText("Pickup code verified")).toBeVisible();
  await driver.getByTestId("pickup-photo-input").setInputFiles(PHOTO);
  await driver.getByTestId("pickup-photo-upload").click();
  await expect(driver.getByText(/1 uploaded/)).toBeVisible();
  await driver.waitForTimeout(6_000); // longer than the simulated payout delay: a payout here would have completed
  await expect(driver.getByTestId("driver-payments")).toHaveCount(0);
  await driver.bringToFront();
  await driver.goto("/driver/earnings");
  const earning = driver.locator(`[data-trip-id="${tripId}"]`).getByTestId("earning-payment");
  await expect(earning).toContainText("Pending");
  await expect(earning).toContainText("₹28,000");
  await expect(earning).not.toContainText(/RIH-UTR/);
  await driver.bringToFront();
  await driver.goto(`/driver/trips/${tripId}`);

  // 6. Start trip + Simulate trip → agency map shows the truck moving with an updating ETA
  await driver.bringToFront();
  await driver.getByTestId("start-trip").click();
  await expect(driver.getByTestId("sharing-indicator")).toBeVisible();
  await driver.getByTestId("simulate-trip").click();
  await agency.bringToFront();
  await agency.goto(`/agency/loads/${loadId}`);
  await expect(agency.getByText("Simulated GPS")).toBeVisible({ timeout: 30_000 });
  const eta1 = await agency.getByTestId("track-eta").textContent();
  await expect.poll(async () => agency.getByTestId("track-eta").textContent(), { timeout: 30_000 }).not.toBe(eta1);
  const deliveryOtp = (await agency.getByTestId("delivery-otp").textContent())!.trim();

  // 7. Driver: arrived at drop → POD photo → delivery OTP; agency confirms; the partner disburses the freight to
  //    Rihla and Rihla pays the driver 100%
  await driver.bringToFront();
  await driver.getByTestId("arrived-drop").click();
  await driver.getByTestId("pod-photo-input").setInputFiles(PHOTO);
  await driver.getByTestId("pod-photo-upload").click();
  await expect(driver.getByText(/1 uploaded/)).toBeVisible();
  await driver.locator("#delivery-otp").fill(deliveryOtp);
  await driver.getByTestId("complete-delivery").click();
  await expect(driver.getByText(/waiting for the agency to confirm/)).toBeVisible();

  await agency.bringToFront();

  await agency.reload();
  await agency.getByTestId("confirm-delivery").click();
  await expect(agency.getByTestId("payment-card")).toContainText(/Driver payment \(100%\) · ₹28,000[\s\S]*Paid/, { timeout: 30_000 });
  await driver.bringToFront();
  await driver.goto("/driver/earnings");
  await expect(driver.locator(`[data-trip-id="${tripId}"]`).getByTestId("earning-payment")).toContainText(/₹28,000[\s\S]*Paid by Rihla[\s\S]*RIH-UTR-\d{6}/, { timeout: 30_000 });

  // 8. Agency repays (simulated) → Repaid, credit restored
  await agency.bringToFront();
  await agency.goto("/agency/pay-later");
  const row = agency.locator(`[data-testid=loan-row][data-trip="${loadId}"]`);
  await expect(row).toContainText("₹420"); // 1.5% fee on ₹28,000
  await row.getByTestId("repay-now").click();
  await expect(row).toContainText("Repaid");
  await agency.bringToFront();
  await agency.goto("/agency");
  await expect.poll(async () => money(await agency.getByTestId("credit-available").textContent())).toBe(availableBefore);

  // 9. Admin: verification queue with document preview, live map, payments ledger
  const adminCtx = await browser.newContext();
  const admin = await adminCtx.newPage();
  await demoLogin(admin, "admin");
  const pendingDriver = admin.getByTestId("verify-driver").filter({ hasText: "Vikram Joshi" });
  await expect(pendingDriver).toBeVisible();
  await pendingDriver.getByTestId("doc-thumb").first().click();
  await expect(admin.getByTestId("doc-viewer")).toBeVisible();
  await admin.getByTestId("doc-rotate").click();
  await admin.keyboard.press("Escape");
  await pendingDriver.getByTestId("approve-driver").click();
  await expect(admin.getByTestId("verify-driver").filter({ hasText: "Vikram Joshi" })).toHaveCount(0);
  await admin.goto("/admin/map");
  await expect(admin.getByTestId("fleet-truck").first()).toBeVisible();
  await admin.goto(`/admin/trips/${tripId}`);
  await expect(admin.getByText("Ledger entries")).toBeVisible();
  await expect(admin.locator("main")).toContainText("PARTNER_SETTLEMENT");
  await expect(admin.locator("main")).toContainText("RIHLA_FUNDS_HELD");
  await expect(admin.locator("main")).toContainText(/DFP-DSB-\d{6}/);
  await admin.goto("/admin/payments");
  await expect(admin.locator("main")).toContainText(/DFP-RPY-\d{6}/);
  await expect(admin.getByTestId("collections-table")).toContainText("Received by Rihla");

  await Promise.all([agencyCtx.close(), driverCtx.close(), adminCtx.close()]);
});

const LOAD = (vehicleType: string, price: number, paymentMethod: string, extra: Record<string, unknown> = {}) => ({
  pickup: { address: "Bhiwandi Logistics Park, Mumbai, Maharashtra", lat: 19.2967, lng: 73.0631 },
  drop: { address: "Chakan Industrial Area, Pune, Maharashtra", lat: 18.7603, lng: 73.8636 },
  pickupWindowStart: new Date(Date.now() + 86_400_000).toISOString(),
  pickupWindowEnd: new Date(Date.now() + 90_000_000).toISOString(),
  goodsType: "E2E cartons",
  weightTonnes: 6,
  vehicleType,
  price,
  paymentMethod,
  ...extra,
});

test("Direct load: agency pays Rihla, driver bids lower, agency awards, difference refunded", async ({ browser }) => {
  const agencyCtx = await browser.newContext();
  const agency = await agencyCtx.newPage();
  await demoLogin(agency, "agency");
  const posted = await agency.request.post("/api/loads", { data: LOAD("T10_OPEN", 20000, "DIRECT") });
  expect(posted.ok(), await posted.text()).toBeTruthy();
  const { loadId } = (await posted.json()) as { loadId: string };
  await agency.goto(`/agency/loads/${loadId}`);
  await expect(agency.getByTestId("collections")).toContainText(/Agency payment · ₹20,000[\s\S]*Received by Rihla/);

  const driverCtx = await browser.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true });
  const driver = await driverCtx.newPage();
  await demoLogin(driver, "driver");
  await driver.goto("/driver/loads");
  const card = driver.locator(`[data-testid=load-card][data-load-id="${loadId}"]`);
  await card.getByTestId("place-bid").click();
  await card.getByTestId("bid-amount-input").fill("18000");
  await card.getByTestId("submit-bid").click();
  await expect(card.getByTestId("my-bid")).toContainText("₹18,000");

  await agency.reload();
  const bid = agency.getByTestId("bid-row").filter({ hasText: "Arjun Rao" });
  await expect(bid).toContainText("₹18,000");
  await expect(bid).toContainText("−₹2,000");
  await bid.getByTestId("award-bid").click();
  await expect(agency.getByTestId("assigned-driver")).toContainText("Arjun Rao", { timeout: 15_000 });
  await expect(agency.getByTestId("trip-price")).toHaveText("₹18,000");
  await expect(agency.getByTestId("collections")).toContainText("₹2,000 refunded");

  // Cancel before pickup: the rest is refunded too, and the driver is free again for the next tests.
  await agency.getByRole("button", { name: "Cancel load" }).click();
  await agency.getByLabel("reason").fill("E2E clean-up");
  await agency.getByRole("button", { name: "Cancel load" }).last().click();
  await expect(agency.getByTestId("collections")).toContainText("Refunded", { timeout: 15_000 });
  await Promise.all([agencyCtx.close(), driverCtx.close()]);
});

test("Tabby (mock checkout): decline, retry, approve, then capture when the driver accepts", async ({ browser }) => {
  const ctx = await browser.newContext();
  const agency = await ctx.newPage();
  await demoLogin(agency, "agency-uae");
  await agency.goto("/agency/post");
  await agency.getByTestId("lane-dubai").click();
  await expect(agency.getByTestId("route-summary")).toContainText("km", { timeout: 30_000 });
  await agency.getByLabel("Goods type").fill("Retail stock (e2e)");
  await agency.getByLabel("Weight (tonnes)").fill("12");
  await agency.getByLabel("Vehicle needed").selectOption("FT40_CONTAINER_TRAILER");
  await agency.getByLabel(/Price offered/).fill("1500");
  await agency.getByTestId("method-tabby").click();
  await agency.getByLabel(/Your email/).fill("otp.success@tabby.ai");
  await agency.getByTestId("submit-load").click();

  await agency.waitForURL(/\/mock-bnpl\//);
  await expect(agency.getByText("Mock BNPL checkout — test only, not Tabby")).toBeVisible();
  await expect(agency.getByTestId("mock-amount")).toContainText("1,500");
  await agency.getByTestId("mock-reject").click();
  await agency.waitForURL(/\/agency\/loads\/[a-z0-9]+\?tabby=failure/);
  const loadId = new URL(agency.url()).pathname.split("/").pop()!;
  await expect(agency.getByTestId("awaiting-tabby")).toBeVisible();

  await agency.getByTestId("tabby-retry").click();
  await agency.waitForURL(/\/mock-bnpl\//);
  await agency.getByTestId("mock-approve").click();
  await agency.waitForURL(/tabby=authorized/);
  await expect(agency.getByText("Tabby approved the payment")).toBeVisible();
  await expect(agency.getByTestId("collections")).toContainText("Authorized");

  const driverCtx = await browser.newContext();
  const driver = await driverCtx.newPage();
  await demoLogin(driver, "driver-uae");
  const accepted = await driver.request.post(`/api/loads/${loadId}/accept`);
  expect(accepted.ok(), await accepted.text()).toBeTruthy();
  await agency.reload();
  await expect(agency.getByTestId("collections")).toContainText(/Tabby[\s\S]*Received by Rihla/, { timeout: 15_000 });
  await Promise.all([ctx.close(), driverCtx.close()]);
});

test("driver vehicle change needs a new RC document and admin approval", async ({ browser }) => {
  const driverCtx = await browser.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true });
  const driver = await driverCtx.newPage();
  await demoLogin(driver, "driver");
  await driver.goto("/driver/profile");
  await expect(driver.getByTestId("vehicle-card")).toContainText("10 ton");
  await driver.getByRole("button", { name: "Request a vehicle change" }).click();
  await driver.getByLabel("New vehicle type").selectOption("T10_COVERED");
  await driver.getByLabel("New vehicle number").fill("MH12 ZZ 9999");
  await driver.getByTestId("vehicle-change-rc-input").setInputFiles(PHOTO);
  await driver.getByRole("button", { name: "Send to Rihla" }).click();
  await expect(driver.getByTestId("vehicle-change-status")).toContainText("Waiting for Rihla");

  const adminCtx = await browser.newContext();
  const admin = await adminCtx.newPage();
  await demoLogin(admin, "admin");
  const req = admin.getByTestId("vehicle-change-request").filter({ hasText: "Arjun Rao" });
  await expect(req).toContainText("MH12ZZ9999");
  await req.getByTestId("approve-vehicle-change").click();
  await expect(admin.getByTestId("vehicle-change-request").filter({ hasText: "Arjun Rao" })).toHaveCount(0);

  await driver.reload();
  await expect(driver.getByTestId("vehicle-card")).toContainText("MH12ZZ9999");
  await expect(driver.getByTestId("vehicle-change-status")).toContainText("Approved");
  await Promise.all([driverCtx.close(), adminCtx.close()]);
});

test("server enforces authorization", async ({ request, playwright }) => {
  // Driver cannot hit agency/admin endpoints
  await request.post("/api/auth/demo-login", { data: { userId: "usr_demo_driver" } });
  expect((await request.post("/api/admin/reset")).status()).toBe(403);
  expect((await request.post("/api/loads", { data: {} })).status()).toBe(403);
  expect((await request.post("/api/credit/repay", { data: { drawdownId: "x" } })).status()).toBe(403);
  // Agency cannot read another agency's trip tracking
  const other = await playwright.request.newContext({ baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000" });
  await other.post("/api/auth/demo-login", { data: { userId: "usr_demo_admin" } });
  const trips = await (await other.get("/api/admin/fleet")).json();
  const foreign = (trips.trucks as { tripId: string; agency: string }[]).find((t) => !t.agency.startsWith("Saffron"));
  expect(foreign).toBeTruthy();
  await request.post("/api/auth/demo-login", { data: { userId: "usr_demo_agency" } });
  expect((await request.get(`/api/trips/${foreign!.tripId}/track`)).status()).toBe(403);
  // Anonymous users get 401
  const anon = await playwright.request.newContext({ baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000" });
  expect((await anon.get(`/api/trips/${foreign!.tripId}/track`)).status()).toBe(401);
  // Logout redirects with a relative Location, so it never points at the internal localhost behind the proxy
  const out = await anon.get("/api/auth/logout", { maxRedirects: 0 });
  expect(out.status()).toBe(303);
  expect(out.headers()["location"]).toBe("/login");
  await other.dispose();
  await anon.dispose();
});
