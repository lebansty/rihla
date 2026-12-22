# Rihla mobile app (Flutter)

One app for **drivers** and **agencies**. It talks to the same Rihla server as the website. The API contracts and design
decisions are in [`../docs/MOBILE-APP.md`](../docs/MOBILE-APP.md).

## Run it

Start the website first (`npm run dev` in the repo root, http://localhost:3000). Then:

```
cd mobile
flutter run                                   # Android emulator → http://10.0.2.2:3000 (your PC)
flutter run --dart-define=API_BASE=http://192.168.1.20:3000   # a real phone on the same Wi-Fi (your PC's IP)
flutter run --dart-define=API_BASE=https://demo.rihlatrans.tech  # the live site
```

- **Live site:** on first launch the app asks once for the site access username and password (the live site's
  password). It keeps them in secure storage. A local server has no site password, so the app skips that screen.
- **Logging in:** use your phone number and the 6-digit code. If the account has an email and the server has `SMTP_*`
  set, the code is emailed. The app has no demo shortcuts.

## Build an APK

```
flutter build apk --debug                                         # build/app/outputs/flutter-apk/app-debug.apk (slow start, ~170 MB)
flutter build apk --release --dart-define=API_BASE=http://<pc-ip>:3000          # a phone on your Wi-Fi
flutter build apk --release --dart-define=API_BASE=https://demo.rihlatrans.tech # the live site
```

Release APKs start fast (~57 MB, or ~20 MB with `--split-per-abi`: use `app-arm64-v8a-release.apk`, which fits almost
every phone from the last 8 years). Copy the APK to the phone and open it (allow "install unknown apps").

**Signing.** `android/key.properties` (gitignored) points at the release keystore `~/.android/rihla-release.jks` and holds
its password. With it, release builds are signed with the Rihla key; without it, they fall back to the debug key. Keep a
backup of both: every update to an installed app must be signed with the same key, or the phone refuses it (uninstall
first). The same key can later be used for the Play Store.

**A phone on your Wi-Fi:** find the PC's IP with `ipconfig` (Wi-Fi → IPv4). It changes when the router gives the PC a new
address; then rebuild. Windows Firewall must let Node.js in on that network (it asks the first time `npm run dev` runs).

## Check

```
flutter analyze
flutter test
```

## Layout

| Folder | What is there |
|---|---|
| `lib/core/` | `config.dart` (API_BASE), `api.dart` (headers, errors, 600 ms minimum for actions), `session.dart` (token, site password, language, theme), `theme.dart` (design tokens, light/dark), `format.dart` (money, dates, statuses, vehicles, phones), `l10n.dart` (en/ar) |
| `lib/ui/` | Shared widgets: `ActionButton` (spinner ≥ 600 ms → ✓ → toast), cards, chips, OTP boxes, empty/error/loading states, map, vehicle picker, trip widgets |
| `lib/features/auth/` | Splash, site access, welcome, login + OTP, driver and agency sign-up |
| `lib/features/driver/` | Home, load board + bid sheet, trip (pickup → GPS → POD), earnings, profile + vehicle change |
| `lib/features/agency/` | Home, post-load wizard, my loads, load detail (live tracking, codes, bids/award, confirm), Pay Later + repay, profile |
| `lib/features/common/` | Notifications, settings (language, appearance, log out) |

How the app works:
- **Session:** the app sends `X-Rihla-Client: mobile` and its session as `X-Rihla-Token`. On the live site,
  `Authorization` carries the site password.
- **GPS:** a driver's phone sends its position every 15 s from arrival at pickup until arrival at drop (the statuses the
  server accepts), only while the trip screen is open. Positions that fail to send are queued and sent with the next one.
- **Live tracking:** the agency's load screen asks the server for the truck's position every 5 s.
