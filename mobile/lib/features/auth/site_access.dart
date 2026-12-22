import 'package:flutter/material.dart';

import '../../core/api.dart';
import '../../core/l10n.dart';
import '../../core/session.dart';
import '../../core/theme.dart';
import '../../ui/widgets.dart';
import 'splash.dart';

/// Live site only: the investor username and password (HTTP basic auth), asked once and kept in secure storage.
class SiteAccessScreen extends StatefulWidget {
  const SiteAccessScreen({super.key});
  @override
  State<SiteAccessScreen> createState() => _SiteAccessScreenState();
}

class _SiteAccessScreenState extends State<SiteAccessScreen> {
  final _user = TextEditingController();
  final _pass = TextEditingController();
  bool _hide = true;

  Future<Object?> _save() async {
    final s = Session.instance;
    s.siteUser = _user.text.trim();
    s.sitePass = _pass.text;
    try {
      // A protected address: /api/health is open (for the deploy check), so it would accept any password.
      // With the right site password and no Rihla login, /api/me answers our own 401 "Please log in";
      // with a wrong one the site itself answers 401 with a www-authenticate header (SiteAccessRequired).
      final started = DateTime.now();
      try {
        await Api.instance.get('/api/me');
      } on ApiException catch (e) {
        if (e is SiteAccessRequired || e.status != 401) rethrow;
      }
      final left = 600 - DateTime.now().difference(started).inMilliseconds;
      if (left > 0) await Future<void>.delayed(Duration(milliseconds: left));
    } on SiteAccessRequired {
      s.siteUser = null;
      s.sitePass = null;
      throw ApiException('Those access details are not right. Check them and try again.');
    } on ApiException {
      s.siteUser = null;
      s.sitePass = null;
      rethrow;
    }
    await s.setSiteAccess(_user.text.trim(), _pass.text);
    return true;
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: RC.navy,
      body: SafeArea(
        child: ListView(padding: const EdgeInsets.all(24), children: [
          const SizedBox(height: 40),
          const Align(alignment: AlignmentDirectional.centerStart, child: RihlaLogo(size: 56)),
          const SizedBox(height: 40),
          Text(t(context, 'siteAccess'), style: heading(context, size: 26, color: Colors.white)),
          const SizedBox(height: 8),
          Text(t(context, 'siteAccessText'), style: const TextStyle(color: Color(0xFFB6C2D4), fontSize: 15)),
          const SizedBox(height: 28),
          AppCard(
            child: Column(children: [
              TextField(controller: _user, autocorrect: false, textInputAction: TextInputAction.next, decoration: InputDecoration(labelText: t(context, 'username'), prefixIcon: const Icon(Icons.person_outline)), onChanged: (_) => setState(() {})),
              const SizedBox(height: 12),
              TextField(
                controller: _pass,
                obscureText: _hide,
                decoration: InputDecoration(
                  labelText: t(context, 'password'),
                  prefixIcon: const Icon(Icons.lock_outline),
                  suffixIcon: IconButton(icon: Icon(_hide ? Icons.visibility : Icons.visibility_off), onPressed: () => setState(() => _hide = !_hide)),
                ),
                onChanged: (_) => setState(() {}),
              ),
              const SizedBox(height: 16),
              ActionButton(label: t(context, 'continue'), enabled: _user.text.trim().isNotEmpty && _pass.text.isNotEmpty, success: 'Access saved', onPressed: _save),
            ]),
          ),
        ]),
      ),
    );
  }
}
