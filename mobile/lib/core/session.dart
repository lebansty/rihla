import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// App-wide state: the Rihla session token, language and theme.
/// Secrets live in secure storage; preferences in shared_preferences.
class Session extends ChangeNotifier {
  Session._();
  static final Session instance = Session._();

  static const _secure = FlutterSecureStorage();
  static const _kToken = 'rihla_token';
  static const _kRole = 'rihla_role';
  static const _kLang = 'lang';
  static const _kTheme = 'theme';

  String? token;
  String? role; // DRIVER | AGENCY
  Locale locale = const Locale('en');
  ThemeMode themeMode = ThemeMode.system;
  bool loaded = false;

  bool get loggedIn => token != null && role != null;
  bool get isArabic => locale.languageCode == 'ar';

  Future<void> load() async {
    try {
      token = await _secure.read(key: _kToken);
      role = await _secure.read(key: _kRole);
      // The site password is gone; forget what older app versions stored.
      await _secure.delete(key: 'site_user');
      await _secure.delete(key: 'site_pass');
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
