# How to test the full Rihla flow

A step-by-step checklist for checking that the whole app works: an agency posts a load, a driver carries it,
the driver gets paid, and the agency repays. Each step says **what to do** and **what you should see**.
If what you see is different, that step is broken. Note the step number and send a screenshot.

Everything money-related is **simulated**. No real money moves, and every money screen says
"Simulated — no real money".

---

## 1. Before you start

| What | Value |
|---|---|
| Live site | https://demo.rihlatrans.tech (the browser first asks for the site username and password) |
| Local site | http://localhost:3000 after `npm run dev` (no site password) |
| Login code (OTP) | Always **123456** in demo mode |
| Time needed | About 10 minutes |

**Use separate browser sessions for each role.** You'll be the agency and the driver at the same time, and
one browser window can only be logged in as one person at a time. Use for example:
- Chrome normal window = **Agency**
- Chrome incognito window (or your phone) = **Driver**
- A third browser (Edge or Firefox) = **Admin** / **Lender**

The driver screens are designed for a phone. Open the driver on your mobile, or shrink the window to phone
width.

### Demo accounts
On the login page each of these has a one-tap **demo login** button, so you don't need to type a phone number.

| Role | Name | Phone |
|---|---|---|
| Agency (books trucks) | Saffron Lane Traders | +91 90000 00001 |
| Driver (carries loads) | Arjun Rao | +91 90000 00002 |
| Admin (Rihla operations) | Rihla Ops | +91 90000 00099 |
| Lender (finance partner) | Demo Finance Partner desk | +91 90000 00098 |
| Agency (UAE) — for Tabby | Desert Rose Trading | +971 50 000 0001 |
| Driver (UAE) — 40 ft container trailer | Faisal Khan | +971 50 000 0002 |

### Start from clean data (recommended)
Log in as **Admin** → press **Reset demo** → confirm. All loads, trips, bids and payments are deleted (for
everyone) and the demo accounts are re-created. **Accounts people signed up for themselves are kept**, with their
documents, approval and vehicle; only their old trips are gone. The standard demo set is reloaded: 41 trips, 3 approved agencies and 1 waiting, 7 approved drivers and 1 waiting. Do this before every
investor demo.

---

## 2. The main flow (the investor demo)

### Step 1: Investor dashboard
- **Do:** open `/investor` (or **Admin → Investor view**).
- **See:** headline numbers (total trips, money financed, and so on) and charts, labelled "Demo data".

### Step 2: Agency posts a load with Pay Later
- **Do:** log in as **Agency**. On the dashboard, note the **available credit** amount.
- **Do:** go to **Post a load**:
  1. Tap the quick lane **Mumbai → Pune**.
     - **See:** a map with the route and a distance in km.
  2. Fill in:
     - Goods type: `FMCG cartons`
     - Weight: `9`
     - Vehicle needed: **10 ton · Open body** (group "10 Ton")
     - Price offered: `28000`
  3. Under **Payment**, choose **Rihla Pay Later**, then **30 days**.
  4. Press the post button.
     - **See:** a **Key facts** card showing the fee and the "Total repayable".
  5. Send the code, enter **123456**, and post.
- **See:** the load page opens and shows a 4-digit **pickup code**. Remember it.

### Step 3: Driver accepts the load
- **Do:** in the second window, log in as **Driver** → **Loads**.
- **See:** the Mumbai → Pune load you just posted, with "Paid 100% by Rihla after delivery · no commission".
- **Do:** press **Accept ₹28,000**. (The driver could also press **Place bid** — see section 3.)
- **See:** the trip screen opens.

### Step 4: Agency sees the driver; the loan is approved
- **Do:** back in the agency window, refresh the load page.
- **See:**
  - The assigned driver is **Arjun Rao**.
  - Within a few seconds the payment card shows the loan as **APPROVED**. The Demo Finance Partner approves
    automatically after about 2 seconds.
  - The **available credit** on the agency dashboard is now **₹28,000 lower** than before.

### Step 5: Pickup (nothing is paid yet)
- **Do:** in the driver window:
  1. Press **Arrived at pickup**.
  2. Enter the 4-digit **pickup code** from the agency's load page.
     - **See:** "Pickup code verified".
  3. Upload at least one photo of the loaded truck or invoice. Any image works.
- **See:** **no payment yet**. On **Earnings**, this trip shows **₹28,000 · Pending**. The driver is only paid
  after delivery.

### Step 6: The truck moves on the map
- **Do:** in the driver window, press **Start trip**, then **Simulate trip (demo)**.
- **See:**
  - In the agency window's load page, a live map with the truck moving along the route and a label
    "Simulated GPS".
  - The **ETA** keeps updating.
  - The full drive replays in about 60 seconds.

### Step 7: Delivery, then the driver is paid 100%
- **Do:** in the driver window:
  1. Press **Arrived at drop**.
  2. Upload a **photo of the signed delivery note** (any image).
  3. Enter the 4-digit **delivery code**. The agency's load page shows it.
  4. Press **Complete delivery**.
- **See:** the driver's screen says it is waiting for the agency to confirm.
- **Do:** in the agency window, refresh and press **Confirm delivery**.
- **See:** within a few seconds:
  - The payment card lists **Finance partner disbursement · ₹28,000 · Received by Rihla** (reference
    `DFP-DSB-…`): the agency's credit money arrived at Rihla.
  - Then **Driver payment (100%) · ₹28,000 · Paid**, under "Paid to driver by Rihla". No commission is taken.
  - On the driver's **Earnings**, the trip shows ₹28,000, "Paid by Rihla", with a reference like **RIH-UTR-123456**.

### Step 8: Agency repays the loan
- **Do:** in the agency window, open **Pay Later**.
- **See:** this loan, with a fee of **₹420** (1.5% of ₹28,000 for 30 days).
- **Do:** press **Repay** and confirm.
- **See:** the loan shows **Repaid**, and the dashboard's **available credit** is back to the starting amount.

### Step 9: Admin checks
- **Do:** log in as **Admin**.
  1. **Verification:** the waiting driver **Vikram Joshi** is listed.
     - Click a document thumbnail. **See:** the document viewer, with zoom and rotate.
     - Press **Approve**. **See:** he leaves the list.
  2. **Live map:** trucks are shown on the map.
  3. **Trips** → open the trip you just ran.
     - **See:** the full timeline and the **Ledger entries** (the money bookkeeping) for the trip.
  4. **Payments:** "Money received by Rihla" lists the partner disbursement (`DFP-DSB-…`); the driver payout
     (`RIH-UTR-…`) and the repayment (`DFP-RPY-…`) are listed below it.

If all 9 steps match, the core flow works. ✅

---

## 3. Extra checks (beyond the main demo)

| Area | What to do | What you should see |
|---|---|---|
| Lender desk | Log in as **Lender** | Incoming loan requests, the loan book, and **Disbursement requests from Rihla**, including the trip you just ran (Received by Rihla) |
| Dispute instead of confirm | Repeat steps 2–7, but in step 7 the agency presses **Raise a dispute** and gives a reason | Trip shows "Dispute raised"; no payment to the driver; Admin can resolve it on the trip page, and the driver is paid then |
| Auto-confirm | Complete a delivery and don't confirm it | Driver is paid automatically after 24 hours |
| New agency sign-up | Log out → **Register** → Agency. Fill in the form with a new phone number, upload any two files, code 123456 | Account is created as "pending". It can look around but can't post loads. Approve it as Admin, and it can |
| New driver sign-up | Same, with **Register → Driver** | Pending until Admin approves; can't accept loads before that |
| Credit limits | **Admin → Credit limits**: change an agency's limit or allowed tenors | Agency dashboard shows the new limit; Pay Later can't be booked above it |
| Arabic | Switch the language toggle to **AR** | Menus switch to Arabic and the layout flips right-to-left |
| Log out | Press **Log out** | You return to the login page on the same site (never `localhost`) |
| Security | As Driver, open an agency URL such as `/agency/post` | You are sent back to the driver area; you can't see other people's pages |
| Phone view | Open the driver on a phone | Big buttons, nothing cut off, GPS permission prompt works |

---

## 4. New features: vehicles, money through Rihla, bidding, Tabby

### 4a. "Pay Rihla now" + driver bidding (India)
1. Log in as **Agency** → **Post a load**: Mumbai → Pune, vehicle **10 ton · Open body**, price `20000`, and under
   Payment choose **Pay Rihla now**. Post.
   - **See:** the load page's payment card: **Agency payment · ₹20,000 · Received by Rihla** (`RIH-COL-…`).
2. Log in as **Driver** (second window) → **Loads** → on that load press **Place bid**, enter `18000`, add a note,
   **Send bid**.
   - **See:** "Your bid: ₹18,000 · Open" on the card, and **My bids** on the driver's Home.
3. Agency: refresh the load page → **Bids** card shows Arjun Rao, **₹18,000**, "−₹2,000 vs your price". Press **Award**.
   - **See:** driver assigned, **Agreed price (bid) ₹18,000**, and "₹2,000 refunded" on the agency payment.
4. Run the trip as in steps 5–7. After the agency confirms delivery the driver is paid **₹18,000** by Rihla.
- Other checks:
  - A bid **above** the price on a "Pay Rihla now" load → Award asks to **pay the difference** first.
  - On a **Pay Later** load → Award asks to accept **new key facts with the OTP** (123456).
  - **Accept** instead of awarding → every other bid shows **Not chosen**.
  - **Cancel load** before pickup → the agency's payment shows **Refunded**.

### 4b. Tabby (mock checkout, UAE)
Tabby works only for **AED/SAR** loads. Without Tabby keys the app uses a built-in **mock checkout**.
1. Log in as **Agency (UAE)** → **Post a load** → lane **Dubai → Abu Dhabi**, vehicle **40 ft · Container trailer**,
   price `1500`. Under Payment choose **Pay with Tabby**, email `otp.success@tabby.ai`, then **Continue to Tabby**.
2. **See:** the page "Mock BNPL checkout — test only, not Tabby" with 4 instalments.
   - Press **Reject** → back on the load page: "Tabby did not approve this payment", status **Awaiting payment**
     (drivers can't see it). Press **Try Tabby again**.
   - Press **Approve payment** → "Tabby approved the payment. Your load is live for drivers." Payment shows
     **Tabby · Authorized**.
3. Log in as **Driver (UAE)** (Faisal) → **Loads** → **Accept**.
   - **See (agency):** the Tabby payment becomes **Received by Rihla** (captured). After delivery Rihla pays the driver.
- With real Tabby test keys (later): set `TABBY_MODE=sandbox`, `TABBY_SECRET_KEY` (`sk_test_…`),
  `TABBY_MERCHANT_CODE`, `TABBY_WEBHOOK_SECRET`; register the webhook with
  `npx tsx scripts/tabby-register-webhook.ts https://<site>/api/payments/tabby/webhook`. Tabby's test login:
  email `otp.success@tabby.ai`, phone `+971500000001`, OTP `8888`.

### 4c. Vehicle type + change request
1. **Register → Driver**: the form needs a **Vehicle type** (grouped list: 1/3/5/7/10 Ton, 20 ft, 40 ft,
   Forklift, Crane) and a **Vehicle number**.
2. Log in as **Driver** → **Profile**: the vehicle is read-only. Press **Request a vehicle change**, pick a new type,
   enter a number, upload a new RC document, **Send to Rihla**.
   - **See:** "Change request … Waiting for Rihla"; the button is disabled until it is reviewed.
3. Log in as **Admin** → **Verification** → **Vehicle change requests**: see Now → Wants and the RC document.
   **Approve** (or **Reject** with a reason).
4. Driver profile now shows the new vehicle (or the rejection reason). Loads for the new vehicle type appear.

---

## 5. Automatic check (for developers)

The whole main flow (steps 1–9) plus the security checks is also a Playwright test that clicks through the
app by itself:

```bash
npm run e2e                                            # against your local dev server
E2E_BASE_URL='https://<site-user>:<site-password>@demo.rihlatrans.tech' npm run e2e   # against the live site
```

⚠️ The test presses **Reset demo** first, so running it **wipes the live data**. Don't run it against the
live site just before a demo unless you're happy with fresh data. GitHub runs the same test on every push to
`main`, before anything is deployed.

Quick health check of the live site (no password needed):
https://demo.rihlatrans.tech/api/health → `{"ok":true,"version":"<commit>"}`

---

## 6. If something goes wrong

| Problem | Likely cause / fix |
|---|---|
| Browser keeps asking for a username and password | That's the site password (Caddy), not the app login. Enter the investor credentials |
| Code 123456 doesn't work | Demo mode is off on that server (`DEMO_MODE` in `.env`) |
| Loan stays "Requested" and isn't approved | The background worker isn't running. Check the app logs: `docker compose logs app --tail 50` on the server |
| Payout stays "Pending" after confirming | Same as above. The worker sends payouts after about 3 seconds |
| Map or route doesn't load | The public map/route service is slow or rate-limited. Wait a few seconds and retry; the app falls back to a straight-line estimate |
| Driver doesn't see the load | The driver's vehicle type must match the load's vehicle exactly, the driver must be approved and available, and the country must match (UAE loads → UAE drivers) |
| Tabby load stays "Awaiting payment" | The checkout was declined or abandoned. Press **Try Tabby again** on the load page, or cancel the load |
| Data looks messy after many tests | **Admin → Reset demo** |
| Page shows an error | Note the step and time, take a screenshot, and check `docker compose logs app --tail 100` |
