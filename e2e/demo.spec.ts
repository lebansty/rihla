/**
 * The 5-minute investor demo script (README §Demo script), end to end:
 * investor view → agency posts a Pay Later load → driver accepts → loan approved, credit drops →
 * pickup OTP + photo (nothing paid yet) → simulated GPS replay → delivery OTP + POD → agency confirms →
 * driver paid 100% → agency repays → admin verification, live map and payments ledger.
 */
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import path from "path";
import fs from "fs";
import os from "os";

const PHOTO = path.join(os.tmpdir(), "rihla-e2e-photo.png");
// Minimal valid 1×1 PNG
fs.writeFileSync(PHOTO, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"));

const money = (s: string | null) => Number((s ?? "").replace(/[^\d.]/g, ""));

async function demoLogin(page: Page, who: "agency" | "driver" | "admin" | "lender") {
  await page.goto("/login");
  await page.getByTestId(`demo-login-${who}`).click();
  await page.waitForURL(new RegExp(`/${who}`));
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
  await agency.getByLabel("Truck type").selectOption("FT32_MULTI_AXLE");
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
  await expect(earning).not.toContainText(/DFP-UTR/);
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

  // 7. Driver: arrived at drop → POD photo → delivery OTP; agency confirms; driver paid 100%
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
  await expect(driver.locator(`[data-trip-id="${tripId}"]`).getByTestId("earning-payment")).toContainText(/₹28,000[\s\S]*DFP-UTR-\d{6}/, { timeout: 30_000 });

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
  await admin.goto("/admin/payments");
  await expect(admin.locator("main")).toContainText(/DFP-RPY-\d{6}/);

  await Promise.all([agencyCtx.close(), driverCtx.close(), adminCtx.close()]);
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
