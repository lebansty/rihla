import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// App-wide state: the Rihla session token, the site password, language and theme.
/// Secrets live in secure storage; preferences in shared_preferences.
class Session extends ChangeNotifier {
  Session._();
  static final Session instance = Session._();

  static const _secure = FlutterSecureStorage();
  static const _kToken = 'rihla_token';
  static const _kRole = 'rihla_role';
  static const _kSiteUser = 'site_user';
  static const _kSitePass = 'site_pass';
  static const _kLang = 'lang';
  static const _kTheme = 'theme';

  String? token;
  String? role; // DRIVER | AGENCY
  String? siteUser;
  String? sitePass;
  Locale locale = const Locale('en');
  ThemeMode themeMode = ThemeMode.system;
  bool loaded = false;

  bool get loggedIn => token != null && role != null;
  bool get hasSiteAccess => siteUser != null && sitePass != null;
  bool get isArabic => locale.languageCode == 'ar';

  Future<void> load() async {
    try {
      token = await _secure.read(key: _kToken);
      role = await _secure.read(key: _kRole);
      siteUser = await _secure.read(key: _kSiteUser);
      sitePass = await _secure.read(key: _kSitePass);
    } catch (e) {
      // Unreadable secure storage (e.g. restored backup): start logged out.
      debugPrint('Secure storage unreadable: $e');
      await _secure.deleteAll().catchError((_) {});
    }
    try {
      final prefs = await SharedPreferences.getInstance();
      locale = Locale(prefs.getString(_kLang) ?? 'en');
      themeMode = ThemeMode.values.firstWhere((m) => m.name == prefs.getString(_kTheme), orElse: () => ThemeMode.system);
    } catch (_) {}
    loaded = true;
    notifyListeners();
  }

  Future<void> signIn(String newToken, String newRole) async {
    token = newToken;
    role = newRole;
    await _secure.write(key: _kToken, value: newToken);
    await _secure.write(key: _kRole, value: newRole);
    notifyListeners();
  }

  Future<void> signOut() async {
    token = null;
    role = null;
    await _secure.delete(key: _kToken);
    await _secure.delete(key: _kRole);
    notifyListeners();
  }

  Future<void> setSiteAccess(String user, String pass) async {
    siteUser = user;
    sitePass = pass;
    await _secure.write(key: _kSiteUser, value: user);
    await _secure.write(key: _kSitePass, value: pass);
    notifyListeners();
  }

  Future<void> clearSiteAccess() async {
    siteUser = null;
    sitePass = null;
    await _secure.delete(key: _kSiteUser);
    await _secure.delete(key: _kSitePass);
    notifyListeners();
  }

  Future<void> setLocale(String code) async {
    locale = Locale(code);
    (await SharedPreferences.getInstance()).setString(_kLang, code);
    notifyListeners();
  }

  Future<void> setThemeMode(ThemeMode mode) async {
    themeMode = mode;
    (await SharedPreferences.getInstance()).setString(_kTheme, mode.name);
    notifyListeners();
  }
}
