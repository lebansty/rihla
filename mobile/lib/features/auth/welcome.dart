import 'package:flutter/material.dart';

import '../../core/l10n.dart';
import '../../core/session.dart';
import '../../core/theme.dart';
import '../../ui/widgets.dart';
import 'agency_signup.dart';
import 'driver_signup.dart';
import 'login.dart';
import 'splash.dart';

/// Language + role. Drivers and agencies sign up here; anyone with an account logs in.
class WelcomeScreen extends StatelessWidget {
  const WelcomeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final s = Session.instance;
    return Scaffold(
      backgroundColor: RC.navy,
      body: SafeArea(
        child: ListView(padding: const EdgeInsets.fromLTRB(24, 16, 24, 24), children: [
          Row(children: [
            const RihlaLogo(size: 44),
            const Spacer(),
            SegmentedButton<String>(
              style: SegmentedButton.styleFrom(foregroundColor: Colors.white, selectedForegroundColor: RC.navy, selectedBackgroundColor: Colors.white, side: const BorderSide(color: Color(0x55FFFFFF))),
              showSelectedIcon: false,
              segments: const [ButtonSegment(value: 'en', label: Text('EN')), ButtonSegment(value: 'ar', label: Text('عربي'))],
              selected: {s.locale.languageCode},
              onSelectionChanged: (v) => s.setLocale(v.first),
            ),
          ]),
          const SizedBox(height: 48),
          Container(
            height: 150,
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(24),
              gradient: const LinearGradient(colors: [Color(0xFF12335E), Color(0xFF0FA3A3)], begin: Alignment.topLeft, end: Alignment.bottomRight),
            ),
            child: Stack(children: [
              Positioned(right: 16, bottom: 8, child: Icon(Icons.local_shipping_rounded, size: 110, color: Colors.white.withValues(alpha: .18))),
              Positioned(left: 20, top: 20, child: Chip2(t(context, 'tagline'), RC.amber)),
            ]),
          ),
          const SizedBox(height: 28),
          Text(t(context, 'welcomeTitle'), style: heading(context, size: 28, color: Colors.white, weight: FontWeight.w800)),
          const SizedBox(height: 10),
          Text(t(context, 'welcomeText'), style: const TextStyle(color: Color(0xFFB6C2D4), fontSize: 15, height: 1.4)),
          const SizedBox(height: 28),
          _RoleCard(
            icon: Icons.local_shipping_outlined,
            title: t(context, 'iAmDriver'),
            sub: t(context, 'iAmDriverSub'),
            onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const DriverSignupScreen())),
          ),
          const SizedBox(height: 12),
          _RoleCard(
            icon: Icons.apartment_rounded,
            title: t(context, 'iAmAgency'),
            sub: t(context, 'iAmAgencySub'),
            onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const AgencySignupScreen())),
          ),
          const SizedBox(height: 20),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: Colors.white, foregroundColor: RC.navy),
            onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const LoginScreen())),
            child: Text(t(context, 'haveAccount')),
          ),
        ]),
      ),
    );
  }
}

class _RoleCard extends StatelessWidget {
  const _RoleCard({required this.icon, required this.title, required this.sub, required this.onTap});
  final IconData icon;
  final String title, sub;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => Material(
        color: const Color(0xFF12294A),
        borderRadius: BorderRadius.circular(16),
        child: InkWell(
          borderRadius: BorderRadius.circular(16),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Row(children: [
              Container(width: 48, height: 48, decoration: BoxDecoration(color: RC.teal.withValues(alpha: .2), borderRadius: BorderRadius.circular(12)), child: Icon(icon, color: const Color(0xFF2CC4C4))),
              const SizedBox(width: 14),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(title, style: heading(context, size: 17, color: Colors.white)),
                  Text(sub, style: const TextStyle(color: Color(0xFFB6C2D4))),
                ]),
              ),
              const Icon(Icons.chevron_right, color: Colors.white54),
            ]),
          ),
        ),
      );
}
