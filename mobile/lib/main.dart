import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_localizations/flutter_localizations.dart';

import 'core/api.dart';
import 'core/config.dart';
import 'core/session.dart';
import 'core/theme.dart';
import 'features/agency/agency_shell.dart';
import 'features/auth/site_access.dart';
import 'features/auth/splash.dart';
import 'features/auth/welcome.dart';
import 'features/driver/driver_shell.dart';
import 'ui/widgets.dart';

final navigatorKey = GlobalKey<NavigatorState>();

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  final session = Session.instance;
  Api.instance
    ..onSessionExpired = () async {
      await session.signOut();
      navigatorKey.currentState?.popUntil((r) => r.isFirst);
      toast('Your session ended. Please log in again.', error: true);
    }
    ..onSiteAccessRequired = () async {
      if (!Config.needsSiteAccess) return;
      await session.clearSiteAccess();
      navigatorKey.currentState?.popUntil((r) => r.isFirst);
    };
  session.load();
  runApp(const RihlaApp());
}

class RihlaApp extends StatelessWidget {
  const RihlaApp({super.key});

  @override
  Widget build(BuildContext context) {
    final s = Session.instance;
    return ListenableBuilder(
      listenable: s,
      builder: (context, _) => MaterialApp(
        title: 'Rihla',
        debugShowCheckedModeBanner: false,
        navigatorKey: navigatorKey,
        scaffoldMessengerKey: messengerKey,
        theme: buildTheme(Brightness.light, arabic: s.isArabic),
        darkTheme: buildTheme(Brightness.dark, arabic: s.isArabic),
        themeMode: s.themeMode,
        locale: s.locale,
        supportedLocales: const [Locale('en'), Locale('ar')],
        localizationsDelegates: GlobalMaterialLocalizations.delegates,
        home: const RootGate(),
      ),
    );
  }
}

/// Picks the first screen: splash → site access (live only) → welcome → the role's home.
class RootGate extends StatelessWidget {
  const RootGate({super.key});

  @override
  Widget build(BuildContext context) => ListenableBuilder(listenable: Session.instance, builder: (context, _) => _page());

  Widget _page() {
    final s = Session.instance;
    final Widget page;
    if (!s.loaded) {
      page = const SplashScreen();
    } else if (Config.needsSiteAccess && !s.hasSiteAccess) {
      page = const SiteAccessScreen();
    } else if (!s.loggedIn) {
      page = const WelcomeScreen();
    } else if (s.role == 'AGENCY') {
      page = const AgencyShell();
    } else {
      page = const DriverShell();
    }
    final switcher = AnimatedSwitcher(duration: const Duration(milliseconds: 250), child: KeyedSubtree(key: ValueKey(page.runtimeType), child: page));
    // Splash, site access and welcome are full navy screens with no app bar: white status-bar icons.
    if (!s.loggedIn) return AnnotatedRegion<SystemUiOverlayStyle>(value: SystemUiOverlayStyle.light, child: switcher);
    return switcher;
  }
}
