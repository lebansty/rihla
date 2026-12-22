/// Build-time settings. Pass `--dart-define=API_BASE=https://demo.rihlatrans.tech` for the live site.
class Config {
  /// Rihla server. The default reaches `npm run dev` on the PC from the Android emulator.
  static const apiBase = String.fromEnvironment('API_BASE', defaultValue: 'http://10.0.2.2:3000');

  /// The live site sits behind a site password (HTTP basic auth). Local dev servers have none.
  static bool get needsSiteAccess => apiBase.startsWith('https://');

  /// Minimum time an action button keeps its spinner, so people see that something happened.
  static const minActionMs = 600;

  /// How often a driver on a trip sends GPS, and how often the agency's tracking screen refreshes.
  static const pingEvery = Duration(seconds: 15);
  static const trackEvery = Duration(seconds: 5);
}
