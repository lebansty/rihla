import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

/// Design tokens from the "Rihla mobile app" design system.
class RC {
  static const teal = Color(0xFF0FA3A3);
  static const tealPressed = Color(0xFF0C8A8A);
  static const tealTint = Color(0xFFE6F6F6);
  static const navy = Color(0xFF0B1F3A);
  static const text = Color(0xFF475569);
  static const muted = Color(0xFF94A3B8);
  static const amber = Color(0xFFF5A524);
  static const bg = Color(0xFFF7F9FC);
  static const card = Color(0xFFFFFFFF);
  static const border = Color(0xFFE2E8F0);
  static const success = Color(0xFF16A34A);
  static const warning = Color(0xFFD97706);
  static const danger = Color(0xFFDC2626);
  static const info = Color(0xFF2563EB);

  // Dark
  static const darkBg = Color(0xFF0B1F3A);
  static const darkCard = Color(0xFF12294A);
  static const darkBorder = Color(0xFF1F3A63);
  static const darkTeal = Color(0xFF2CC4C4);
  static const darkAmber = Color(0xFFFFB940);
  static const darkText = Color(0xFFCBD5E1);
}

/// Colours that differ between light and dark, read with `context.rc`.
@immutable
class RihlaColors extends ThemeExtension<RihlaColors> {
  const RihlaColors({required this.bg, required this.card, required this.border, required this.heading, required this.text, required this.muted, required this.accent, required this.amber, required this.tint, required this.topBar});
  final Color bg, card, border, heading, text, muted, accent, amber, tint, topBar;

  static const light = RihlaColors(bg: RC.bg, card: RC.card, border: RC.border, heading: RC.navy, text: RC.text, muted: RC.muted, accent: RC.teal, amber: RC.amber, tint: RC.tealTint, topBar: RC.navy);
  static const dark = RihlaColors(bg: RC.darkBg, card: RC.darkCard, border: RC.darkBorder, heading: Colors.white, text: RC.darkText, muted: RC.muted, accent: RC.darkTeal, amber: RC.darkAmber, tint: Color(0xFF15405A), topBar: Color(0xFF081629));

  @override
  RihlaColors copyWith() => this;
  @override
  RihlaColors lerp(ThemeExtension<RihlaColors>? other, double t) => t < .5 ? this : (other as RihlaColors? ?? this);
}

extension RihlaContext on BuildContext {
  RihlaColors get rc => Theme.of(this).extension<RihlaColors>()!;
  bool get isDark => Theme.of(this).brightness == Brightness.dark;
  bool get isArabic => Localizations.localeOf(this).languageCode == 'ar';
}

/// Headings and numbers use Plus Jakarta Sans, body Inter, Arabic IBM Plex Sans Arabic.
TextStyle heading(BuildContext context, {double size = 18, FontWeight weight = FontWeight.w700, Color? color}) {
  final base = TextStyle(fontSize: size, fontWeight: weight, color: color ?? context.rc.heading, fontFeatures: const [FontFeature.tabularFigures()]);
  return context.isArabic ? GoogleFonts.ibmPlexSansArabic(textStyle: base) : GoogleFonts.plusJakartaSans(textStyle: base);
}

ThemeData buildTheme(Brightness brightness, {bool arabic = false}) {
  final dark = brightness == Brightness.dark;
  final c = dark ? RihlaColors.dark : RihlaColors.light;
  final scheme = ColorScheme.fromSeed(seedColor: RC.teal, brightness: brightness).copyWith(
    primary: c.accent,
    onPrimary: Colors.white,
    secondary: c.amber,
    surface: c.card,
    error: RC.danger,
  );
  // google_fonts 9 builds its TextTheme on a different material package, so use its font family instead.
  final family = (arabic ? GoogleFonts.ibmPlexSansArabic() : GoogleFonts.inter()).fontFamily;
  final base = ThemeData(useMaterial3: true, brightness: brightness, colorScheme: scheme, scaffoldBackgroundColor: c.bg, fontFamily: family);
  final textTheme = base.textTheme.apply(bodyColor: c.text, displayColor: c.heading);
  final radius = BorderRadius.circular(12);
  return base.copyWith(
    textTheme: textTheme,
    extensions: [c],
    appBarTheme: AppBarTheme(backgroundColor: c.topBar, foregroundColor: Colors.white, elevation: 0, centerTitle: false),
    cardTheme: CardThemeData(color: c.card, elevation: 0, margin: EdgeInsets.zero, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: BorderSide(color: c.border))),
    dividerTheme: DividerThemeData(color: c.border, space: 1),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: dark ? const Color(0xFF0F2443) : Colors.white,
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
      border: OutlineInputBorder(borderRadius: radius, borderSide: BorderSide(color: c.border)),
      enabledBorder: OutlineInputBorder(borderRadius: radius, borderSide: BorderSide(color: c.border)),
      focusedBorder: OutlineInputBorder(borderRadius: radius, borderSide: BorderSide(color: c.accent, width: 2)),
      labelStyle: TextStyle(color: c.text),
      hintStyle: TextStyle(color: c.muted),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: c.accent,
        foregroundColor: Colors.white,
        minimumSize: const Size.fromHeight(52),
        shape: RoundedRectangleBorder(borderRadius: radius),
        textStyle: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: c.heading,
        minimumSize: const Size.fromHeight(52),
        side: BorderSide(color: c.border),
        shape: RoundedRectangleBorder(borderRadius: radius),
        textStyle: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
      ),
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: c.card,
      indicatorColor: c.tint,
      height: 66,
      labelTextStyle: WidgetStatePropertyAll(TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: c.text)),
    ),
    snackBarTheme: const SnackBarThemeData(behavior: SnackBarBehavior.floating),
    floatingActionButtonTheme: FloatingActionButtonThemeData(backgroundColor: c.accent, foregroundColor: Colors.white, extendedTextStyle: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
    chipTheme: base.chipTheme.copyWith(shape: const StadiumBorder()),
  );
}
