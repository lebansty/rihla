# Rihla mobile app (Flutter): handoff and build guide

Status on 2026-12-22: **the app is built.** It covers every driver and agency screen, Arabic RTL and dark mode, and
runs against the existing backend (token login, JSON read APIs, email OTP). How to run and build it is in
[`mobile/README.md`](../mobile/README.md). Nothing in this round is committed or pushed. Pushing to `main` deploys the
website, so wait for the user to say so.

## Decisions made by the user
- **Flutter**, code in **`mobile/`** in this repo. **Driver and agency screens together.**
- **No demo features in the app:** no one-tap demo-account login and no "123456" hint. People log in with their own
  phone number.
- **OTP by email:** sign-up has an **optional email** field. If an account has an email (and SMTP is set up), its
  login and registration codes go to that email; otherwise the old behaviour applies (demo code / SMS log).
  Provider: **Gmail SMTP** (the user adds `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, `SMTP_USER`, `SMTP_PASS` = an
  App password, and optionally `MAIL_FROM` to `.env` themselves; never ask for or print the values).
  Real SMS (Twilio / Firebase) was postponed because it needs payment.
- **No site password (since 2026-12-22):** the live site is public. The old "Site access" screen and basic-auth header
  were removed; the app's session still goes in **`X-Rihla-Token`**.

## Design
- Claude Design artifact **"Rihla mobile app"**, slug `e35187f0-cca9-4c74-a084-0745034f5153`.
  - Read it with the claude-artifacts `list_files` / `read_file` tools; the screens are `project/*.dc.html`
    (390 px wide, inline styles).
  - Pages: light, dark, Arabic RTL, design system.
- **Boards**
  - Shared: Main (splash), Welcome (language + role), Login, AgencyLogin, Otp, AgencyOtp, Notifications /
    AgencyNotifications.
  - Driver: DriverSignup, VehiclePicker, DriverDocs, DriverPending, DriverHome, LoadBoard (plus Loading / Empty /
    Error states), PlaceBid, TripPickup, ActiveTrip, ProofOfDelivery, Earnings, DriverProfile, VehicleChange.
  - Agency: AgencySignup, AgencyPending, AgencyHome, PostRoute, PostTime, PostGoods, PostPrice, PostPayment,
    PostPaymentIndia, PostReview, PayLaterOtp, LoadPosted, MyLoads / MyLoadsProgress / MyLoadsDone, LoadTracking,
    LoadBids, PayLater, Repay, RepayDone.
  - Every light board has a `Dark*` twin. `Ar*` boards exist for Login, Otp, LoadBoard and ActiveTrip.
- **Tokens**
  - Teal `#0FA3A3`, pressed `#0C8A8A`, tint `#E6F6F6`
  - Navy `#0B1F3A` (top bars and headings), text `#475569`, muted `#94A3B8`
  - Amber `#F5A524` (highlights only), background `#F7F9FC`, card `#FFFFFF`, border `#E2E8F0`
  - Status colours: success `#16A34A`, warning `#D97706`, danger `#DC2626`, info `#2563EB`
  - Dark: background `#0B1F3A`, card `#12294A`, teal `#2CC4C4`, amber `#FFB940`
  - Card radius 16 (inner 10–14), card shadow `0 1px 2px rgba(11,31,58,.05), 0 6px 18px rgba(11,31,58,.06)`
  - Buttons at least 48 px, pill chips with a radius of 24
- **Fonts:** Plus Jakarta Sans (headings, numbers), Inter (body), IBM Plex Sans Arabic (Arabic). Prices use
  tabular figures.
- **Top bar:** navy, with a white H1 (22 px) and a grey subtitle. There is a bottom tab bar.
  - Driver tabs: Home / Loads / Earnings / Profile.
  - Agency tabs: Home / My loads / Pay Later (+ Post a load).
- **Every money screen** shows the pill "Simulated — no real money".
- **Button feedback**
  - Every action keeps its spinner for at least 600 ms, then shows a green toast with a specific message.
    Errors show a red toast. This mirrors the website.
  - Example messages: "Load accepted · head to pickup", "Bid placed · the agency will see it", "Pickup verified · add a
    photo next", "Delivered · Rihla pays you after confirmation", "Load posted · drivers can see it now", "Bid awarded ·
    the driver has been told", "Delivery confirmed · Rihla will pay the driver", "Repaid · thank you".

## Flutter project (`mobile/`)
- Created with `flutter create --org tech.rihlatrans --project-name rihla --platforms android,ios --empty mobile`.
- Packages added: http, flutter_secure_storage, flutter_map, latlong2, geolocator, image_picker, google_fonts, intl,
  url_launcher, shared_preferences, flutter_localizations.
- The machine has Flutter 3.47.7, Dart 3.13.5 and Android SDK 36; `flutter doctor` is clean.
- **Suggested layout**
  - `lib/core/`
    - `config.dart`: `API_BASE` via `--dart-define`; default `http://10.0.2.2:3000` (emulator) or the PC's Wi-Fi IP
      for a phone
    - `api.dart`: headers `X-Rihla-Client: mobile`, `X-Rihla-Token`, optional Basic auth; turns `{error}` into
      exceptions; a 401 logs the user out
    - `session.dart`, `theme.dart` (light and dark), `money.dart`, `l10n.dart` (en/ar)
  - `lib/ui/`: shared widgets
  - `lib/features/{auth,driver,agency,trip,notifications}/`
- **GPS:** while a trip is ACCEPTED, AT_PICKUP or IN_TRANSIT, POST pings every 15 s (foreground only).
- **Tracking:** poll `GET /api/trips/{id}/track?since=` every 5 s.
- **Tabby:** no longer offered (Dec 2026). Post-a-load shows Rihla Pay Later (default) and Pay Rihla now only.
- **Android setup**
  - Manifest permissions: INTERNET, ACCESS_FINE_LOCATION, CAMERA.
  - Add `usesCleartextTraffic="true"` for the local http dev server.
- **iOS:** add Info.plist usage strings for camera and location.

## API the app uses
Base: `API_BASE`. Errors come back as `{ error, code }` with a 4xx/5xx status, and `error` is a plain sentence to
show the user. Money is in minor units (`…Minor`) with `currency`; dates are ISO strings.

### Auth
Send `X-Rihla-Client: mobile` on every request.
- `POST /api/auth/otp {phone, purpose: "LOGIN"|"REGISTER", email?}`
  - Returns `{sent, demo, sentTo}`. `sentTo` is the masked email, or `null` when the code was not emailed.
  - REGISTER requires that the phone is not already registered; LOGIN requires that it is.
- `POST /api/auth/login {phone, otp}` returns `{redirect, token, role}`. Store `token` and send it as
  `X-Rihla-Token`. It lasts 7 days.
- `POST /api/register/driver` (multipart) returns `{redirect, token, role}`, status 201.
  - Fields: name, companyName?, vehicleType, vehicleNumber, licenceNumber, phone, email?, otp, plus files `rcDoc`
    and `licenceDoc`.
- `POST /api/register/agency` (multipart) returns `{redirect, token, role}`.
  - Fields: companyName, vatNumber, companyRegNumber, phone, companyPhone, contactName?, email?, otp, plus files
    `vatCert` and `regCert`.
  - Optional `clearingAgents`: a JSON string `[{name?, phone}]` (phone with country code, landlines allowed, max 10,
    no duplicates).
- Phones are in E.164 format (`+9198…`, `+9715…`, `+9665…`). The OTP is 6 digits. Files are JPG, PNG or PDF.
- Log out by deleting the token on the phone.

### Read endpoints
All are GET and built for the app; the logic is in `src/modules/mobile/views.ts`. A driver never receives
`pickupOtp` or `deliveryOtp`.

| Endpoint | Returns |
|---|---|
| `/api/me` | `{user{id,role,name,phone,language,countryCode,verificationStatus}, driver?, org?}` |
| `/api/driver/home` | `{driver{available,vehicleNumber,vehicle{type,label,capacityTonnes}}, verificationStatus, activeTrip, bids[], earnings{paidMinor,currency,completedTrips}}` |
| `/api/driver/loads` | `{vehicle, canAccept, activeTripId, loads[{…load, agency{id,name}, agencyRating, trip{id}, vehicle, myBid, activeBids}]}`. Only loads the driver's vehicle can carry. |
| `/api/driver/trips` | `{trips[{…trip, load{…, agency}, payouts[]}]}` (earnings and history) |
| `/api/driver/profile` | `{driver, vehicleChangeRequests[], documents[{id,kind,url}], vehicleTypes[37], rating, reviews[]}` |
| `/api/trips/{id}` | `{trip{…, load{…, agency{…, clearingAgents[]}}, driver, events[], drawdown, payouts[], collections[], reviews[]}, documents[], reviews{mine,theirs,canReview}, agencyRating, driverRating}` (driver or agency; `clearingAgents` is empty unless you are the assigned driver or the agency) |
| `/api/agency/home` | `{verificationStatus, orgName, credit{limitMinor,usedMinor,availableMinor,bookableMinor,…}, drawdowns[5], trips[20]}` |
| `/api/agency/loads` | `{trips[{…trip, load, driver, drawdown}]}` |
| `/api/agency/loads/{loadId}` | `{trip, documents[], bids[{…bid, driver{name,vehicle,rating,…}, completedTrips}], driverRating, reviews{mine,theirs,canReview}}` |
| `/api/agency/post-options` | `{credit, payment{currency,tabby,email}, vehicleTypes[], countryCode}` |
| `/api/agency/pay-later` | `{credit, drawdowns[]}` |
| `/api/agency/profile` | `{org, documents[], clearingAgents[{id,name,phone}], rating{average,count}, reviews[{rating,comment,createdAt,by}]}` |
| `/api/notifications` | `{items[{type,from,to,note,createdAt,tripId,loadId,pickupAddress,dropAddress}]}`, built from trip events |
| `/api/documents/{id}` | the file (send the token header); `?json=1` returns a signed URL |

### Actions
These already existed; the website uses them too.

**Driver**
- `POST /api/loads/{id}/accept` returns `{redirect}` (`/driver/trips/{tripId}`).
- Bids:
  - `POST /api/loads/{id}/bids {amount, note?}`: `amount` is in major units
  - `PATCH` the same path to edit a bid
  - `DELETE /api/loads/{id}/bids?bidId=…` to withdraw
- `POST /api/trips/{id}/action {action, …}`:
  - `ARRIVE_PICKUP`
  - `VERIFY_PICKUP {otp}` (the 4-digit code the agency gives the driver)
  - `START`
  - `ARRIVE_DROP`
  - `VERIFY_DELIVERY {otp?}`: `otp` only when `load.deliveryOtpRequired` is true (the agency's choice); the POD photo
    is always needed
- `POST /api/trips/{id}/photos` (multipart): `kind=PICKUP_PHOTO|POD`, `file`.
- `POST /api/trips/{id}/pings {pings:[{lat,lng,accuracy?,speed?,heading?,recordedAt}]}`.
- `PATCH /api/driver/profile {available}`.
- `POST /api/driver/vehicle-change` (multipart): vehicleType, vehicleNumber, `rcDoc`.

**Agency**
- `POST /api/loads`:
  - Body: `{pickup{address,lat,lng}, drop{…}, pickupWindowStart, pickupWindowEnd, goodsType, weightTonnes,
    vehicleType, price, paymentMethod: PAY_LATER|DIRECT|TABBY, tenorDays?: 30|45|60, keyFactsOtp?, buyerEmail?,
    lengthM?, widthM?, heightM? (metres, ≤ 30), pieces? (whole number), deliveryOtpRequired? (default true)}`
  - `price` is in major units, and the weight must be no more than the vehicle's capacity.
  - Returns `{redirect, loadId, tabbyRejection}`. A redirect starting with `http` is a Tabby checkout.
- `POST /api/loads/key-facts {price, tenorDays, pickupDate, durationSeconds}` returns the KeyFacts:
  `{principalMinor, feeMinor, feeBps, totalRepayableMinor, tenorDays, indicativeDueDate, lateFeeBpsPerMonth}`.
- `POST /api/loads/key-facts/otp` returns `{sentTo, demo}`. Pay Later needs this OTP in `keyFactsOtp`.
- `POST /api/loads/{id}/bids/{bidId}/award {otp?, confirmTopUp?, buyerEmail?}` returns one of:
  - `{status: AWARDED}`
  - `{status: NEEDS_KEY_FACTS, keyFacts}`
  - `{status: NEEDS_TOP_UP, topUpMinor}`
  - `{status: NEEDS_EMAIL}`
  - `{status: REDIRECT, url}`
  - `{status: TABBY_REJECTED, message}`
- `POST /api/loads/{id}/tabby` returns `{redirect, rejection}` (retry Tabby).
- `POST /api/trips/{id}/action`: `CONFIRM_DELIVERY`, `DISPUTE {reason}`, `CANCEL {reason}`.
- `POST /api/credit/repay {drawdownId}`.
- Clearing agents: `GET /api/agency/clearing-agents`, `POST {name?, phone}` (409 on a duplicate number, max 10),
  `DELETE /api/agency/clearing-agents/{id}`.

**Shared**
- `POST /api/trips/{id}/review {rating: 1-5, comment?}`: after delivery (DELIVERED, POD_VERIFIED, CLOSED, DISPUTED);
  the agency rates the driver, the driver rates the agency; sending again edits it.
- `GET /api/geo/reverse?lat=&lng=` returns `{label, lat, lng}` (address of a map pin).
- `GET /api/trips/{id}/track?since=ISO` returns `{status, pings[], remainingMeters, …}` (polling).
- `GET /api/geo/search?q=…&cc=in|ae|sa` returns `{results[{label,lat,lng}]}`.
- `GET /api/geo/route?from=lat,lng&to=lat,lng` returns `{distanceMeters, durationSeconds, geometry[[lat,lng]],
  source}`.

**Trip statuses:** AWAITING_PAYMENT, POSTED, ACCEPTED, AT_PICKUP, IN_TRANSIT, AT_DROP, DELIVERED, CLOSED, DISPUTED,
CANCELLED. The labels are in `src/components/status.tsx`.

## Done this round (uncommitted, verified locally)
1. **Token auth for the app:**
   - `startSession()` in `src/lib/auth/actor.ts`
   - `getActor()` reads `X-Rihla-Token`
   - The login and register routes return `token` for mobile clients
2. **13 read endpoints** (the table above) and `src/modules/mobile/views.ts`, with 6 tests in `views.test.ts` (no codes
   to drivers, role and ownership checks, token round-trip).
3. **Website feedback:**
   - `src/lib/client/api.ts` makes non-GET calls take at least 600 ms, with `success` / `errorToast` options.
   - New `src/components/toast.tsx` (`<Toaster/>` in the root layout).
   - Specific toasts on every action button and form.
4. **Email OTP:**
   - `src/lib/mail.ts` (nodemailer SMTP)
   - `identity/otp.ts`: emailed random code; the demo code is refused for email accounts
   - Optional `email` on both registration schemas, forms and `User.email`
   - `/api/auth/otp` accepts `email` and returns `sentTo`
   - `.env.example` lists the SMTP names
   - Tests in `identity/otp.test.ts`
5. **Checks:** typecheck and lint are clean; vitest has 17 files and 79 tests passing (needs a fresh `npm run seed`
   first); Playwright e2e had 5/5 passing before the email OTP change. E2E for email OTP and the build have not been
   run yet.

## App build (2026-12-22)
- **Screens.**
  - Shared: splash, site access, welcome (language + role), login + OTP, notifications.
  - Driver: sign-up (details → vehicle → documents → code), home, load board, bid sheet, trip (pickup code + photo →
    GPS every 15 s → POD + delivery code), earnings, profile, vehicle change.
  - Agency: sign-up, home (credit bar), post-load wizard (route search → time → goods → price → payment → review →
    key-facts OTP), my loads (Open / In progress / Done), load detail (live truck every 5 s, codes, bids + award with
    key-facts / top-up / Tabby re-confirm, confirm delivery / dispute / cancel, payment trail, timeline), Pay Later +
    repay, profile.
  - Settings on both profiles: language, appearance, log out.
- **Checks.**
  - `flutter analyze` is clean, and `flutter test` passes (9 tests: money, phone, vehicle catalogue, OTP input, the
    600 ms spinner, error toast, theme, status labels).
  - On the emulator (Android API 37), against the local dev server:
    - driver login → home → load board → bid placed
    - agency login → home → closed load detail with map, payment trail and timeline
    - Arabic RTL and dark mode
  - Website: typecheck, lint, 79 unit tests and 5/5 Playwright e2e all pass. `npm run build` was not run, because the
    dev server was using `.next`.
- **Full trip in the app (emulator, 2026-12-22, second pass).** Agency posted Changodar → Sachin (Pay Later, key-facts
  code) → driver bid ₹28,000 → agency awarded → driver arrived (emulator GPS) → camera photo → pickup code → start →
  GPS moved along the route (agency map drew the trail) → POD camera photo → delivery code → agency confirmed → worker:
  Collection RECEIVED ₹28,000, payout PAID ₹28,000, trip CLOSED → agency repaid ₹28,420 → driver earnings +₹28,000.
  The release APK was checked too (login over the PC's Wi-Fi IP, GPS, camera upload).
- **Fixed in that pass.**
  - GPS: the app pinged from ACCEPTED, but the server only takes pings in AT_PICKUP / IN_TRANSIT / AT_DROP
    (`MOVING_STATUSES`), so every ping got 409 and the app hid it. Now the same statuses; errors show on screen.
  - GPS uses the phone's own LocationManager (`forceLocationManager`), so Google's "location accuracy" popup no longer
    comes back on every ping. Unsent positions are queued and sent with the next ping (no gaps after a dead zone); the
    warning shows only after 3 failures in a row. The driver's map shows their own truck.
  - Site access checked the password with `/api/health`, which Caddy leaves open (deploy check) → any password was
    accepted on the live site. Now it calls `/api/me`: our own 401 = password right, Caddy's 401 = wrong. A wrong
    password was refused against the live site.
  - My loads: DELIVERED (waiting for your confirmation) and DISPUTED are under "In progress", not "Done".
  - Load detail "Bids (n)" counted only ACTIVE bids, so it said 0 after an award.
  - Rihla launcher icon (adaptive, from `public/icon.svg`), navy launch screen, white status-bar icons on navy screens.
- **Not tried yet:** a physical phone (none connected), the live site past the site password (the live server is still
  7bc448e, which has no mobile endpoints — needs the push), Tabby from the app.
- **Known gaps:**
  - Arabic covers the shell and the main labels; long help texts are English.
  - Image picker only (no PDF upload from the app).
  - GPS pings only while the trip screen is open (no background service).

## Round 3 (2026-12-22, uncommitted): load options, clearing agents, reviews
Web and app. Pickup / drop: the chosen address sits in the field (web: clear + pin-on-map buttons in the field, map pins
get a street address via `/api/geo/reverse`; app: results appear under the field). Optional cargo size (L × W × H m) and
pieces. The agency chooses "Delivery code" or "No code" (POD photo only). Clearing agents at agency sign-up and on the
profile; the assigned driver sees them (tap to call). Reviews both ways after delivery; ratings on bids, the load
board, the trip and profiles. Tables: `ClearingAgent`, `Review`; `Load.lengthM/widthM/heightM/pieces/deliveryOtpRequired`.

## Next steps
1. Push the backend + web changes when the user says so (CI runs build + e2e). Then the live APK works.
2. The user installs `mobile/build/apks/rihla-wifi-<pc-ip>.apk` (local server) or `rihla-live.apk` (after the push) on a
   phone; fix what they report.
3. A proper release signing key (today release APKs use the debug key) and background location if drivers need it.
4. Update the `add-api-endpoint` skill to mention the mobile read endpoints.

## Still open with the user
- The commission rate and who pays it.
- The fix for drivers' company-name spelling.
